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
import android.widget.Toast;

import com.getcapacitor.Bridge;

/**
 * In-app WebView — same pattern MetaMask and Phantom use (not Chrome Custom Tabs).
 * Home, address, new tab, tab count and overflow menu above the page.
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
  private LinearLayout homePanel;
  private static final String PREFIX = "arxon-private-";
  private static final int LIMIT = 8;
  private EditText urlField;
  private ProgressBar progress;
  private OnBackPressedCallback backCallback;
  private boolean open;
  private boolean suspended;

  void dispose() {
    revokePortal();
    hideSheet();
    if (backCallback != null) backCallback.remove();
    open = false;
    for (WebView tab : new java.util.ArrayList<>(tabs)) destroyTab(tab);
  }

  void walletPrompt(boolean active) {
    if (root == null || !open || suspended == active) return;
    if (active) { revokePortal(); hideSheet(); }
    suspended = active;
    root.setVisibility(active ? View.GONE : View.VISIBLE);
    if (!active && portalVisible(web))
      web.evaluateJavascript("window.dispatchEvent(new Event('arxon-resume'))", null);
    if (backCallback != null) backCallback.setEnabled(!active);
  }

  InAppBrowserOverlay(MainActivity activity) {
    this.activity = activity;
  }

  private boolean minimized;
  private boolean hostStopped;

  // Only the selected browser document is attached. Leave wallet timers alone.
  void setHostStopped(boolean stopped) {
    if (hostStopped == stopped) return;
    hostStopped = stopped;
    if(stopped) { previews.clear(); if(tabPickerShowing)hideSheet(); }
    if (!open || web == null || pages == null || web.getParent() != pages) return;
    if (stopped) {
      web.onPause();
      web.setVisibility(View.GONE);
    } else {
      web.setVisibility(View.VISIBLE);
      web.onResume();
    }
  }

  private void minimizeTabs() {
    if (!open || suspended || web == null) return;
    hideSheet();
    // Suspend this document without carrying a pending review into the wallet.
    if (portalId != null) portalFinish(portalId, "cancel");
    previewCurrent();
    minimized = true;
    open = false;
    web.onPause();
    detachSurface(web);
    urlField.clearFocus();
    root.setVisibility(View.GONE);
    backCallback.setEnabled(false);
    notifyJs("window.__arxonBrowseMinimized&&window.__arxonBrowseMinimized()");
  }

  void resumeTabs() {
    if (!minimized || web == null || suspended) return;
    minimized = false;
    open = true;
    root.setVisibility(View.VISIBLE);
    root.bringToFront();
    backCallback.setEnabled(true);
    if (homePanel.getVisibility() != View.VISIBLE) selectTab(web);
  }

  void open(String url) {
    if (url == null || url.trim().isEmpty()) {
      return;
    }
    String href = url.trim();
    if (!allowedBrowseUrl(href)) {
      return;
    }
    if (minimized) {
      // Reopening a recent site should resume its live regular tab.
      String target = href.equals(PORTAL) ? PORTAL + "/" : href;
      if (web != null && !privateNames.containsKey(web) && target.equals(web.getUrl())
          && homePanel.getVisibility() != View.VISIBLE) {
        resumeTabs();
        return;
      }
      for (WebView candidate : tabs) {
        if (!privateNames.containsKey(candidate) && target.equals(candidate.getUrl())) {
          resumeTabs();
          if (web != candidate || homePanel.getVisibility() == View.VISIBLE) selectTab(candidate);
          return;
        }
      }
      resumeTabs();
      if (newTab(false) == null) { tabMenu(); return; }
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
    homePanel.setVisibility(View.GONE);
    web.loadUrl(href);
    root.setVisibility(View.VISIBLE);
    root.bringToFront();
    open = true;
    if (backCallback != null) {
      backCallback.setEnabled(true);
    }
  }

  void onBrowserTouch() {
    if (isOpen()) notifyJs("window.dispatchEvent(new Event('arxon:browser-input'))");
  }

  boolean isOpen() {
    return open && !suspended;
  }

  void close() {
    revokePortal();
    hideSheet();
    boolean wasOpen = open || minimized;
    minimized = false;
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
    if (homePanel != null) homePanel.setVisibility(View.GONE);
    if (wasOpen) {
      notifyJs("window.__arxonBrowseClosed&&window.__arxonBrowseClosed()");
    }
  }

  void goBack() {
    if (homePanel != null && homePanel.getVisibility() == View.VISIBLE && web != null && web.getUrl() != null) {
      selectTab(web);
      return;
    }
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

    int pad = dp(8);
    LinearLayout bar = new LinearLayout(activity);
    bar.setOrientation(LinearLayout.HORIZONTAL);
    bar.setGravity(Gravity.CENTER_VERTICAL);
    bar.setPadding(pad, statusPad() + dp(6), pad, dp(6));
    bar.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xff07090d,0xff101c32}));
    bar.setLayoutParams(new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));




    TextView home = roundBtn("Minimize", this::minimizeTabs);
    home.setContentDescription("Minimize browser and return to wallet");
    bar.addView(home);
    urlField = new EditText(activity);
    urlField.setTextColor(Color.WHITE);
    urlField.setHintTextColor(MUTED);
    urlField.setHint("Search or URL");
    urlField.setSingleLine(true);
    urlField.setImeOptions(EditorInfo.IME_ACTION_GO);
    urlField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
    urlField.setSelectAllOnFocus(true);
    if (Build.VERSION.SDK_INT >= 26) urlField.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    urlField.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
    urlField.setPadding(dp(10), dp(8), dp(10), dp(8));
    urlField.setBackground(midnight(false));
    urlField.setMinHeight(dp(40));
    LinearLayout.LayoutParams urlLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
    urlLp.setMargins(dp(3), 0, dp(3), 0);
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
    TextView cancel = roundBtn("Dismiss", () -> {
      urlField.clearFocus();
      android.view.inputmethod.InputMethodManager ime = (android.view.inputmethod.InputMethodManager)
          activity.getSystemService(android.content.Context.INPUT_METHOD_SERVICE);
      if (ime != null) ime.hideSoftInputFromWindow(urlField.getWindowToken(),0);
    });
    cancel.setContentDescription("Cancel editing");
    cancel.setVisibility(View.GONE);
    urlField.setOnFocusChangeListener((field, focused) -> {
      for (int i = 0; i < bar.getChildCount(); i++) {
        View child = bar.getChildAt(i);
        if (child == cancel) child.setVisibility(focused ? View.VISIBLE : View.GONE);
        else if (child != urlField && child != home) child.setVisibility(focused ? View.GONE : View.VISIBLE);
      }
      if (!focused && web != null && homePanel != null && homePanel.getVisibility() != View.VISIBLE) {
        urlField.setText(web.getUrl() == null ? "" : web.getUrl());
        urlField.setSelection(0);
      }
    });
    bar.addView(urlField);
    bar.addView(cancel);
    bar.addView(roundBtn("+", () -> startTab(false)));
    tabButton = roundBtn("1", this::tabMenu);
    tabButton.setTextSize(TypedValue.COMPLEX_UNIT_DIP,12);
    bar.addView(tabButton);
    bar.addView(roundBtn("⋯", this::settingsMenu));

    progress = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
    progress.setProgressTintList(android.content.res.ColorStateList.valueOf(ACCENT));
    progress.setMax(100);
    progress.setProgress(0);
    LinearLayout.LayoutParams progressLp = new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, dp(2));
    progress.setLayoutParams(progressLp);

    pages = new FrameLayout(activity);
    pages.setLayoutParams(new LinearLayout.LayoutParams(-1, 0, 1f));
    cleanAbandonedProfiles();

    homePanel = new LinearLayout(activity);
    homePanel.setOrientation(LinearLayout.VERTICAL);
    homePanel.setBackgroundColor(BG);
    homePanel.setPadding(dp(20), dp(28), dp(20), dp(12));
    homePanel.setVisibility(View.GONE);
    pages.addView(homePanel, new FrameLayout.LayoutParams(-1, -1));
    homeItem("Search or enter a site", () -> {
      urlField.requestFocus();
      android.view.inputmethod.InputMethodManager ime = (android.view.inputmethod.InputMethodManager)
          activity.getSystemService(android.content.Context.INPUT_METHOD_SERVICE);
      if (ime != null) ime.showSoftInput(urlField, 0);
    });
    homeItem("Arxon Explorer", () -> visit("https://scan.arxonchain.org/"));
    homeItem("Testnet Faucet", () -> visit("https://faucet.arxonchain.org/"));
    homeItem("View open tabs", this::tabMenu);
    homeItem("Close browser and return to Arxon", this::close);
    column.setPadding(0, 0, 0, navPad());

    column.addView(bar);
    column.addView(progress);
    column.addView(pages);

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
    if (!incognito) installPortal(tab);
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
        previews.remove(view);
        if (view == grantedPage) revokePortal();
        if (view != web || homePanel.getVisibility() == View.VISIBLE) return;
        hideSheet();
        if (!urlField.hasFocus()) { urlField.setText(url == null ? "" : url); urlField.setSelection(0); }
        progress.setProgress(8);
        if (!open) return;
        if (!incognito) notifyJs("window.__arxonBrowseUrl&&window.__arxonBrowseUrl(" + jsString(url) + ")");
      }

      @Override
      public void onPageFinished(WebView view, String url) {
        if (tabs.contains(view) && pasteSite(url) != null && url.equals(view.getUrl())) {
          view.evaluateJavascript("(function(){ if(window.__arxonPasteReady)return; window.__arxonPasteReady=true; function ensure(){ const form=document.querySelector('form#search'); if(!form||form.querySelector('[data-arxon-paste]'))return; const btn=document.createElement('button'); btn.type='button';btn.textContent='Paste';btn.dataset.arxonPaste='1'; btn.style.cssText='flex:none;color:#accafe;background:#15171d;border-radius:10px;padding:8px'; form.insertBefore(btn,form.querySelector('button[type=submit],button.primary')); } ensure(); new MutationObserver(ensure).observe(document.body,{childList:true,subtree:true}); document.addEventListener('click',function(e){ if(!e.isTrusted||!e.target.closest?.('#claim #paste, #search [data-arxon-paste]'))return; const input=document.querySelector('#claim #addr, #search input'); if(!input)return; e.preventDefault();e.stopImmediatePropagation(); const value=window.prompt('arxon.public.paste.v1',''); if(value&&input.isConnected){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();} },true); })();", null);
        }
        if (!incognito && url != null && url.equals(view.getUrl()) && tabs.contains(view)
            && "https".equals(Uri.parse(url).getScheme())
            && "app.arxonchain.org".equals(Uri.parse(url).getEncodedAuthority())) {
          view.evaluateJavascript("(() => {\n  if (window.__arxonPortalReady) return;\n  window.__arxonPortalReady=true;\n  const add=()=>{\n    const field=document.getElementById('pid'),go=document.getElementById('go');\n    if(field && go && go.disabled && !field.value && !field.dataset.arxonDefault) {\n      field.dataset.arxonDefault='1';\n      field.value='ad97f37c7b1d18d86464a0f3d65c5db2';\n      go.disabled=false;\n      go.addEventListener('click',e=>{\n        if(!e.isTrusted)return;\n        try{localStorage.setItem('arxon-dapp-wc-id',field.value.trim());}catch{}\n      },{capture:true,once:true});\n    }\n    const fieldUri=document.querySelector('#uri');\n    const uri=(fieldUri?.value || fieldUri?.textContent || '').trim();\n    const existing=document.getElementById('arxonPair');\n    if(existing && existing.getAttribute('href')!==uri)existing.remove();\n    if(!uri||!/^wc:[a-f0-9]{64}@2[?]/i.test(uri)||document.getElementById('arxonPair'))return;\n    const a=document.createElement('a');\n    a.id='arxonPair';a.textContent='Connect on this phone';a.href=uri;\n    a.style.cssText='display:block;margin:12px 0;padding:14px;border-radius:16px;text-align:center;color:#070b14;background:#accafe;font-weight:600';\n    fieldUri.before(a);\n  };\n  add();new MutationObserver(add).observe(document.body,{subtree:true,childList:true,characterData:true});\n})();", null);
        }
        if (view != web || homePanel.getVisibility() == View.VISIBLE) return;
        if (!urlField.hasFocus()) urlField.setText(url == null ? "" : url);
        progress.setProgress(100);
      }
    });
    tab.setWebChromeClient(new WebChromeClient() {
      @Override
      public boolean onJsPrompt(WebView view, String url, String prompt, String initial, android.webkit.JsPromptResult answer) {
        if (!"arxon.public.paste.v1".equals(prompt)) return false;
        String site = pasteSite(url);
        if (site == null || view != web || !open || suspended || !site.equals(pasteSite(view.getUrl()))
            || homePanel.getVisibility() == View.VISIBLE) {
          answer.cancel();
          return true;
        }
        consent("Paste from clipboard", site,
            "Only paste public information. Never paste a private key or recovery phrase.",
            "Paste", () -> {
              if (view != web || !open || suspended || !site.equals(pasteSite(view.getUrl()))) {
                answer.cancel();
                return;
              }
              String text = "";
              try {
                android.content.ClipboardManager clipboard = (android.content.ClipboardManager)
                    activity.getSystemService(android.content.Context.CLIPBOARD_SERVICE);
                android.content.ClipData data = clipboard == null ? null : clipboard.getPrimaryClip();
                CharSequence raw = data == null || data.getItemCount() == 0 ? null : data.getItemAt(0).getText();
                if (raw != null && raw.length() <= 128) text = raw.toString().trim();
              } catch (RuntimeException unavailable) { /* no clipboard permission */ }
              boolean address = text.matches("0x[a-fA-F0-9]{40}");
              boolean lookup = site.equals("scan.arxonchain.org") && text.matches("[0-9]{1,20}|0x[a-fA-F0-9]{64}");
              if (address || lookup) answer.confirm(text);
              else {
                answer.cancel();
                message( site.startsWith("scan.") ? "Copy an address, transaction hash or block number first." : "Copy a public 0x address first.");
              }
            }, answer::cancel);
        return true;
      }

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
    selectTab(tab);
    return tab;
  }

  // Keep the document and its permission identity, but detach hidden views
  // from the window so their drawing resources can be released.
  private void detachSurface(WebView tab) {
    tab.setVisibility(View.GONE);
    if (tab.getParent() == pages) pages.removeView(tab);
  }

  private void selectTab(WebView tab) {
    if (!tabs.contains(tab)) return;
    if (web != tab) previewCurrent();
    // Approval belongs to one live document. Switching tabs suspends it.
    if (portalId != null) portalFinish(portalId, "cancel");
    validationGeneration++;
    validatingReturn = false;
    boolean sameDocument = tab == grantedPage && grant != null;
    homePanel.setVisibility(View.GONE);
    web = tab;
    for (WebView item : tabs) {
      if (item != tab && item.getParent() == pages) {
        item.onPause();
        detachSurface(item);
      }
    }
    if (tab.getParent() == null) pages.addView(tab, new FrameLayout.LayoutParams(-1, -1));
    if (hostStopped) {
      tab.onPause();
      tab.setVisibility(View.GONE);
    } else {
      tab.setVisibility(View.VISIBLE);
      tab.onResume();
    }
    if (sameDocument) validateReturn(tab);
    else if (portalVisible(tab)) tab.evaluateJavascript("window.dispatchEvent(new Event('arxon-resume'))", null);
    // Avoid compositing a translucent full-screen WebView during tab switches.
    urlField.clearFocus();
    tab.requestFocus();
    urlField.setText(tab.getUrl() == null ? "" : tab.getUrl());
    urlField.setSelection(0);
    boolean isolated = privateNames.containsKey(tab);
    urlField.setHint(isolated ? "Incognito search or URL" : "Search or URL");
    tabButton.setText(String.valueOf(tabs.size()));
    tabButton.setContentDescription((isolated ? "Incognito · " : "") + tabs.size() + " tabs");
    tabButton.setTextColor(isolated ? 0xffd7baff : ACCENT);
    urlField.setBackground(midnight(isolated));
    progress.setProgress(tab.getProgress());
    if (isolated) urlField.setImeOptions(EditorInfo.IME_ACTION_GO | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
    else urlField.setImeOptions(EditorInfo.IME_ACTION_GO);
  }

  private void destroyTab(WebView tab) {
    if (tab == grantedPage) revokePortal();
    String profile = privateNames.remove(tab);
    previews.remove(tab);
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
    if (web != null) tabButton.setText(String.valueOf(tabs.size()));
  }

  private void closeCurrent() {
    if (tabs.size() <= 1) { close(); return; }
    int index = tabs.indexOf(web);
    if (index < 0) return;
    destroyTab(web);
    selectTab(tabs.get(Math.min(index, tabs.size() - 1)));
    if (web.getUrl() == null) showHome();
  }

  private android.app.Dialog sheet;

  private boolean tabPickerShowing;
  private void hideSheet() {
    tabPickerShowing=false;
    if (sheet != null) sheet.dismiss();
    sheet = null;
  }

  private GradientDrawable midnight(boolean active) {
    GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
        active ? new int[]{0xff0a101d,0xff142947,0xff264778} : new int[]{0xff101725,0xff0b1019});
    bg.setCornerRadius(dp(18));
    bg.setStroke(dp(1), active ? 0xff86b2fa : 0xff25334a);
    return bg;
  }

  private TextView label(String text, int size, int color) {
    TextView v = new TextView(activity);
    v.setText(text);
    v.setTextSize(size);
    v.setTextColor(color);
    v.setGravity(Gravity.CENTER_VERTICAL);
    v.setTypeface(android.graphics.Typeface.create("sans-serif-medium", 0));
    return v;
  }

  private LinearLayout line() {
    LinearLayout view = new LinearLayout(activity);
    view.setGravity(Gravity.CENTER_VERTICAL);
    return view;
  }

  private LinearLayout panel(String title) {
    hideSheet();
    sheet = new android.app.Dialog(activity);
    sheet.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE);
    sheet.setCanceledOnTouchOutside(true);
    android.view.Window window = sheet.getWindow();
    window.setGravity(Gravity.BOTTOM);
    window.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));
    window.setDimAmount(.57f);
    if (!allowScreenshots()) window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
    android.widget.ScrollView scroll = new android.widget.ScrollView(activity);
    scroll.setVerticalScrollBarEnabled(false);
    scroll.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
        new int[]{0xff192c4c,0xff0e1624,0xff090d15}));
    ((GradientDrawable)scroll.getBackground()).setCornerRadius(dp(26));
    LinearLayout body = new LinearLayout(activity);
    body.setOrientation(LinearLayout.VERTICAL);
    body.setPadding(dp(16),dp(10),dp(16),Math.max(dp(22),navPad()));
    scroll.addView(body);
    LinearLayout header = line();
    header.setPadding(dp(6),0,0,dp(6));
    header.addView(label(title,21,Color.WHITE),new LinearLayout.LayoutParams(0,-2,1));
    header.addView(roundBtn("Dismiss",this::hideSheet));
    body.addView(header);
    sheet.setContentView(scroll);
    sheet.setOnDismissListener(dialog -> { if (sheet == dialog) { sheet = null; tabPickerShowing=false; } });
    sheet.show();
    window.setLayout(Math.min(activity.getResources().getDisplayMetrics().widthPixels,dp(520)),-2);
    if (Build.VERSION.SDK_INT >= 26 && android.animation.ValueAnimator.areAnimatorsEnabled()) {
      scroll.setTranslationY(dp(28));
      scroll.animate().translationY(0).setDuration(190).start();
    }
    return body;
  }

  private LinearLayout row(LinearLayout body, String icon, String title, String detail,
                           boolean selected, Runnable action) {
    LinearLayout row = line();
    row.setBackground(midnight(selected));
    row.setPadding(dp(4),dp(4),dp(4),dp(4));
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1,-2);
    lp.topMargin = dp(8);
    body.addView(row,lp);
    TextView symbol = roundBtn(icon, null);
    symbol.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    row.addView(symbol);
    LinearLayout words = new LinearLayout(activity);
    words.setOrientation(LinearLayout.VERTICAL);
    words.setPadding(dp(3),dp(6),dp(8),dp(6));
    TextView name = label(title,15,Color.WHITE);
    name.setMaxLines(2);
    name.setEllipsize(android.text.TextUtils.TruncateAt.END);
    words.addView(name);
    if (detail != null) words.addView(label(detail,12,0xffb4c8e8));
    row.addView(words,new LinearLayout.LayoutParams(0,-2,1));
    row.setSelected(selected);
    row.setForeground(new android.graphics.drawable.RippleDrawable(
        android.content.res.ColorStateList.valueOf(0x337eb1ff),null,roundRect(Color.WHITE,dp(18))));
    row.setOnClickListener(v -> {
      v.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY);
      hideSheet();
      if (open && !suspended) action.run();
    });
    return row;
  }

  private void startTab(boolean isolated) {
    if (newTab(isolated) == null) return;
    showHome();
    if (isolated) message("Incognito · This tab uses isolated site data until you close it.");
  }

  // Never serialize page pixels. Each regular WebView owns at most one small preview.
  private final java.util.Map<WebView,android.graphics.Bitmap> previews = new java.util.IdentityHashMap<>();
  private void previewCurrent() {
    WebView page = web;
    if (page == null || !open || hostStopped || suspended || !allowScreenshots()
        || privateNames.containsKey(page) || page.getUrl() == null || !page.isShown()
        || homePanel.getVisibility() == View.VISIBLE || page.getWidth()<2 || page.getHeight()<2) return;
    try {
      int w = Math.min(360,page.getWidth());
      float scale = (float)w/page.getWidth();
      int h = Math.max(1,Math.min(290,Math.round(page.getHeight()*scale)));
      android.graphics.Bitmap image = android.graphics.Bitmap.createBitmap(w,h,android.graphics.Bitmap.Config.ARGB_8888);
      android.graphics.Canvas canvas = new android.graphics.Canvas(image);
      canvas.drawColor(0xff101725);
      canvas.scale(scale,scale);
      canvas.translate(-page.getScrollX(),-page.getScrollY());
      page.draw(canvas);
      previews.put(page,image);
    } catch (RuntimeException unsupported) { previews.remove(page); }
  }

  private void tabMenu() {
    previewCurrent();
    LinearLayout body = panel("All tabs");
    tabPickerShowing=true;
    LinearLayout actions=line();
    body.addView(actions,new LinearLayout.LayoutParams(-1,-2));
    for(int j=0;j<2;j++){
      final boolean incognito = j==1;
      TextView add=label(incognito?"+  Incognito":"+  New tab",14,ACCENT);
      add.setGravity(Gravity.CENTER);
      add.setBackground(midnight(false));
      add.setOnClickListener(v->{hideSheet();if(open&&!suspended)startTab(incognito);});
      LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(46),1);
      lp.setMargins(dp(4),0,dp(4),dp(3));
      actions.addView(add,lp);
    }
    LinearLayout pair=null;
    int i=0;
    for(WebView tab:new java.util.ArrayList<>(tabs)){
      if(i%2==0){
        pair=line();
        pair.setWeightSum(2f);
        body.addView(pair,new LinearLayout.LayoutParams(-1,-2));
      }
      boolean isolated=privateNames.containsKey(tab);
      String host=tab.getUrl()==null?null:Uri.parse(tab.getUrl()).getHost();
      String title=isolated?"Incognito":host==null?"New tab":host;
      LinearLayout tile=new LinearLayout(activity);
      tile.setOrientation(LinearLayout.VERTICAL);
      tile.setBackground(midnight(tab==web));
      tile.setPadding(dp(6),0,dp(6),dp(6));
      tile.setSelected(tab==web);
      tile.setContentDescription(title+(tab==web?", current tab":", open tab"));
      LinearLayout.LayoutParams box=new LinearLayout.LayoutParams(0,-2,1);
      box.setMargins(dp(4),dp(8),dp(4),0);
      pair.addView(tile,box);
      LinearLayout head=line();
      TextView name=label(title,12,tab==web?ACCENT:Color.WHITE);
      name.setSingleLine(true);
      name.setEllipsize(android.text.TextUtils.TruncateAt.END);
      name.setPadding(dp(5),0,0,0);
      head.addView(name,new LinearLayout.LayoutParams(0,-2,1));
      TextView remove=roundBtn("Dismiss",()->{
        hideSheet();
        if(tab==web)closeCurrent();
        else if(tabs.contains(tab))destroyTab(tab);
        if(open && web!=null)tabMenu();
      });
      remove.setContentDescription("Close "+title);
      head.addView(remove,new LinearLayout.LayoutParams(dp(40),dp(44)));
      tile.addView(head,new LinearLayout.LayoutParams(-1,-2));
      android.graphics.Bitmap image=isolated||!allowScreenshots()?null:previews.get(tab);
      View surface;
      if(image!=null){
        android.widget.ImageView shot=new android.widget.ImageView(activity);
        shot.setScaleType(android.widget.ImageView.ScaleType.CENTER_CROP);
        shot.setImageBitmap(image);
        surface=shot;
      }else{
        TextView fallback=label(isolated?"Private tab":host==null?"Start browsing":"Preview unavailable",12,0xffa9bbd2);
        fallback.setGravity(Gravity.CENTER);
        surface=fallback;
      }
      surface.setBackground(roundRect(0xff080f1b,dp(12)));
      surface.setClipToOutline(true);
      tile.addView(surface,new LinearLayout.LayoutParams(-1,dp(106)));
      tile.setOnClickListener(v->{
        hideSheet();
        if(!open || suspended || !tabs.contains(tab))return;
        selectTab(tab);
        if(tab.getUrl()==null)showHome();
      });
      if(Build.VERSION.SDK_INT>=26 && android.animation.ValueAnimator.areAnimatorsEnabled()){
        tile.setTranslationY(dp(10));
        tile.animate().translationY(0).setStartDelay(i*22L).setDuration(165).start();
      }
      i++;
    }
  }

  private void homeItem(String title, Runnable action) {
    TextView item = new TextView(activity);
    item.setText(title);
    item.setTextColor(ACCENT);
    item.setTextSize(16);
    item.setGravity(Gravity.CENTER_VERTICAL);
    item.setPadding(dp(18), 0, dp(12), 0);
    item.setBackground(midnight(homePanel.getChildCount() == 0));
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, dp(54));
    lp.bottomMargin = dp(10);
    item.setOnClickListener(v -> action.run());
    homePanel.addView(item, lp);
  }

  private void showHome() {
    if (web == null) return;
    homePanel.setFocusableInTouchMode(true);
    homePanel.setVisibility(View.VISIBLE);
    homePanel.requestFocus();
    android.view.inputmethod.InputMethodManager ime = (android.view.inputmethod.InputMethodManager)
        activity.getSystemService(android.content.Context.INPUT_METHOD_SERVICE);
    if (ime != null) ime.hideSoftInputFromWindow(urlField.getWindowToken(),0);
    web.onPause();
    detachSurface(web);
    homePanel.bringToFront();
    urlField.setText("");
    progress.setProgress(0);
  }

  private void visit(String url) {
    if (web == null || !allowedBrowseUrl(url)) return;
    selectTab(web);
    urlField.setText(url);
    web.loadUrl(url);
  }

  private void settingsMenu() {
    LinearLayout body = panel("Explore");
    boolean browsing = web != null && homePanel.getVisibility() != View.VISIBLE;
    LinearLayout actions = line();
    actions.setBackground(midnight(false));
    body.addView(actions);
    String[] names = {"Back","Forward","Reload","⌂"};
    Runnable[] commands = {this::goBack,this::goForward,this::reload,this::showHome};
    boolean[] enabled = {browsing && web.canGoBack(),browsing && web.canGoForward(),browsing,true};
    for (int i=0;i<names.length;i++) {
      Runnable command = commands[i];
      TextView button = roundBtn(names[i],() -> { hideSheet(); command.run(); });
      button.setEnabled(enabled[i]);
      button.setAlpha(enabled[i] ? 1f : .32f);
      actions.addView(button,new LinearLayout.LayoutParams(0,dp(54),1));
    }
    row(body,"Page","All tabs",tabs.size()+" open",false,this::tabMenu);
    row(body,"Private","New incognito tab",null,false,() -> startTab(true));
    row(body,"Settings","Browser settings","Text size, cookies and history",false,this::preferences);
    row(body,"Dismiss","Close current tab",null,false,this::closeCurrent);
    row(body,"Minimize","Return to wallet","Keep tabs open",false,this::minimizeTabs);
    row(body,"Exit","Close browser","Close all tabs and return to Arxon",false,this::close);
  }

  private boolean allowScreenshots() {
    return prefs().getBoolean("allowSheetScreenshots", true);
  }

  void screenshotSettings() {
    if (sheet != null || suspended || portalId != null || activity.isFinishing()) return;
    boolean allow = allowScreenshots();
    LinearLayout body = panel("Screenshots");
    TextView note = label("Allow screenshots of browser menus and wallet approval sheets. Screen recordings can also capture addresses, balances and messages.",14,0xffc5d1e2);
    note.setPadding(dp(6),dp(10),dp(6),dp(16));
    body.addView(note);
    TextView toggle = label(allow ? "Block screenshots" : "Allow screenshots",15,0xff08101c);
    toggle.setGravity(Gravity.CENTER);
    toggle.setBackground(roundRect(ACCENT,dp(16)));
    toggle.setFilterTouchesWhenObscured(true);
    toggle.setOnClickListener(v -> {
      if(allow)previews.clear();
      prefs().edit().putBoolean("allowSheetScreenshots",!allow).apply();
      hideSheet();
      message(allow ? "Screenshots blocked" : "Screenshots allowed");
    });
    body.addView(toggle,new LinearLayout.LayoutParams(-1,dp(50)));
  }

  private void preferences() {
    LinearLayout body = panel("Browser settings");
    int zoom = prefs().getInt("zoom",100);
    boolean third = prefs().getBoolean("thirdParty",false);
    row(body,"Settings","Screenshots",allowScreenshots() ? "Allowed" : "Blocked",allowScreenshots(),this::screenshotSettings);
    row(body,"Text","Text size",zoom+"%  ·  Tap to change",false,() -> {
      int next = zoom == 100 ? 115 : zoom == 115 ? 130 : 100;
      prefs().edit().putInt("zoom",next).apply();
      for (WebView tab : tabs) tab.getSettings().setTextZoom(next);
      preferences();
    });
    row(body,"Private","Third-party cookies",(third ? "On" : "Off")+"  ·  Regular tabs only",third,() -> {
      prefs().edit().putBoolean("thirdParty",!third).apply();
      for (WebView tab : tabs) if (!privateNames.containsKey(tab))
        CookieManager.getInstance().setAcceptThirdPartyCookies(tab,!third);
      preferences();
    });
    row(body,"Reload","Clear Explore history","Recent sites and back history",false,() -> {
      LinearLayout confirm = panel("Clear history?");
      row(confirm,"Dismiss","Clear history","Open pages and wallet data will stay.",false,() -> {
        for (WebView tab : tabs) tab.clearHistory();
        notifyJs("localStorage.removeItem('arxon.browse.history')");
        message("History cleared");
      });
      row(confirm,"Back","Cancel",null,false,this::preferences);
    });
    row(body,"Back","Back to menu",null,false,this::settingsMenu);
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
    visit(next);
  }

  private String pasteSite(String url) {
    if (url == null) return null;
    Uri uri = Uri.parse(url);
    String site = uri.getEncodedAuthority();
    if (!"https".equals(uri.getScheme())) return null;
    return "scan.arxonchain.org".equals(site) || "faucet.arxonchain.org".equals(site) ? site : null;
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

  private String vector(String name) {
    switch (name) {
      case "Minimize": return "M5 9 L12 16 L19 9";
      case "⌂": return "M3 10 L12 3 L21 10 V20 H15 V14 H9 V20 H3 Z";
      case "+": return "M5 12 H19 M12 5 V19";
      case "⋯": return "M4 12 h.3 M12 12 h.3 M20 12 h.3";
      case "Dismiss": return "M6 6 L18 18 M18 6 L6 18";
      case "Exit": return "M11 4 H4 V20 H11 M10 12 H21 M16 7 L21 12 L16 17";
      case "Back": return "M15 5 L8 12 L15 19";
      case "Forward": return "M9 5 L16 12 L9 19";
      case "Reload": return "M20 10 A8 8 0 1 0 19 16 M20 4 V10 H14";
      case "Private": return "M12 2 L20 5 V11 Q20 18 12 22 Q4 18 4 11 V5 Z M9 12 L11 14 L15 10";
      case "Settings": return "M3 7 H8 M13 7 H21 M3 17 H12 M17 17 H21 M8 7 a2.5 2.5 0 1 0 5 0 a2.5 2.5 0 1 0 -5 0 M12 17 a2.5 2.5 0 1 0 5 0 a2.5 2.5 0 1 0 -5 0";
      case "Text": return "M3 18 L7 8 L11 18 M5 15 H9 M12 18 L17 4 L22 18 M14 14 H20";
      case "Page": return "M4 4 H20 V20 H4 Z M4 9 H20";
      default: return "M7 2 H17 Q22 2 22 7 V17 Q22 22 17 22 H7 Q2 22 2 17 V7 Q2 2 7 2 Z";
    }
  }

  private TextView roundBtn(String mark, Runnable action) {
    android.graphics.Path path = androidx.core.graphics.PathParser.createPathFromPathData(vector(mark));
    android.graphics.Paint paint = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
    paint.setStyle(android.graphics.Paint.Style.STROKE);
    paint.setStrokeCap(android.graphics.Paint.Cap.ROUND);
    paint.setStrokeJoin(android.graphics.Paint.Join.ROUND);
    paint.setStrokeWidth("⋯".equals(mark) ? 3.6f : 1.85f);
    TextView btn = new TextView(activity) {
      @Override protected void onDraw(android.graphics.Canvas canvas) {
        int side = dp(24);
        canvas.save();
        canvas.translate((getWidth()-side)/2f,(getHeight()-side)/2f);
        canvas.scale(side/24f,side/24f);
        paint.setColor(getCurrentTextColor());
        canvas.drawPath(path,paint);
        canvas.restore();
        super.onDraw(canvas);
      }
    };
    btn.setTextColor(ACCENT);
    btn.setGravity(Gravity.CENTER);
    btn.setIncludeFontPadding(false);
    btn.setLayoutParams(new LinearLayout.LayoutParams(dp(44),dp(48)));
    btn.setContentDescription("+".equals(mark) ? "New tab" : "⋯".equals(mark) ? "Browser menu" :
        "⌂".equals(mark) ? "Home" : mark);
    if (action == null) return btn;
    btn.setBackground(new android.graphics.drawable.RippleDrawable(
        android.content.res.ColorStateList.valueOf(0x337eb1ff),null,roundRect(Color.WHITE,dp(18))));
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

  private static final String PORTAL = "https://app.arxonchain.org";

  // A close, outside tap, Back or tab change must resolve the request exactly once.
  private void consent(String title, String site, String detail, String action,
                       Runnable accept, Runnable reject) {
    if (sheet != null || !open || suspended) { reject.run(); return; }
    LinearLayout body = panel(title);
    android.app.Dialog dialog = sheet;
    boolean[] resolved = {false};
    dialog.setOnDismissListener(d -> {
      if (sheet == dialog) { sheet = null; tabPickerShowing=false; }
      if (!resolved[0]) { resolved[0] = true; reject.run(); }
    });
    TextView origin = label(site,15,0xffc7ddff);
    origin.setBackground(roundRect(0xff1a2331,dp(14)));
    origin.setPadding(dp(14),dp(12),dp(14),dp(12));
    body.addView(origin, new LinearLayout.LayoutParams(-1,-2));
    TextView description = label(detail,14,0xffccd3de);
    description.setPadding(dp(6),dp(14),dp(6),dp(18));
    description.setLineSpacing(dp(3),1f);
    body.addView(description);
    LinearLayout choices = line();
    TextView cancel = label("Cancel",15,Color.WHITE);
    cancel.setGravity(Gravity.CENTER);
    cancel.setBackground(roundRect(0xff202630,dp(16)));
    cancel.setOnClickListener(v -> dialog.dismiss());
    choices.addView(cancel,new LinearLayout.LayoutParams(0,dp(50),1));
    TextView confirm = label(action,15,0xff09111e);
    confirm.setGravity(Gravity.CENTER);
    GradientDrawable fill = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
        new int[]{0xffdceaff,0xff99bfff});
    fill.setCornerRadius(dp(16));
    confirm.setBackground(fill);
    confirm.setFilterTouchesWhenObscured(true);
    confirm.setOnClickListener(v -> {
      if (resolved[0] || sheet != dialog || !dialog.isShowing()) return;
      resolved[0] = true;
      v.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY);
      dialog.dismiss();
      if (open && !suspended) accept.run(); else reject.run();
    });
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0,dp(50),1);
    lp.leftMargin = dp(10);
    choices.addView(confirm,lp);
    body.addView(choices);
  }

  private boolean portalVisible(WebView tab) {
    if (tab == null) return false;
    String url = tab.getUrl();
    return open && !suspended && web == tab && !privateNames.containsKey(tab)
        && homePanel.getVisibility() != View.VISIBLE && url != null
        && "https".equals(Uri.parse(url).getScheme())
        && "app.arxonchain.org".equals(Uri.parse(url).getEncodedAuthority());
  }

  // One active document grant and one outstanding review. Never accept an approval from web content.
  private WebView grantedPage;
  private String grantedAddress;
  private String grant;
  private volatile String portalId;
  private String portalPrefix;
  private String portalMethod;
  private androidx.webkit.JavaScriptReplyProxy portalReply;
  private boolean reviewing;
  private volatile boolean approved;

  boolean portalApproved(String id) { return portalCurrent(id) && approved; }

  boolean portalCurrent(String id) {
    return id != null && id.equals(portalId);
  }

  private int validationGeneration;
  private boolean validatingReturn;

  private void validateReturn(WebView tab) {
    int generation = ++validationGeneration;
    validatingReturn = true;
    String previous = grant;
    Bridge bridge = activity.getBridge();
    Runnable expire = () -> {
      if (generation != validationGeneration || tab != grantedPage || !previous.equals(grant)) return;
      revokePortal();
      if (portalVisible(tab))
        tab.evaluateJavascript("window.dispatchEvent(new Event('arxon-resume'))", null);
    };
    if (!portalVisible(tab) || bridge == null || bridge.getWebView() == null) {
      expire.run();
      return;
    }
    bridge.getWebView().evaluateJavascript("window.__arxonPublicTestnet?.() || null", snapshot -> {
      if (generation != validationGeneration || tab != grantedPage || !previous.equals(grant) || !portalVisible(tab)) return;
      try {
        if (grantedAddress.equalsIgnoreCase(new org.json.JSONObject(snapshot).getString("address"))) {
          validatingReturn = false;
          return;
        }
      } catch (Exception invalid) { /* Locked or missing wallet. */ }
      expire.run();
    });
  }

  void accountChanged() {
    revokePortal();
    for (WebView tab : tabs) {
      String url = tab.getUrl();
      if (url != null && url.startsWith(PORTAL + "/"))
        tab.evaluateJavascript("window.dispatchEvent(new Event('arxon-account-changed'))", null);
    }
  }

  private void revokePortal() {
    validationGeneration++;
    validatingReturn = false;
    if (portalId != null) portalFinish(portalId,"cancel");
    grantedPage = null;
    grant = grantedAddress = null;
  }

  void portalFinish(String id, String value) {
    if (!portalCurrent(id)) return;
    boolean signature = "personal_sign".equals(portalMethod);
    if (!(approved && portalVisible(grantedPage) && value != null &&
        value.matches(signature ? "0x[0-9a-fA-F]{130}" : "0x[0-9a-fA-F]{64}")) &&
        !"unavailable".equals(value) && !"failed".equals(value)) value = "cancel";
    portalId = null;
    if (reviewing && !approved) hideSheet();
    portalReply.postMessage(portalPrefix + value);
    portalReply = null;
    reviewing = approved = false;
  }

  void portalReview(String id, String detail) {
    if (!portalCurrent(id) || reviewing || !portalVisible(grantedPage) || detail == null || detail.length()>1024) return;
    reviewing = true;
    boolean signature = "personal_sign".equals(portalMethod);
    consent(signature ? "Sign message" : "Review transfer", "app.arxonchain.org  ·  Arxon Testnet",
      detail, signature ? "Sign" : "Send tARX", () -> {
        if (!portalCurrent(id) || !portalVisible(grantedPage) || activity.isFinishing()) {
          portalFinish(id,"cancel");
          return;
        }
        approved = true;
        notifyJs("window.dispatchEvent(new CustomEvent('arxon:approve',{detail:" + jsString(id) + "}))");
      }, () -> portalFinish(id,"cancel"));
  }

  private void portalRequest(WebView source, String request, androidx.webkit.JavaScriptReplyProxy reply) {
    try {
      org.json.JSONObject data = new org.json.JSONObject(request);
      if (source != grantedPage || grant == null || !grant.equals(data.optString("grant"))) return;
      String method = data.getString("method");
      if ("disconnect".equals(method) || "release".equals(method)) {
        revokePortal();
        return;
      }
      String seq = data.getString("id");
      if (!seq.matches("[0-9]{1,10}")) return;
      if (!activity.getPackageName().equals("xyz.arxonchain.app.recoverya")) {
        reply.postMessage(seq + ":unavailable");
        return;
      }
      if (validatingReturn || portalId != null || !("personal_sign".equals(method) || "eth_sendTransaction".equals(method))) {
        reply.postMessage(seq + ":cancel");
        return;
      }
      String id = java.util.UUID.randomUUID().toString();
      org.json.JSONObject payload = new org.json.JSONObject().put("id",id).put("owner",grantedAddress)
          .put("method",method).put("params",data.getJSONArray("params"));
      portalReply = reply;
      portalMethod = method;
      portalPrefix = seq + ":";
      portalId = id;
      notifyJs("window.dispatchEvent(new CustomEvent('arxon:prepare',{detail:JSON.parse("
          + org.json.JSONObject.quote(payload.toString()) + ")}))");
      source.postDelayed(() -> portalFinish(id,approved ? "failed" : "cancel"),90000);
    } catch (org.json.JSONException ignored) { /* malformed request */ }
  }

  private void installPortal(WebView tab) {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
        || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
    java.util.Set<String> origins = java.util.Collections.singleton(PORTAL);
    try (java.io.InputStream input = activity.getResources().openRawResource(R.raw.arxon_portal);
         java.util.Scanner scanner = new java.util.Scanner(input, "UTF-8").useDelimiter("\\A")) {
      String script = scanner.next();
      WebViewCompat.addWebMessageListener(tab, "ArxonAccount", origins,
        (source, message, origin, mainFrame, reply) -> {
          if (!mainFrame || !PORTAL.equals(origin.toString()) || !portalVisible(source)
              || message.getType() != androidx.webkit.WebMessageCompat.TYPE_STRING) return;
          String request = message.getData();
          if (request != null && request.length() <= 4096 && request.startsWith("{")) {
            portalRequest(source, request, reply);
            return;
          }
          if (request == null || portalId != null || !request.matches("view:[0-9]{1,10}")) return;
          String prefix = request.substring(request.indexOf(':') + 1) + ":";
          Bridge initial = activity.getBridge();
          if (initial == null || initial.getWebView() == null) { reply.postMessage(prefix + "cancel"); return; }
          initial.getWebView().evaluateJavascript("window.__arxonPublicTestnet?.() || null", snapshot -> {
          String expected;
          try {
            expected = new org.json.JSONObject(snapshot).getString("address");
            if (!portalVisible(source) || !expected.matches("0x[a-fA-F0-9]{40}")) {
              reply.postMessage(prefix + "null");
              return;
            }
          } catch (Exception invalid) { reply.postMessage(prefix + "null"); return; }
          Runnable connect = () -> {
                Bridge bridge = activity.getBridge();
                if (!portalVisible(source) || bridge == null || bridge.getWebView() == null) {
                  reply.postMessage(prefix + "cancel");
                  return;
                }
                bridge.getWebView().evaluateJavascript(
                    "window.__arxonPublicTestnet?.() || null",
                    value -> {
                      try {
                        if (portalVisible(source) && value != null && value.startsWith("{")) {
                          org.json.JSONObject result = new org.json.JSONObject(value);
                          String owner = result.getString("address");
                          if (expected.equalsIgnoreCase(owner)) {
                            revokePortal();
                            grantedPage = source;
                            grantedAddress = owner;
                            grant = java.util.UUID.randomUUID().toString();
                            result.put("grant",grant);
                            result.put("labTransfer",activity.getPackageName().equals("xyz.arxonchain.app.recoverya"));
                            reply.postMessage(prefix + result.toString());
                            return;
                          }
                        }
                      } catch (org.json.JSONException ignored) {}
                      reply.postMessage(prefix + "null");
                    });
              };
          consent("Connect wallet", "app.arxonchain.org  ·  Arxon Testnet",
              expected + "\n\nShare this address and balance. Each signature or transfer needs approval.",
              "Connect", connect, () -> reply.postMessage(prefix + "cancel"));
          });
        });
      WebViewCompat.addDocumentStartJavaScript(tab, script, origins);
    } catch (java.io.IOException | RuntimeException unavailable) {
      // Older WebViews retain the Portal's WalletConnect option.
    }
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
