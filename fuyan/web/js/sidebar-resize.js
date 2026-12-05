/* 再捞我一下 · 目录栏宽度拖动
 * 右侧分界线可拖动；双击恢复默认；⌥⇧←/→ 也可调整。
 * 宽度同时保存到 localStorage 和服务端 config（ui.sideWidth），换端口也能恢复。
 */
import { state } from './core.js';
import { api } from './api.js';

const KEY = 'fuyan.sideWidth';
const DEFAULT = 220;
const MIN = 200;
const MAX = 520;

let handle = null;
let side = null;
let dragging = false;
let startX = 0;
let startW = 0;
let saveTimer = 0;
let nudgeRaf = 0;
let initialized = false;

function maxWidth() {
  return Math.min(MAX, Math.max(MIN, Math.round(window.innerWidth * 0.42)));
}

function clamp(w) {
  const n = Number(w);
  if (!Number.isFinite(n)) return DEFAULT;
  return Math.round(Math.min(maxWidth(), Math.max(MIN, n)));
}

function currentWidth() {
  if (side && !side.hidden) {
    const w = side.getBoundingClientRect().width;
    if (w > 0) return w;
  }
  const css = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--side-w'));
  return Number.isFinite(css) ? css : DEFAULT;
}

function apply(w, { persist = false } = {}) {
  const n = clamp(w);
  document.documentElement.style.setProperty('--side-w', `${n}px`);
  if (handle) {
    handle.setAttribute('aria-valuenow', String(n));
    handle.setAttribute('aria-valuemax', String(maxWidth()));
  }
  scheduleReaderNudge();
  if (persist) {
    try { localStorage.setItem(KEY, String(n)); } catch (_) {}
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      api.saveConfig({ ui: { sideWidth: n } }).catch(() => {});
    }, 400);
  }
  return n;
}

/* WebKit 在 flex 宽度连续变化时偶尔不重绘 iframe：把 iframe 宽度钉到当前像素值再交回 100%。 */
function nudgeReader() {
  const f = document.getElementById('reader-frame');
  if (!f) return;
  const w = Math.max(1, Math.round(f.getBoundingClientRect().width || 0));
  f.style.width = `${w}px`;
  void f.offsetWidth;
  try {
    const w2 = f.contentWindow;
    w2.dispatchEvent(new Event('resize'));
    const y = w2.scrollY || 0;
    w2.scrollTo(w2.scrollX || 0, y + 1);
    w2.scrollTo(w2.scrollX || 0, y);
  } catch (_) {}
  requestAnimationFrame(() => { f.style.width = ''; });
}

function scheduleReaderNudge() {
  if (nudgeRaf) return;
  nudgeRaf = requestAnimationFrame(() => {
    nudgeRaf = 0;
    nudgeReader();
  });
}

function readLocal() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (_) {
    return null;
  }
}

export function applySidebarWidth(width) {
  if (Number.isFinite(Number(width)) && Number(width) > 0) apply(width);
}

/** 优先用本机（同端口）的即时值，其次用服务端 config，最后用 CSS 默认值。 */
export function restoreSidebarWidth() {
  const local = readLocal();
  if (local !== null) return apply(local);
  const cfg = Number(state.config && state.config.ui && state.config.ui.sideWidth);
  if (Number.isFinite(cfg) && cfg > 0) return apply(cfg);
}

function onDown(e) {
  if (e.button !== 0) return;
  dragging = true;
  startX = e.clientX;
  startW = currentWidth();
  handle.classList.add('dragging');
  document.body.classList.add('resizing-side');
  try { handle.setPointerCapture(e.pointerId); } catch (_) {}
  e.preventDefault();
}

function onMove(e) {
  if (!dragging) return;
  apply(startW + (e.clientX - startX));
}

function onUp(e) {
  if (!dragging) return;
  dragging = false;
  handle.classList.remove('dragging');
  document.body.classList.remove('resizing-side');
  try {
    if (handle.hasPointerCapture && handle.hasPointerCapture(e.pointerId)) {
      handle.releasePointerCapture(e.pointerId);
    }
  } catch (_) {}
  apply(currentWidth(), { persist: true });
}

function onKey(e) {
  const step = e.shiftKey ? 32 : 12;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    apply(currentWidth() + (e.key === 'ArrowRight' ? step : -step), { persist: true });
  } else if (e.key === 'Home') {
    e.preventDefault();
    apply(DEFAULT, { persist: true });
  }
}

export function initSidebarResize() {
  if (initialized) return;
  initialized = true;
  handle = document.getElementById('side-resizer');
  side = document.getElementById('side');
  if (!handle || !side) return;

  handle.setAttribute('aria-valuenow', String(Math.round(currentWidth())));
  handle.setAttribute('aria-valuemax', String(maxWidth()));
  restoreSidebarWidth();

  handle.addEventListener('pointerdown', onDown);
  // 指针捕获之外再加 window 兜底：拖到 iframe/窗口边缘也不会丢事件
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', () => { if (dragging) onUp({ pointerId: -1 }); });
  handle.addEventListener('dblclick', () => apply(DEFAULT, { persist: true }));
  handle.addEventListener('keydown', onKey);

  // 全局快捷键：⌥⇧←/→。输入框/可编辑区里不抢键。
  window.addEventListener('keydown', (e) => {
    if (!e.altKey || !e.shiftKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (e.target === handle) return; // handle 自己的 keydown 已处理
    const t = e.target;
    if (t && (t.matches?.('input,textarea,select') || t.isContentEditable)) return;
    e.preventDefault();
    const step = e.shiftKey ? 32 : 12;
    apply(currentWidth() + (e.key === 'ArrowRight' ? step : -step), { persist: true });
  });

  let ticking = false;
  window.addEventListener('resize', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      apply(currentWidth());
    });
  });
}
