package com.sevvalpeker.butcem;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.DocumentsContract;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class MainActivity extends AppCompatActivity {

    private static final String TAG = "Butcem";
    private static final int FILE_CHOOSER_REQUEST = 1;
    private static final int CREATE_FILE_REQUEST = 2;
    private static final int NOTIFICATION_PERMISSION_REQUEST = 3;
    private static final int BACKUP_FOLDER_REQUEST = 4;
    private static final int FOLDER_ACCESS = Intent.FLAG_GRANT_READ_URI_PERMISSION
            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final int AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_WEAK
            | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
    private static final long LOCK_AFTER_MS = 30_000; // uygulama arkada bundan uzun kalırsa yeniden kilitlenir

    static final String EXTRA_SCREEN = "screen";
    static final String SCREEN_EXPENSE = "expense";

    private FrameLayout root;
    private WebView webView;
    private View lockView;
    private long stoppedAt;
    private volatile String startScreen;
    private ValueCallback<Uri[]> fileUploadCallback;
    private String pendingExportContent;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        if (savedInstanceState == null) startScreen = getIntent().getStringExtra(EXTRA_SCREEN);

        root = new FrameLayout(this);
        webView = new WebView(this);
        root.addView(webView);
        setContentView(root);
        setupFullscreen();
        setupWebView();
        setupBackHandler();

        ReminderReceiver.createChannel(this);
        ReminderReceiver.scheduleDaily(this);
        requestNotificationPermission();
        settings().registerOnSharedPreferenceChangeListener(settingsListener);
        applySecureFlag();
        if (lockEnabled()) lock();

        webView.loadUrl("file:///android_asset/index.html");
    }

    /** Durum çubuğunu gizler; içerik, gezinme çubuğu ve çentiğin altında kalmasın diye pay bırakır. */
    private void setupFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), webView);
        controller.hide(WindowInsetsCompat.Type.statusBars());
        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);

        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
                    | WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
    }

    private void setupWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        // index.html assets içinden yüklenir (bu ayardan etkilenmez); başka dosya erişimine gerek yok.
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(new AndroidBridge(), "Android");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Uygulama dışına giden bağlantıları WebView içinde açma.
                Uri uri = request.getUrl();
                if ("file".equals(uri.getScheme())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback,
                                             FileChooserParams params) {
                if (fileUploadCallback != null) fileUploadCallback.onReceiveValue(null);
                fileUploadCallback = filePathCallback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                String[] types = params.getAcceptTypes();
                String type = (types != null && types.length > 0 && types[0].contains("/")) ? types[0] : "*/*";
                intent.setType(type);
                try {
                    startActivityForResult(Intent.createChooser(intent, L10n.text(MainActivity.this, R.string.pick_file)), FILE_CHOOSER_REQUEST);
                } catch (Exception e) {
                    fileUploadCallback = null;
                    return false;
                }
                return true;
            }
        });
    }

    private void setupBackHandler() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (lockView != null) moveTaskToBack(true);
                else webView.evaluateJavascript("handleBack()", null);
            }
        });
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this,
                    new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION_REQUEST);
        }
    }

    public class AndroidBridge {
        /** Bütün veriyi JSON olarak verir; hiç kayıt yoksa "{}", okunamazsa null. */
        @JavascriptInterface
        public String loadState() {
            try {
                return StateJson.build(BudgetDatabase.get(MainActivity.this).records().all());
            } catch (Exception e) {
                Log.e(TAG, "Veri okunamadı", e);
                return null;
            }
        }

        /** Değişen satırları yazar: {"put": [...], "del": [...]}. Yazılamazsa hiçbir şey değişmez. */
        @JavascriptInterface
        public boolean saveState(String changes) {
            try {
                JSONObject c = new JSONObject(changes);
                BudgetDatabase.get(MainActivity.this).records().apply(
                        StateJson.records(c.getJSONArray("put")), StateJson.records(c.getJSONArray("del")));
            } catch (Exception e) {
                Log.e(TAG, "Veri yazılamadı", e);
                return false;
            }
            BudgetWidget.refresh(MainActivity.this);
            return true;
        }

        /** Widget'tan açıldıysa gösterilecek ekran; bir kez okunur. */
        @JavascriptInterface
        public String takeStartScreen() {
            String screen = startScreen;
            startScreen = null;
            return screen;
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(MainActivity.this::finish);
        }

        /** Sistem çubuğu ve pencere rengini arayüzün temasına uydurur. Renk #rgb ya da #rrggbb biçimindedir. */
        @JavascriptInterface
        public void setLightUi(boolean light, String color) {
            String full = color.length() == 4 ? color.replaceAll("([0-9a-fA-F])", "$1$1") : color;
            runOnUiThread(() -> {
                root.setBackgroundColor(Color.parseColor(full));
                WindowCompat.getInsetsController(getWindow(), root).setAppearanceLightNavigationBars(light);
            });
        }

        /** Uygulamada seçilen dili ("tr" ya da "en") bildirim, widget ve sistem mesajları için saklar. */
        @JavascriptInterface
        public void setLanguage(String language) {
            if (language.equals(settings().getString(AppSettings.LANGUAGE, null))) return;
            settings().edit().putString(AppSettings.LANGUAGE, language).apply();
            ReminderReceiver.createChannel(MainActivity.this);
            BudgetWidget.refresh(MainActivity.this);
        }

        @JavascriptInterface
        public String getDeviceSettings() {
            return deviceSettings();
        }

        /** Kilidi açar ya da kapatır; ikisi de önce kimlik doğrulaması ister. */
        @JavascriptInterface
        public void setLock(boolean on) {
            runOnUiThread(() -> {
                if (!canAuthenticate()) {
                    Toast.makeText(MainActivity.this, L10n.text(MainActivity.this, R.string.need_screen_lock),
                            Toast.LENGTH_LONG).show();
                    return;
                }
                authenticate(() -> {
                    settings().edit().putBoolean(AppSettings.LOCK, on).apply();
                    applySecureFlag();
                    BudgetWidget.refresh(MainActivity.this);
                });
            });
        }

        @JavascriptInterface
        public void chooseBackupFolder() {
            runOnUiThread(() -> {
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), BACKUP_FOLDER_REQUEST);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, L10n.text(MainActivity.this, R.string.folder_picker_failed), Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public void backupNow() {
            BackupWorker.runNow(MainActivity.this);
        }

        @JavascriptInterface
        public void stopBackup() {
            BackupWorker.cancel(MainActivity.this);
            releaseBackupFolder();
            settings().edit().remove(AppSettings.BACKUP_URI).remove(AppSettings.BACKUP_FOLDER)
                    .remove(AppSettings.BACKUP_LAST).remove(AppSettings.BACKUP_ERROR).apply();
        }

        /** Yedek dosyasını kullanıcının seçtiği konuma kaydeder. */
        @JavascriptInterface
        public void saveFile(String fileName, String content) {
            runOnUiThread(() -> {
                pendingExportContent = content;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json");
                intent.putExtra(Intent.EXTRA_TITLE, fileName);
                startActivityForResult(intent, CREATE_FILE_REQUEST);
            });
        }

        /**
         * Güncel kurları arka planda indirir; sonuç JS tarafındaki onRatesFetched(json, hata) fonksiyonuna iletilir.
         * Adresler sabittir, JS tarafı istediği URL'yi çağıramaz.
         */
        @JavascriptInterface
        public void fetchRates() {
            new Thread(() -> {
                String body = null;
                String error = null;
                for (String url : RATE_URLS) {
                    try {
                        body = httpGet(url);
                        break;
                    } catch (Exception e) {
                        error = e.getClass().getSimpleName() + ": " + e.getMessage();
                    }
                }
                final String js = "window.onRatesFetched && onRatesFetched("
                        + (body == null ? "null" : JSONObject.quote(body)) + ","
                        + (body == null ? JSONObject.quote(String.valueOf(error)) : "null") + ")";
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(js, null);
                });
            }, "rates-fetch").start();
        }

        /** Kart ve fatura son ödeme günlerini günlük hatırlatıcı için saklar. */
        @JavascriptInterface
        public void setReminders(String json) {
            ReminderReceiver.saveReminders(MainActivity.this, json);
        }
    }

    // ---------- Uygulama kilidi ----------

    private SharedPreferences settings() {
        return AppSettings.of(this);
    }

    private boolean lockEnabled() {
        return settings().getBoolean(AppSettings.LOCK, false);
    }

    private boolean canAuthenticate() {
        return BiometricManager.from(this).canAuthenticate(AUTHENTICATORS) == BiometricManager.BIOMETRIC_SUCCESS;
    }

    /** Kilit açıkken ekran görüntüsü alınamaz ve son uygulamalar ekranında içerik görünmez. */
    private void applySecureFlag() {
        if (lockEnabled()) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    /** İçeriği gizler ve kimlik doğrulaması ister. */
    private void lock() {
        if (lockView != null) return;
        if (!canAuthenticate()) {
            // Telefonun ekran kilidi kaldırılmış: doğrulanacak bir şey yok, kullanıcı dışarıda kalmasın.
            settings().edit().putBoolean(AppSettings.LOCK, false).apply();
            applySecureFlag();
            BudgetWidget.refresh(this);
            Toast.makeText(this, L10n.text(this, R.string.lock_removed), Toast.LENGTH_LONG).show();
            return;
        }
        webView.setVisibility(View.INVISIBLE);
        Button button = new Button(this);
        button.setText(L10n.text(this, R.string.unlock));
        button.setAllCaps(false); // sistem dili İngilizceyken "i" yanlış büyütülüyor
        button.setTextColor(ContextCompat.getColor(this, R.color.widget_on_button));
        button.setBackgroundResource(R.drawable.widget_button);
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        button.setPadding(pad, 0, pad, 0);
        button.setOnClickListener(v -> authenticate(this::unlock));
        FrameLayout cover = new FrameLayout(this);
        cover.setClickable(true);
        cover.addView(button, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        root.addView(cover);
        lockView = cover;
        authenticate(this::unlock);
    }

    private void unlock() {
        if (lockView != null) root.removeView(lockView);
        lockView = null;
        webView.setVisibility(View.VISIBLE);
    }

    private void authenticate(Runnable onSuccess) {
        BiometricPrompt prompt = new BiometricPrompt(this, ContextCompat.getMainExecutor(this),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        onSuccess.run();
                    }
                });
        prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
                .setTitle(getString(R.string.app_name))
                .setSubtitle(L10n.text(this, R.string.authenticate))
                .setAllowedAuthenticators(AUTHENTICATORS)
                .build());
    }

    @Override
    protected void onStop() {
        super.onStop();
        stoppedAt = SystemClock.elapsedRealtime();
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (stoppedAt > 0 && lockEnabled() && SystemClock.elapsedRealtime() - stoppedAt > LOCK_AFTER_MS) lock();
    }

    @Override
    protected void onNewIntent(@NonNull Intent intent) {
        super.onNewIntent(intent);
        // Sayfa henüz yüklenmediyse çağrı boşa gider; ekranı o zaman açılıştaki init() gösterir.
        startScreen = intent.getStringExtra(EXTRA_SCREEN);
        webView.evaluateJavascript("window.openStartScreen && openStartScreen()", null);
    }

    @Override
    protected void onDestroy() {
        settings().unregisterOnSharedPreferenceChangeListener(settingsListener);
        root.removeView(webView);
        webView.destroy();
        webView = null;
        super.onDestroy();
    }

    // ---------- Kilit ve yedek ayarları ----------

    private final SharedPreferences.OnSharedPreferenceChangeListener settingsListener = (prefs, key) -> {
        if (webView != null) {
            webView.evaluateJavascript("window.onDeviceSettings && onDeviceSettings("
                    + JSONObject.quote(deviceSettings()) + ")", null);
        }
    };

    private String deviceSettings() {
        SharedPreferences s = settings();
        try {
            return new JSONObject()
                    .put("lock", s.getBoolean(AppSettings.LOCK, false))
                    .put("backupOn", s.contains(AppSettings.BACKUP_URI))
                    .put("backupFolder", s.getString(AppSettings.BACKUP_FOLDER, ""))
                    .put("backupLast", s.getLong(AppSettings.BACKUP_LAST, 0))
                    .put("backupError", s.getString(AppSettings.BACKUP_ERROR, ""))
                    .toString();
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private void releaseBackupFolder() {
        String old = settings().getString(AppSettings.BACKUP_URI, null);
        if (old == null) return;
        try {
            getContentResolver().releasePersistableUriPermission(Uri.parse(old), FOLDER_ACCESS);
        } catch (SecurityException ignored) {
            // İzin zaten kaldırılmış.
        }
    }

    private void useBackupFolder(Uri folder) {
        if (!folder.toString().equals(settings().getString(AppSettings.BACKUP_URI, null))) releaseBackupFolder();
        getContentResolver().takePersistableUriPermission(folder, FOLDER_ACCESS);
        settings().edit()
                .putString(AppSettings.BACKUP_URI, folder.toString())
                .putString(AppSettings.BACKUP_FOLDER, folderName(this, folder))
                .remove(AppSettings.BACKUP_LAST).remove(AppSettings.BACKUP_ERROR).apply();
        BackupWorker.schedule(this);
    }

    private static String folderName(Context context, Uri tree) {
        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        try (Cursor c = context.getContentResolver().query(doc,
                new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception ignored) {
            // Ad okunamazsa genel bir ad gösterilir.
        }
        return L10n.text(context, R.string.chosen_folder);
    }

    // ---------- Kurlar ----------

    private static final String[] RATE_URLS = {
            "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json",
            "https://latest.currency-api.pages.dev/v1/currencies/usd.min.json"
    };

    private static String httpGet(String address) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(address).openConnection();
        conn.setConnectTimeout(10_000);
        conn.setReadTimeout(15_000);
        conn.setRequestProperty("Accept", "application/json");
        try {
            int code = conn.getResponseCode();
            if (code != HttpURLConnection.HTTP_OK) throw new IllegalStateException("HTTP " + code);
            try (InputStream in = conn.getInputStream();
                 ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                    if (out.size() > 2_000_000) throw new IllegalStateException("Yanıt çok büyük");
                }
                return out.toString("UTF-8");
            }
        } finally {
            conn.disconnect();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && fileUploadCallback != null) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
            fileUploadCallback.onReceiveValue(results);
            fileUploadCallback = null;
        } else if (requestCode == BACKUP_FOLDER_REQUEST) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) useBackupFolder(data.getData());
        } else if (requestCode == CREATE_FILE_REQUEST) {
            String content = pendingExportContent;
            pendingExportContent = null;
            if (resultCode != RESULT_OK || data == null || data.getData() == null || content == null) return;
            try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                if (out == null) throw new IllegalStateException("Dosya açılamadı");
                out.write(content.getBytes(StandardCharsets.UTF_8));
                Toast.makeText(this, L10n.text(this, R.string.backup_saved), Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, L10n.text(this, R.string.backup_failed, e.getMessage()), Toast.LENGTH_LONG).show();
            }
        }
    }
}
