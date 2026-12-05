/**
 * 再捞我一下 · 自动备份
 *
 * 目的：批注 / 刷题进度 / AI 对话只存在本机，任何一次误导入、误删、误重置都不该把它们带走。
 * 策略：在「会动用户数据」的操作之前，把该存档的 user/<id> + manifest.json 快照到
 *       <DATA_DIR>/backups/auto/<时间>--<id>--<原因>/；另外每天第一次启动做一次全量快照
 *       （只含 config.json 与 user/，体积很小）。每个存档保留最近 12 份，总量上限 60 份。
 */
'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const store = require('./store');

const AUTO_DIR = path.join(store.BACKUP_DIR, 'auto');
const CONVERTED_DIR = path.join(store.DATA_DIR, 'converted');
const KEEP_PER_ID = 12;
const KEEP_TOTAL = 60;
const DAILY_GAP_MS = 20 * 60 * 60 * 1000;

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function safeReason(reason) {
  return String(reason || 'manual').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'manual';
}

async function ensureDir() {
  await fsp.mkdir(AUTO_DIR, { recursive: true });
}

async function dirSize(dir) {
  let total = 0;
  let names = [];
  try { names = await fsp.readdir(dir); } catch (_) { return 0; }
  for (const n of names) {
    const p = path.join(dir, n);
    try {
      const st = await fsp.lstat(p);
      if (st.isDirectory()) total += await dirSize(p);
      else if (st.isFile()) total += st.size;
    } catch (_) {}
  }
  return total;
}

async function listRaw() {
  await ensureDir();
  const out = [];
  let names = [];
  try { names = await fsp.readdir(AUTO_DIR); } catch (_) {}
  for (const n of names) {
    const p = path.join(AUTO_DIR, n);
    let st;
    try { st = await fsp.stat(p); } catch (_) { continue; }
    if (!st.isDirectory()) continue;
    const [, id = '', reason = ''] = n.split('--');
    out.push({ name: n, dir: p, id, reason, at: new Date(st.mtimeMs).toISOString(), mtime: st.mtimeMs });
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out;
}

async function prune() {
  const items = await listRaw();
  const perId = new Map();
  const drop = [];
  items.forEach((it, i) => {
    const n = (perId.get(it.id) || 0) + 1;
    perId.set(it.id, n);
    if (n > KEEP_PER_ID || i >= KEEP_TOTAL) drop.push(it.dir);
  });
  for (const d of drop) {
    try { await fsp.rm(d, { recursive: true, force: true }); } catch (_) {}
  }
}

/**
 * 给单个存档做快照（用户数据 + manifest）。
 * @param {string} id 存档 id
 * @param {string} reason import / delete / reset / manual ...
 */
async function snapshotArchive(id, reason = 'manual') {
  const sid = store.safeId(id);
  await ensureDir();
  const userDir = path.join(store.USER_DIR, sid);
  const archiveDir = path.join(store.ARCHIVE_DIR, sid);
  const hasUser = fs.existsSync(userDir);
  const hasManifest = fs.existsSync(path.join(archiveDir, 'manifest.json'));
  if (!hasUser && !hasManifest) return null;

  const name = `${stamp()}--${sid}--${safeReason(reason)}`;
  const dest = path.join(AUTO_DIR, name);
  await fsp.mkdir(dest, { recursive: true });
  if (hasUser) await fsp.cp(userDir, path.join(dest, 'user'), { recursive: true });
  if (hasManifest) {
    await fsp.mkdir(path.join(dest, 'archive'), { recursive: true });
    await fsp.cp(path.join(archiveDir, 'manifest.json'), path.join(dest, 'archive', 'manifest.json'));
  }
  await store.writeJSON(path.join(dest, 'backup.json'), {
    schema: 'fuyan/backup@1',
    kind: 'archive',
    id: sid,
    reason: safeReason(reason),
    at: store.nowISO(),
  });
  await prune();
  return { ok: true, name, dir: dest, id: sid, reason: safeReason(reason) };
}

/** 全量快照：config.json + 所有 user/（不含存档正文与转换中间产物） */
async function snapshotAll(reason = 'manual') {
  await ensureDir();
  const name = `${stamp()}--_all--${safeReason(reason)}`;
  const dest = path.join(AUTO_DIR, name);
  await fsp.mkdir(dest, { recursive: true });
  const cfg = path.join(store.DATA_DIR, 'config.json');
  if (fs.existsSync(cfg)) await fsp.cp(cfg, path.join(dest, 'config.json'));
  if (fs.existsSync(store.USER_DIR)) {
    await fsp.cp(store.USER_DIR, path.join(dest, 'user'), { recursive: true });
  }
  await store.writeJSON(path.join(dest, 'backup.json'), {
    schema: 'fuyan/backup@1',
    kind: 'all',
    reason: safeReason(reason),
    at: store.nowISO(),
  });
  await prune();
  return { ok: true, name, dir: dest, reason: safeReason(reason) };
}

/** 启动时调用：距上次自动快照超过 20 小时就补一份 */
async function maybeDaily() {
  const items = await listRaw();
  const last = items.find((it) => it.reason === 'daily' || it.reason === 'manual');
  if (last && Date.now() - last.mtime < DAILY_GAP_MS) return null;
  return snapshotAll('daily');
}

/** 给设置页用的概览 */
async function info() {
  const items = await listRaw();
  const [archivesBytes, userBytes, backupsBytes, exportsBytes] = await Promise.all([
    dirSize(store.ARCHIVE_DIR),
    dirSize(store.USER_DIR),
    dirSize(store.BACKUP_DIR),
    dirSize(store.EXPORT_DIR),
  ]);
  return {
    dataDir: store.DATA_DIR,
    archivesDir: store.ARCHIVE_DIR,
    userDir: store.USER_DIR,
    exportsDir: store.EXPORT_DIR,
    backupsDir: store.BACKUP_DIR,
    lastBackup: items[0] ? { name: items[0].name, at: items[0].at, reason: items[0].reason } : null,
    backupCount: items.length,
    sizes: { archivesBytes, userBytes, backupsBytes, exportsBytes },
  };
}

function safeBackupName(name) {
  const n = String(name || '');
  if (!/^[0-9]{8}-[0-9]{6}--[A-Za-z0-9._-]+--[A-Za-z0-9_-]+$/.test(n)) throw new Error('非法的备份名');
  return n;
}

/** 列出快照（给设置页「恢复」用），最多 40 条 */
async function list() {
  const items = await listRaw();
  const out = [];
  for (const it of items.slice(0, 40)) {
    let meta = {};
    try { meta = await store.readJSON(path.join(it.dir, 'backup.json'), {}); } catch (_) {}
    let bytes = 0;
    try { bytes = await dirSize(it.dir); } catch (_) {}
    out.push({
      name: it.name,
      at: meta.at || it.at,
      reason: meta.reason || it.reason,
      kind: meta.kind || (it.id === '_all' ? 'all' : 'archive'),
      id: meta.id || (it.id === '_all' ? '' : it.id),
      bytes,
    });
  }
  return out;
}

/**
 * 从快照恢复用户数据（批注/进度/AI 对话）。
 * 恢复前会先把当前状态再存一份 pre-restore，所以「恢复错了」还能再救回来。
 */
async function restore(name) {
  const n = safeBackupName(name);
  const dir = path.join(AUTO_DIR, n);
  if (!fs.existsSync(dir)) throw new Error('备份不存在：' + n);
  const meta = await store.readJSON(path.join(dir, 'backup.json'), {});
  const snapUser = path.join(dir, 'user');

  if (meta.kind === 'archive' && meta.id && fs.existsSync(snapUser)) {
    const id = store.safeId(meta.id);
    const target = path.join(store.USER_DIR, id);
    await snapshotArchive(id, 'pre-restore');
    await fsp.rm(target, { recursive: true, force: true });
    await fsp.cp(snapUser, target, { recursive: true });
    return { ok: true, kind: 'archive', id, name: n, restored: [id] };
  }

  if (meta.kind === 'all' && fs.existsSync(snapUser)) {
    await snapshotAll('pre-restore');
    const ids = [];
    for (const raw of await fsp.readdir(snapUser)) {
      let id;
      try { id = store.safeId(raw); } catch (_) { continue; }
      const target = path.join(store.USER_DIR, id);
      await fsp.rm(target, { recursive: true, force: true });
      await fsp.cp(path.join(snapUser, raw), target, { recursive: true });
      ids.push(id);
    }
    return { ok: true, kind: 'all', name: n, restored: ids };
  }

  throw new Error('这个快照里没有可恢复的用户数据');
}

/** 清理导入资料的中间产物 converted/（不动 archives 与 user） */
async function cleanupConverted() {
  const freed = await dirSize(CONVERTED_DIR);
  let entries = 0;
  let names = [];
  try { names = await fsp.readdir(CONVERTED_DIR); } catch (_) {}
  for (const n of names) {
    try {
      await fsp.rm(path.join(CONVERTED_DIR, n), { recursive: true, force: true });
      entries += 1;
    } catch (_) {}
  }
  return { ok: true, freedBytes: freed, entries };
}

module.exports = {
  AUTO_DIR,
  snapshotArchive,
  snapshotAll,
  maybeDaily,
  info,
  cleanupConverted,
  listRaw,
  list,
  restore,
};
