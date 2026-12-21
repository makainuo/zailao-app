package com.zailao.courses;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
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
import java.util.Arrays;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

final class CourseStore {
    private static final String RAW = "https://raw.githubusercontent.com/makainuo/zailao-app/master/fuyan/dist/";
    private static final String CDN = "https://cdn.jsdelivr.net/gh/makainuo/zailao-app@master/fuyan/dist/";
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}");
    private static final Pattern ARCHIVE = Pattern.compile("[A-Za-z0-9._-]+\\.zip");
    private static final int MAX_FILES = 2048;
    private static final long MAX_EXPANDED = 128L * 1024 * 1024;
    private static final int MAX_DOCUMENT = 16 * 1024 * 1024;

    private final File root;
    private volatile JSONObject catalog;

    CourseStore(File filesDir) {
        root = new File(filesDir, "courses");
        File[] entries = root.listFiles();
        if (entries == null) return;
        for (File entry : entries) {
            String name = entry.getName();
            if (name.startsWith(".incoming-")) erase(entry);
            if (!name.startsWith(".previous-")) continue;
            File installed = new File(root, name.substring(".previous-".length()));
            if (installed.isDirectory()) erase(entry);
            else entry.renameTo(installed);
        }
    }

    static boolean validId(String id) {
        return id != null && ID.matcher(id).matches();
    }

    synchronized JSONArray library() {
        SortedMap<String, JSONObject> courses = new TreeMap<>();
        File[] directories = root.listFiles();
        if (directories == null) return new JSONArray();
        for (File directory : directories) {
            if (!validId(directory.getName()) || !directory.isDirectory()) continue;
            try {
                courses.put(directory.getName(), readJson(new File(directory, "manifest.json")));
            } catch (IOException | JSONException ignored) {
                // Keep other installed courses available if one manifest cannot be read.
            }
        }
        return new JSONArray(courses.values());
    }

    synchronized JSONObject course(String id) throws IOException, JSONException {
        File directory = directory(id);
        return new JSONObject()
                .put("manifest", readJson(new File(directory, "manifest.json")))
                .put("questions", questions(directory));
    }

    static JSONObject structured(File folder) throws IOException,JSONException {
        File data=new File(folder,"content.json");return data.isFile()?readJson(data):null;
    }
    synchronized JSONObject structured(String id)throws IOException,JSONException{return structured(directory(id));}
    synchronized String content(String id) throws IOException {
        return readText(new File(directory(id), "content.html"));
    }

    synchronized FileInputStream asset(String id, String relative) throws IOException {
        File directory = new File(directory(id), "assets");
        return new FileInputStream(inside(directory, relative));
    }

    JSONObject onlineCatalog() throws IOException, JSONException {
        try {
            catalog = fetchCatalog(RAW);
        } catch (IOException | JSONException primaryFailed) {
            catalog = fetchCatalog(CDN);
        }
        return catalog;
    }

    private static JSONObject fetchCatalog(String base) throws IOException, JSONException {
        HttpURLConnection connection = connect(base + "archives.json");
        try (InputStream input = connection.getInputStream()) {
            JSONObject result = new JSONObject(readText(input));
            if (!"fuyan/catalog@1".equals(result.optString("schema"))) {
                throw new IOException("在线课程库格式无法识别。");
            }
            result.getJSONArray("archives");
            return result;
        } finally {
            connection.disconnect();
        }
    }

    JSONObject download(String id, String listedVersion, String localVersion) throws IOException, JSONException {
        JSONObject entry = catalogEntry(id);
        if (localVersion == null || !entry.getString("version").equals(listedVersion)) {
            throw new CourseChanged();
        }
        String url = entry.getString("url");
        String filename = url.substring(url.lastIndexOf('/') + 1);
        if ((!url.equals(RAW + filename) && !url.equals(CDN + filename))
                || !ARCHIVE.matcher(filename).matches()) {
            throw new IOException("课程下载地址不属于在线课程库。");
        }
        try {
            return downloadFrom(RAW + filename, id, listedVersion, localVersion);
        } catch (CourseChanged stale) {
            throw stale;
        } catch (IOException primaryFailed) {
            return downloadFrom(CDN + filename, id, listedVersion, localVersion);
        }
    }

    private JSONObject catalogEntry(String id) throws IOException, JSONException {
        if (!validId(id)) throw new IOException("课程编号无效。");
        JSONObject snapshot = catalog;
        if (snapshot == null) snapshot = onlineCatalog();
        JSONArray entries = snapshot.getJSONArray("archives");
        for (int i = 0; i < entries.length(); i++) {
            JSONObject entry = entries.getJSONObject(i);
            if (id.equals(entry.optString("id"))) return entry;
        }
        throw new IOException("在线课程库没有这门课。");
    }

    private JSONObject downloadFrom(String url, String id, String version, String localVersion)
            throws IOException, JSONException {
        HttpURLConnection connection = connect(url);
        try (InputStream stream = connection.getInputStream()) {
            return install(stream, id, version, localVersion);
        } finally {
            connection.disconnect();
        }
    }

    JSONObject importZip(InputStream input) throws IOException, JSONException {
        if (input == null) throw new IOException("无法打开所选文件。");
        return install(input, null, null, null);
    }

    private JSONObject install(InputStream input, String expectedId, String expectedVersion,
                               String localVersion)
            throws IOException, JSONException {
        if (!root.isDirectory() && !root.mkdirs() && !root.isDirectory()) {
            throw new IOException("无法创建课程存储目录。");
        }
        File staging = Files.createTempDirectory(root.toPath(), ".incoming-").toFile();
        try {
            unpack(input, staging);
            File packageRoot = manifestRoot(staging);
            JSONObject manifest = readJson(new File(packageRoot, "manifest.json"));
            String id = manifest.optString("id");
            if (!"fuyan/archive@1".equals(manifest.optString("schema")) || !validId(id)
                    || manifest.optString("title").trim().isEmpty()
                    || !new File(packageRoot, "content.html").isFile()
                    || (!packageRoot.equals(staging) && !id.equals(packageRoot.getName()))) {
                throw new IOException("请选择包含 manifest.json 和 content.html 的课程存档。");
            }
            if (expectedId != null && (!expectedId.equals(id)
                    || !expectedVersion.equals(manifest.optString("version")))) {
                throw new IOException("下载的存档版本和在线清单不一致。");
            }
            if (new File(packageRoot, "content.html").length() > MAX_DOCUMENT) {
                throw new IOException("课程正文超过大小限制。");
            }
            NativeImport.validate(manifest,readText(new File(packageRoot,"content.html")),questions(packageRoot),structured(packageRoot),packageRoot);
            activate(packageRoot, id, localVersion);
            return manifest;
        } finally {
            erase(staging);
        }
    }

    private synchronized void activate(File incoming, String id, String localVersion)
            throws IOException, JSONException {
        File target = directory(id);
        File previous = new File(root, ".previous-" + id);
        if (previous.exists() && !target.exists() && !previous.renameTo(target)) {
            throw new IOException("无法恢复原课程。");
        }
        if (localVersion != null) {
            File manifest = new File(target, "manifest.json");
            String installedVersion = manifest.isFile() ? readJson(manifest).optString("version") : "";
            if (!localVersion.equals(installedVersion)) throw new CourseChanged();
        }
        erase(previous);
        if (target.exists() && !target.renameTo(previous)) throw new IOException("无法更新课程。");
        if (!incoming.renameTo(target)) {
            if (previous.exists()) previous.renameTo(target);
            throw new IOException("课程写入失败。");
        }
        erase(previous);
    }

    private static final class CourseChanged extends IOException {
        CourseChanged() {
            super("课程版本已变化，请刷新课程库后重试。");
        }
    }

    private File directory(String id) throws IOException {
        if (!validId(id)) throw new IOException("课程编号无效。");
        return new File(root, id);
    }

    private static JSONArray questions(File directory) throws IOException, JSONException {
        File file = new File(directory, "questions.json");
        if (!file.exists()) return new JSONArray();
        JSONObject data = readJson(file);
        if (!"fuyan/questions@1".equals(data.optString("schema"))) {
            throw new IOException("课程题库格式无法识别。");
        }
        return data.getJSONArray("questions");
    }

    private static File manifestRoot(File staging) throws IOException {
        if (new File(staging, "manifest.json").isFile()) return staging;
        File[] roots = staging.listFiles(file -> file.isDirectory() && !file.getName().equals("__MACOSX")
                && new File(file, "manifest.json").isFile());
        if (roots == null || roots.length != 1) throw new IOException("压缩包内找不到唯一的课程存档。");
        return roots[0];
    }

    private static void unpack(InputStream input, File staging) throws IOException {
        int count = 0;
        long total = 0;
        byte[] buffer = new byte[16384];
        try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(input))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if (++count > MAX_FILES) throw new IOException("课程压缩包包含过多文件。");
                File file = inside(staging, entry.getName());
                File parent = entry.isDirectory() ? file : file.getParentFile();
                if (!parent.isDirectory() && !parent.mkdirs()) throw new IOException("无法解压课程目录。");
                if (entry.isDirectory()) continue;
                if (!file.createNewFile()) throw new IOException("压缩包存在重复文件。");
                try (FileOutputStream output = new FileOutputStream(file)) {
                    int size;
                    while ((size = zip.read(buffer)) != -1) {
                        total += size;
                        if (total > MAX_EXPANDED) throw new IOException("课程存档超过解压大小限制。");
                        output.write(buffer, 0, size);
                    }
                }
            }
        }
    }

    static File inside(File directory, String relative) throws IOException {
        if (relative.startsWith("/") || relative.contains("\\")
                || Arrays.asList(relative.split("/")).contains("..")) {
            throw new IOException("课程文件路径无效。");
        }
        File file = new File(directory, relative).getCanonicalFile();
        if (!file.getPath().startsWith(directory.getCanonicalPath() + File.separator)) {
            throw new IOException("课程文件路径无效。");
        }
        return file;
    }

    private static HttpURLConnection connect(String url) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(7000);
        connection.setReadTimeout(12000);
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        if (connection.getResponseCode() == HttpURLConnection.HTTP_OK) return connection;
        connection.disconnect();
        throw new IOException("课程库暂时无法访问，请稍后重试。");
    }

    private static JSONObject readJson(File file) throws IOException, JSONException {
        return new JSONObject(readText(file));
    }

    private static String readText(File file) throws IOException {
        try (InputStream input = new FileInputStream(file)) {
            return readText(input);
        }
    }

    private static String readText(InputStream input) throws IOException {
        ByteArrayOutputStream result = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int size;
        while ((size = input.read(buffer)) != -1) {
            if (result.size() + size > MAX_DOCUMENT) throw new IOException("课程文件超过大小限制。");
            result.write(buffer, 0, size);
        }
        String text = new String(result.toByteArray(), StandardCharsets.UTF_8);
        return text.startsWith("\uFEFF") ? text.substring(1) : text;
    }

    private static void erase(File file) {
        File[] children = file.listFiles();
        if (children != null) {
            for (File child : children) erase(child);
        }
        file.delete();
    }
}
