package xyz.arxonchain.app;

import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Message;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.ProfileStore;
import android.app.AlertDialog;
import android.widget.Toast;

import com.getcapacitor.Bridge;

/**
 * In-app WebView — same pattern MetaMask and Phantom use (not Chrome Custom Tabs).
 * Top: back, forward, address, reload. Bottom: Done returns to Explore.
 */
final class InAppBrowserOverlay {

  private static final int BG = Color.parseColor("#050505");
  private static final int BAR = Color.parseColor("#0b0b0c");
  private static final int LINE = Color.parseColor("#29292d");
  private static final int FIELD = Color.parseColor("#18181b");
  private static final int ACCENT = Color.parseColor("#accafe");
  private static final int INK = Color.parseColor("#0c1018");
  private static final int MUTED = Color.parseColor("#8c8f99");

  private final MainActivity activity;
  private FrameLayout root;
  private FrameLayout pages;
  private WebView web;
  private final java.util.ArrayList<WebView> tabs = new java.util.ArrayList<>();
  private final java.util.Map<WebView,String> privateNames = new java.util.HashMap<>();
  private TextView tabButton;
  private TextView goButton;
  private static final String PREFIX = "arxon-private-";
  private static final int LIMIT = 8;
  private EditText urlField;
  private ProgressBar progress;
  private OnBackPressedCallback backCallback;
  private boolean open;
  private boolean suspended;

  void dispose() {
    if (backCallback != null) backCallback.remove();
    open = false;
    for (WebView tab : new java.util.ArrayList<>(tabs)) destroyTab(tab);
  }

  void walletPrompt(boolean active) {
    if (root == null || !open || suspended == active) return;
    suspended = active;
    root.setVisibility(active ? View.GONE : View.VISIBLE);
    if (backCallback != null) backCallback.setEnabled(!active);
  }

  InAppBrowserOverlay(MainActivity activity) {
    this.activity = activity;
  }

  void open(String url) {
    if (url == null || url.trim().isEmpty()) {
      return;
    }
    String href = url.trim();
    if (!allowedBrowseUrl(href)) {
      return;
    }
    if (root == null) {
      build();
    } else if (!open) {
      cleanAbandonedProfiles();
    }
    if (web == null || privateNames.containsKey(web)) {
      if (newTab(false) == null) return;
    }
    urlField.setText(href);
    urlField.setSelection(0);
    web.loadUrl(href);
    root.setVisibility(View.VISIBLE);
    root.bringToFront();
    open = true;
    if (backCallback != null) {
      backCallback.setEnabled(true);
    }
  }

  boolean isOpen() {
    return open && !suspended;
  }

  void close() {
    boolean wasOpen = open;
    suspended = false;
    open = false;
    if (backCallback != null) {
      backCallback.setEnabled(false);
    }
    for (WebView tab : new java.util.ArrayList<>(tabs)) destroyTab(tab);
    web = null;
    if (urlField != null) urlField.setText("");
    if (root != null) {
      root.setVisibility(View.GONE);
    }
    if (pages != null) pages.removeAllViews();
    if (wasOpen) {
      notifyJs("window.__arxonBrowseClosed&&window.__arxonBrowseClosed()");
    }
  }

  void goBack() {
    if (web != null && web.canGoBack()) {
      web.goBack();
      return;
    }
    closeCurrent();
  }

  void goForward() {
    if (web != null && web.canGoForward()) {
      web.goForward();
    }
  }

  void reload() {
    if (web != null) {
      web.reload();
    }
  }

  private void build() {
    FrameLayout content = activity.findViewById(android.R.id.content);
    root = new FrameLayout(activity);
    root.setClickable(true);
    root.setBackgroundColor(BG);
    root.setVisibility(View.GONE);

    LinearLayout column = new LinearLayout(activity);
    column.setOrientation(LinearLayout.VERTICAL);
    column.setLayoutParams(new FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

    int pad = dp(10);
    LinearLayout bar = new LinearLayout(activity);
    bar.setOrientation(LinearLayout.HORIZONTAL);
    bar.setGravity(Gravity.CENTER_VERTICAL);
    bar.setPadding(pad, statusPad() + dp(6), pad, dp(6));
    bar.setBackgroundColor(BAR);
    bar.setLayoutParams(new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));




    urlField = new EditText(activity);
    urlField.setTextColor(Color.WHITE);
    urlField.setHintTextColor(MUTED);
    urlField.setHint("Search or enter a site");
    urlField.setSingleLine(true);
    urlField.setImeOptions(EditorInfo.IME_ACTION_GO);
    urlField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
    urlField.setSelectAllOnFocus(true);
    if (Build.VERSION.SDK_INT >= 26) urlField.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    urlField.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
    urlField.setPadding(dp(10), dp(8), dp(10), dp(8));
    urlField.setBackground(roundRect(FIELD, dp(10)));
    LinearLayout.LayoutParams urlLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
    urlLp.setMargins(dp(6), 0, dp(6), 0);
    urlField.setLayoutParams(urlLp);
    urlField.setOnEditorActionListener((v, actionId, event) -> {
      if (event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER && (event.getRepeatCount() > 0 || event.getAction() != KeyEvent.ACTION_DOWN)) return true;
      if (actionId == EditorInfo.IME_ACTION_SEARCH || actionId == EditorInfo.IME_ACTION_SEND || actionId == EditorInfo.IME_ACTION_GO
          || actionId == EditorInfo.IME_ACTION_DONE
          || (event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER)) {
        loadTyped();
        return true;
      }
      return false;
    });
    urlField.setOnFocusChangeListener((field, focused) -> {
      if (!focused && web != null) {
        urlField.setText(web.getUrl() == null ? "" : web.getUrl());
        urlField.setSelection(0);
      }
    });
    bar.addView(urlField);
    goButton = roundBtn("Go", this::loadTyped);
    goButton.setTextSize(15);
    bar.addView(goButton);
    bar.addView(roundBtn("↻", this::reload));

    progress = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
    progress.setMax(100);
    progress.setProgress(0);
    LinearLayout.LayoutParams progressLp = new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, dp(3));
    progress.setLayoutParams(progressLp);

    pages = new FrameLayout(activity);
    pages.setLayoutParams(new LinearLayout.LayoutParams(-1, 0, 1f));
    cleanAbandonedProfiles();

    LinearLayout dock = new LinearLayout(activity);
    dock.setOrientation(LinearLayout.HORIZONTAL);
    dock.setGravity(Gravity.CENTER_VERTICAL);
    dock.setBackgroundColor(BAR);
    dock.setPadding(dp(12), dp(10), dp(12), dp(10) + navPad());
    dock.setLayoutParams(new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

    TextView done = new TextView(activity);
    done.setText("Done");
    done.setContentDescription("Close all tabs and return to wallet");
    done.setTextColor(INK);
    done.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
    done.setGravity(Gravity.CENTER);
    done.setTypeface(done.getTypeface(), android.graphics.Typeface.BOLD);
    LinearLayout.LayoutParams doneLp = new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
    done.setLayoutParams(doneLp);
    done.setBackground(roundRect(ACCENT, dp(12)));
    done.setOnClickListener((v) -> close());
    dock.addView(roundBtn("‹", this::goBack));
    dock.addView(roundBtn("›", this::goForward));
    dock.addView(roundBtn("+", () -> newTab(false)));
    tabButton = roundBtn("1", this::tabMenu);
    tabButton.setTextSize(15);
    dock.addView(tabButton);
    dock.addView(roundBtn("⋯", this::settingsMenu));
    doneLp.width = 0;
    doneLp.weight = 1;
    doneLp.leftMargin = dp(6);
    done.setTextSize(14);
    dock.addView(done);

    column.addView(bar);
    column.addView(progress);
    column.addView(pages);
    column.addView(dock);
    root.addView(column);
    content.addView(root, new FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

    backCallback = new OnBackPressedCallback(false) {
      @Override
      public void handleOnBackPressed() {
        goBack();
      }
    };
    activity.getOnBackPressedDispatcher().addCallback(activity, backCallback);
  }

  private android.content.SharedPreferences prefs() {
    return activity.getSharedPreferences("explore-browser", 0);
  }

  private void message(String text) {
    Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
  }

  private boolean profilesAvailable() {
    return WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);
  }

  private void cleanAbandonedProfiles() {
    if (!profilesAvailable()) return;
    try {
      ProfileStore store = ProfileStore.getInstance();
      for (String name : store.getAllProfileNames()) {
        if (name.startsWith(PREFIX) && !privateNames.containsValue(name)) {
          try { store.deleteProfile(name); } catch (RuntimeException inUse) { /* retry next launch */ }
        }
      }
    } catch (RuntimeException unavailable) { /* never clear the default profile */ }
  }

  private WebView newTab(boolean incognito) {
    if (tabs.size() >= LIMIT) {
      message("Close a tab first. Up to eight tabs can be open.");
      return null;
    }
    if (incognito && !profilesAvailable()) {
      message("Incognito needs a newer Android System WebView. No tab was opened.");
      return null;
    }
    final WebView tab = new WebView(activity);
    if (incognito) {
      String name = PREFIX + java.util.UUID.randomUUID();
      try {
        WebViewCompat.setProfile(tab, name);
        privateNames.put(tab, name);
      } catch (RuntimeException unavailable) {
        tab.destroy();
        message("Could not isolate this tab. Incognito was cancelled.");
        return null;
      }
    }
    tab.setBackgroundColor(BG);
    tab.setHorizontalScrollBarEnabled(false);
    tab.setFocusableInTouchMode(true);
    WebSettings settings = tab.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setTextZoom(prefs().getInt("zoom", 100));
    if (incognito) {
      settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
      if (Build.VERSION.SDK_INT >= 26) tab.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    }
    settings.setLoadWithOverviewMode(true);
    settings.setUseWideViewPort(true);
    settings.setSupportZoom(true);
    settings.setBuiltInZoomControls(true);
    settings.setDisplayZoomControls(false);
    settings.setSupportMultipleWindows(true);
    settings.setJavaScriptCanOpenWindowsAutomatically(false);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    String ua = settings.getUserAgentString();
    if (ua != null && !ua.contains("ArxonWallet")) {
      settings.setUserAgentString(ua + " ArxonWallet/1.0 ArxonPair/1");
    }
    CookieManager cookies = CookieManager.getInstance();

    cookies.setAcceptThirdPartyCookies(tab, !incognito && prefs().getBoolean("thirdParty", false));

    tab.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(@NonNull WebView view, @NonNull WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (uri == null) {
          return false;
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        if ("wc".equals(scheme)) {
          String source = view.getUrl();
          Uri page = source == null ? Uri.EMPTY : Uri.parse(source);
          String link = uri.toString();
          if (view == web && !incognito && open && !suspended && request.isForMainFrame() && request.hasGesture()
              && "https".equals(page.getScheme()) && "app.arxonchain.org".equals(page.getEncodedAuthority())
              && link.length() <= 2048 && link.matches("wc:[a-fA-F0-9]{64}@2\\?[^\\s]+")) {
            notifyJs("window.dispatchEvent(new CustomEvent('arxon:pair',{detail:"
                + org.json.JSONObject.quote(link) + "}))");
          }
          return true;
        }
        if ("http".equals(scheme) || "https".equals(scheme)) {
          return !allowedBrowseUrl(uri.toString());
        }
        return true;
      }

      @Override
      public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
        if (view != web) return;
        if (!urlField.hasFocus()) { urlField.setText(url == null ? "" : url); urlField.setSelection(0); }
        progress.setProgress(8);
        if (!incognito) notifyJs("window.__arxonBrowseUrl&&window.__arxonBrowseUrl(" + jsString(url) + ")");
      }

      @Override
      public void onPageFinished(WebView view, String url) {
        if (view != web) return;
        if (!urlField.hasFocus()) urlField.setText(url == null ? "" : url);
        progress.setProgress(100);
      }
    });
    tab.setWebChromeClient(new WebChromeClient() {
      @Override
      public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
        if (!isUserGesture || view != web || !open || suspended ||
            !(resultMsg.obj instanceof WebView.WebViewTransport)) return false;
        WebView child = newTab(incognito);
        if (child == null) return false;
        ((WebView.WebViewTransport) resultMsg.obj).setWebView(child);
        resultMsg.sendToTarget();
        return true;
      }

      @Override public void onCloseWindow(WebView window) {
        if (window == web) closeCurrent();
        else if (tabs.contains(window)) destroyTab(window);
      }

      @Override
      public void onProgressChanged(WebView view, int newProgress) {
        if (view == web) progress.setProgress(newProgress);
      }
    });

    tabs.add(tab);
    pages.addView(tab, new FrameLayout.LayoutParams(-1, -1));
    selectTab(tab);
    return tab;
  }

  private void selectTab(WebView tab) {
    if (!tabs.contains(tab)) return;
    web = tab;
    for (WebView item : tabs) {
      item.setVisibility(item == tab ? View.VISIBLE : View.GONE);
      if (item != tab) item.onPause();
    }
    tab.onResume();
    if (Build.VERSION.SDK_INT >= 26 && android.animation.ValueAnimator.areAnimatorsEnabled()) {
      tab.animate().cancel();
      tab.setAlpha(0.86f);
      tab.animate().alpha(1f).setDuration(150).start();
    }
    urlField.clearFocus();
    tab.requestFocus();
    urlField.setText(tab.getUrl() == null ? "" : tab.getUrl());
    urlField.setSelection(0);
    boolean isolated = privateNames.containsKey(tab);
    urlField.setHint(isolated ? "Incognito search or URL" : "Search or enter a site");
    tabButton.setText((isolated ? "P " : "") + tabs.size());
    tabButton.setContentDescription((isolated ? "Incognito · " : "") + tabs.size() + " tabs");
    tabButton.setBackground(roundRect(isolated ? Color.parseColor("#493477") : FIELD, dp(18)));
    progress.setProgress(tab.getProgress());
    if (isolated) urlField.setImeOptions(EditorInfo.IME_ACTION_GO | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
    else urlField.setImeOptions(EditorInfo.IME_ACTION_GO);
  }

  private void destroyTab(WebView tab) {
    String profile = privateNames.remove(tab);
    tabs.remove(tab);
    if (tab == web) web = null;
    pages.removeView(tab);
    tab.stopLoading();
    tab.destroy();
    if (profile != null && profilesAvailable()) {
      try {
        ProfileStore.getInstance().deleteProfile(profile);
      } catch (RuntimeException inUse) {
        message("Private cleanup delayed. Arxon will retry when the browser reopens.");
        pages.postDelayed(this::cleanAbandonedProfiles, 1200);
      }
    }
    if (web != null) tabButton.setText((privateNames.containsKey(web) ? "P " : "") + tabs.size());
  }

  private void closeCurrent() {
    if (tabs.size() <= 1) { close(); return; }
    int index = tabs.indexOf(web);
    if (index < 0) return;
    destroyTab(web);
    selectTab(tabs.get(Math.min(index, tabs.size() - 1)));
  }

  private void tabMenu() {
    java.util.ArrayList<WebView> snapshot = new java.util.ArrayList<>(tabs);
    java.util.ArrayList<String> labels = new java.util.ArrayList<>();
    for (WebView tab : snapshot) {
      String url = tab.getUrl();
      String host = url == null ? null : Uri.parse(url).getHost();
      labels.add((tab == web ? "✓  " : "") + (privateNames.containsKey(tab) ? "Incognito · " : "") +
          (host == null ? "New tab" : host));
    }
    labels.add("+  New tab");
    labels.add("+  New incognito tab");
    labels.add("Close current tab");
    labels.add("Close all and return to wallet");
    new AlertDialog.Builder(activity, android.R.style.Theme_Material_Dialog_Alert)
        .setTitle("Tabs · " + snapshot.size())
        .setItems(labels.toArray(new String[0]), (dialog, index) -> {
          if (index < snapshot.size()) selectTab(snapshot.get(index));
          else if (index == snapshot.size()) newTab(false);
          else if (index == snapshot.size()+1) {
            if (newTab(true) != null) message("Isolated tab. Close it to remove site data. Sites and networks can still see visits.");
          } else if (index == snapshot.size()+2) closeCurrent();
          else close();
        }).show();
  }

  private void settingsMenu() {
    int zoom = prefs().getInt("zoom", 100);
    boolean third = prefs().getBoolean("thirdParty", false);
    String[] items = {"Text size · " + zoom + "%", "Third-party cookies · " + (third ? "On" : "Off"),
        "Clear Explore history", "New incognito tab", "Close current tab"};
    new AlertDialog.Builder(activity, android.R.style.Theme_Material_Dialog_Alert)
        .setTitle("Browser settings")
        .setItems(items, (dialog, index) -> {
          if (index == 0) {
            int next = zoom == 100 ? 115 : zoom == 115 ? 130 : 100;
            prefs().edit().putInt("zoom",next).apply();
            for (WebView tab : tabs) tab.getSettings().setTextZoom(next);
            message("Text size " + next + "%");
          } else if (index == 1) {
            prefs().edit().putBoolean("thirdParty",!third).apply();
            for (WebView tab : tabs) if (!privateNames.containsKey(tab))
              CookieManager.getInstance().setAcceptThirdPartyCookies(tab, !third);
            message(third ? "Third-party cookies off" : "Third-party cookies on for regular tabs");
          } else if (index == 2) {
            new AlertDialog.Builder(activity, android.R.style.Theme_Material_Dialog_Alert)
                .setMessage("Remove recent sites and back history? Open pages and wallet data will stay.")
                .setNegativeButton("Cancel",null).setPositiveButton("Clear", (d,w) -> {
                  for (WebView tab : tabs) tab.clearHistory();
                  notifyJs("localStorage.removeItem('arxon.browse.history')");
                }).show();
          } else if (index == 3) {
            if (newTab(true) != null) message("Incognito · Site data is isolated until this tab closes.");
          } else closeCurrent();
        }).show();
  }

  private void loadTyped() {
    String next = urlField.getText() == null ? "" : urlField.getText().toString().trim();
    if (next.isEmpty()) {
      return;
    }
    if (!next.startsWith("http://") && !next.startsWith("https://")) {
      if (next.contains(".") && !next.contains(" ")) {
        next = "https://" + next;
      } else {
        next = "https://duckduckgo.com/?q=" + Uri.encode(next);
      }
    }
    if (!allowedBrowseUrl(next)) {
      urlField.setError("Explore cannot open this address. Use Mining for Arxon sign-in.");
      return;
    }
    if (web == null) return;
    urlField.clearFocus();
    web.requestFocus();
    android.view.inputmethod.InputMethodManager keyboard = (android.view.inputmethod.InputMethodManager)
        activity.getSystemService(android.content.Context.INPUT_METHOD_SERVICE);
    if (keyboard != null) keyboard.hideSoftInputFromWindow(urlField.getWindowToken(), 0);
    web.loadUrl(next);
  }

  private boolean allowedBrowseUrl(String raw) {
    if (raw == null) {
      return false;
    }
    String href = raw.trim();
    String lower = href.toLowerCase();
    if (href.isEmpty()
        || lower.startsWith("javascript:")
        || lower.startsWith("file:")
        || lower.startsWith("data:")
        || lower.startsWith("blob:")
        || lower.startsWith("content:")
        || lower.startsWith("intent:")) {
      return false;
    }
    Uri uri = Uri.parse(href);
    String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
    if (!"https".equals(scheme) && !"http".equals(scheme)) {
      return false;
    }
    if (uri.getUserInfo() != null || href.contains("\\")) return false;
    return !walletOrigin(uri.getHost());
  }

  private boolean walletOrigin(String host) {
    if (host == null) {
      return true;
    }
    String name = host.toLowerCase(java.util.Locale.ROOT).replaceFirst("[.]+$", "");
    return name.endsWith(".localhost") || "127.0.0.1".equals(name)
        || "localhost".equals(name)
        || "0.0.0.0".equals(name)
        || "arxon-mobile.pages.dev".equals(name);
  }

  private TextView roundBtn(String mark, Runnable action) {
    TextView btn = new TextView(activity);
    btn.setText(mark);
    btn.setTextColor(ACCENT);
    btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
    btn.setGravity(Gravity.CENTER);
    int size = dp(40);
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(size, size);
    lp.setMargins(dp(2), 0, dp(2), 0);
    btn.setLayoutParams(lp);
    btn.setBackground(roundRect(FIELD, size / 2f));
    btn.setContentDescription("‹".equals(mark) ? "Back" : "›".equals(mark) ? "Forward" :
        "+".equals(mark) ? "New tab" : "⋯".equals(mark) ? "Browser settings" : "↻".equals(mark) ? "Reload" : mark);
    if (Build.VERSION.SDK_INT >= 26 && android.animation.ValueAnimator.areAnimatorsEnabled()) {
      android.animation.StateListAnimator press = new android.animation.StateListAnimator();
      for (int state : new int[] {android.R.attr.state_pressed, -android.R.attr.state_pressed}) {
        float scale = state > 0 ? 0.93f : 1f;
        android.animation.AnimatorSet anim = new android.animation.AnimatorSet();
        anim.playTogether(android.animation.ObjectAnimator.ofFloat(btn, "scaleX", scale),
            android.animation.ObjectAnimator.ofFloat(btn, "scaleY", scale));
        anim.setDuration(state > 0 ? 65 : 165);
        press.addState(new int[]{state}, anim);
      }
      btn.setStateListAnimator(press);
    }
    btn.setOnClickListener(v -> {
      v.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY);
      action.run();
    });
    return btn;
  }

  private GradientDrawable roundRect(int color, float radius) {
    GradientDrawable bg = new GradientDrawable();
    bg.setColor(color);
    bg.setCornerRadius(radius);
    return bg;
  }

  private int statusPad() {
    int resId = activity.getResources().getIdentifier("status_bar_height", "dimen", "android");
    return resId > 0 ? activity.getResources().getDimensionPixelSize(resId) : dp(24);
  }

  private int navPad() {
    try {
      if (Build.VERSION.SDK_INT >= 30) {
        WindowInsets insets = activity.getWindow().getDecorView().getRootWindowInsets();
        if (insets != null) {
          return insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
        }
      }
    } catch (Exception ignored) {
      /* default */
    }
    int resId = activity.getResources().getIdentifier("navigation_bar_height", "dimen", "android");
    return resId > 0 ? activity.getResources().getDimensionPixelSize(resId) : dp(16);
  }

  private int dp(int value) {
    return Math.round(value * activity.getResources().getDisplayMetrics().density);
  }

  private void notifyJs(String js) {
    try {
      Bridge bridge = activity.getBridge();
      WebView cap = bridge != null ? bridge.getWebView() : null;
      if (cap == null) {
        return;
      }
      cap.post(() -> cap.evaluateJavascript(js, null));
    } catch (Exception ignored) {
      /* wallet page may be reloading */
    }
  }

  private static String jsString(String raw) {
    if (raw == null) {
      return "''";
    }
    return "'" + raw.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ").replace("\r", "") + "'";
  }
}
