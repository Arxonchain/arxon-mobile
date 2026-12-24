package xyz.arxonchain.app;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.UnknownHostException;
import java.util.Collections;
import java.util.HashMap;
import java.util.concurrent.TimeUnit;
import okhttp3.*;
import okhttp3.dnsoverhttps.DnsOverHttps;
import org.json.JSONObject;

@CapacitorPlugin(name = "LabRelay")
public final class LabRelayPlugin extends Plugin {
  private static final String ORIGIN = "https://localhost";
  private static final String HOST = "relay.walletconnect.com";
  private final HashMap<String,WebSocket> active = new HashMap<>();
  private OkHttpClient client;

  @Override public void load() {
    if (!getContext().getPackageName().equals("xyz.arxonchain.app.recoverya")
        || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
    android.util.Log.i("ArxonRelay","Lab relay listener enabled");
    WebViewCompat.addWebMessageListener(getBridge().getWebView(), "ArxonLabRelay",
      Collections.singleton(ORIGIN), (view, msg, origin, main, reply) -> {
        if (!main || !ORIGIN.equals(origin.toString())
            || msg.getType() != androidx.webkit.WebMessageCompat.TYPE_STRING) return;
        String data = msg.getData();
        if (data == null || data.length() > 2097152) return;
        try {
          JSONObject event = new JSONObject(data);
          String id = event.getString("id");
          if (!id.matches("[a-f0-9]{32}")) return;
          String op = event.getString("op");
          WebSocket socket = active.get(id);
          if ("open".equals(op) && socket == null) {
            try { open(id, event.getString("value"), reply); }
            catch (Exception invalid) { emit(reply,id,"error",""); }
          } else if (socket != null && "send".equals(op)) {
            if (!socket.send(event.getString("value"))) {
              active.remove(id);
              socket.cancel();
              emit(reply,id,"error","");
            }
          } else if ("close".equals(op) && socket != null) {
            active.remove(id);
            socket.cancel();
          }
        } catch (Exception invalid) { /* Ignore malformed bridge input. */ }
      });
  }

  private OkHttpClient createClient() {
    OkHttpClient base = new OkHttpClient.Builder().followRedirects(false)
        .followSslRedirects(false).connectTimeout(8,TimeUnit.SECONDS)
        .callTimeout(10,TimeUnit.SECONDS).build();
    DnsOverHttps fallback = new DnsOverHttps.Builder().client(base)
        .url(HttpUrl.get("https://cloudflare-dns.com/dns-query")).build();
    return base.newBuilder().dns(host -> {
      if (!HOST.equals(host)) throw new UnknownHostException();
      try { return Dns.SYSTEM.lookup(host); }
      catch (UnknownHostException unavailable) {
        android.util.Log.i("ArxonRelay","System lookup failed. Trying encrypted DNS");
        return fallback.lookup(HOST);
      }
    }).build();
  }

  private void open(String id, String url, JavaScriptReplyProxy reply) {
    if (active.size() >= 2 || url.length() > 16384 ||
        !url.startsWith("wss://" + HOST + "/?")) throw new IllegalArgumentException();
    Request request = new Request.Builder().url(url).header("Origin",ORIGIN).build();
    HttpUrl u = request.url();
    if (!u.isHttps() || !HOST.equals(u.host()) || u.port()!=443 ||
        !"/".equals(u.encodedPath()) || u.fragment()!=null) throw new IllegalArgumentException();
    if (client == null) client = createClient();
    active.put(id,client.newWebSocket(request,new WebSocketListener() {
      private void deliver(WebSocket ws,String kind,String value,boolean last) {
        getBridge().getWebView().post(() -> {
          if (active.get(id)!=ws) return;
          if (last) active.remove(id);
          emit(reply,id,kind,value);
        });
      }
      @Override public void onOpen(WebSocket ws,Response response) {
        android.util.Log.i("ArxonRelay","Relay socket opened");
        deliver(ws,"open","",false);
      }
      @Override public void onMessage(WebSocket ws,String text) {
        deliver(ws,"message",text,false);
      }
      @Override public void onClosing(WebSocket ws,int code,String reason) { ws.close(1000,null); }
      @Override public void onClosed(WebSocket ws,int code,String reason) {
        deliver(ws,"close",Integer.toString(code),true);
      }
      @Override public void onFailure(WebSocket ws,Throwable cause,Response response) {
        android.util.Log.i("ArxonRelay","Relay failed " + (response == null ?
            cause.getClass().getSimpleName() : Integer.toString(response.code())));
        deliver(ws,"error","",true);
      }
    }));
  }

  private void emit(JavaScriptReplyProxy reply,String id,String op,String value) {
    try { reply.postMessage(new JSONObject().put("id",id).put("op",op).put("value",value).toString()); }
    catch (Exception ignored) { WebSocket ws=active.remove(id); if(ws!=null) ws.cancel(); }
  }

  @Override protected void handleOnDestroy() {
    for (WebSocket ws : active.values()) ws.cancel();
    active.clear();
  }
}
