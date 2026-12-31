package com.gphotos.swipe;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.os.Build;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// самообновление из релизов GitHub: подпись та же, чужой APK система не поставит
public class Updater {
    static final String API = "https://api.github.com/repos/DCDie/photos-swipe/releases/latest";
    static final String HOST = "github.com";
    static final String ASSET = "swipoteka.apk";
    static final long EVERY_MS = 6 * 60 * 60 * 1000L;
    static final int MAX_BYTES = 20 << 20;

    // скачанное и проверенное обновление; null — нечего ставить
    static volatile String version;
    static File apk;
    static MainActivity shown; // не null, пока приложение на экране
    private static volatile boolean checking;
    private static boolean wantInstall; // ушли в настройки за разрешением
    private static int session = -1;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("update", 0); }

    static boolean newer(String a, String b) {
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            long p = i < x.length ? Long.parseLong(x[i]) : 0, q = i < y.length ? Long.parseLong(y[i]) : 0;
            if (p != q) return p > q;
        }
        return false;
    }

    static void check(MainActivity act) {
        Context c = act.getApplicationContext();
        long since = System.currentTimeMillis() - prefs(c).getLong("checked", 0);
        if (version != null || checking || (since >= 0 && since < EVERY_MS)) return;
        checking = true;
        String own = act.version();
        new Thread(() -> {
            try {
                fetch(c, own);
                if (version != null) act.runOnUiThread(act::pushUpdate);
            } catch (Exception e) {
                android.util.Log.w("Updater", e); // нет сети или GitHub не в духе — попробуем в следующий раз
            } finally { checking = false; }
        }).start();
    }

    private static void fetch(Context c, String own) throws Exception {
        java.io.ByteArrayOutputStream body = new java.io.ByteArrayOutputStream();
        get(API, body);
        org.json.JSONObject release = new org.json.JSONObject(body.toString("UTF-8"));
        String tag = release.getString("tag_name").replaceFirst("^v", "");
        if (!tag.matches("[0-9]+(\\.[0-9]+)*")) return; // уйдёт в JS-строку
        File file = new File(c.getCacheDir(), "update.apk");
        // время запоминаем, только когда обновлять нечего: найденное после перезапуска нужно предложить сразу
        if (!newer(tag, own)) {
            file.delete();
            prefs(c).edit().putLong("checked", System.currentTimeMillis()).apply();
            return;
        }
        org.json.JSONArray assets = release.getJSONArray("assets");
        for (int i = 0; i < assets.length(); i++) {
            org.json.JSONObject a = assets.getJSONObject(i);
            if (!ASSET.equals(a.getString("name"))) continue;
            URL url = new URL(a.getString("browser_download_url"));
            if (!"https".equals(url.getProtocol()) || !HOST.equals(url.getHost())) return;
            java.security.MessageDigest sha = java.security.MessageDigest.getInstance("SHA-256");
            try (OutputStream out = new java.security.DigestOutputStream(new FileOutputStream(file), sha)) {
                get(url.toString(), out);
            }
            String digest = a.optString("digest");
            if (digest.startsWith("sha256:")
                    && !digest.substring(7).equalsIgnoreCase(String.format("%064x", new java.math.BigInteger(1, sha.digest())))) return;
            // релиз с APK не новее нашего ставился бы по кругу
            PackageInfo info = c.getPackageManager().getPackageArchiveInfo(file.getPath(), 0);
            if (info == null || !c.getPackageName().equals(info.packageName) || !newer(info.versionName, own)) return;
            apk = file;
            version = tag;
        }
    }

    private static void get(String url, OutputStream out) throws IOException {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(15000);
        con.setRequestProperty("User-Agent", "swipoteka-app");
        try {
            if (con.getResponseCode() != 200) throw new IOException("HTTP " + con.getResponseCode());
            try (InputStream in = con.getInputStream()) { copy(in, out); }
        } finally { con.disconnect(); }
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[8192];
        int n, total = 0;
        while ((n = in.read(buf)) > 0) {
            if ((total += n) > MAX_BYTES) throw new IOException("too big");
            out.write(buf, 0, n);
        }
    }

    // кнопка «Обновить»
    static void update(MainActivity act) {
        if (version == null) return;
        if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
            wantInstall = true;
            try {
                act.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        android.net.Uri.parse("package:" + act.getPackageName())));
            } catch (android.content.ActivityNotFoundException e) { failed(act); }
        } else install(act.getApplicationContext());
    }

    // вернулись из настроек
    static void resume(MainActivity act) {
        if (!wantInstall) return;
        wantInstall = false;
        if (Build.VERSION.SDK_INT >= 26 && act.getPackageManager().canRequestPackageInstalls()) update(act);
    }

    static void install(Context c) {
        if (version == null) return;
        PackageInstaller installer = c.getPackageManager().getPackageInstaller();
        try {
            // повторное нажатие не должно копить сессии
            if (session != -1) try { installer.abandonSession(session); } catch (SecurityException e) { }
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(c.getPackageName());
            if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            session = installer.createSession(params);
            try (PackageInstaller.Session s = installer.openSession(session)) {
                try (InputStream in = new FileInputStream(apk); OutputStream out = s.openWrite("app.apk", 0, apk.length())) {
                    copy(in, out);
                    s.fsync(out);
                }
                Intent status = new Intent(c, Receiver.class);
                s.commit(android.app.PendingIntent.getBroadcast(c, session, status,
                        android.app.PendingIntent.FLAG_UPDATE_CURRENT
                                | (Build.VERSION.SDK_INT >= 31 ? android.app.PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
            }
        } catch (Exception e) {
            android.util.Log.w("Updater", e);
            failed(c);
        }
    }

    private static void failed(Context c) {
        android.widget.Toast.makeText(c, R.string.update_failed, android.widget.Toast.LENGTH_LONG).show();
    }

    public static class Receiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context c, Intent intent) {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (shown != null && confirm != null) shown.startActivity(confirm);
            } else if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED) failed(c);
        }
    }
}
