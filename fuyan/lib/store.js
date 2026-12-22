/**
 * 再捞我一下 · 数据层
 * - 配置、存档注册表、用户学习数据（批注 / 进度）的读写
 * - 全部走「临时文件 + rename」原子写，避免断电/杀进程写坏 JSON
 */
'use strict';

const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const APP_ROOT = path.resolve(__dirname, '..');
const LEGACY_DIR = path.join(APP_ROOT, 'data');

/** 数据目录放在程序目录之外：换新版本时整个文件夹替换也不会丢批注 / 对话 */
function defaultDataDir() {
  const base = process.env.APPDATA || (process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Roaming') : '');
  if (base) return path.join(base, 'fuyan');
  return path.join(os.homedir(), '.local', 'share', 'fuyan');
}

const PREVIEW = fs.existsSync(path.join(APP_ROOT, 'preview.local'));
const DATA_DIR = process.env.FUYAN_DATA || (PREVIEW ? path.resolve(APP_ROOT,'..','data') : defaultDataDir());

// 老版本数据在 <程序目录>/data：第一次启动时整份搬过去，之后程序目录可以随便覆盖
if (!PREVIEW && !process.env.FUYAN_DATA && DATA_DIR !== LEGACY_DIR) {
  try {
    const legacyCfg = path.join(LEGACY_DIR, 'config.json');
    const newCfg = path.join(DATA_DIR, 'config.json');
    if (fs.existsSync(legacyCfg) && !fs.existsSync(newCfg)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.cpSync(LEGACY_DIR, DATA_DIR, { recursive: true });
      fs.writeFileSync(path.join(DATA_DIR, '.migrated-from'), LEGACY_DIR + '\n', 'utf8');
      console.log('[store] 已把旧数据迁移到', DATA_DIR);
    }
  } catch (e) {
    console.warn('[store] 迁移旧数据失败（继续用新目录）：', e.message);
  }
}

const ARCHIVE_DIR = path.join(DATA_DIR, 'archives');
const USER_DIR = path.join(DATA_DIR, 'user');
const EXPORT_DIR = path.join(DATA_DIR, 'exports');
const TMP_DIR = path.join(DATA_DIR, 'tmp');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

for (const d of [DATA_DIR, ARCHIVE_DIR, USER_DIR, EXPORT_DIR, TMP_DIR, BACKUP_DIR]) {
  fs.mkdirSync(d, { recursive: true });
}

const DEFAULT_EXAMS = [
  { subject: 'cardiovascular', title: '心血管系统', date: '2026-12-18', period: '第4–5节' },
  { subject: 'hematology', title: '血液系统', date: '2026-12-21', period: '第4–5节' },
  { subject: 'neurology', title: '神经系统', date: '2026-12-23', period: '第4–5节' },
  { subject: 'endocrine', title: '内分泌系统', date: '2027-01-06', period: '第4–5节' },
  { subject: 'musculoskeletal', title: '运动系统', date: '2027-01-15', period: '第2节' },
  { subject: 'immunology', title: '免疫系统', date: '2027-01-20', period: '第6–7节' },
  { subject: 'obstetrics', title: '妇产科学Ⅰ', date: '2027-01-22', period: '第1–2节' },
];

const DEFAULT_CONFIG = {
  schema: 'fuyan/config@1',
  ai: {
    provider: 'deepseek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    apiKey: '',
    temperature: 0.3,
    maxTokens: 1600,
    stream: true,
  },
  ui: { theme: 'auto', fontSize: 1, exams: DEFAULT_EXAMS },
  archives: { catalogUrl: 'https://cdn.jsdelivr.net/gh/makainuo/zailao-app@master/fuyan/dist/archives.json' },
  update: { repo: 'makainuo/zailao-app', branch: 'master', path: 'fuyan/', manifestUrl: '' },
};

function nowISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  // getTimezoneOffset 是「UTC - 本地」的分钟数，取反才是东正西负
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function deepMerge(base, patch) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return patch === undefined ? base : patch;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && typeof base[k] === 'object' && base[k] !== null) {
      out[k] = deepMerge(base[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

async function readJSON(file, fallback) {
  try {
    const txt = await fsp.readFile(file, 'utf8');
    return JSON.parse(txt.replace(/^\uFEFF/, ''));
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    // 坏文件：备份后返回兜底值，不让整个应用起不来
    try {
      await fsp.rename(file, file + '.broken-' + Date.now());
    } catch (_) {}
    console.warn('[store] 读取失败，已备份坏文件:', file, e.message);
    return fallback;
  }
}

// 同一文件的并发写按顺序排队，避免共用临时文件互相截断
const writeQueues = new Map();
function queueByFile(file, fn) {
  const prev = writeQueues.get(file) || Promise.resolve();
  const next = prev.then(fn, fn);
  writeQueues.set(file, next.then(() => {}, () => {}));
  return next;
}

async function writeJSON(file, obj) {
  return queueByFile(file, async () => {
    const dir = path.dirname(file);
    await fsp.mkdir(dir, { recursive: true });
    const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    const data = JSON.stringify(obj, null, 1);
    let fh = null;
    try {
      fh = await fsp.open(tmp, 'w');
      await fh.writeFile(data, 'utf8');
      await fh.sync();
      await fh.close();
      fh = null;
      await fsp.rename(tmp, file);
    } finally {
      if (fh) { try { await fh.close(); } catch (_) {} }
      try { await fsp.rm(tmp, { force: true }); } catch (_) {}
    }
  });
}

/* ---------------------------------------------------------------- config */
async function getConfig() {
  const file = path.join(DATA_DIR, 'config.json');
  const cur = await readJSON(file, null);
  if (!cur) {
    await writeJSON(file, DEFAULT_CONFIG);
    return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  }
  // 旧版本遗留的 quark 配置：网盘通道已移除，读到就清掉
  let legacy = false;
  if (Object.prototype.hasOwnProperty.call(cur, 'quark')) { delete cur.quark; legacy = true; }
  const merged = deepMerge(DEFAULT_CONFIG, cur);
  // 0.3.1 起公开默认值：只补空字段，不覆盖用户已填的自定义地址
  if (!cur.defaultsVersion) {
    merged.defaultsVersion = 1;
    if (!merged.archives.catalogUrl) {
      merged.archives.catalogUrl = DEFAULT_CONFIG.archives.catalogUrl;
      legacy = true;
    }
    if (!merged.update.repo) {
      merged.update.repo = DEFAULT_CONFIG.update.repo;
      merged.update.branch = DEFAULT_CONFIG.update.branch;
      merged.update.path = DEFAULT_CONFIG.update.path;
      legacy = true;
    }
  }
  // 0.4.1 起默认内置待考课程槽位：仅在用户未自定义 ui.exams 时补齐
  if ((cur.defaultsVersion || 0) < 2) {
    merged.defaultsVersion = 2;
    if (!Array.isArray(cur.ui?.exams)) {
      merged.ui.exams = JSON.parse(JSON.stringify(DEFAULT_EXAMS));
    }
    legacy = true;
  }
  if (legacy) { try { await writeJSON(file, merged); } catch (_) {} }
  return merged;
}

async function saveConfig(patch) {
  const cur = await getConfig();
  const next = deepMerge(cur, patch || {});
  await writeJSON(path.join(DATA_DIR, 'config.json'), next);
  return next;
}

/* ---------------------------------------------------------------- archives */
/** 存档 id：只允许字母数字 . _ -，且不得是 . / .. 或以 . 开头（防目录穿越） */
function safeId(id) {
  const s = String(id == null ? '' : id);
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(s) || s === '.' || s === '..' || s.includes('..') || s.startsWith('.')) {
    throw new Error('非法存档 id：' + s);
  }
  return s;
}

function archivePath(id) {
  return path.join(ARCHIVE_DIR, safeId(id));
}

async function listArchives() {
  const out = [];
  let names = [];
  try {
    names = await fsp.readdir(ARCHIVE_DIR);
  } catch (_) {
    return out;
  }
  for (const name of names) {
    const dir = path.join(ARCHIVE_DIR, name);
    let st;
    try {
      st = await fsp.stat(dir);
    } catch (_) {
      continue;
    }
    if (!st.isDirectory()) continue;
    const m = await readJSON(path.join(dir, 'manifest.json'), null);
    if (!m) continue;
    let questions = null;
    try {
      questions = JSON.parse(await fsp.readFile(path.join(dir, 'questions.json'), 'utf8'));
    } catch (_) {}
    out.push({
      id: m.id || name,
      dir,
      title: m.title || name,
      subtitle: m.subtitle || '',
      version: m.version || '0.0.0',
      builtAt: m.builtAt || '',
      accent: m.accent || '#0f766e',
      theme: m.theme || null,
      nav: m.nav || [],
      quiz: m.quiz || { total: questions ? questions.count || (questions.questions || []).length : 0 },
      source: m.source || {},
      counts: {
        naming: (m.nav || []).reduce((s, n) => s + (n.count ? 1 : 0), 0),
        quiz: (m.quiz && m.quiz.total) || (questions ? (questions.questions || []).length : 0),
      },
      hasQuestions: !!(questions && (questions.questions || []).length),
    });
  }
  out.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'zh'));
  return out;
}

async function getArchive(id) {
  const dir = archivePath(id);
  const manifest = await readJSON(path.join(dir, 'manifest.json'), null);
  if (!manifest) throw new Error('存档不存在：' + id);
  let quiz = { questions: [] };
  try {
    quiz = JSON.parse(await fsp.readFile(path.join(dir, 'questions.json'), 'utf8'));
  } catch (_) {}
  return { dir, manifest, questions: quiz.questions || [] };
}

/* ---------------------------------------------------------------- user data */
function userFile(id, name) {
  return path.join(USER_DIR, safeId(id), name);
}

const EMPTY_NOTES = { schema: 'fuyan/notes@1', archiveId: '', items: [], updatedAt: '' };
const EMPTY_PROGRESS = {
  schema: 'fuyan/progress@1',
  archiveId: '',
  quiz: { records: {}, wrong: {}, fav: {} },
  sessions: {},
  naming: { mastered: {} },
  modules: { mastered: {} },
  read: { anchor: '', scrollY: 0 },
  stats: { seconds: 0 },
  updatedAt: '',
};

async function getNotes(id) {
  const v = await readJSON(userFile(id, 'annotations.json'), null);
  return v ? { ...EMPTY_NOTES, ...v } : { ...EMPTY_NOTES, archiveId: id };
}

async function saveNotes(id, items) {
  const next = {
    schema: 'fuyan/notes@1',
    archiveId: id,
    items: Array.isArray(items) ? items : [],
    updatedAt: nowISO(),
  };
  await writeJSON(userFile(id, 'annotations.json'), next);
  return next;
}

const EMPTY_THREADS = { schema: 'fuyan/ai-threads@1', archiveId: '', items: [], updatedAt: '' };

/** AI 对话记录（选区问答 + 自由追问），和批注分开存，关闭软件也在 */
async function getAiThreads(id) {
  const v = await readJSON(userFile(id, 'ai-threads.json'), null);
  return v ? { ...EMPTY_THREADS, ...v } : { ...EMPTY_THREADS, archiveId: id };
}

async function saveAiThreads(id, items) {
  const next = {
    schema: 'fuyan/ai-threads@1',
    archiveId: id,
    items: (Array.isArray(items) ? items : []).slice(0, 300),
    updatedAt: nowISO(),
  };
  await writeJSON(userFile(id, 'ai-threads.json'), next);
  return next;
}

async function getProgress(id) {
  const v = await readJSON(userFile(id, 'progress.json'), null);
  if (!v) return { ...JSON.parse(JSON.stringify(EMPTY_PROGRESS)), archiveId: id };
  return deepMerge(JSON.parse(JSON.stringify(EMPTY_PROGRESS)), v);
}

async function saveProgress(id, data) {
  const next = deepMerge(await getProgress(id), data || {});
  // sessions / quiz 是客户端每次发来的「完整快照」，不能深合并：
  // 重设、清除、重做错题会删掉 answers / judged / records 里的键，深合并会把旧键补回来。
  if (data && Object.prototype.hasOwnProperty.call(data, 'sessions')) next.sessions = data.sessions || {};
  if (data && Object.prototype.hasOwnProperty.call(data, 'quiz')) {
    next.quiz = data.quiz || { records: {}, wrong: {}, fav: {} };
  }
  // A missing key in a submitted mastery table is a deliberate unmark.
  for (const scope of ['modules','naming']) {
    const table = data?.[scope]?.mastered;
    if (table && typeof table === 'object' && !Array.isArray(table)) next[scope].mastered = table;
  }
  next.archiveId = id;
  next.updatedAt = nowISO();
  await writeJSON(userFile(id, 'progress.json'), next);
  return next;
}

/** 重置学习数据。what: all | quiz | marked | read | bookmarks | stats
 *  all 只清「做题/背诵/时长」，阅读位置与书签保留（与设置页文案一致） */
async function resetProgress(id, what) {
  const cur = await getProgress(id);
  const w = what || 'all';
  if (w === 'quiz' || w === 'all') {
    cur.quiz = { records: {}, wrong: {}, fav: {} };
    cur.sessions = {};
  }
  if (w === 'marked' || w === 'all') {
    cur.naming = { mastered: {} };
    cur.modules = { mastered: {} };
  }
  if (w === 'stats' || w === 'all') {
    cur.stats = { seconds: 0 };
  }
  if (w === 'read') {
    cur.read = { ...(cur.read || {}), anchor: '', scrollY: 0, offset: null, desktop: null };
  }
  if (w === 'bookmarks') {
    cur.read = { ...(cur.read || {}), bookmarks: [] };
  }
  cur.updatedAt = nowISO();
  await writeJSON(userFile(id, 'progress.json'), cur);
  return cur;
}

const README_FILE = path.join(DATA_DIR, 'README-数据说明.txt');
const README_TEXT = `再捞我一下 · 本机数据目录
==============================

这个目录保存你的课程存档与学习记录，整个目录可以直接复制备份。
建议交给 Time Machine，或定期点软件「设置 → 数据与备份 → 立即备份」。
批注/进度改坏了，可以在同一页的「快照」列表里选一份恢复（恢复前会自动再存一份）。

archives/<id>/   课程内容（导入的存档包解压后就在这里）
user/<id>/       你的批注、AI 对话、刷题进度、阅读位置与书签
backups/auto/    自动快照（导入替换、删除存档、重置进度之前，以及每天首次启动）
backups/legacy/  更早版本留下的存档备份（只读留档，可手动删）
exports/         你手动导出的存档包
converted/       导入 Word/PPT/Markdown 时的中间产物，可安全删除
config.json      软件设置（含 AI Key 明文，请勿分享）
native.log       原生窗口日志

不要手动改 archives/ 与 user/ 里的 JSON；需要换课请用软件里的导入。
`;

function ensureDataReadme() {
  try {
    const cur = fs.existsSync(README_FILE) ? fs.readFileSync(README_FILE, 'utf8') : '';
    // 内容改版（例如新增 backups/legacy 说明）时重写一次
    if (!cur || !cur.includes('backups/legacy')) fs.writeFileSync(README_FILE, README_TEXT, 'utf8');
  } catch (_) {}
}
ensureDataReadme();

module.exports = {
  APP_ROOT,
  PREVIEW,
  DATA_DIR,
  ARCHIVE_DIR,
  USER_DIR,
  EXPORT_DIR,
  TMP_DIR,
  BACKUP_DIR,
  DEFAULT_CONFIG,
  nowISO,
  readJSON,
  writeJSON,
  getConfig,
  saveConfig,
  listArchives,
  getArchive,
  archivePath,
  safeId,
  getNotes,
  saveNotes,
  getAiThreads,
  saveAiThreads,
  getProgress,
  saveProgress,
  resetProgress,
};
