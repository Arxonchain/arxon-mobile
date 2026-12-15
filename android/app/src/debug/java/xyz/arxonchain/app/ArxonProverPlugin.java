package xyz.arxonchain.app;

import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

// No @PluginMethod. Proof bodies must never travel through Capacitor's debug logger.
@CapacitorPlugin(name = "ArxonProverBootstrap")
public final class ArxonProverPlugin extends Plugin {
    private static final String ORIGIN = "https://localhost";
    private static final AtomicBoolean BUSY = new AtomicBoolean();
    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor(
        task -> new Thread(null, task, "arxon-prover", 8L << 20));
    private static native String compute(int method, String body);

    @Override public void load() {
        if (getBridge().getServerUrl() != null ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        try {
            System.loadLibrary("arxon_prover");
            Handler ui = new Handler(Looper.getMainLooper());
            WebViewCompat.addWebMessageListener(getBridge().getWebView(), "ArxonLocalProof",
                Collections.singleton(ORIGIN), (view, message, origin, mainFrame, reply) -> {
                    if (!mainFrame || !"https".equals(origin.getScheme()) ||
                        !"localhost".equals(origin.getHost()) ||
                        (origin.getPort() != -1 && origin.getPort() != 443)) return;
                    final int id, method;
                    final String body;
                    try {
                        String data = message.getData();
                        if (data == null || data.length() > 8388608) return;
                        JSONObject request = new JSONObject(data);
                        id = request.getInt("id");
                        method = request.getInt("method");
                        body = request.getString("body");
                        if (method < 0 || method > 3 || id < 1) return;
                    } catch (Exception invalid) { return; }
                    if (!BUSY.compareAndSet(false, true)) {
                        reply.postMessage("[" + id + ",0,null]");
                        return;
                    }
                    WORKER.execute(() -> {
                        long begin = SystemClock.elapsedRealtime();
                        String output = null;
                        try {
                            output = compute(method, body);
                        } catch (LinkageError | RuntimeException ignored) {
                            // Never log payloads, prover errors or keys.
                        } finally {
                            BUSY.set(false);
                        }
                        long ms = SystemClock.elapsedRealtime() - begin;
                        if (method == 0) Log.i("ArxonProver", output == null ?
                            "Native setup failed" : "Native ready ms=" + ms);
                        String response = "[" + id + "," + ms + "," + output + "]";
                        ui.post(() -> {
                            try { reply.postMessage(response); }
                            catch (RuntimeException detached) { /* Original frame closed. */ }
                        });
                    });
                });
        } catch (LinkageError | RuntimeException unavailable) {
            Log.i("ArxonProver", "Native library unavailable");
        }
    }
}
