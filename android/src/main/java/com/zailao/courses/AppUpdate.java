package com.zailao.courses;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class AppUpdate {
    static final String APK_NAME = "zailao-update.apk";
    static final String APK_TYPE = "application/vnd.android.package-archive";
    private static final String REPOSITORY = "makainuo/zailao-app";
    private static final String RELEASES = "https://api.github.com/repos/" + REPOSITORY + "/releases?per_page=100";
    private static final String DOWNLOADS = "https://github.com/" + REPOSITORY + "/releases/download/";
    private static final Pattern TAG = Pattern.compile("android-v(\\d{1,6}\\.\\d{1,6}\\.\\d{1,6})");
    private static final Pattern DIGEST = Pattern.compile("sha256:([a-f0-9]{64})");
    private static final long MAX_APK = 96L * 1024 * 1024;
    private static final int MAX_RESPONSE = 4 * 1024 * 1024;
    private static final long FOREGROUND_RECHECK_MS = 15 * 60 * 1000L;
    private static final long FAILED_RECHECK_MS = 60 * 1000L;

    private final Context context;
    private final File apk;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private Release release;
    private String phase = "idle";
    private String error = "";
    private long received;
    private long nextForegroundCheck;

    AppUpdate(Context context) {
        this.context = context;
        apk = new File(context.getCacheDir(), APK_NAME);
    }

    synchronized JSONObject status() throws JSONException {
        JSONObject data = new JSONObject()
                .put("current", BuildConfig.VERSION_NAME)
                .put("phase", phase)
                .put("error", error)
                .put("received", received);
        if (release != null) {
            data.put("version", release.version).put("size", release.size);
        }
        return data;
    }

    synchronized void checkOnForeground() {
        if (SystemClock.elapsedRealtime() >= nextForegroundCheck) check();
    }

    synchronized void check() {
        if (phase.equals("checking") || phase.equals("downloading")) return;
        nextForegroundCheck = SystemClock.elapsedRealtime() + FOREGROUND_RECHECK_MS;
        phase = "checking";
        error = "";
        received = 0;
        executor.execute(() -> {
            try {
                checked(newestRelease());
            } catch (IOException | JSONException | RuntimeException failure) {
                synchronized (this) {
                    nextForegroundCheck = SystemClock.elapsedRealtime() + FAILED_RECHECK_MS;
                    fail("暂时无法检查更新。请确认网络能访问 GitHub 后重试。");
                }
            }
        });
    }

    private void checked(Release candidate) throws IOException {
        boolean cached = candidate != null && isVerifiedCache(candidate);
        synchronized (this) {
            release = candidate;
            phase = candidate == null ? "current" : cached ? "ready" : "available";
            if (cached) received = candidate.size;
        }
    }

    synchronized void download() throws IOException {
        if (phase.equals("checking") || phase.equals("downloading") || phase.equals("ready")) return;
        if (release == null) throw new IOException("请先检查应用更新。");
        Release candidate = release;
        phase = "downloading";
        error = "";
        received = 0;
        executor.execute(() -> {
            try {
                downloadVerified(candidate);
                synchronized (this) {
                    phase = "ready";
                }
            } catch (InvalidPackage failure) {
                fail(failure.getMessage());
            } catch (IOException | RuntimeException failure) {
                fail("更新下载未完成，请重试。");
            }
        });
    }

    synchronized boolean ready() {
        return phase.equals("ready") && release != null && apk.length() == release.size;
    }

    private synchronized void fail(String message) {
        phase = "error";
        error = message;
    }

    private static Release newestRelease() throws IOException, JSONException {
        HttpURLConnection connection = open(new URL(RELEASES), "application/vnd.github+json");
        try (InputStream input = connection.getInputStream()) {
            ByteArrayOutputStream response = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (response.size() + count > MAX_RESPONSE) throw new IOException("Release list too large");
                response.write(buffer, 0, count);
            }
            JSONArray entries = new JSONArray(new String(response.toByteArray(), StandardCharsets.UTF_8));
            Release best = null;
            for (int i = 0; i < entries.length(); i++) {
                JSONObject entry = entries.optJSONObject(i);
                if (entry == null || entry.optBoolean("draft")) continue;
                Matcher tag = TAG.matcher(entry.optString("tag_name"));
                if (!tag.matches()) continue;
                String version = tag.group(1);
                if (compare(version, BuildConfig.VERSION_NAME) <= 0
                        || (best != null && compare(version, best.version) <= 0)) continue;
                Release release = fromAssets(entry.optJSONArray("assets"), tag.group(0), version);
                if (release != null) best = release;
            }
            return best;
        } finally {
            connection.disconnect();
        }
    }

    private static Release fromAssets(JSONArray assets, String tag, String version) {
        if (assets == null) return null;
        String name = "zailao-android-v" + version + ".apk";
        String url = DOWNLOADS + tag + "/" + name;
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.optJSONObject(i);
            if (asset == null || !name.equals(asset.optString("name"))
                    || !"uploaded".equals(asset.optString("state"))
                    || !url.equals(asset.optString("browser_download_url"))) continue;
            long size = asset.optLong("size");
            Matcher digest = DIGEST.matcher(asset.optString("digest"));
            if (size > 0 && size <= MAX_APK && digest.matches()) {
                return new Release(version, url, digest.group(1), size);
            }
        }
        return null;
    }

    private static int compare(String left, String right) {
        String[] x = left.split("\\.");
        String[] y = right.split("\\.");
        for (int i = 0; i < 3; i++) {
            int order = Integer.compare(Integer.parseInt(x[i]), Integer.parseInt(y[i]));
            if (order != 0) return order;
        }
        return 0;
    }

    private boolean isVerifiedCache(Release candidate) throws IOException {
        if (!apk.isFile() || apk.length() != candidate.size) return false;
        MessageDigest digest = sha256();
        try (InputStream input = new FileInputStream(apk)) {
            byte[] buffer = new byte[16384];
            int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        if (!hex(digest.digest()).equals(candidate.hash)) return false;
        try {
            validateApk(apk, candidate.version);
            return true;
        } catch (InvalidPackage badPackage) {
            return false;
        }
    }

    private void downloadVerified(Release candidate) throws IOException {
        File partial = new File(apk.getParentFile(), "zailao-update.partial.apk");
        try {
            HttpURLConnection connection = open(new URL(candidate.url), APK_TYPE);
            try (InputStream input = connection.getInputStream();
                 FileOutputStream output = new FileOutputStream(partial)) {
                MessageDigest digest = sha256();
                byte[] buffer = new byte[32768];
                long total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > candidate.size) throw badDownload();
                    digest.update(buffer, 0, count);
                    output.write(buffer, 0, count);
                    synchronized (this) {
                        received = total;
                    }
                }
                if (total != candidate.size || !hex(digest.digest()).equals(candidate.hash)) throw badDownload();
            } finally {
                connection.disconnect();
            }
            validateApk(partial, candidate.version);
            Files.move(partial.toPath(), apk.toPath(),
                    StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            partial.delete();
        }
    }

    @SuppressWarnings("deprecation")
    private void validateApk(File file, String version) throws IOException {
        PackageManager manager = context.getPackageManager();
        int signers = Build.VERSION.SDK_INT >= 28
                ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo next = manager.getPackageArchiveInfo(file.getPath(), signers);
        if (next == null || !context.getPackageName().equals(next.packageName)
                || !version.equals(next.versionName) || versionCode(next) <= BuildConfig.VERSION_CODE) {
            throw new InvalidPackage("安装包的应用或版本与发布信息不匹配。");
        }
        try {
            PackageInfo current = manager.getPackageInfo(context.getPackageName(), signers);
            Signature[] installed = signatures(current);
            Signature[] downloaded = signatures(next);
            if (installed == null || downloaded == null || installed.length == 0
                    || !new HashSet<>(Arrays.asList(installed)).equals(new HashSet<>(Arrays.asList(downloaded)))) {
                throw new InvalidPackage("更新包签名与当前应用不一致。");
            }
        } catch (PackageManager.NameNotFoundException impossible) {
            throw new IOException("Cannot resolve installed application", impossible);
        }
    }

    @SuppressWarnings("deprecation")
    private static long versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    @SuppressWarnings("deprecation")
    private static Signature[] signatures(PackageInfo info) {
        if (Build.VERSION.SDK_INT < 28) return info.signatures;
        return info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
    }

    private static HttpURLConnection open(URL url, String accept) throws IOException {
        for (int redirect = 0; redirect < 5; redirect++) {
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) || url.getPort() != -1 || url.getUserInfo() != null
                    || !Arrays.asList("api.github.com", "github.com", "release-assets.githubusercontent.com",
                            "objects.githubusercontent.com").contains(host)) break;
            HttpURLConnection connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(20000);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", accept);
            connection.setRequestProperty("User-Agent", "ZaiLao-Android/" + BuildConfig.VERSION_NAME);
            boolean handedOff = false;
            try {
                int status = connection.getResponseCode();
                if (status == HttpURLConnection.HTTP_OK) {
                    handedOff = true;
                    return connection;
                }
                String location = connection.getHeaderField("Location");
                if (status < 300 || status >= 400 || location == null) break;
                url = new URL(url, location);
            } finally {
                if (!handedOff) connection.disconnect();
            }
        }
        throw new IOException("GitHub response unavailable");
    }

    private static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException impossible) {
            throw new AssertionError(impossible);
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder value = new StringBuilder(bytes.length * 2);
        for (byte item : bytes) value.append(String.format(Locale.ROOT, "%02x", item & 0xff));
        return value.toString();
    }

    private static InvalidPackage badDownload() {
        return new InvalidPackage("更新包校验失败，请重新下载。");
    }

    private static final class InvalidPackage extends IOException {
        InvalidPackage(String message) {
            super(message);
        }
    }

    private static final class Release {
        final String version;
        final String url;
        final String hash;
        final long size;

        Release(String version, String url, String hash, long size) {
            this.version = version;
            this.url = url;
            this.hash = hash;
            this.size = size;
        }
    }
}
