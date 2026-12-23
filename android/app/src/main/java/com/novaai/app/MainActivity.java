package com.novaai.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;

/**
 * Nova AI — تطبيق أندرويد أصلي (WebView + AdMob) · النسخة 1.1.0
 *
 *  nova38 (1.1.0):
 *   • تسجيل الدخول بجوجل/جيتهب كيتمّ **داخل التطبيق** — ما بقاش كيحل Chrome.
 *     (كنحيّدو "; wv" من الـ User-Agent باش Google ما تحجبش الـ WebView)
 *   • شاشة بداية (Splash) أصلية قبل ما تحمّل الصفحة.
 *   • زر الرجوع: كيرجع فـ الموقع، و إذا كان فـ اللول → ضغطة جوج باش تخرج.
 *   • روابط المواقع لخرا (واتساب، تيليغرام…) كتحل برّا = عادي.
 */
public class MainActivity extends Activity {

    private static final String START_URL = "https://nova-ai-omega-steel.vercel.app";
    private static final String HOST = "nova-ai-omega-steel.vercel.app";

    // وحدات AdMob تاعك
    private static final String BANNER_UNIT = "ca-app-pub-8196668963196510/8862275215";
    private static final String INTERSTITIAL_UNIT = "ca-app-pub-8196668963196510/2787821453";

    private static final int ANSWER_EVERY = 5;
    private static final int REQ_FILE = 1001;
    private static final int REQ_STORAGE = 1002;

    private WebView web;
    private AdView banner;
    private InterstitialAd interstitial;
    private ProgressBar progress;
    private FrameLayout splash;
    private ValueCallback<Uri[]> fileCallback;
    private int answerCount = 0;
    private boolean authErrShown = false;
    private long lastBack = 0L;
    private boolean oauthWarned = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        MobileAds.initialize(this, initializationStatus -> { });

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF0B0F19);

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setBackgroundColor(0xFF0B0F19);
        column.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        FrameLayout webHolder = new FrameLayout(this);
        webHolder.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        web = new WebView(this);
        webHolder.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3), Gravity.TOP));
        progress.setMax(100);
        progress.setVisibility(View.GONE);
        progress.getProgressDrawable().setColorFilter(0xFF7C3AED, android.graphics.PorterDuff.Mode.SRC_IN);
        webHolder.addView(progress);

        banner = new AdView(this);
        banner.setAdUnitId(BANNER_UNIT);
        banner.setAdSize(AdSize.BANNER);
        int pad = dp(6);
        banner.setPadding(0, pad, 0, pad);
        banner.setBackgroundColor(0xFF0B0F19);
        banner.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        column.addView(webHolder);
        column.addView(banner);
        column.addView(buildNavBar());
        root.addView(column);

        splash = buildSplash();
        root.addView(splash, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(root);

        // nova40: نحترمو شريط الحالة و شريط التنقّل (كانت أشرطة فوق/تحت ما تتضغطش)
        final int basePadTop = root.getPaddingTop();
        final int basePadBottom = root.getPaddingBottom();
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int top, bottom;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(
                        android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                top = i.top; bottom = i.bottom;
            } else {
                top = insets.getSystemWindowInsetTop();
                bottom = insets.getSystemWindowInsetBottom();
            }
            v.setPadding(v.getPaddingLeft(), basePadTop + top, v.getPaddingRight(), basePadBottom + bottom);
            return insets;
        });
        root.requestApplyInsets();

        watchKeyboard(root, webHolder);

        setupWebView();
        // الإعلانات كتتأخّر باش ما تبطّأش الدخول (كانت كتنافس الصفحة على الشبكة)
        web.postDelayed(this::loadBanner, 2500);
        web.postDelayed(this::loadInterstitial, 4500);
        web.loadUrl(START_URL);
        handleIntent(getIntent());
    }

    /** nova42: شريط سفلي أصلي — كيخلّي التطبيق يبان تطبيق ماشي صفحة ويب */
    private View buildNavBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setBackgroundColor(0xFF0F1424);
        bar.setGravity(Gravity.CENTER);
        bar.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(52)));

        bar.addView(navItem("\u2190", "رجوع", () -> {
            if (web.canGoBack()) web.goBack();
            else Toast.makeText(this, "ماكاينش وين نرجع", Toast.LENGTH_SHORT).show();
        }));
        bar.addView(navItem("\u27F3", "تحديث", () -> web.reload()));
        bar.addView(navItem("\uFF0B", "جديد", this::newChat));
        bar.addView(navItem("\u2302", "الرئيسية", () -> web.loadUrl(START_URL)));
        return bar;
    }

    private View navItem(String icon, String label, Runnable action) {
        LinearLayout item = new LinearLayout(this);
        item.setOrientation(LinearLayout.VERTICAL);
        item.setGravity(Gravity.CENTER);
        item.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
        item.setClickable(true);
        item.setFocusable(true);
        android.util.TypedValue out = new android.util.TypedValue();
        getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, out, true);
        item.setBackgroundResource(out.resourceId);

        TextView i = new TextView(this);
        i.setText(icon);
        i.setTextSize(17);
        i.setTextColor(0xFFE5E7EB);
        i.setGravity(Gravity.CENTER);
        i.setIncludeFontPadding(false);

        TextView t = new TextView(this);
        t.setText(label);
        t.setTextSize(10);
        t.setTextColor(0xFF8B93A7);
        t.setGravity(Gravity.CENTER);
        t.setIncludeFontPadding(false);

        item.addView(i);
        item.addView(t);
        item.setOnClickListener(v -> action.run());
        return item;
    }

    /** مشاركة أصلية (شارة تاع النظام) — حاجة native كيعتامدوها المراجعين */
    private void shareApp() {
        try {
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("text/plain");
            String url = web.getUrl() != null ? web.getUrl() : START_URL;
            i.putExtra(Intent.EXTRA_TEXT, "Nova AI — ذكاء اصطناعي بالدارجة\n" + url);
            startActivity(Intent.createChooser(i, "شارك Nova AI"));
        } catch (Exception e) {
            Toast.makeText(this, "ما قدرتش نشارك", Toast.LENGTH_SHORT).show();
        }
    }

    /** محادثة جديدة: كنقلّبو على زر «جديد» فـ الموقع، و إلا رجعنا للرئيسية */
    private void newChat() {
        String js = "(function(){try{var els=document.querySelectorAll('button,a,[role=button]');"
                + "for(var i=0;i<els.length;i++){var t=(els[i].innerText||'').trim();"
                + "var l=(els[i].getAttribute('aria-label')||'');"
                + "if(t==='محادثة جديدة'||t==='جديد'||/new chat/i.test(t)||/new chat/i.test(l)){els[i].click();return '1';}}}catch(e){}return '0';})()";
        web.evaluateJavascript(js, value -> {
            if (value == null || !value.contains("1")) web.loadUrl(START_URL);
        });
    }

    /** كي تطلع الكيبورد كنخبّيو إعلان البانر باش ما يغطّيش خانة الكتابة */
    private void watchKeyboard(View root, View webHolder) {
        final int[] last = {0};
        root.getViewTreeObserver().addOnGlobalLayoutListener(() -> {
            android.graphics.Rect r = new android.graphics.Rect();
            root.getWindowVisibleDisplayFrame(r);
            int visible = r.height();
            int screen = root.getRootView().getHeight();
            int diff = screen - visible;
            boolean kb = diff > dp(120);
            if (kb == (last[0] == 1)) return;
            last[0] = kb ? 1 : 0;
            if (banner != null) banner.setVisibility(kb ? View.GONE : View.VISIBLE);
        });
    }

    /** شاشة بداية أصلية (بلا صورة، رسم برك) */
    private FrameLayout buildSplash() {
        FrameLayout box = new FrameLayout(this);
        GradientDrawable g = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{0xFF0B0F19, 0xFF1B1035, 0xFF0B0F19});
        box.setBackground(g);

        LinearLayout center = new LinearLayout(this);
        center.setOrientation(LinearLayout.VERTICAL);
        center.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams clp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        center.setLayoutParams(clp);

        TextView logo = new TextView(this);
        logo.setText("✦");
        logo.setTextColor(0xFFA78BFA);
        logo.setTextSize(TypedValue.COMPLEX_UNIT_SP, 54);
        logo.setGravity(Gravity.CENTER);

        TextView name = new TextView(this);
        name.setText("Nova AI");
        name.setTextColor(Color.WHITE);
        name.setTextSize(TypedValue.COMPLEX_UNIT_SP, 30);
        name.setTypeface(name.getTypeface(), android.graphics.Typeface.BOLD);
        name.setGravity(Gravity.CENTER);
        name.setPadding(0, dp(6), 0, 0);

        TextView tag = new TextView(this);
        tag.setText("ذكاء اصطناعي · صور · كتابة");
        tag.setTextColor(0xFF94A3B8);
        tag.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        tag.setGravity(Gravity.CENTER);
        tag.setPadding(0, dp(8), 0, 0);

        center.addView(logo);
        center.addView(name);
        center.addView(tag);
        box.addView(center);
        return box;
    }

    private void hideSplash() {
        if (splash == null || splash.getVisibility() != View.VISIBLE) return;
        splash.animate().alpha(0f).setDuration(220).withEndAction(() -> {
            if (splash != null) splash.setVisibility(View.GONE);
        }).start();
    }

    private void setupWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(false);
        s.setOffscreenPreRaster(true);
        s.setTextZoom(100);
        s.setLoadsImagesAutomatically(true);
        s.setSaveFormData(true);
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(false);

        // User-Agent نقي كيما Chrome — باش Google ما تحجبش تسجيل الدخول داخل التطبيق
        String ua = s.getUserAgentString();
        ua = ua.replace("; wv", "").replace(" wv", "").replace("Version/4.0 ", "");
        s.setUserAgentString(ua);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(web, true);

        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setBackgroundColor(0xFF0B0F19);

        web.addJavascriptInterface(new NovaBridge(), "NovaNative");

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progress.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
                progress.setProgress(newProgress);
                if (newProgress >= 85) hideSplash();
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb,
                                             FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(Intent.createChooser(i, "اختار ملف"), REQ_FILE);
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String host = u.getHost() == null ? "" : u.getHost();

                // تسجيل الدخول (جوجل / جيتهب) كيتمّ داخل التطبيق
                if (isAuthHost(host) || isAuthPath(u)) return false;

                if (!host.equals(HOST) && !host.equals("www." + HOST)) {
                    openExternal(u);
                    return true;
                }
                return false;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                injectAuthShim();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                injectAnswerHook();
                injectAuthShim();
                injectAuthNet();
                if (url != null && url.startsWith(START_URL)) hideSplash();
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                            WebResourceResponse errorResponse) {
                // Google كترد 403 "disallowed_useragent" على بعض الـ WebViews
                if (request.isForMainFrame() && errorResponse != null
                        && errorResponse.getStatusCode() == 403) {
                    String h = request.getUrl().getHost();
                    if (h != null && h.contains("google.com")) {
                        warnOauthBlocked();
                    }
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if (request.isForMainFrame()) {
                    hideSplash();
                    if (!isOnline()) {
                        view.loadDataWithBaseURL(null, offlineHtml(), "text/html", "UTF-8", null);
                    }
                }
            }
        });

        web.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            try {
                if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
                }
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                String cookies = CookieManager.getInstance().getCookie(url);
                if (cookies != null) req.addRequestHeader("cookie", cookies);
                req.addRequestHeader("User-Agent", userAgent);
                req.setMimeType(mimeType);
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                String name = URLUtil.guessFileName(url, contentDisposition, mimeType);
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                if (dm != null) {
                    dm.enqueue(req);
                    toast("التنزيل بدا… تلقاه فـ Downloads");
                }
            } catch (Exception e) {
                openExternal(Uri.parse(url));
            }
        });
    }

    private boolean isAuthHost(String host) {
        if (host == null) return false;
        return host.contains("accounts.google.com")
                || host.contains("googleusercontent.com")
                || host.equals("github.com")
                || host.contains("githubusercontent.com")
                || host.contains("gstatic.com");
    }

    private boolean isAuthPath(Uri u) {
        String p = u.getPath() == null ? "" : u.getPath();
        return p.startsWith("/api/auth/oauth/") || p.startsWith("/api/auth/callback");
    }

    private void warnOauthBlocked() {
        if (oauthWarned) return;
        oauthWarned = true;
        try {
            new AlertDialog.Builder(this)
                    .setTitle("تسجيل الدخول بجوجل")
                    .setMessage("جوجل ما سمحتش بتسجيل الدخول داخل التطبيق.\n\n"
                            + "أحسن حل: سجّل بالبريد الإلكتروني و كلمة السر — و كتلقى كل حاجة كيفما هي.")
                    .setPositiveButton("نجرب بالبريد", (d, w) -> web.loadUrl(START_URL + "/"))
                    .setNegativeButton("افتح فـ المتصفح", (d, w) -> openExternal(Uri.parse(START_URL + "/api/auth/oauth/google")))
                    .show();
        } catch (Exception ignored) {
        }
    }

    /**
     * nova39: كي تكتب الإيميل/كلمة السر بسرعة قبل ما الصفحة تكمل، React كيضيّع القيم
     * و الفورم كيتبعت خاوي → 400 auth_bad_credentials.
     * هاد الشيم كيعاود يمرّر القيم لي كاينين فـ الحقول قبل كل submit.
     */
    private void injectAuthShim() {
        String js = "(function(){if(window.__novaAuthShim)return;window.__novaAuthShim=1;" +
                "function sync(){try{var ins=document.querySelectorAll('input,textarea');" +
                "for(var i=0;i<ins.length;i++){var el=ins[i];if(!el||!el.type)continue;" +
                "if(el.type==='checkbox'||el.type==='radio'||el.type==='hidden')continue;" +
                "var v=el.value;if(!v||!v.length)continue;" +
                "var proto=el.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype;" +
                "var d=Object.getOwnPropertyDescriptor(proto,'value');if(!d||!d.set)continue;" +
                "d.set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));" +
                "el.dispatchEvent(new Event('change',{bubbles:true}));}}catch(e){}}" +
                "document.addEventListener('submit',function(){sync();},true);" +
                "document.addEventListener('click',function(ev){var t=ev.target;var n=0;" +
                "while(t&&t!==document&&n<6){if(t.tagName==='BUTTON'||t.tagName==='FORM'){sync();break;}" +
                "t=t.parentNode;n++;}},true);" +
                "window.addEventListener('focusout',function(){sync();},true);" +
                "})();";
        web.evaluateJavascript(js, null);
    }

    /** nova41: كنعترضو طلب الدخول على مستوى الشبكة — كنعمرو الحقول الخاوية و كنبلّغو الخطأ بالضبط */
    private void injectAuthNet() {
        String js = "(function(){if(window.__novaAuthNet)return;window.__novaAuthNet=1;function val(sel){try{var e=document.querySelector(sel);return e&&e.value?e.value:'';}catch(e){return '';}}function fill(url,body){ try{  if(!body||typeof body!=='string')return body;  if(url.indexOf('/api/auth/')===-1)return body;  var o=JSON.parse(body); if(!o||typeof o!=='object')return body;  var em=(val('input[type=email]')||val('input[name=email]')||val('input[autocomplete=username]')).trim();  var pw=val('input[type=password]')||val('input[name=password]');  var nm=(val('input[name=name]')||val('input[id=name]')).trim();  if(!o.email&&em)o.email=em;  if(!o.password&&pw)o.password=pw;  if(url.indexOf('/api/auth/signup')!==-1&&!o.name&&nm)o.name=nm;  return JSON.stringify(o); }catch(e){return body;}}function report(url,st,txt){ try{  if(url.indexOf('/api/auth/')===-1)return;  if(st===200||st===0)return;  var c='';  try{var j=JSON.parse(txt);c=j&&j.errorCode?j.errorCode:'';}catch(e){}  if(window.NovaNative&&window.NovaNative.authFail)window.NovaNative.authFail(st,c); }catch(e){}}try{ var of=window.fetch; window.fetch=function(input,init){  var url=(typeof input==='string')?input:((input&&input.url)||'');  try{ if(init&&init.body&&typeof init.body==='string'){var nb=fill(url,init.body);        if(nb!==init.body){init=Object.assign({},init,{body:nb});}} }catch(e){}  var p=of.apply(this,[input,init]);  try{ p.then(function(r){try{r.clone().text().then(function(t){report(url,r.status,t);}).catch(function(){});}catch(e){}}); }catch(e){}  return p; };}catch(e){}try{ var oo=XMLHttpRequest.prototype.open, os=XMLHttpRequest.prototype.send; XMLHttpRequest.prototype.open=function(m,u){this.__novaUrl=u;return oo.apply(this,arguments);}; XMLHttpRequest.prototype.send=function(b){  try{b=fill(this.__novaUrl||'',b);}catch(e){}  try{var x=this;x.addEventListener('load',function(){report(x.__novaUrl||'',x.status,x.responseText);});}catch(e){}  return os.call(this,b); };}catch(e){}})();";
        web.evaluateJavascript(js, null);
    }

    private void injectAnswerHook() {
        String js = "(function(){if(window.__novaHooked)return;window.__novaHooked=true;" +
                "try{var of=window.fetch;window.fetch=function(){var p=of.apply(this,arguments);" +
                "try{var a=arguments[0];var u=(typeof a==='string')?a:((a&&a.url)||'');" +
                "if(u.indexOf('/api/chat')!==-1){p.then(function(r){if(r&&r.ok){" +
                "try{if(window.NovaNative)window.NovaNative.onAnswer();}catch(e){}}});}}catch(e){}\n" +
                "return p;};}catch(e){}})();";
        web.evaluateJavascript(js, null);
    }

    private class NovaBridge {
        @JavascriptInterface
        public void authFail(final int status, final String code) {
            runOnUiThread(() -> showAuthError(status, code == null ? "" : code));
        }

        @JavascriptInterface
        public void onAnswer() {
            runOnUiThread(() -> {
                String u = web.getUrl();
                if (u == null || !u.contains(HOST)) return;
                answerCount++;
                if (answerCount % ANSWER_EVERY == 0 && interstitial != null) {
                    interstitial.show(MainActivity.this);
                }
            });
        }
    }

    private void showAuthError(int status, String code) {
        if (isFinishing() || authErrShown) return;
        authErrShown = true;
        String msg;
        if (status == 429 || "auth_too_many_attempts".equals(code)) {
            msg = "بزاف محاولات دخول من نفس الهاتف.\n\nاستنى 10 دقايق بلا ما تعاود، من بعد جرّب مرة وحدة.";
        } else if ("bad_request".equals(code)) {
            msg = "الطلب وصل ناقص للخادم (ماشي JSON).\n\nيعني الصفحة ما كملاتش التحميل. سكّر التطبيق من الخلفية، عاود حلّو، و استنى 3 ثواني قبل ما تكتب.";
        } else if ("auth_bad_credentials".equals(code)) {
            msg = "الإيميل ولا كلمة السر وصلو خاويين للخادم.\n\nاكتبهم باليد (بلا autofill تاع قوقل)، تلقّش الزوج خانات و من بعد اضغط دخول.";
        } else if (status == 401) {
            msg = "الإيميل ولا كلمة السر غالطين.\n\nجرّب «نسيت كلمة السر».";
        } else {
            msg = "الخادم رفض الطلب.\n\nجرّب من جديد بعد شوية.";
        }
        String detail = "HTTP " + status + (code.isEmpty() ? "" : " · " + code);
        new AlertDialog.Builder(this)
                .setTitle("مشكل فـ الدخول")
                .setMessage(msg + "\n\n(" + detail + ")")
                .setPositiveButton("حسناً", null)
                .show();
    }

    private void loadBanner() {
        banner.loadAd(new AdRequest.Builder().build());
    }

    private void loadInterstitial() {
        InterstitialAd.load(this, INTERSTITIAL_UNIT, new AdRequest.Builder().build(),
                new InterstitialAdLoadCallback() {
            @Override
            public void onAdLoaded(InterstitialAd ad) {
                interstitial = ad;
                ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                    @Override
                    public void onAdDismissedFullScreenContent() {
                        interstitial = null;
                        loadInterstitial();
                    }

                    @Override
                    public void onAdFailedToShowFullScreenContent(AdError adError) {
                        interstitial = null;
                        loadInterstitial();
                    }
                });
            }

            @Override
            public void onAdFailedToLoad(LoadAdError adError) {
                interstitial = null;
            }
        });
    }

    private boolean isOnline() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkInfo ni = cm.getActiveNetworkInfo();
        return ni != null && ni.isConnected();
    }

    private String offlineHtml() {
        return "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>" +
                "<meta name='viewport' content='width=device-width,initial-scale=1'>" +
                "<style>body{background:#0b0f19;color:#e2e8f0;font-family:sans-serif;" +
                "display:flex;align-items:center;justify-content:center;height:100vh;margin:0;" +
                "text-align:center;padding:24px}.t{font-size:20px;font-weight:800}" +
                "p{opacity:.7;font-size:14px;line-height:1.9}" +
                "a{display:inline-block;margin-top:16px;padding:12px 22px;border-radius:14px;" +
                "background:linear-gradient(90deg,#7c3aed,#06b6d4);color:#fff;text-decoration:none}" +
                "</style></head><body><div><div class='t'>ما كاينش اتصال بالإنترنت</div>" +
                "<p>شغّل الواي فاي ولا الداتا، من بعد عاود.</p>" +
                "<a href='" + START_URL + "'>عاود المحاولة</a></div></body></html>";
    }

    private void openExternal(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (Exception ignored) {
        }
    }

    private void toast(String msg) {
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show();
    }

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density);
    }

    private void handleIntent(Intent intent) {
        if (intent != null && intent.getData() != null) {
            Uri data = intent.getData();
            if (HOST.equals(data.getHost())) web.loadUrl(data.toString());
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntent(intent);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (fileCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getClipData() != null) {
                        int n = data.getClipData().getItemCount();
                        results = new Uri[n];
                        for (int i = 0; i < n; i++) results[i] = data.getClipData().getItemAt(i).getUri();
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                fileCallback.onReceiveValue(results);
                fileCallback = null;
            }
        } else {
            super.onActivityResult(requestCode, resultCode, data);
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBack < 2000) {
            super.onBackPressed();
        } else {
            lastBack = now;
            toast("ضغطة أخرى باش تخرج");
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (banner != null) banner.resume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (banner != null) banner.pause();
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (banner != null) banner.destroy();
        if (web != null) {
            web.loadUrl("about:blank");
            web.destroy();
        }
        super.onDestroy();
    }
}
