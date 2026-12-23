package com.gphotos.swipe;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    static final String SIGNIN_URL = "https://accounts.google.com/signin/v2/identifier?continue=" +
        "https%3A%2F%2Fphotos.google.com%2F&hl=ru";
    static final int BG = 0xFF0D0F12;
    private WebView web;

    // инжектим только в сам Google Photos: на accounts.google.com наш оверлей закрывал форму входа
    static boolean isPhotos(String url) {
        return url != null && "photos.google.com".equals(android.net.Uri.parse(url).getHost());
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(BG);
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(BG);
        root.addView(web);
        setContentView(root);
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
        web.loadUrl("https://photos.google.com/");
    }

    @Override
    public void onBackPressed() {
        String url = web.getUrl();
        if (isPhotos(url)) {
            // оверлей сам закрывает свои слои; закрывать нечего — сворачиваемся, очередь остаётся на месте
            web.evaluateJavascript("!!(window.__gsBack&&window.__gsBack())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
        } else if (web.canGoBack()) { web.goBack(); } else { super.onBackPressed(); }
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
    }

    @Override
    protected void onDestroy() {
        android.view.ViewParent parent = web.getParent();
        if (parent != null) ((android.view.ViewGroup) parent).removeView(web); // destroy() только после отсоединения
        web.destroy();
        super.onDestroy();
    }

    static class Bridge {
        final MainActivity act;
        Bridge(MainActivity a) { act = a; }
        @android.webkit.JavascriptInterface
        public void logout() {
            // мы на потоке JavaBridge, а WebView можно трогать только из UI-потока
            act.runOnUiThread(() -> {
                android.webkit.CookieManager cm = android.webkit.CookieManager.getInstance();
                cm.removeAllCookies(removed -> {
                    act.web.loadUrl(SIGNIN_URL);
                    cm.flush();
                });
            });
        }
    }

    static class GsClient extends WebViewClient {
        final MainActivity act;
        GsClient(MainActivity a) { act = a; }

        // мгновенный тёмный фон на onPageStarted — до отрисовки Google; убирает вспышку их тулбара при переходах
        static final String DARK_BG = "(function(){try{if(!document.getElementById('gs-bg')){var d=document.createElement('div');d.id='gs-bg';d.style.cssText='position:fixed;inset:0;z-index:99990;background:#0d0f12;';var host=document.body||document.documentElement;if(host)host.appendChild(d);}}catch(e){}})();";

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            // разлогиненный лендинг google.com/photos/about → сразу на форму входа
            android.net.Uri u = android.net.Uri.parse(url);
            if (("google.com".equals(u.getHost()) || "www.google.com".equals(u.getHost()))
                    && String.valueOf(u.getPath()).startsWith("/photos/about")) {
                view.loadUrl(SIGNIN_URL);
                return;
            }
            if (!isPhotos(url)) return;
            try { view.evaluateJavascript(DARK_BG, null); } catch (Throwable t) {}
            injectFull(view); // ранняя инъекция: карточка с превью из localStorage показывается сразу, без ожидания finish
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
            try { view.evaluateJavascript(new String(all, "UTF-8"), null); }
            catch (Throwable t) { }
        }
    }
}