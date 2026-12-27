package xyz.arxonchain.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;

/**
 * Capacitor loads the bundled app via BridgeWebViewClient#shouldInterceptRequest (virtual
 * https://localhost). Replacing the WebViewClient with a plain WebViewClient breaks that and
 * causes net::ERR_CONNECTION_REFUSED.
 *
 * Cloudflare Turnstile (challenges.cloudflare.com iframe) needs third-party cookies + DOM
 * storage in the WebView. See:
 * https://developers.cloudflare.com/turnstile/get-started/mobile-implementation/
 */
public class MainActivity extends BridgeActivity {

  private static final String TAG = "ArxonCapacitor";
  /** Matches the wallet page background — avoids white flash before OTA paints. */
  private static final int WEBVIEW_BG = Color.parseColor("#050505");
  private InAppBrowserOverlay inAppBrowser;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    // Debug source set only. Register before Capacitor starts the first navigation.
    if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
      try {
        registerPlugin(Class.forName("xyz.arxonchain.app.ArxonProverPlugin")
            .asSubclass(com.getcapacitor.Plugin.class));
      } catch (ClassNotFoundException | LinkageError unavailable) {
        // Bundled WebAssembly remains available.
      }
    }
    registerPlugin(ArxonBiometricPlugin.class);
    setTheme(R.style.AppTheme_NoActionBar);
    WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);
    super.onCreate(savedInstanceState);
    getWindow().getDecorView().setBackgroundColor(WEBVIEW_BG);
    inAppBrowser = new InAppBrowserOverlay(this);

    Bridge bridge = getBridge();
    if (bridge != null) {
      WebView webView = bridge.getWebView();
      disableWebViewOverscroll(webView);
      configureWebViewForTurnstile(webView);
      if (webView != null) {
        webView.addJavascriptInterface(new ClipboardBridge(this), "ArxonClipboard");
        webView.addJavascriptInterface(new ShareBridge(this), "ArxonShare");
        webView.addJavascriptInterface(new BiometricBridge(this), "ArxonBiometric");
        webView.addJavascriptInterface(new BrowserBridge(this), "ArxonInAppBrowser");
      }
      bridge.setWebViewClient(new DiagnosticBridgeWebViewClient(bridge, this));
    } else {
      Log.w(TAG, "Bridge was null after onCreate; skipping WebViewClient wrapper");
    }
  }

  @Override
  public void onStart() {
    super.onStart();
    if (inAppBrowser != null) inAppBrowser.setHostStopped(false);
    Bridge bridge = getBridge();
    if (bridge != null) {
      disableWebViewOverscroll(bridge.getWebView());
    }
  }

  @Override
  public void onStop() {
    if (inAppBrowser != null) inAppBrowser.setHostStopped(true);
    super.onStop();
  }

  @Override
  public void onDestroy() {
    if (inAppBrowser != null) inAppBrowser.dispose();
    super.onDestroy();
  }

  @Override
  public boolean dispatchTouchEvent(android.view.MotionEvent event) {
    if (inAppBrowser != null && event.getActionMasked() == android.view.MotionEvent.ACTION_DOWN) {
      inAppBrowser.onBrowserTouch();
    }
    return super.dispatchTouchEvent(event);
  }

  public static final class BrowserBridge {
    private final MainActivity activity;

    BrowserBridge(MainActivity activity) {
      this.activity = activity;
    }

    @JavascriptInterface
    public void open(String url) {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) {
          activity.inAppBrowser.open(url);
        }
      });
    }

    @JavascriptInterface
    public void resumeTabs() {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) activity.inAppBrowser.resumeTabs();
      });
    }

    @JavascriptInterface
    public void close() {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) {
          activity.inAppBrowser.close();
        }
      });
    }

    @JavascriptInterface
    public void screenshotSettings() {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) activity.inAppBrowser.screenshotSettings();
      });
    }

    @JavascriptInterface
    public boolean portalApproved(String id) {
      return activity.inAppBrowser != null && activity.inAppBrowser.portalApproved(id);
    }

    @JavascriptInterface
    public boolean portalCurrent(String id) {
      return activity.inAppBrowser != null && activity.inAppBrowser.portalCurrent(id);
    }

    @JavascriptInterface
    public void portalReview(String id, String detail) {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) activity.inAppBrowser.portalReview(id, detail);
      });
    }

    @JavascriptInterface
    public void portalFinish(String id, String result) {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) activity.inAppBrowser.portalFinish(id, result);
      });
    }

    @JavascriptInterface
    public void accountChanged() {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) activity.inAppBrowser.accountChanged();
      });
    }

    @JavascriptInterface
    public void walletPrompt(boolean active) {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) activity.inAppBrowser.walletPrompt(active);
      });
    }

    @JavascriptInterface
    public void back() {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) {
          activity.inAppBrowser.goBack();
        }
      });
    }

    @JavascriptInterface
    public void forward() {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) {
          activity.inAppBrowser.goForward();
        }
      });
    }

    @JavascriptInterface
    public void reload() {
      activity.runOnUiThread(() -> {
        if (activity.inAppBrowser != null) {
          activity.inAppBrowser.reload();
        }
      });
    }
  }

  public static final class BiometricBridge {
    private final MainActivity activity;

    BiometricBridge(MainActivity activity) {
      this.activity = activity;
    }

    @JavascriptInterface
    public void verify(String requestId, String title, String subtitle) {
      activity.runOnUiThread(() -> activity.showBiometricPrompt(requestId, title, subtitle));
    }
  }

  void showBiometricPrompt(String requestId, String title, String subtitle) {
    Executor executor = ContextCompat.getMainExecutor(this);
    BiometricPrompt prompt = new BiometricPrompt(
        this,
        executor,
        new BiometricPrompt.AuthenticationCallback() {
          @Override
          public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
            deliverBioResult(requestId, false, errString == null ? "Canceled." : errString.toString());
          }

          @Override
          public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
            deliverBioResult(requestId, true, "");
          }
        });
    String promptTitle = title == null || title.trim().isEmpty() ? "Arxon" : title.trim();
    BiometricPrompt.PromptInfo.Builder builder = new BiometricPrompt.PromptInfo.Builder()
        .setTitle(promptTitle)
        .setNegativeButtonText("Cancel")
        .setAllowedAuthenticators(
            BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.BIOMETRIC_WEAK);
    if (subtitle != null && !subtitle.trim().isEmpty()) {
      builder.setSubtitle(subtitle.trim());
    }
    try {
      prompt.authenticate(builder.build());
    } catch (Exception e) {
      Log.w(TAG, "Biometric prompt failed to start", e);
      deliverBioResult(requestId, false, e.getMessage() == null ? "Could not open fingerprint." : e.getMessage());
    }
  }

  void deliverBioResult(String requestId, boolean ok, String error) {
    Bridge bridge = getBridge();
    WebView webView = bridge != null ? bridge.getWebView() : null;
    if (webView == null) {
      return;
    }
    String js = "window.__arxonBioResult&&window.__arxonBioResult("
        + jsString(requestId)
        + ","
        + (ok ? "true" : "false")
        + ","
        + jsString(error)
        + ")";
    webView.post(() -> webView.evaluateJavascript(js, null));
  }

  private static String jsString(String raw) {
    if (raw == null) {
      return "''";
    }
    return "'" + raw.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ").replace("\r", "") + "'";
  }

  public static final class ShareBridge {
    private final Activity activity;

    ShareBridge(Activity activity) {
      this.activity = activity;
    }

    @JavascriptInterface
    public void share(String title, String text) {
      activity.runOnUiThread(() -> {
        try {
          Intent send = new Intent(Intent.ACTION_SEND);
          send.setType("text/plain");
          send.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
          if (title != null && !title.isEmpty()) {
            send.putExtra(Intent.EXTRA_SUBJECT, title);
          }
          String headline = title == null || title.isEmpty() ? "Share" : title;
          activity.startActivity(Intent.createChooser(send, headline));
        } catch (Exception e) {
          Log.w(TAG, "Share failed", e);
        }
      });
    }

    @JavascriptInterface
    public void shareImage(String title, String dataUrl) {
      activity.runOnUiThread(() -> {
        try {
          if (dataUrl == null || dataUrl.isEmpty()) {
            return;
          }
          String raw = dataUrl;
          int comma = raw.indexOf(',');
          if (comma >= 0) {
            raw = raw.substring(comma + 1);
          }
          byte[] bytes = Base64.decode(raw, Base64.DEFAULT);
          File file = new File(activity.getCacheDir(), "arxon-receipt.png");
          try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(bytes);
          }
          Uri uri = FileProvider.getUriForFile(
              activity,
              activity.getPackageName() + ".fileprovider",
              file
          );
          Intent send = new Intent(Intent.ACTION_SEND);
          send.setType("image/png");
          send.putExtra(Intent.EXTRA_STREAM, uri);
          send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
          if (title != null && !title.isEmpty()) {
            send.putExtra(Intent.EXTRA_SUBJECT, title);
          }
          String headline = title == null || title.isEmpty() ? "Share receipt" : title;
          activity.startActivity(Intent.createChooser(send, headline));
        } catch (Exception e) {
          Log.w(TAG, "Share image failed", e);
        }
      });
    }
  }

  public static final class ClipboardBridge {
    private final Context context;
    private final Handler main = new Handler(Looper.getMainLooper());

    ClipboardBridge(Context context) {
      this.context = context.getApplicationContext();
    }

    @JavascriptInterface
    public String read() {
      if (Looper.myLooper() == Looper.getMainLooper()) {
        return readNow();
      }
      final String[] slot = { "" };
      final CountDownLatch done = new CountDownLatch(1);
      main.post(() -> {
        slot[0] = readNow();
        done.countDown();
      });
      try {
        if (!done.await(2, TimeUnit.SECONDS)) {
          return "";
        }
      } catch (InterruptedException e) {
        return "";
      }
      return slot[0];
    }

    @JavascriptInterface
    public String readText() {
      return read();
    }

    /** Write without going through WebView clipboard APIs (those can toast “pasted from clipboard”). */
    @JavascriptInterface
    public void write(String text) {
      if (text == null) {
        return;
      }
      if (Looper.myLooper() == Looper.getMainLooper()) {
        writeNow(text);
        return;
      }
      main.post(() -> writeNow(text));
    }

    @JavascriptInterface
    public void writeText(String text) {
      write(text);
    }

    private void writeNow(String text) {
      try {
        ClipboardManager manager = (ClipboardManager) context.getSystemService(Context.CLIPBOARD_SERVICE);
        if (manager == null) {
          return;
        }
        manager.setPrimaryClip(ClipData.newPlainText("address", text));
      } catch (Exception e) {
        Log.w(TAG, "Clipboard write failed", e);
      }
    }

    private String readNow() {
      try {
        ClipboardManager manager = (ClipboardManager) context.getSystemService(Context.CLIPBOARD_SERVICE);
        if (manager == null || !manager.hasPrimaryClip()) {
          return "";
        }
        ClipData clip = manager.getPrimaryClip();
        if (clip == null || clip.getItemCount() < 1) {
          return "";
        }
        CharSequence text = clip.getItemAt(0).coerceToText(context);
        return text == null ? "" : text.toString();
      } catch (Exception e) {
        Log.w(TAG, "Clipboard read failed", e);
        return "";
      }
    }
  }

  /** No edge glow / stretch: the page itself never moves, only in-app scrollers do. */
  private static void disableWebViewOverscroll(WebView webView) {
    if (webView == null) {
      return;
    }
    webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
    webView.setVerticalScrollBarEnabled(false);
    webView.setHorizontalScrollBarEnabled(false);
  }

  /** Best-effort WebView settings so Turnstile iframes can load and persist challenge state. */
  private static void configureWebViewForTurnstile(WebView webView) {
    if (webView == null) {
      return;
    }
    try {
      webView.setBackgroundColor(WEBVIEW_BG);
      WebSettings settings = webView.getSettings();
      settings.setJavaScriptEnabled(true);
      settings.setDomStorageEnabled(true);
      settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

      CookieManager cookieManager = CookieManager.getInstance();
      cookieManager.setAcceptCookie(true);
      cookieManager.setAcceptThirdPartyCookies(webView, true);
    } catch (Exception e) {
      Log.w(TAG, "Failed to configure WebView for Turnstile", e);
    }
  }

  static String brandedLoadErrorHtml(String detail) {
    String safe = detail == null ? "" : detail.replace("&", "&amp;").replace("<", "&lt;");
    return "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"UTF-8\"/>"
        + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"/>"
        + "<title>Arxon</title><style>"
        + "html,body{margin:0;min-height:100%;background:#02060e;color:#e8fcff;"
        + "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;"
        + "display:flex;align-items:center;justify-content:center;padding:32px 24px;}"
        + ".card{max-width:340px;text-align:center;}"
        + ".logo{width:72px;height:72px;border-radius:18px;border:1px solid rgba(79,216,235,.35);"
        + "box-shadow:0 0 40px rgba(79,216,235,.25);margin:0 auto 24px;}"
        + "h1{margin:0 0 10px;font-size:22px;font-weight:800;letter-spacing:.04em;}"
        + "p{margin:0 0 8px;font-size:14px;line-height:1.55;color:rgba(232,252,255,.55);}"
        + ".detail{margin:0 0 24px;font-size:11px;color:rgba(232,252,255,.35);word-break:break-word;}"
        + "button{width:100%;padding:16px 20px;border-radius:16px;border:none;"
        + "background:linear-gradient(135deg,#4FD8EB,#7FE7C4);color:#02060e;"
        + "font-size:15px;font-weight:800;cursor:pointer;}"
        + "</style></head><body><div class=\"card\">"
        + "<div class=\"logo\"></div>"
        + "<h1>Can't reach Arxon</h1>"
        + "<p>The app update server could not be loaded. Check your internet connection and try again.</p>"
        + (safe.isEmpty() ? "" : "<p class=\"detail\">" + safe + "</p>")
        + "<button type=\"button\" onclick=\"location.reload()\">Retry</button>"
        + "</div></body></html>";
  }

  private static final class DiagnosticBridgeWebViewClient extends BridgeWebViewClient {

    private final Activity activity;
    private boolean showedMainFrameError;

    DiagnosticBridgeWebViewClient(Bridge bridge, Activity activity) {
      super(bridge);
      this.activity = activity;
    }

    @Override
    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
      super.onReceivedError(view, request, error);

      if (request == null || !request.isForMainFrame() || showedMainFrameError) {
        return;
      }
      showedMainFrameError = true;

      final String url = request.getUrl() != null ? request.getUrl().toString() : "(unknown)";
      final String desc = error != null ? String.valueOf(error.getDescription()) : "(no description)";
      Log.e(TAG, "Main frame load error: " + desc + " @ " + url);

      activity.runOnUiThread(
          () -> {
            view.setBackgroundColor(WEBVIEW_BG);
            view.loadDataWithBaseURL(
                url,
                brandedLoadErrorHtml(desc + " @ " + url),
                "text/html",
                "UTF-8",
                null);
          });
    }
  }
}
