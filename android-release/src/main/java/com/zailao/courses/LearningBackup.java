package com.zailao.courses;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

final class LearningBackup {
    static final int MAX_BYTES = 16 * 1024 * 1024;
    private static final int MAX_ENTRIES = 4096;
    private static final String SCHEMA = "fuyan/backup@1";
    private static final Pattern ENTRY = Pattern.compile(
            "^(?:[^/]+/)?(?:backup\\.json|user/(?:[A-Za-z0-9._-]+/)?(?:progress|annotations)\\.json)$");
    private static final Pattern USER_FILE = Pattern.compile(
            "^user/(?:([A-Za-z0-9._-]+)/)?(progress|annotations)\\.json$");

    private LearningBackup() {}

    static void write(OutputStream output, JSONObject data) throws IOException, JSONException {
        if (output == null) throw new IOException("无法写入备份文件。");
        JSONObject meta = data.getJSONObject("meta");
        JSONObject courses = data.getJSONObject("courses");
        try (ZipOutputStream zip = new ZipOutputStream(output)) {
            if (!SCHEMA.equals(meta.optString("schema")) || !"all".equals(meta.optString("kind"))) {
                throw new IOException("备份清单无效。");
            }
            writeJson(zip, "backup.json", meta);
            Iterator<String> ids = courses.keys();
            while (ids.hasNext()) {
                String id = ids.next();
                if (!CourseStore.validId(id)) throw new IOException("备份内有无效的课程编号。");
                JSONObject course = courses.getJSONObject(id);
                writeJson(zip, "user/" + id + "/progress.json", course.getJSONObject("progress"));
                writeJson(zip, "user/" + id + "/annotations.json", course.getJSONObject("annotations"));
            }
        }
    }

    private static void writeJson(ZipOutputStream zip, String name, JSONObject data) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write((data.toString() + "\n").getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    static JSONObject read(InputStream source) throws IOException, JSONException {
        if (source == null) throw new IOException("无法读取备份文件。");
        Map<String, byte[]> files = new HashMap<>();
        int total = 0;
        int count = 0;
        try (ZipInputStream zip = new ZipInputStream(source)) {
            byte[] buffer = new byte[16384];
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if (++count > MAX_ENTRIES) throw new IOException("备份包含过多文件。");
                String name = entry.getName().replace('\\', '/');
                boolean wanted = !entry.isDirectory() && ENTRY.matcher(name).matches();
                ByteArrayOutputStream bytes = wanted ? new ByteArrayOutputStream() : null;
                int size;
                while ((size = zip.read(buffer)) != -1) {
                    total += size;
                    if (total > MAX_BYTES) throw new IOException("备份超过 16 MB 解压限制。");
                    if (bytes != null) bytes.write(buffer, 0, size);
                }
                if (bytes != null && files.put(name, bytes.toByteArray()) != null) {
                    throw new IOException("备份包含重复文件。");
                }
            }
        }
        String manifest = null;
        for (String file : files.keySet()) {
            if (!file.equals("backup.json") && !file.endsWith("/backup.json")) continue;
            if (manifest != null) throw new IOException("备份包含多个清单。");
            manifest = file;
        }
        if (manifest == null) throw new IOException("请选择有效的学习记录备份 ZIP。");
        JSONObject meta = decode(files.get(manifest));
        String kind = meta.optString("kind");
        if (!SCHEMA.equals(meta.optString("schema")) || !("all".equals(kind) || "archive".equals(kind))) {
            throw new IOException("学习记录备份的格式不受支持。");
        }
        String prefix = manifest.substring(0, manifest.length() - "backup.json".length());
        JSONObject courses = new JSONObject();
        for (Map.Entry<String, byte[]> file : files.entrySet()) {
            if (!file.getKey().startsWith(prefix)) continue;
            Matcher name = USER_FILE.matcher(file.getKey().substring(prefix.length()));
            if (!name.matches()) continue;
            String id = "archive".equals(kind) ? meta.optString("id") : name.group(1);
            if (!CourseStore.validId(id)
                    || ("archive".equals(kind) && name.group(1) != null)) continue;
            String type = name.group(2);
            JSONObject data = decode(file.getValue());
            String schema = type.equals("progress") ? "fuyan/progress@1" : "fuyan/notes@1";
            String declaredId = data.optString("archiveId");
            if (!schema.equals(data.optString("schema")) || (!declaredId.isEmpty() && !id.equals(declaredId))) {
                throw new IOException("备份内的课程记录格式不匹配。");
            }
            JSONObject course = courses.optJSONObject(id);
            if (course == null) {
                course = new JSONObject();
                courses.put(id, course);
            }
            course.put(type, data);
        }
        if (courses.length() == 0) throw new IOException("备份里没有可恢复的学习记录。");
        return new JSONObject().put("meta", meta).put("courses", courses);
    }

    private static JSONObject decode(byte[] bytes) throws JSONException {
        String text = new String(bytes, StandardCharsets.UTF_8);
        return new JSONObject(text.startsWith("\uFEFF") ? text.substring(1) : text);
    }
}
