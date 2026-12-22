/* 再捞我一下 · 前端基础：状态、事件、DOM 小工具、提示条 */

export const state = {
  archives: [],
  archiveId: '',
  manifest: null,
  questions: [],
  notes: [],
  progress: null,
  theme: 'light',
  config: null,
  reader: null, // 当前阅读器实例（供搜索/批注跳转）
  aiReady: false, // 是否已配置可用的 DeepSeek Key
  version: '',    // 应用版本（来自 /api/health）
};

const listeners = new Map();
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt).delete(fn);
}
export function emit(evt, data) {
  const set = listeners.get(evt);
  if (set) for (const fn of [...set]) {
    try { fn(data); } catch (e) { console.error('[emit]', evt, e); }
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** 在文本里标出命中词（用于搜索预览） */
export function markHits(text, terms, max = 160) {
  let t = String(text || '').replace(/\s+/g, ' ');
  if (!terms || !terms.length) return esc(t.slice(0, max));
  const low = t.toLowerCase();
  let first = -1;
  for (const term of terms) {
    const i = low.indexOf(term.toLowerCase());
    if (i >= 0 && (first < 0 || i < first)) first = i;
  }
  let start = Math.max(0, first - 30);
  if (first < 0) start = 0;
  let out = t.slice(start, start + max);
  let html = esc(out);
  for (const term of terms) {
    if (!term) continue;
    const re = new RegExp(escRe(term), 'gi');
    html = html.replace(re, (m) => `<mark>${m}</mark>`);
  }
  return (start > 0 ? '…' : '') + html + (start + max < t.length ? '…' : '');
}

export function escRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function fmtNum(n) {
  if (n == null) return '—';
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m} 分 ${s} 秒` : `${s} 秒`;
}

export function fmtClock(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const p = (n) => String(n).padStart(2, '0');
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

/**
 * 很轻的 Markdown 渲染：只做加粗/斜体/行内代码/标题/列表/引用/问答复读。
 * 先 esc 再套自己的标签，不会引入存档或模型给的 HTML。
 */
export function mdLite(text) {
  const src = String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim();
  if (!src) return '';
  const inline = (line) => esc(line)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  const out = [];
  let list = '';
  let para = [];
  const closeList = () => { if (list) { out.push(`</${list}>`); list = ''; } };
  const flushPara = () => { if (para.length) { out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; } };
  for (const raw of src.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { closeList(); flushPara(); continue; }
    const h = /^(#{1,6})\s+(.+)$/.exec(line);
    if (h) { closeList(); flushPara(); out.push(`<div class="md-h">${inline(h[2])}</div>`); continue; }
    const q = /^>\s?(.*)$/.exec(line);
    if (q) { closeList(); flushPara(); out.push(`<blockquote>${inline(q[1])}</blockquote>`); continue; }
    const li = /^[-•]\s+(.+)$/.exec(line);
    if (li) {
      flushPara();
      if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
      out.push(`<li>${inline(li[1])}</li>`);
      continue;
    }
    const ol = /^\d+[.、)]\s+(.+)$/.exec(line);
    if (ol) {
      flushPara();
      if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; }
      out.push(`<li>${inline(ol[1])}</li>`);
      continue;
    }
    const qa = /^([问答])\s+(.+)$/.exec(line);
    if (qa) {
      closeList(); flushPara();
      out.push(`<p class="md-qa"><span class="md-tag ${qa[1] === '问' ? 'q' : 'a'}">${qa[1]}</span>${inline(qa[2])}</p>`);
      continue;
    }
    para.push(line);
  }
  closeList(); flushPara();
  return out.join('');
}

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function timeAgo(iso) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (isNaN(t)) return '';
  const diff = (Date.now() - t) / 1000;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  return `${Math.floor(diff / 86400)} 天前`;
}

/* ---------------------------------------------------------------- 提示条 */
export function toast(msg, type = '', ms = 2400) {
  const wrap = $('#toast-wrap');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .25s, transform .25s';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 260);
  }, ms);
}

/* ---------------------------------------------------------------- 弹窗 */
let modalClose = null;
let modalAfterClose = null;
export function openModal(html, { onMount, closable = true, wide = false, onClose } = {}) {
  closeModal();
  const root = $('#modal-root');
  const mask = document.createElement('div');
  mask.className = 'mask';
  mask.addEventListener('click', () => closable && closeModal());
  const box = document.createElement('div');
  box.className = 'modal';
  if (wide) box.style.width = 'min(760px,94vw)';
  box.innerHTML = html;
  root.appendChild(mask);
  root.appendChild(box);
  const onKey = (e) => {
    if (e.key === 'Escape' && closable) closeModal();
  };
  document.addEventListener('keydown', onKey);
  modalAfterClose = typeof onClose === 'function' ? onClose : null;
  modalClose = () => {
    document.removeEventListener('keydown', onKey);
    mask.remove();
    box.remove();
    modalClose = null;
    const cb = modalAfterClose;
    modalAfterClose = null;
    if (cb) { try { cb(); } catch (_) {} }
  };
  if (onMount) onMount(box);
  const first = box.querySelector('textarea,input,button.primary');
  if (first) setTimeout(() => first.focus(), 30);
  return box;
}
export function closeModal() {
  if (modalClose) modalClose();
}

export function confirmDialog(title, message, { okText = '确定', danger = false } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(v);
    };
    openModal(
      `<h3>${esc(title)}</h3><p class="sub">${esc(message)}</p>
       <div class="foot"><button class="btn" data-act="cancel">取消</button>
       <button class="btn ${danger ? 'danger' : 'primary'}" data-act="ok">${esc(okText)}</button></div>`,
      {
        onMount(box) {
          box.querySelector('[data-act=cancel]').onclick = () => finish(false);
          box.querySelector('[data-act=ok]').onclick = () => finish(true);
        },
        // Esc、点遮罩、或被新弹窗顶掉：都按「取消」结算，避免调用方永远 await
        onClose() { if (!settled) { settled = true; resolve(false); } },
      }
    );
  });
}

/* ---------------------------------------------------------------- 主题 */
export function applyTheme(theme) {
  const t = theme === 'auto'
    ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme;
  document.documentElement.dataset.theme = t;
  // 让原生控件（滚动条、输入框、下拉）跟着一起变，不然深色页面里仍是亮控件
  document.documentElement.style.colorScheme = t==='dark'?'dark':'light';
  state.theme = t;
  const btn = $('#btn-theme');
  if (btn) {
    const label = {light:'日间',dark:'夜间',paper:'类纸',auto:'跟随系统'}[theme];
    btn.innerHTML = '<svg class="ico" viewBox="0 0 16 16"><use href="#i-theme"/></svg><em>'+label+'</em>';
    btn.title = '切换外观 · ' + label;
    btn.setAttribute('aria-label',btn.title);
    document.querySelectorAll('#appearance [data-choice]').forEach(el=>{
      el.setAttribute('aria-pressed',String(el.dataset.choice===theme));
    });
  }
  // 通知阅读器把主题同步进 iframe（存档内容里也有 [data-theme="dark"]）
  try {
    window.dispatchEvent(new CustomEvent('fuyan:theme', { detail: t }));
  } catch (_) {}
  try {
    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage({ type: 'theme', theme: t==='dark'?'dark':'light' });
    }
  } catch (_) {}
}

let systemThemeBound = false;
/** auto 主题跟随系统切换；只绑一次 */
export function bindSystemTheme() {
  if (systemThemeBound || !window.matchMedia) return;
  systemThemeBound = true;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    let pref = 'auto';
    try { pref = localStorage.getItem('fuyan.theme') || 'auto'; } catch (_) {}
    if (pref === 'auto') applyTheme('auto');
  };
  if (mq.addEventListener) mq.addEventListener('change', onChange);
  else if (mq.addListener) mq.addListener(onChange);
}

let activeThemeTransition = null;

export function toggleTheme(ev, next) {
  if (!['light','paper','dark','auto'].includes(next)) return;
  const commit = () => {
    applyTheme(next);
    try { localStorage.setItem('fuyan.theme', next); } catch (_) {}
    if (state.config) {
      import('./api.js').then(({ api }) => api.saveConfig({ ui: { theme: next } }).catch(() => {}));
    }
  };

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduceMotion) {
    commit();
    return;
  }

  const btn = $('#btn-theme');
  let x = window.innerWidth - 48;
  let y = 24;
  if (btn) {
    const r = btn.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      x = r.left + r.width / 2;
      y = r.top + r.height / 2;
    }
  } else if (ev && typeof ev.clientX === 'number' && (ev.clientX || ev.clientY)) {
    x = ev.clientX;
    y = ev.clientY;
  }
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  if (activeThemeTransition) {
    try { activeThemeTransition.skipTransition(); } catch (_) {}
    activeThemeTransition = null;
  }

  const transition = document.startViewTransition(() => {
    commit();
  });
  activeThemeTransition = transition;
  transition.finished.finally(() => {
    if (activeThemeTransition === transition) activeThemeTransition = null;
  });

  transition.ready.then(() => {
    document.documentElement.animate(
      {
        clipPath: [
          `circle(0px at ${x}px ${y}px)`,
          `circle(${endRadius}px at ${x}px ${y}px)`,
        ],
      },
      {
        duration: 520,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        pseudoElement: '::view-transition-new(root)',
      }
    );
  }).catch(() => {});
}
