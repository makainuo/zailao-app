package com.zailao.courses;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URLConnection;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final String APP_HOST = "app.zailao.local";
    private static final String CONTENT_HOST = "course.zailao.local";
    private static final String APP_URL = "https://" + APP_HOST + "/";
    private static final int PICK_ARCHIVE = 41;
    private static final int ALLOW_APP_INSTALL = 42;
    private static final int EXPORT_LEARNING = 43;
    private static final int IMPORT_LEARNING = 44;
    private static final Pattern END_HEAD = Pattern.compile("</head\\s*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern REVIEW_BOARD = Pattern.compile("class=[\"'][^\"']*\\breview-board\\b");
    private static final String APP_POLICY = "default-src 'none'; script-src 'self'; "
            + "style-src 'self'; img-src 'self'; connect-src 'self'; frame-src https://"
            + CONTENT_HOST + "; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
    private static final ExecutorService IMPORTS = Executors.newSingleThreadExecutor();
    private static CourseStore store;
    private static AppUpdate updates;
    private WebView web;
    private WebMessagePort backupPort;
    private JSONObject pendingBackup;
    private boolean backupPickerOpen;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (store == null) store = new CourseStore(getFilesDir());
        if (updates == null) updates = new AppUpdate(getApplicationContext());
        web = new WebView(this);
        setAppearance(getPreferences(MODE_PRIVATE).getString("theme", "light"));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        web.setWebViewClient(new LocalClient());
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
        setContentView(web);
        if (state == null || web.restoreState(state) == null) web.loadUrl(APP_URL);
    }

    @Override
    protected void onStart() {
        super.onStart();
        updates.checkOnForeground();
        web.evaluateJavascript("window.zailaoAppForeground && window.zailaoAppForeground()", null);
    }

    @Override
    protected void onDestroy() {
        if (backupPort != null) backupPort.close();
        super.onDestroy();
    }

    private void setAppearance(String theme) {
        boolean dark = "dark".equals(theme);
        boolean paper = "paper".equals(theme);
        int background = dark ? Color.rgb(23, 21, 32)
                : paper ? Color.rgb(246, 239, 228) : Color.rgb(244, 243, 249);
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(background);
        getWindow().getDecorView().setSystemUiVisibility(dark ? 0
                : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        web.setBackgroundColor(background);
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        web.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.zailaoBack && window.zailaoBack()", result -> {
            if (!"true".equals(result)) finish();
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == EXPORT_LEARNING || requestCode == IMPORT_LEARNING) {
            finishBackupPicker(requestCode, resultCode == RESULT_OK && data != null ? data.getData() : null);
            return;
        }
        if (requestCode == ALLOW_APP_INSTALL) {
            if (getPackageManager().canRequestPackageInstalls()) installUpdate();
            else updateNotice("允许本应用安装更新后，可以回来继续安装。");
            return;
        }
        if (requestCode != PICK_ARCHIVE) return;
        if (resultCode != RESULT_OK || data == null || data.getData() == null) {
            sendImportResult("null", null);
            return;
        }
        Uri uri = data.getData();
        IMPORTS.execute(() -> {
            try (InputStream source = getContentResolver().openInputStream(uri)) {
                sendImportResult(store.importZip(source).toString(), null);
            } catch (IOException | JSONException | SecurityException error) {
                sendImportResult("null", error instanceof SecurityException
                        ? "无法读取选中的文件。" : message(error));
            }
        });
    }

    private void connectBackupPort() {
        if (backupPort != null) backupPort.close();
        WebMessagePort[] ports = web.createWebMessageChannel();
        backupPort = ports[0];
        backupPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override
            public void onMessage(WebMessagePort port, WebMessage message) {
                openBackupPicker(message.getData());
            }
        });
        web.postWebMessage(new WebMessage("zailao-learning@1", new WebMessagePort[]{ports[1]}), Uri.parse(APP_URL));
    }

    private void openBackupPicker(String command) {
        if (backupPickerOpen || isDestroyed()) return;
        try {
            if (command == null || command.getBytes(StandardCharsets.UTF_8).length > LearningBackup.MAX_BYTES) {
                throw new IOException("学习记录超过备份大小限制。");
            }
            JSONObject request = new JSONObject(command);
            String action = request.optString("action");
            Intent intent;
            int requestCode;
            switch (action) {
                case "export":
                    pendingBackup = request.getJSONObject("backup");
                    intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.setType("application/zip");
                    intent.putExtra(Intent.EXTRA_TITLE, "再捞我一下-学习记录.zip");
                    requestCode = EXPORT_LEARNING;
                    break;
                case "import":
                    intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.setType("*/*");
                    requestCode = IMPORT_LEARNING;
                    break;
                default:
                    throw new IOException("无法识别备份操作。");
            }
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            backupPickerOpen = true;
            startActivityForResult(intent, requestCode);
        } catch (ActivityNotFoundException | IOException | JSONException failure) {
            pendingBackup = null;
            backupPickerOpen = false;
            sendBackupResponse("error", null, message(failure));
        }
    }

    private void finishBackupPicker(int action, Uri file) {
        JSONObject export = pendingBackup;
        pendingBackup = null;
        if (file == null) {
            backupPickerOpen = false;
            sendBackupResponse("cancelled", null, "");
            return;
        }
        IMPORTS.execute(() -> {
            try {
                if (action == EXPORT_LEARNING) {
                    if (export == null) throw new IOException("这次导出已中断，请重新导出。");
                    try (OutputStream output = getContentResolver().openOutputStream(file, "wt")) {
                        LearningBackup.write(output, export);
                    }
                    sendBackupResponse("exported", null, "");
                } else {
                    try (InputStream input = getContentResolver().openInputStream(file)) {
                        sendBackupResponse("preview", LearningBackup.read(input), "");
                    }
                }
            } catch (IOException | JSONException | SecurityException error) {
                String reason = message(error);
                if (error instanceof JSONException || reason.startsWith("操作未完成")) {
                    reason = action == EXPORT_LEARNING ? "无法写入学习记录备份。" : "无法读取学习记录备份。";
                }
                sendBackupResponse("error", null, reason);
            }
        });
    }

    private void sendBackupResponse(String result, JSONObject backup, String error) {
        runOnUiThread(() -> {
            backupPickerOpen = false;
            if (isDestroyed() || backupPort == null) return;
            try {
                JSONObject response = new JSONObject().put("result", result).put("error", error);
                if (backup != null) response.put("backup", backup);
                backupPort.postMessage(new WebMessage(response.toString()));
            } catch (JSONException | IllegalStateException ignored) {
                // A pending picker can outlive its WebView; a new page can retry.
            }
        });
    }

    private void sendImportResult(String manifest, String error) {
        runOnUiThread(() -> {
            if (isDestroyed()) return;
            String reason = error == null ? "null" : JSONObject.quote(error);
            web.evaluateJavascript("window.zailaoImported && window.zailaoImported("
                    + manifest + "," + reason + ")", null);
        });
    }

    private void pickArchive() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        try {
            startActivityForResult(intent, PICK_ARCHIVE);
        } catch (android.content.ActivityNotFoundException unavailable) {
            sendImportResult("null", "系统文件选择器不可用。");
        }
    }

    private void installUpdate() {
        if (isDestroyed()) return;
        if (!updates.ready()) {
            updateNotice("更新包已失效，请重新检查和下载。");
            return;
        }
        try {
            if (!getPackageManager().canRequestPackageInstalls()) {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.fromParts("package", getPackageName(), null));
                startActivityForResult(settings, ALLOW_APP_INSTALL);
                return;
            }
            Uri apk = UpdateApkProvider.uri(this);
            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(apk, AppUpdate.APK_TYPE);
            install.setClipData(ClipData.newRawUri("再捞我一下更新包", apk));
            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(install);
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            updateNotice("系统无法打开安装程序，请检查安装权限。");
        }
    }

    private void updateNotice(String message) {
        web.evaluateJavascript("window.zailaoUpdateNotice && window.zailaoUpdateNotice("
                + JSONObject.quote(message) + ")", null);
    }

    private final class LocalClient extends WebViewClient {
        @Override
        public void onPageFinished(WebView view, String url) {
            if (!isDestroyed() && APP_URL.equals(url)) connectBackupPort();
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (request.isForMainFrame() && local(uri, APP_HOST) && "/import".equals(uri.getPath())) {
                pickArchive();
                return true;
            }
            return request.isForMainFrame()
                    ? !(local(uri, APP_HOST) && "/".equals(uri.getPath()))
                    : !(local(uri, CONTENT_HOST) && uri.getPath() != null
                            && uri.getPath().matches("/read/[^/]+/content\\.html"));
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String path = uri.getPath();
            boolean api = local(uri, APP_HOST) && path != null && path.startsWith("/api/");
            try {
                if (api) return handleApi(request, path);
                if (!"GET".equals(request.getMethod()) || path == null) return blocked();
                if (local(uri, APP_HOST)) return appAsset(path);
                if (local(uri, CONTENT_HOST)) return readerAsset(path);
            } catch (IOException | JSONException error) {
                if (api) return json(400, "Bad Request", "{\"error\":" + JSONObject.quote(message(error)) + "}");
                return text(404, "Not Found", "text/plain", "文件无法打开。", "default-src 'none'");
            }
            return blocked();
        }
    }

    private static boolean local(Uri uri, String host) {
        return "https".equals(uri.getScheme()) && host.equals(uri.getHost())
                && uri.getPort() == -1 && uri.getUserInfo() == null;
    }

    private WebResourceResponse handleApi(WebResourceRequest request, String path)
            throws IOException, JSONException {
        boolean trusted = false;
        for (Map.Entry<String, String> header : request.getRequestHeaders().entrySet()) {
            if (header.getKey().equalsIgnoreCase("x-zailao-app") && "1".equals(header.getValue())) {
                trusted = true;
                break;
            }
        }
        if (!trusted) return blocked();
        if (path.startsWith("/api/updates/")) return updateApi(path, request.getMethod());
        String id = request.getUrl().getQueryParameter("id");
        if (path.equals("/api/install") && "POST".equals(request.getMethod())) {
            Uri requestUrl = request.getUrl();
            return json(200, "OK", store.download(id, requestUrl.getQueryParameter("version"),
                    requestUrl.getQueryParameter("from")).toString());
        }
        if (path.equals("/api/appearance") && "POST".equals(request.getMethod())) {
            String theme = request.getUrl().getQueryParameter("theme");
            if (theme == null || !theme.matches("light|paper|dark")) return blocked();
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                getPreferences(MODE_PRIVATE).edit().putString("theme", theme).apply();
                setAppearance(theme);
            });
            return json(200, "OK", "{}");
        }
        if (!"GET".equals(request.getMethod())) return blocked();
        switch (path) {
            case "/api/library":
                return json(200, "OK", store.library().toString());
            case "/api/catalog":
                return json(200, "OK", store.onlineCatalog().toString());
            case "/api/course":
                return json(200, "OK", store.course(id).toString());
            case "/api/content":
                return json(200, "OK", new JSONObject().put("html", store.content(id)).toString());
            default:
                return blocked();
        }
    }

    private WebResourceResponse updateApi(String path, String method) throws IOException, JSONException {
        if ("GET".equals(method) && path.equals("/api/updates/status")) {
            return json(200, "OK", updates.status().toString());
        }
        if (!"POST".equals(method)) return blocked();
        switch (path) {
            case "/api/updates/check":
                updates.check();
                break;
            case "/api/updates/download":
                updates.download();
                break;
            case "/api/updates/install":
                if (!updates.ready()) throw new IOException("请先下载更新。");
                runOnUiThread(this::installUpdate);
                break;
            default:
                return blocked();
        }
        return json(200, "OK", updates.status().toString());
    }

    private WebResourceResponse appAsset(String path) throws IOException {
        if ("/".equals(path)) path = "/index.html";
        if (path.matches("/brand/(logo\\.svg|subjects/[a-z]+\\.svg)")) {
            return stream("image/svg+xml", getAssets().open(path.substring(1)), APP_POLICY);
        }
        if (!path.matches("/(index\\.html|app\\.css|(app|study|quiz|search|content-index|update|records|learning-backup)\\.js)")) return blocked();
        return stream(mime(path), getAssets().open("mobile" + path), APP_POLICY);
    }

    private WebResourceResponse readerAsset(String path) throws IOException {
        if (path.matches("/content/(runtime\\.js|overlay(-b)?\\.css)")) {
            return stream(mime(path), getAssets().open(path.substring(1)), null);
        }
        if (path.matches("/mobile/(reader\\.css|(reader|content-index)\\.js)")) {
            return stream(mime(path), getAssets().open(path.substring(1)), null);
        }
        String[] parts = path.split("/", 5);
        if (parts.length == 4 && parts[1].equals("read") && parts[3].equals("content.html")) {
            return readerDocument(store.content(parts[2]));
        }
        if (parts.length == 5 && parts[1].equals("read") && parts[3].equals("assets")) {
            String type = mime(parts[4]);
            if (type.startsWith("image/") || type.startsWith("font/") || type.equals("text/css")) {
                return stream(type, store.asset(parts[2], parts[4]), "default-src 'none'");
            }
        }
        return blocked();
    }

    private static WebResourceResponse readerDocument(String original) {
        String nonce = UUID.randomUUID().toString();
        String overlay = REVIEW_BOARD.matcher(original).find() ? ""
                : "<link rel=\"stylesheet\" href=\"/content/overlay-b.css\">";
        String tags = "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
                + "<link rel=\"stylesheet\" href=\"/content/overlay.css\">"
                + overlay
                + "<link rel=\"stylesheet\" href=\"/mobile/reader.css\">"
                + "<script defer nonce=\"" + nonce + "\" src=\"/content/runtime.js\"></script>"
                + "<script defer nonce=\"" + nonce + "\" src=\"/mobile/content-index.js\"></script>"
                + "<script defer nonce=\"" + nonce + "\" src=\"/mobile/reader.js\"></script>";
        Matcher endHead = END_HEAD.matcher(original);
        String html = endHead.find() ? original.substring(0, endHead.start()) + tags
                + original.substring(endHead.start()) : "<!doctype html><head>" + tags + "</head>" + original;
        String origin = "https://" + CONTENT_HOST;
        String policy = "default-src 'none'; script-src 'nonce-" + nonce
                + "'; style-src " + origin + " 'unsafe-inline'; img-src " + origin
                + " data:; font-src " + origin + " data:; base-uri 'none'; form-action 'none'; "
                + "frame-ancestors https://" + APP_HOST;
        return text(200, "OK", "text/html", html, policy);
    }

    private static String mime(String path) {
        String value = path.toLowerCase(Locale.ROOT);
        if (value.endsWith(".js")) return "text/javascript";
        if (value.endsWith(".css")) return "text/css";
        if (value.endsWith(".svg")) return "image/svg+xml";
        if (value.endsWith(".woff2")) return "font/woff2";
        if (value.endsWith(".woff")) return "font/woff";
        if (value.endsWith(".webp")) return "image/webp";
        if (value.endsWith(".avif")) return "image/avif";
        String type = URLConnection.guessContentTypeFromName(value);
        return type == null ? "application/octet-stream" : type;
    }

    private static WebResourceResponse blocked() {
        return text(403, "Forbidden", "text/plain", "", "default-src 'none'");
    }

    private static WebResourceResponse json(int code, String status, String value) {
        return text(code, status, "application/json", value, "default-src 'none'");
    }

    private static WebResourceResponse text(int code, String status, String type, String value, String policy) {
        return response(code, status, type,
                new ByteArrayInputStream(value.getBytes(StandardCharsets.UTF_8)), policy);
    }

    private static WebResourceResponse stream(String type, InputStream input, String policy) {
        return response(200, "OK", type, input, policy);
    }

    private static WebResourceResponse response(int code, String status, String type, InputStream input, String policy) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        if (policy != null) headers.put("Content-Security-Policy", policy);
        String encoding = type.startsWith("text/") || type.equals("application/json") ? "UTF-8" : null;
        return new WebResourceResponse(type, encoding, code, status, headers, input);
    }

    private static String message(Exception error) {
        String text = error.getMessage();
        if (text != null && text.codePoints().anyMatch(c -> c >= 0x4e00 && c <= 0x9fff)) return text;
        return "操作未完成，请检查网络或确认文件是有效的课程存档。";
    }
}
