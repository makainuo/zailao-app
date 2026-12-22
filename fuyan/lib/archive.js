/**
 * 再捞我一下 · 存档管理
 * 导入（文件夹 / zip）、导出 zip、删除、内容文档拼装
 */
'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const winps = require('./winps');
const backupLib = require('./backup');
const { cmpVersion } = require('./update');
const archiveWrites = new Set();

const RUNTIME_TAGS = `
<link rel="stylesheet" href="/content/overlay.css">
<link rel="stylesheet" href="/content/overlay-b.css">
<style id="fuyan-host-fix">
  /* 宿主环境修正：iframe 内不需要站点自己的滚动条样式 */
  html{scrollbar-width:thin}
  ::selection{background:rgba(15,118,110,.22)}
</style>
`;

/** 每次响应一个随机 nonce：CSP 只放行带这个 nonce 的 runtime.js，存档自带的脚本一律不执行 */
function newNonce() {
  return crypto.randomBytes(16).toString('base64').replace(/[+/=]/g, '');
}

function runtimeScript(nonce) {
  return `\n<script src="/content/runtime.js" nonce="${nonce}"></script>\n`;
}

async function findManifestRoot(dir) {
  const direct = path.join(dir, 'manifest.json');
  if (fs.existsSync(direct)) return dir;
  let names = [];
  try {
    names = await fsp.readdir(dir);
  } catch (_) {}
  const subs = [];
  for (const n of names) {
    const p = path.join(dir, n);
    try {
      if ((await fsp.stat(p)).isDirectory() && fs.existsSync(path.join(p, 'manifest.json'))) subs.push(p);
    } catch (_) {}
  }
  if (subs.length === 1) return subs[0];
  throw new Error('这个文件夹里没有找到 manifest.json（不是有效存档）');
}

async function validateArchiveDir(dir) {
  const m = await store.readJSON(path.join(dir, 'manifest.json'), null);
  if (!m) throw new Error('manifest.json 解析失败');
  if (!m.schema || !String(m.schema).startsWith('fuyan/archive')) {
    throw new Error('不是再捞我一下存档（schema 不匹配）');
  }
  if (!fs.existsSync(path.join(dir, 'content.html'))) throw new Error('缺少 content.html');
  if (!m.id) throw new Error('manifest 缺少 id');
  store.safeId(m.id); // 非法 id（含 . / .. / 目录分隔符）直接抛错
  return m;
}

/** 断言 target 严格位于 root 之内（防 id 穿越） */
function assertInside(root, target) {
  const rel = path.relative(path.resolve(root), path.resolve(target));
  if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) {
    throw new Error('存档路径非法：' + target);
  }
  return target;
}

/** 导入：src 为文件夹或 .zip；返回 manifest */
async function importArchive(src, { mode = 'replace', expected } = {}) {
  if (!src || !fs.existsSync(src)) throw new Error('路径不存在：' + src);
  const st = await fsp.stat(src);
  let workDir = src;
  let tmpDir = null;
  try {
    if (st.isFile()) {
      if (!/\.(zip|fuyan)$/i.test(src)) throw new Error('只支持文件夹或 .zip 存档包');
      tmpDir = path.join(store.TMP_DIR, 'import-' + Date.now() + '-' + Math.random().toString(16).slice(2, 8));
      await winps.expandZip(src, tmpDir);
      workDir = await findManifestRoot(tmpDir);
    } else {
      workDir = await findManifestRoot(src);
    }

    const manifest = await validateArchiveDir(workDir);
    const id = store.safeId(manifest.id);
    const target = assertInside(store.ARCHIVE_DIR, store.archivePath(id));
    if (expected && (id !== expected.id || cmpVersion(manifest.version, expected.version) !== 0)) {
      throw new Error('下载的存档或版本与在线列表不一致，请刷新后重试');
    }

    if (archiveWrites.has(id)) throw new Error('此存档正在处理，请稍后重试');
    archiveWrites.add(id);
    let stageDir;
    try {
      const replaced = fs.existsSync(target);
      if (replaced && mode !== 'replace') throw new Error('同名存档已存在：' + id);
      if (expected) {
        const local = await store.readJSON(path.join(target, 'manifest.json'), null);
        const pinned = Object.hasOwn(expected,'previous');
        if (pinned && (local?.version ?? null) !== expected.previous)
          throw new Error('下载期间本地版本已变化，已中止替换，请刷新后重试');
        if (!pinned && !local) throw new Error('本地存档已移除，请刷新后重试');
        if (local && cmpVersion(manifest.version,local.version) < (pinned ? 0 : 1))
          throw new Error('本地存档已是当前版本或更新版本，请刷新列表');
      }

      stageDir = await fsp.mkdtemp(path.join(store.TMP_DIR, 'archive-stage-'));
      const next = path.join(stageDir, 'next');
      await fsp.cp(workDir, next, { recursive: true });
      await sanitizeContentHtml(path.join(next, 'content.html'));
      await validateArchiveDir(next);
      const previous = path.join(stageDir, 'previous');
      if (replaced) {
        // 用户进度和批注独立存放，覆盖课程内容前也保留一份快照。
        try {
          if (!await backupLib.snapshotArchive(id, 'import')) throw new Error('未生成快照');
        } catch (e) { throw new Error('备份失败，已保留原课程：' + e.message); }
        await fsp.rename(target, previous);
      }
      try {
        await fsp.rename(next, target);
      } catch (e) {
        if (replaced) {
          try { await fsp.rename(previous, target); }
          catch (restoreError) {
            stageDir = null; // 保留可恢复的课程目录
            throw new Error(`存档替换和恢复失败，原存档位于 ${previous}：${restoreError.message}`, { cause: e });
          }
        }
        throw e;
      }
      return { id, manifest, replaced };
    } finally {
      if (stageDir) await fsp.rm(stageDir, { recursive: true, force: true }).catch(() => {});
      archiveWrites.delete(id);
    }
  } finally {
    if (tmpDir) { try { await fsp.rm(tmpDir, { recursive: true, force: true }); } catch (_) {} }
  }
}

async function exportArchive(id) {
  const dir = store.archivePath(id);
  if (!fs.existsSync(dir)) throw new Error('存档不存在');
  const m = await store.readJSON(path.join(dir, 'manifest.json'), {});
  const safe = String(m.title || id).replace(/[\\/:*?"<>|\s]+/g, '_');
  const zip = path.join(store.EXPORT_DIR, `${safe}_v${m.version || '0'}_${id}.zip`);
  await winps.compressDir(dir, zip);
  return zip;
}

async function deleteArchive(id) {
  const dir = store.archivePath(id);
  if (archiveWrites.has(id)) throw new Error('此存档正在处理，请稍后重试');
  archiveWrites.add(id);
  try {
    if (!fs.existsSync(dir)) throw new Error('存档不存在');
    try { await backupLib.snapshotArchive(id, 'delete'); } catch (e) { console.warn('[archive] 删除前备份失败：', e.message); }
    await fsp.rm(dir, { recursive: true, force: true });
    return true;
  } finally {
    archiveWrites.delete(id);
  }
}

/**
 * 去掉存档自带的可执行内容：<script> 与 on* 内联事件。
 * 阅读器的 iframe 与外壳同源（runtime 需要访问 contentWindow），
 * 所以存档里的脚本等于「以 app 身份运行」，必须在入库与读取两处都挡住。
 */
function stripActiveHtml(html) {
  const before = html.length;
  let out = String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)(\s*=\s*)(["'])\s*javascript:[^"']*\3/gi, '$1$2$3#$3');
  return { html: out, changed: out.length !== before };
}

async function sanitizeContentHtml(file) {
  try {
    const raw = await fsp.readFile(file, 'utf8');
    const { html, changed } = stripActiveHtml(raw);
    if (changed) {
      await fsp.writeFile(file, html, 'utf8');
      console.log('[archive] 已剥离存档内的脚本/内联事件：', path.basename(path.dirname(file)));
    }
    return changed;
  } catch (_) {
    return false;
  }
}

// Structured books are rendered on demand. No imported markup is used on this path.
async function courseDocument(folder) {
  const file = path.join(folder, 'content.json');
  try {
    const info = await fsp.stat(file);
    if (info.isFile() && info.size <= 32 * 1024 * 1024) {
      const manifest = await store.readJSON(path.join(folder, 'manifest.json'), null);
      const data = JSON.parse(await fsp.readFile(file, 'utf8'));
      if (data?.schema === 'fuyan/content@1') return require('./structured').render(manifest, data);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('[archive] 结构化正文无法读取，切换兼容视图', path.basename(folder));
  }
  return stripActiveHtml(await fsp.readFile(path.join(folder, 'content.html'), 'utf8')).html;
}

async function buildContentDoc(id, nonce) {
  const n = nonce || newNonce();
  let html = await courseDocument(store.archivePath(id));
  const tags = /class=["'][^"']*\breview-board\b/.test(html)
    ? RUNTIME_TAGS.replace('<link rel="stylesheet" href="/content/overlay-b.css">', '')
    : RUNTIME_TAGS;
  if (!html.includes('/content/overlay.css')) {
    // 复习工作台已有自己的 review.css / review-b.css，不再叠加旧存档的 B 覆盖层。
    if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, tags + '</head>');
    else html = tags + html; // 没有 head 的存档也别静默丢掉样式
  }
  // 每次都重新注入（前面已剥离所有旧脚本），并带上本次响应的 nonce
  const script = runtimeScript(n);
  if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, script + '</body>');
  else html = html + script;
  return { html, nonce: n };
}

/** 从 URL 下载存档包到临时目录（供「从链接导入」用） */
async function downloadToFile(url, { maxBytes = 300 * 1024 * 1024, timeout = 120000 } = {}) {
  const http = require('http');
  const https = require('https');
  const dir = await fsp.mkdtemp(path.join(store.TMP_DIR, 'url-'));

  const fetchOne = (u, redirects = 0) => new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('重定向次数过多'));
    const client = u.startsWith('https') ? https : http;
    const req = client.get(u, { timeout, headers: { 'User-Agent': 'zailao-app', Accept: '*/*' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        const next = new URL(res.headers.location, u).toString();
        return resolve(fetchOne(next, redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error('HTTP ' + res.statusCode));
      }
      const name = decodeURIComponent((u.split('/').pop() || 'archive.zip').split('?')[0]);
      const safeName = /\.(zip|fuyan)$/i.test(name) ? name : 'archive.zip';
      const file = path.join(dir, safeName);
      let size = 0;
      const out = fs.createWriteStream(file);
      res.on('data', (c) => {
        size += c.length;
        if (size > maxBytes) {
          req.destroy(new Error('文件超过 300MB 限制'));
        }
      });
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve({ file, size })));
      out.on('error', reject);
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('下载超时')));
  });

  try {
    const r = await fetchOne(url);
    return { ...r, dir };
  } catch (error) {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

module.exports = { importArchive, exportArchive, deleteArchive, buildContentDoc, findManifestRoot, downloadToFile, newNonce, sanitizeContentHtml };
