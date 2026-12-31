package com.gphotos.swipe;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    static final String SIGNIN_URL = "https://accounts.google.com/signin/v2/identifier?continue=" +
        "https%3A%2F%2Fphotos.google.com%2F&hl=";
    static final int BG = 0xFF0D0F12;
    static final int ACCENT = 0xFF2F6FEB;
    static final String PHOTOS_URL = "https://photos.google.com/";
    static final int COVER_TIMEOUT_MS = 12000;
    private WebView web;
    // заставка поверх WebView: пока под ней грузится или перенаправляется страница, её не видно
    private android.widget.FrameLayout cover;
    private android.view.View spinner, errorBox;
    private boolean offline, gdsSkipped;
    private String pageUrl;
    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable coverTimeout = this::hideCover; // страховка: пользователь не должен застрять

    String version() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
        catch (android.content.pm.PackageManager.NameNotFoundException e) { return ""; }
    }

    void pushUpdate() {
        String v = Updater.version;
        if (v == null || isDestroyed()) return;
        web.evaluateJavascript("window.__gsUpdate&&window.__gsUpdate('" + v + "')", null); // формат v проверен в Updater
    }

    // инжектим только в сам Google Photos: на accounts.google.com наш оверлей закрывал форму входа
    static boolean isPhotos(String url) {
        return url != null && "photos.google.com".equals(android.net.Uri.parse(url).getHost());
    }

    static boolean isLogin(String url) {
        return url != null && "accounts.google.com".equals(android.net.Uri.parse(url).getHost());
    }

    static boolean isPromo(android.net.Uri u) {
        return ("google.com".equals(u.getHost()) || "www.google.com".equals(u.getHost()))
                && String.valueOf(u.getPath()).startsWith("/photos/about");
    }

    // язык берём из ресурсов: в нём уже учтён выбор языка приложения в настройках Android 13+
    String signinUrl() { return SIGNIN_URL + getString(R.string.lang); }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private static android.widget.FrameLayout.LayoutParams centered(int w, int h) {
        return new android.widget.FrameLayout.LayoutParams(w, h, android.view.Gravity.CENTER);
    }

    private void buildCover(android.widget.FrameLayout root) {
        cover = new android.widget.FrameLayout(this);
        cover.setBackgroundColor(BG);
        cover.setClickable(true); // касания не должны попадать в скрытую страницу

        android.widget.ImageView icon = new android.widget.ImageView(this);
        icon.setImageResource(R.mipmap.ic_launcher);
        cover.addView(icon, centered(dp(96), dp(96)));

        android.widget.ProgressBar bar = new android.widget.ProgressBar(this);
        bar.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(ACCENT));
        bar.setTranslationY(dp(88));
        cover.addView(bar, centered(dp(32), dp(32)));
        spinner = bar;

        android.widget.LinearLayout box = new android.widget.LinearLayout(this);
        box.setOrientation(android.widget.LinearLayout.VERTICAL);
        box.setGravity(android.view.Gravity.CENTER_HORIZONTAL);
        android.widget.TextView text = new android.widget.TextView(this);
        text.setText(R.string.no_connection);
        text.setTextColor(0xFFE6E8EB);
        text.setTextSize(15);
        text.setPadding(dp(16), 0, dp(16), dp(16));
        box.addView(text, new android.widget.LinearLayout.LayoutParams(-2, -2)); // иначе ширина обрезается по кнопке
        android.widget.Button retry = new android.widget.Button(this);
        retry.setText(R.string.retry);
        retry.setAllCaps(false);
        retry.setTextColor(0xFFFFFFFF);
        android.graphics.drawable.GradientDrawable pill = new android.graphics.drawable.GradientDrawable();
        pill.setColor(ACCENT);
        pill.setCornerRadius(dp(24));
        retry.setBackground(pill);
        retry.setPadding(dp(24), 0, dp(24), 0);
        retry.setMinimumHeight(dp(48));
        retry.setMinHeight(dp(48));
        retry.setOnClickListener(v -> {
            offline = false;
            showCover();
            web.loadUrl(PHOTOS_URL); // разлогиненного Google сам уведёт на вход
        });
        box.addView(retry, new android.widget.LinearLayout.LayoutParams(-2, -2));
        box.setTranslationY(dp(112));
        box.setVisibility(android.view.View.GONE);
        cover.addView(box, centered(-2, -2));
        errorBox = box;

        root.addView(cover);
    }

    void showCover() {
        cover.animate().cancel();
        cover.setAlpha(1);
        cover.setVisibility(android.view.View.VISIBLE);
        spinner.setVisibility(offline ? android.view.View.GONE : android.view.View.VISIBLE);
        errorBox.setVisibility(offline ? android.view.View.VISIBLE : android.view.View.GONE);
        handler.removeCallbacks(coverTimeout);
        if (!offline) handler.postDelayed(coverTimeout, COVER_TIMEOUT_MS);
    }

    // форма Google дорисовывает подписи уже после первого кадра
    void hideCoverSoon() {
        if (offline) return;
        handler.removeCallbacks(coverTimeout);
        handler.postDelayed(coverTimeout, 350);
    }

    void hideCover() {
        if (offline) return; // страница ошибки Chromium не должна показаться
        handler.removeCallbacks(coverTimeout);
        cover.animate().alpha(0).setDuration(200).withEndAction(() -> cover.setVisibility(android.view.View.GONE));
    }

    // лендинг разлогиненного и необязательные напоминания после входа не показываем; true — загружен другой адрес
    boolean skipPage(android.net.Uri u) {
        String to;
        if (isPromo(u)) to = signinUrl();
        else if ("gds.google.com".equals(u.getHost()) && !gdsSkipped) {
            gdsSkipped = true; // один раз: если Google вернёт туда снова, показываем, а не зацикливаемся
            to = PHOTOS_URL;
        } else return false;
        showCover();
        web.loadUrl(to);
        return true;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(BG);
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(BG);
        root.addView(web);
        buildCover(root);
        showCover();
        setContentView(root);
        // без анимации ухода: под сплэшем такая же заставка, затухание выглядело бы морганием
        if (android.os.Build.VERSION.SDK_INT >= 31) getSplashScreen().setOnExitAnimationListener(android.window.SplashScreenView::remove);
        if (android.os.Build.VERSION.SDK_INT >= 28) {
            android.view.WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        // отступы под вырез камеры и клавиатуру (она не должна закрывать поле пароля Google)
        root.setOnApplyWindowInsetsListener((v, in) -> {
            int left = 0, top = 0, right = 0, bottom = 0;
            if (android.os.Build.VERSION.SDK_INT >= 28 && in.getDisplayCutout() != null) {
                android.view.DisplayCutout c = in.getDisplayCutout();
                left = c.getSafeInsetLeft(); top = c.getSafeInsetTop(); right = c.getSafeInsetRight();
                if (android.os.Build.VERSION.SDK_INT < 30) bottom = c.getSafeInsetBottom();
            }
            if (android.os.Build.VERSION.SDK_INT >= 30) bottom = in.getInsets(android.view.WindowInsets.Type.ime()).bottom;
            v.setPadding(left, top, right, bottom);
            cover.setPadding(0, 0, 0, top); // иконка ровно там же, где на системном сплэше
            return in;
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        // отладка через chrome://inspect — только в сборке DEBUG=1 (debuggable)
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        // иммерсивный режим: статус-бар скрыт, панель приложения прилипает к низу экрана и сливается с фоном
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setStatusBarColor(android.graphics.Color.TRANSPARENT);
            getWindow().setNavigationBarColor(android.graphics.Color.TRANSPARENT);
            getWindow().setNavigationBarDividerColor(android.graphics.Color.TRANSPARENT);
            getWindow().getInsetsController().setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            getWindow().getInsetsController().hide(android.view.WindowInsets.Type.statusBars() | android.view.WindowInsets.Type.navigationBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
                android.view.View.SYSTEM_UI_FLAG_FULLSCREEN |
                android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE |
                android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
        }
        web.setWebViewClient(new GsClient(this));
        web.addJavascriptInterface(new Bridge(this), "AndroidSwipe");
        web.loadUrl(PHOTOS_URL);
    }

    @Override
    public void onBackPressed() {
        String url = web.getUrl();
        if (offline) {
            super.onBackPressed();
        } else if (isPhotos(url)) {
            // оверлей сам закрывает свои слои; закрывать нечего — сворачиваемся, очередь остаётся на месте
            web.evaluateJavascript("!!(window.__gsBack&&window.__gsBack())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
        } else if (web.canGoBack() && (!isLogin(url) || isLogin(previousUrl()))) {
            web.goBack(); // внутри формы входа — на прошлый шаг, но не назад в photos, который вернёт сюда же
        } else { super.onBackPressed(); }
    }

    private String previousUrl() {
        android.webkit.WebBackForwardList list = web.copyBackForwardList();
        int i = list.getCurrentIndex() - 1;
        return i < 0 ? null : list.getItemAtIndex(i).getUrl();
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        Updater.resume(this);
        Updater.check(this);
    }

    @Override
    protected void onStart() {
        super.onStart();
        Updater.shown = this;
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (Updater.shown == this) Updater.shown = null;
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(coverTimeout);
        android.view.ViewParent parent = web.getParent();
        if (parent != null) ((android.view.ViewGroup) parent).removeView(web); // destroy() только после отсоединения
        web.destroy();
        super.onDestroy();
    }

    static class Bridge {
        final MainActivity act;
        Bridge(MainActivity a) { act = a; }
        @android.webkit.JavascriptInterface
        public void ready() {
            act.runOnUiThread(() -> {
                act.hideCover();
                act.pushUpdate(); // страница загрузилась после скачивания
            });
        }

        // вызывается и со страниц Google: без аргументов, ставит только уже скачанное и проверенное
        @android.webkit.JavascriptInterface
        public void update() {
            act.runOnUiThread(() -> Updater.update(act));
        }

        @android.webkit.JavascriptInterface
        public void logout() {
            // мы на потоке JavaBridge, а WebView можно трогать только из UI-потока
            act.runOnUiThread(() -> {
                act.gdsSkipped = false;
                act.showCover();
                android.webkit.CookieManager cm = android.webkit.CookieManager.getInstance();
                cm.removeAllCookies(removed -> {
                    act.web.loadUrl(act.signinUrl());
                    cm.flush();
                });
            });
        }
    }

    static class GsClient extends WebViewClient {
        final MainActivity act;
        GsClient(MainActivity a) { act = a; }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, android.webkit.WebResourceRequest request) {
            if (!request.isForMainFrame()) return false;
            if (act.skipPage(request.getUrl())) return true;
            // вход пройден — закрываем форму ещё до загрузки следующей страницы
            if (isLogin(act.pageUrl) && !isLogin(request.getUrl().toString())) act.showCover();
            return false;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            // запасной путь: не каждый переход проходит через shouldOverrideUrlLoading
            if (act.skipPage(android.net.Uri.parse(url))) return;
            boolean leftLogin = isLogin(act.pageUrl) && !isLogin(url);
            act.pageUrl = url;
            // между страницами самой формы входа заставку не показываем; видимой — перезапускаем таймер
            if (isPhotos(url) || leftLogin || act.cover.getVisibility() == android.view.View.VISIBLE) act.showCover();
            if (isPhotos(url)) injectFull(view); // ранняя инъекция: карточка с превью из localStorage показывается сразу, без ожидания finish
        }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            // photos открывает оверлей через ready(); SetSID — пустой переход между доменами после входа
            android.net.Uri u = android.net.Uri.parse(url);
            if (!isPhotos(url) && !isPromo(u) && !String.valueOf(u.getPath()).contains("/SetSID"))
                act.hideCoverSoon();
        }

        @Override
        public void onReceivedError(WebView view, android.webkit.WebResourceRequest request,
                android.webkit.WebResourceError error) {
            // прерванная нашим же переходом загрузка и чужие схемы ссылок — не обрыв сети
            if (!request.isForMainFrame() || error.getErrorCode() == ERROR_UNSUPPORTED_SCHEME
                    || String.valueOf(error.getDescription()).contains("ERR_ABORTED")) return;
            act.offline = true;
            act.showCover();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (isPhotos(url)) injectFull(view); // идемпотентна: JS-страховка __gsLoaded блокирует повтор в том же документе
        }

        @Override
        public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
            act.recreate(); // упал рендерер — пересоздаём activity вместо падения всего приложения
            return true;
        }

        void injectFull(WebView view) {
            // BUGFIX: in.available() не гарантирует весь размер потока — читаем циклом
            java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
            try (java.io.InputStream in = act.getResources().openRawResource(R.raw.swipe)) {
                byte[] buf = new byte[8192]; int n;
                while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            } catch (Throwable t) { return; }
            byte[] all = bos.toByteArray();
            if (all.length == 0) return;
            // язык — той же строкой кода, что и скрипт: задан до запуска на любом пути инъекции
            try { view.evaluateJavascript("window.__gsLang='" + act.getString(R.string.lang) + "';window.__gsVer='" + act.version() + "';\n" + new String(all, "UTF-8"), null); }
            catch (Throwable t) { }
        }
    }
}