/**
 * 再捞我一下 · 本地服务
 * 零 npm 依赖：node server.js [--port 5279] [--no-open]
 */
'use strict';

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { spawn } = require('child_process');

const store = require('./lib/store');
const archiveLib = require('./lib/archive');
const ai = require('./lib/ai');
const updateLib = require('./lib/update');
const updater = require('./lib/install-update');
const winps = require('./lib/winps');
const docconvert = require('./lib/docconvert');
const backupLib = require('./lib/backup');

const WEB_DIR = path.join(store.APP_ROOT, 'web');
const VERSION = require('./version.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
};

/* ------------------------------------------------------------------ utils */
function send(res, status, obj, extraHeaders) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    ...(extraHeaders || {}),
  });
  res.end(body);
}

function fail(res, status, message, extra) {
  send(res, status, { ok: false, error: String(message || '未知错误'), ...(extra || {}) });
}

function isUpdateAction(req) {
  const host = req.headers.host || '';
  return /^(127\.0\.0\.1|localhost):\d+$/.test(host)
    && req.headers.origin === 'http://' + host
    && /^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '');
}

function readBody(req, limit = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error('JSON 解析失败: ' + e.message));
      }
    });
    req.on('error', reject);
  });
}

function badRequest(message) {
  const e = new Error(message);
  e.status = 400;
  return e;
}

/** 路由里捕获到的 id 先解码，再按存档 id 白名单校验（拒绝 . / .. / 分隔符） */
function decodeId(raw) {
  let v;
  try { v = decodeURIComponent(raw); } catch (_) { throw badRequest('非法的存档 id'); }
  try { return store.safeId(v); } catch (e) { throw badRequest(e.message); }
}

function safeJoin(root, rel) {
  const p = path.resolve(root, '.' + path.sep + (rel || ''));
  if (!p.startsWith(path.resolve(root) + path.sep) && p !== path.resolve(root)) {
    throw new Error('非法路径');
  }
  return p;
}

async function sendFile(res, file, { noCache = false } = {}) {
  let st;
  try {
    st = await fsp.stat(file);
  } catch (_) {
    return fail(res, 404, '文件不存在');
  }
  if (st.isDirectory()) return fail(res, 404, '是目录');
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': st.size,
    'Cache-Control': noCache ? 'no-store' : 'no-cache',
    'Last-Modified': st.mtime.toUTCString(),
  });
  fs.createReadStream(file).pipe(res);
}

function openExternal(target) {
  try {
    if (process.platform === 'darwin') {
      const exists = fs.existsSync(target);
      const args = exists && fs.statSync(target).isFile() ? ['-R', target] : [target];
      spawn('open', args, { detached: true, stdio: 'ignore' }).unref();
      return;
    }
    if (process.platform === 'linux') {
      spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref();
      return;
    }
    if (fs.existsSync(target)) {
      const st = fs.statSync(target);
      if (st.isDirectory()) spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
      else spawn('explorer.exe', ['/select,' + target], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('cmd', ['/c', 'start', '', target], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (_) {}
}

/* ------------------------------------------------------------------ api */
const api = {
  async health(req, res) {
    send(res, 200, { ok: true, app: 'fuyan', version: VERSION.version, update: VERSION.update, root: store.APP_ROOT, pid: process.pid, dataDir: store.DATA_DIR });
  },

  async getConfig(req, res) {
    const cfg = await store.getConfig();
    const hasKey = !!ai.resolveApiKey(cfg);
    send(res, 200, { ok: true, config: { ...cfg, ai: { ...cfg.ai, apiKey: cfg.ai.apiKey ? '***' : '' } }, hasKey });
  },

  async putConfig(req, res) {
    const body = await readBody(req);
    const patch = { ...(body || {}) };
    if (patch.ai && patch.ai.apiKey === '***') delete patch.ai.apiKey;
    const cfg = await store.saveConfig(patch);
    send(res, 200, { ok: true, config: { ...cfg, ai: { ...cfg.ai, apiKey: cfg.ai.apiKey ? '***' : '' } } });
  },

  async listArchives(req, res) {
    send(res, 200, { ok: true, archives: await store.listArchives() });
  },

  async getArchive(req, res, ctx) {
    const { manifest } = await store.getArchive(ctx.params.id);
    send(res, 200, { ok: true, manifest });
  },

  async getQuestions(req, res, ctx) {
    const { questions } = await store.getArchive(ctx.params.id);
    send(res, 200, { ok: true, count: questions.length, questions });
  },

  async deleteArchive(req, res, ctx) {
    await archiveLib.deleteArchive(ctx.params.id);
    send(res, 200, { ok: true });
  },

  async importArchive(req, res) {
    const body = await readBody(req);
    if (!body.path) return fail(res, 400, '缺少 path');
    const r = await archiveLib.importArchive(body.path, { mode: body.mode || 'replace' });
    send(res, 200, { ok: true, ...r });
  },

  async pickAndImport(req, res) {
    const body = await readBody(req);
    const kind = body.kind || 'zip';
    let picked = '';
    if (kind === 'folder') picked = await winps.pickFolder('选择存档文件夹（包含 manifest.json）');
    else picked = await winps.pickFile('选择存档压缩包', '再捞我一下存档 (*.zip;*.fuyan)|*.zip;*.fuyan|所有文件 (*.*)|*.*');
    if (!picked) return send(res, 200, { ok: false, canceled: true, error: '已取消' });
    const r = await archiveLib.importArchive(picked, { mode: body.mode || 'replace' });
    send(res, 200, { ok: true, ...r, path: picked });
  },

  async convertPick(req, res) {
    const picked = await winps.pickFile('选择复习资料', '支持的文件 (*.docx;*.pptx;*.md;*.txt;*.html;*.json)|*.docx;*.pptx;*.md;*.markdown;*.txt;*.html;*.htm;*.json|所有文件 (*.*)|*.*');
    if (!picked) return send(res, 200, { ok: false, canceled: true });
    const r = await docconvert.convertAndImport(picked);
    send(res, 200, r);
  },

  async convertPath(req, res) {
    const body = await readBody(req);
    if (!body.path) return fail(res, 400, '缺少 path');
    const r = await docconvert.convertAndImport(body.path, { title: body.title, id: body.id });
    send(res, 200, r);
  },

  async exportArchive(req, res, ctx) {
    const zip = await archiveLib.exportArchive(ctx.params.id);
    send(res, 200, { ok: true, zip });
  },

  async getNotes(req, res, ctx) {
    send(res, 200, { ok: true, notes: await store.getNotes(ctx.params.id) });
  },

  async putNotes(req, res, ctx) {
    const body = await readBody(req);
    const notes = await store.saveNotes(ctx.params.id, body.items || []);
    send(res, 200, { ok: true, notes });
  },

  async getAiThreads(req, res, ctx) {
    send(res, 200, { ok: true, threads: await store.getAiThreads(ctx.params.id) });
  },

  async putAiThreads(req, res, ctx) {
    const body = await readBody(req);
    const threads = await store.saveAiThreads(ctx.params.id, body.items || []);
    send(res, 200, { ok: true, threads });
  },

  async getStudy(req,res,ctx) {
    send(res,200,{ok:true,study:await require('./lib/study').summary(ctx.params.id)});
  },
  async getProgress(req, res, ctx) {
    send(res, 200, { ok: true, progress: await store.getProgress(ctx.params.id) });
  },

  async putProgress(req, res, ctx) {
    const body = await readBody(req);
    const progress = await store.saveProgress(ctx.params.id, body);
    send(res, 200, { ok: true, progress });
  },

  async resetProgress(req, res, ctx) {
    const body = await readBody(req);
    try { await backupLib.snapshotArchive(ctx.params.id, 'reset'); } catch (e) { console.warn('[backup] 重置前备份失败：', e.message); }
    const progress = await store.resetProgress(ctx.params.id, body.what);
    send(res, 200, { ok: true, progress });
  },

  async aiChat(req, res) {
    const body = await readBody(req);
    const cfg = await store.getConfig();
    let archiveTitle = '';
    if (body.archiveId) {
      try {
        const a = await store.getArchive(body.archiveId);
        archiveTitle = a.manifest.title;
      } catch (_) {}
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const sendEvt = (obj) => {
      try { res.write('data: ' + JSON.stringify(obj) + '\n\n'); } catch (_) {}
    };
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      const { text, model } = await ai.chat({
        cfg,
        mode: body.mode || 'concept',
        archiveTitle,
        sectionTitle: body.sectionTitle || '',
        quote: body.quote || '',
        messages: body.messages || [],
        signal: controller.signal,
        onEvent: (e) => {
          if (e.type === 'delta') sendEvt({ type: 'delta', text: e.text });
          else if (e.type === 'usage') sendEvt({ type: 'usage', usage: e.usage });
        },
      });
      sendEvt({ type: 'done', text, model });
    } catch (e) {
      sendEvt({ type: 'error', message: e.message || String(e) });
    }
    res.end();
  },

  async aiTest(req, res) {
    const cfg = await store.getConfig();
    try {
      const models = await ai.listModels(cfg);
      const ids = ((models && models.data) || []).map((m) => m.id);
      send(res, 200, { ok: true, models: ids, hasKey: !!ai.resolveApiKey(cfg) });
    } catch (e) {
      send(res, 200, { ok: false, error: e.message });
    }
  },

  async appUpdate(req, res) {
    const r = await updateLib.check();
    send(res, 200, { ...r, canInstall: r.hasUpdate && updater.supports(r.remote), platform: process.platform });
  },

  async appUpdateStatus(req, res) {
    send(res, 200, await updater.status());
  },

  async appUpdateDownload(req, res) {
    if (!isUpdateAction(req)) return fail(res, 403, '请在软件内操作更新');
    const { version } = await readBody(req, 1024);
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) return fail(res, 400, '更新版本无效');
    send(res, 202, await updater.start(version));
  },

  async appUpdateInstall(req, res) {
    if (!isUpdateAction(req)) return fail(res, 403, '请在软件内操作更新');
    await readBody(req, 1024);
    const result = await updater.install(server.address().port);
    send(res, 202, result);
    setTimeout(() => {
      server.close(() => process.exit(0));
      server.closeIdleConnections?.();
      setTimeout(() => process.exit(0), 3000).unref();
    }, 600);
  },

  async quit(req, res) {
    send(res, 200, { ok: true, message: '正在退出' });
    setTimeout(() => process.exit(0), 250);
  },

  async importUrl(req, res) {
    const body = await readBody(req);
    if (!/^https?:\/\//i.test(body.url || '')) return fail(res, 400, '只支持 http(s) 链接');
    const expected = body.expected;
    if (expected && (typeof expected.id !== 'string' || typeof expected.version !== 'string' || !expected.version)) {
      return fail(res, 400, '缺少要更新的存档或版本');
    }
    const dl = await archiveLib.downloadToFile(body.url);
    try {
      const r = await archiveLib.importArchive(dl.file, { mode: body.mode || 'replace', expected });
      send(res, 200, { ok: true, ...r, bytes: dl.size });
    } finally {
      fsp.rm(dl.dir, { recursive: true, force: true }).catch(() => {});
    }
  },

  /** 在线存档库清单（放 GitHub 的 archives.json；raw 不通时自动回落 jsDelivr） */
  async catalog(req, res) {
    const cfg = await store.getConfig();
    const url = cfg.archives && cfg.archives.catalogUrl;
    if (!url) return send(res, 200, { ok: true, configured: false, items: [] });
    const urls = [url];
    const m = /^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/.exec(url);
    if (m) urls.push(`https://cdn.jsdelivr.net/gh/${m[1]}/${m[2]}@${m[3]}/${m[4]}`);
    const m2 = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/raw\/([^/]+)\/(.+)$/.exec(url);
    if (m2) urls.push(`https://cdn.jsdelivr.net/gh/${m2[1]}/${m2[2]}@${m2[3]}/${m2[4]}`);
    let data = null;
    let used = '';
    let lastErr = null;
    for (const u of urls) {
      try {
        data = await updateLib.fetchJSON(u, 12000);
        used = u;
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!data) {
      return send(res, 200, { ok: false, configured: true, url, items: [], message: '读取在线存档库失败：' + (lastErr ? lastErr.message : '未知错误') });
    }
    const installed = new Map((await store.listArchives()).map((a) => [a.id, a.version]));
    const items = (data.archives || data.items || []).map((entry) => {
      const localVersion = installed.get(entry.id);
      return {
        ...entry,
        localVersion,
        versionOrder: localVersion && entry.version ? updateLib.cmpVersion(entry.version, localVersion) : 0,
      };
    });
    send(res, 200, { ok: true, configured: true, url, source: used, updatedAt: data.updatedAt || '', items });
  },

  /** 客户端诊断（阅读位置恢复等），只写本地 server.log，上限很小 */
  async clientLog(req, res) {
    const body = await readBody(req, 4096);
    const event = String(body.event || '').slice(0, 80);
    const data = JSON.stringify(body.data || {}).slice(0, 1200);
    if (event) console.log(`[client] ${event} ${data}`);
    send(res, 200, { ok: true });
  },

  async dataInfo(req, res) {
    send(res, 200, { ok: true, ...(await backupLib.info()) });
  },

  async dataBackup(req, res) {
    const r = await backupLib.snapshotAll('manual');
    send(res, 200, { ok: true, ...r });
  },

  async dataBackups(req, res) {
    send(res, 200, { ok: true, items: await backupLib.list() });
  },

  async dataRestore(req, res) {
    const body = await readBody(req);
    if (!body.name) return fail(res, 400, '缺少备份名');
    const r = await backupLib.restore(body.name);
    send(res, 200, { ok: true, ...r });
  },

  async dataCleanup(req, res) {
    const body = await readBody(req);
    const what = body.what || 'converted';
    if (what !== 'converted') return fail(res, 400, '不支持的清理项');
    const r = await backupLib.cleanupConverted();
    send(res, 200, { ok: true, ...r });
  },

  async reveal(req, res) {
    const body = await readBody(req);
    if (body.path) openExternal(body.path);
    send(res, 200, { ok: true });
  },

  async openExternal(req, res) {
    const body = await readBody(req);
    if (!/^https?:\/\//i.test(body.url || '')) return fail(res, 400, '只允许 http(s)');
    openExternal(body.url);
    send(res, 200, { ok: true });
  },
};

/* ------------------------------------------------------------------ routing */
const ROUTES = [
  ['GET', /^\/api\/health$/, api.health],
  ['GET', /^\/api\/config$/, api.getConfig],
  ['PUT', /^\/api\/config$/, api.putConfig],
  ['GET', /^\/api\/archives$/, api.listArchives],
  ['GET', /^\/api\/archives\/catalog$/, api.catalog],
  ['POST', /^\/api\/archives\/import$/, api.importArchive],
  ['POST', /^\/api\/archives\/import-url$/, api.importUrl],
  ['POST', /^\/api\/archives\/pick$/, api.pickAndImport],
  ['POST', /^\/api\/convert\/pick$/, api.convertPick],
  ['POST', /^\/api\/convert$/, api.convertPath],
  ['GET', /^\/api\/archives\/([\w.-]+)$/, api.getArchive],
  ['DELETE', /^\/api\/archives\/([\w.-]+)$/, api.deleteArchive],
  ['GET', /^\/api\/archives\/([\w.-]+)\/questions$/, api.getQuestions],
  ['POST', /^\/api\/archives\/([\w.-]+)\/export$/, api.exportArchive],
  ['GET', /^\/api\/archives\/([\w.-]+)\/notes$/, api.getNotes],
  ['PUT', /^\/api\/archives\/([\w.-]+)\/notes$/, api.putNotes],
  ['GET', /^\/api\/archives\/([\w.-]+)\/ai-threads$/, api.getAiThreads],
  ['PUT', /^\/api\/archives\/([\w.-]+)\/ai-threads$/, api.putAiThreads],
  ['GET', /^\/api\/archives\/([\w.-]+)\/study$/, api.getStudy],
  ['GET', /^\/api\/archives\/([\w.-]+)\/progress$/, api.getProgress],
  ['PUT', /^\/api\/archives\/([\w.-]+)\/progress$/, api.putProgress],
  ['POST', /^\/api\/archives\/([\w.-]+)\/reset$/, api.resetProgress],
  ['POST', /^\/api\/ai\/chat$/, api.aiChat],
  ['POST', /^\/api\/ai\/test$/, api.aiTest],
  ['POST', /^\/api\/client-log$/, api.clientLog],
  ['GET', /^\/api\/data\/info$/, api.dataInfo],
  ['GET', /^\/api\/data\/backups$/, api.dataBackups],
  ['POST', /^\/api\/data\/backup$/, api.dataBackup],
  ['POST', /^\/api\/data\/restore$/, api.dataRestore],
  ['POST', /^\/api\/data\/cleanup$/, api.dataCleanup],
  ['GET', /^\/api\/app\/update$/, api.appUpdate],
  ['GET', /^\/api\/app\/update\/status$/, api.appUpdateStatus],
  ['POST', /^\/api\/app\/update\/download$/, api.appUpdateDownload],
  ['POST', /^\/api\/app\/update\/install$/, api.appUpdateInstall],
  ['POST', /^\/api\/reveal$/, api.reveal],
  ['POST', /^\/api\/quit$/, api.quit],
  ['POST', /^\/api\/open-external$/, api.openExternal],
];

function matchRoute(method, rawPath) {
  for (const [m, re, fn] of ROUTES) {
    if (m !== method) continue;
    const mt = re.exec(rawPath);
    if (!mt) continue;
    return { fn, params: { id: mt[1] === undefined ? undefined : decodeId(mt[1]) } };
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  let rawPath = '/';
  let pathname = '/';
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    rawPath = u.pathname;                       // 未解码：路由匹配只用它，避免 %2e%2e 绕过
    pathname = decodeURIComponent(rawPath);     // 已解码：只给静态文件/存档资源用
  } catch (_) {}

  res.on('finish', () => {
    if (!pathname.startsWith('/api/')) return;
    if (process.env.FUYAN_QUIET) return;
    console.log(`[api] ${req.method} ${pathname} ${res.statusCode} ${Date.now() - started}ms`);
  });

  try {
    // 1) API
    if (rawPath.startsWith('/api/')) {
      // 写操作要求前端自定义头：跨站表单/页面无法伪造，挡掉本机 CSRF
      if (req.method !== 'GET' && req.headers['x-fuyan-client'] !== '1') {
        return fail(res, 403, '请在软件内操作');
      }
      const route = matchRoute(req.method, rawPath);
      if (!route) return fail(res, 404, '接口不存在: ' + pathname);
      return await route.fn(req, res, { params: route.params });
    }

    // 2) 存档内容文档（注入 runtime）
    let m = /^\/archive\/([^/]+)\/content\.html$/.exec(rawPath);
    if (m) {
      const nonce = archiveLib.newNonce();
      const doc = await archiveLib.buildContentDoc(decodeId(m[1]), nonce);
      const buf = Buffer.from(doc.html, 'utf8');
      // 只放行带 nonce 的 runtime.js：存档里的 <script>、内联事件、javascript: 一律不执行。
      // sandbox 指令额外禁掉表单提交与顶层跳转，但仍保留 same-origin（阅读器需要访问 contentWindow）。
      const csp = `script-src 'nonce-${nonce}'; object-src 'none'; base-uri 'none'; form-action 'none'; sandbox allow-scripts allow-same-origin allow-popups`;
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': buf.length,
        'Cache-Control': 'no-store',
        'Content-Security-Policy': csp,
      });
      return res.end(buf);
    }
    // 3) 存档内资源（图片等）
    m = /^\/archive\/([^/]+)\/(.+)$/.exec(rawPath);
    if (m) {
      let rel;
      try { rel = decodeURIComponent(m[2]); } catch (_) { throw badRequest('非法路径'); }
      const file = safeJoin(store.archivePath(decodeId(m[1])), rel);
      return sendFile(res, file);
    }

    // 4) 未知的 /archive/* 直接 404，不要回落到 SPA
    if (rawPath.startsWith('/archive/')) return fail(res, 404, '存档资源不存在');

    // 5) 静态前端
    let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    let file = safeJoin(WEB_DIR, rel);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      // SPA 回退
      file = path.join(WEB_DIR, 'index.html');
    }
    return sendFile(res, file, { noCache: true });
  } catch (e) {
    const status = Number(e.status) || 500;
    if (status >= 500) console.error('[error]', req.method, pathname, e);
    if (!res.headersSent) fail(res, status, e.message || String(e));
    else try { res.end(); } catch (_) {}
  }
});

/* ------------------------------------------------------------------ boot */
function parseArgs() {
  const args = process.argv.slice(2);
  const out = { port: Number(process.env.FUYAN_PORT) || (store.PREVIEW ? 56219 : 5279), open: true };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port') out.port = Number(args[++i]);
    if (args[i] === '--no-open') out.open = false;
  }
  return out;
}

function listenOn(port) {
  return new Promise((resolve, reject) => {
    const onError = (e) => {
      server.removeListener('listening', onOk);
      reject(e);
    };
    const onOk = () => {
      server.removeListener('error', onError);
      resolve(port);
    };
    server.once('error', onError);
    server.once('listening', onOk);
    server.listen(port, '127.0.0.1');
  });
}

function findEdge() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidates.find((p) => fs.existsSync(p)) || '';
}

function openWindow(url) {
  if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  const edge = findEdge();
  if (edge) {
    spawn(edge, [`--app=${url}`, '--start-maximized', '--disable-features=Translate'], {
      detached: true,
      stdio: 'ignore',
    }).unref();
    const maximizeScript = path.join(store.APP_ROOT, 'tools', 'ps', 'maximize-app.ps1');
    if (fs.existsSync(maximizeScript)) {
      const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      spawn(powershell, ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', maximizeScript, '-Title', '再捞我一下', '-Report', path.join(store.TMP_DIR, 'window-maximize.json')], {
        detached: false, stdio: 'ignore', windowsHide: true,
      });
    }
  } else {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  }
}

/** 已经有一个「同一份程序」在跑？返回它的地址（root 不同则视为别的副本，不复用） */
function probeRunning(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, { timeout: 1500 }, (res) => {
      let d = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        try {
          const j = JSON.parse(d);
          const same = j && j.app === 'fuyan' && j.root === store.APP_ROOT;
          resolve(same ? `http://127.0.0.1:${port}` : null);
        } catch (_) {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

async function main() {
  const opts = parseArgs();

  // 单实例：已经在跑就直接开窗口，不再起第二个服务
  const running = await probeRunning(opts.port);
  if (running) {
    console.log('再捞我一下已经在运行：' + running);
    if (opts.open) openWindow(running);
    return;
  }

  let port = opts.port;
  let lastErr = null;
  for (let i = 0; i < 30; i++) {
    try {
      await listenOn(port + i);
      port = port + i;
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (lastErr) {
    console.error('无法监听端口：', lastErr.message);
    process.exit(1);
  }
  const url = `http://127.0.0.1:${port}`;
  backupLib.maybeDaily()
    .then((r) => { if (r) console.log('[backup] 已生成每日快照：' + r.name); })
    .catch((e) => console.warn('[backup] 每日快照失败：', e.message));
  await store.writeJSON(path.join(store.DATA_DIR, 'runtime.json'), {
    port,
    url,
    pid: process.pid,
    startedAt: store.nowISO(),
    version: VERSION.version,
  });
  console.log('');
  console.log('  再捞我一下 v' + VERSION.version);
  console.log('  ' + url);
  console.log('  数据目录：' + store.DATA_DIR);
  console.log('');
  if (opts.open) openWindow(url);
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { server };
