/* 再捞我一下 · 应用入口：路由 + 全局状态装载 */
import { state, $, esc, applyTheme, toggleTheme, bindSystemTheme, toast, emit, openModal, closeModal } from './core.js';
import { api, drain } from './api.js';
import * as library from './library.js';
import * as reader from './reader.js';
import * as quiz from './quiz.js';
import * as notes from './notes.js';
import * as settings from './settings.js';
import { openSearch } from './search.js';
import { initSidebarResize, restoreSidebarWidth } from './sidebar-resize.js';
import { subjectArtSvg } from './subject-art.js';
import { renderNoteMarkdown } from './note-format.js';

import * as study from './study.js';
const views = { library, reader, quiz, notes, settings, study };
let current = null;

/* ---------------------------------------------------------------- 前进/后退 */
const nav = { stack: [], idx: -1, silent: false };
const hashNow = () => location.hash || '#/';

function updateNavButtons() {
  const b = $('#btn-back');
  const f = $('#btn-forward');
  if (b) b.disabled = nav.idx <= 0;
  if (f) f.disabled = nav.idx >= nav.stack.length - 1;
}

function recordNav() {
  const h = hashNow();
  if (nav.silent) {
    nav.silent = false;
    return updateNavButtons();
  }
  if (nav.stack[nav.idx] === h) return updateNavButtons();
  // 用户用浏览器自己的前进/后退
  if (nav.idx > 0 && nav.stack[nav.idx - 1] === h) { nav.idx--; return updateNavButtons(); }
  if (nav.idx < nav.stack.length - 1 && nav.stack[nav.idx + 1] === h) { nav.idx++; return updateNavButtons(); }
  nav.stack = nav.stack.slice(0, nav.idx + 1);
  nav.stack.push(h);
  nav.idx = nav.stack.length - 1;
  updateNavButtons();
}

function navBack() {
  if (nav.idx <= 0) return;
  nav.idx--;
  nav.silent = true;
  location.hash = nav.stack[nav.idx];
  updateNavButtons();
}

function navForward() {
  if (nav.idx >= nav.stack.length - 1) return;
  nav.idx++;
  nav.silent = true;
  location.hash = nav.stack[nav.idx];
  updateNavButtons();
}

/* ---------------------------------------------------------------- 存档装载 */
const archiveCache = new Map();

export async function loadArchive(id) {
  if (archiveCache.has(id)) {
    const a = archiveCache.get(id);
    state.archiveId = id;
    state.manifest = a.manifest;
    state.questions = a.questions;
    return a;
  }
  const seq=routeSeq;
  const [{ manifest }, q] = await Promise.all([api.getArchive(id), api.getQuestions(id)]);
  if (seq!==routeSeq) throw new Error('已切换课程');
  const a = { manifest, questions: q.questions || [] };
  archiveCache.set(id, a);
  state.archiveId = id;
  state.manifest = manifest;
  state.questions = a.questions;
  return a;
}

export async function loadUserData(id) {
  const seq=routeSeq;
  const [n, p] = await Promise.all([api.getNotes(id), api.getProgress(id)]);
  if(seq!==routeSeq)throw new Error('已切换课程');
  state.notes = n.notes.items || [];
  state.progress = p.progress;
  updateNoteCount();
  return { notes: state.notes, progress: state.progress };
}

export function updateNoteCount() {
  const el = $('#note-count');
  const n = (state.notes || []).length;
  el.textContent = String(n);
  el.hidden = n === 0;
}

export async function reloadArchives() {
  archiveCache.clear(); // 同名存档被替换后，必须重新拉 manifest/题库
  const r = await api.listArchives();
  state.archives = (r.archives || []).sort((a, b) => {
    const t = String(b.builtAt || '').localeCompare(String(a.builtAt || ''));
    return t !== 0 ? t : String(a.title || '').localeCompare(String(b.title || ''), 'zh');
  });
  emit('archives', state.archives);
  return state.archives;
}

/* ---------------------------------------------------------------- 路由 */
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const seg = pathPart.split('/').filter(Boolean);
  const query = new URLSearchParams(queryPart || '');
  if (!seg.length) return { view: 'library', params: {}, query };
  const [name, ...rest] = seg;
  if (['course','practice','records','annotations'].includes(name))return {view:'study',params:{screen:name,id:rest[0]},query};
  if (name === 'read') return { view: 'reader', params: { id: rest[0] }, query };
  if (name === 'quiz') return { view: 'quiz', params: { id: rest[0], mode: rest[1] }, query };
  if (name === 'notes') return { view: 'notes', params: { id: rest[0] }, query };
  if (name === 'settings') return { view: 'settings', params: {}, query };
  return { view: 'library', params: {}, query };
}

export function go(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

let heroMorph = null;

function clearHeroMorph() {
  if (!heroMorph) return;
  heroMorph.animation?.cancel();
  heroMorph.element?.remove();
  heroMorph = null;
}

export function expandTo(sourceEl, hash, meta = {}) {
  if (heroMorph?.hash === hash) return;
  clearHeroMorph();
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isE2E = new URLSearchParams(location.search).has('e2e');
  if (!sourceEl?.animate || reduced || isE2E) {
    go(hash);
    return;
  }

  const rect = sourceEl.getBoundingClientRect();
  if(hash.startsWith('#/course/')){
    const parts=[['.tile-art','.course-artwork'],['.hero-title,.tile-title','.course-name']];
    heroMorph={hash,parts:parts.map(([from,to])=>({rect:sourceEl.querySelector(from)?.getBoundingClientRect(),to}))};
    go(hash);return;
  }
  const target = $('#main').getBoundingClientRect();
  if (!rect.width || !rect.height || !target.width || !target.height) {
    go(hash);
    return;
  }

  const rootStyle = getComputedStyle(document.documentElement);
  const srcStyle = getComputedStyle(sourceEl);
  const startBg = srcStyle.backgroundColor || rootStyle.getPropertyValue('--panel').trim() || '#ffffff';
  const startBorder = srcStyle.borderColor || 'transparent';
  const isDark = document.documentElement.dataset.theme !== 'light';
  const archMeta = meta.id ? (state.archives || []).find((a) => a.id === meta.id) : null;
  const endBg = (!isDark && archMeta?.theme?.bg)
    ? archMeta.theme.bg
    : (rootStyle.getPropertyValue('--bg').trim() || (isDark ? '#0D0F14' : '#F7F8FA'));

  const morph = document.createElement('div');
  morph.className = 'hero-morph';
  morph.setAttribute('aria-hidden', 'true');
  if (meta.color) morph.style.setProperty('--c', meta.color);
  Object.assign(morph.style, {
    left: `${target.left}px`,
    top: `${target.top}px`,
    width: `${target.width}px`,
    height: `${target.height}px`,
    backgroundColor: endBg,
    borderRadius: '0px',
    border: '1px solid transparent',
  });
  morph.innerHTML = `<div class="hero-morph-details">
    <div class="hero-morph-art">${meta.id ? subjectArtSvg(meta.id, meta.title || '') : ''}</div>
    ${meta.title ? `<div class="hero-morph-title">${esc(meta.title)}</div>` : ''}
  </div>`;
  document.body.appendChild(morph);

  // 先按阅读区尺寸排版，再用变换从卡片的位置与大小展开，同时把底色自然过渡到目标正文背景色。
  const from = `translate(${rect.left - target.left}px, ${rect.top - target.top}px) `
    + `scale(${rect.width / target.width}, ${rect.height / target.height})`;
  const animation = morph.animate([
    {
      transform: from,
      backgroundColor: startBg,
      borderRadius: '18px',
      borderColor: startBorder,
    },
    {
      transform: 'none',
      backgroundColor: endBg,
      borderRadius: '0px',
      borderColor: 'transparent',
    },
  ], {
    duration: 280,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    fill: 'forwards',
  });
  heroMorph = { hash, element: morph, animation };
  go(hash);
}

export function setCrumbs(html) {
  $('#crumbs').innerHTML = html;
}

let routeSeq = 0;

async function route() {
  const seq = ++routeSeq;
  const { view, params, query } = parseRoute();
  const transition = heroMorph;
  if(transition?.hash!==hashNow())clearHeroMorph();
  const mod = views[view] || views.library;
  // 任何一次路由切换都先销毁旧视图：同视图重进（quiz/a → quiz/b、重复 go）也要清监听和定时器
  if (current && current.destroy) {
    try { current.destroy(); } catch (_) {}
  }
  current=null;
  await drain();
  if (seq!==routeSeq) return;
  current = mod;
  document.body.classList.toggle('reading', view === 'reader');
  // 侧栏/主区复位
  const side = $('#side');
  const main = $('#main');
  window.scrollTo(0,0);
  side.hidden = true;
  side.classList.remove('show');
  side.inert=false;
  main.className = 'main';
  main.innerHTML = '';
  if(view==='study' && !params.id){state.archiveId='';state.notes=[];state.questions=[];updateNoteCount();}
  try {
    await mod.render(params, query);
  } catch (e) {
    if (seq !== routeSeq) return;
    console.error(e);
    main.innerHTML = `<div class="wrap"><div class="empty"><div class="big">出错了</div><p>${esc(e.message || e)}</p>
      <p><button class="btn" onclick="location.hash='#/'">回到存档库</button></p></div></div>`;
  }
  if (seq !== routeSeq) return; // 已经有更新的路由，别用旧结果覆盖
  updateHeader();
  if (transition && heroMorph === transition) {
    if(transition.parts){
      heroMorph=null;
      for(const {rect,to} of transition.parts){
        const el=$(to);
        if(!el||!rect?.width)continue;
        const dest=el.getBoundingClientRect();
        if(!dest.width)continue;
        const scale=to==='.course-name'?rect.height/dest.height:rect.width/dest.width;
        el.animate([{transform:`translate(${rect.x-dest.x}px,${rect.y-dest.y}px) scale(${scale})`,transformOrigin:'top left'},
          {transform:'none',transformOrigin:'top left'}],{duration:405,easing:'cubic-bezier(.21,.78,.2,1)'});
      }
      return;
    }
    transition.hash = null;
    transition.animation = transition.element.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 120,
      easing: 'ease-out',
      fill: 'forwards',
    });
    transition.animation.finished.then(() => {
      if (heroMorph === transition) clearHeroMorph();
    }, () => {});
  }
}

function syncSidebarToggle() {
  const side = $('#side');
  const btn = $('#btn-sidebar');
  const edge = $('#side-edge-toggle');
  const hasSide = !!(side && !side.hidden);
  const open = hasSide && (innerWidth<=760 ? side.classList.contains('show') : !document.body.classList.contains('side-collapsed'));
  const compactLibrary = innerWidth<=940 && !!document.querySelector('.lib-wrap');
  side.inert = hasSide && !open && !compactLibrary;
  if (btn) {
    btn.hidden = !hasSide || compactLibrary;
    btn.classList.toggle('active', open);
    btn.setAttribute('aria-pressed', String(open));
  }
  if (edge) {
    edge.hidden = !(hasSide && !open);
  }
}

let sidebarTimer;
function setSidebarCollapsed(collapsed) {
  if (innerWidth<=760) {
    $('#side').classList.toggle('show', !collapsed);
    syncSidebarToggle();
    if(collapsed) $('#btn-sidebar').focus({preventScroll:true});
    else $('#side a')?.focus({preventScroll:true});
    return;
  }
  clearTimeout(sidebarTimer);
  document.body.classList.add('switching');
  sidebarTimer=setTimeout(()=>document.body.classList.remove('switching'),320);
  document.body.classList.toggle('side-collapsed', !!collapsed);
  try { localStorage.setItem('fuyan.sideCollapsed', collapsed ? '1' : '0'); } catch (_) {}
  syncSidebarToggle();
}

function toggleSidebar() {
  const side = $('#side');
  if (!side || side.hidden || $('#btn-sidebar').hidden) return;
  setSidebarCollapsed(innerWidth<=760 ? side.classList.contains('show') : !document.body.classList.contains('side-collapsed'));
}

function updateHeader() {
  const id = state.archiveId;
  const view = parseRoute().view;
  $('#btn-notes').disabled = !id;
  $('#btn-quiz').disabled = !id || !state.questions.length;
  $('#btn-notes').style.opacity = id ? 1 : 0.45;
  $('#btn-quiz').style.opacity = id && state.questions.length ? 1 : 0.45;
  $('#btn-notes').classList.toggle('active', view === 'notes');
  $('#btn-quiz').classList.toggle('active', view === 'quiz');
  $('#btn-settings').classList.toggle('active', view === 'settings');
  syncSidebarToggle();
}

/* ---------------------------------------------------------------- 侧栏 */
export function renderSide(manifest, activeSectionId) {
  const side = $('#side');
  side.hidden = false;
  const items = (manifest.nav || [])
    .map((n) => {
      if (n.group) return `<div class="grp">${esc(n.group)}</div>`;
      const sid = n.sectionId || '';
      return `<div class="side-item" data-for="${esc(sid)}">
        <a href="#/read/${manifest.id}?s=${encodeURIComponent(sid || n.anchor)}" data-section="${esc(sid)}" class="${sid && sid === activeSectionId ? 'on' : ''}">
        <span class="no">${esc(n.badge || '')}</span><span class="t">${esc(n.title)}</span>
        ${n.count ? `<span class="n">${n.count}</span>` : ''}</a>
        <div class="side-sub" hidden></div>
      </div>`;
    })
    .join('');
  side.innerHTML = `<div class="side-heading"><strong>${esc(manifest.title)}</strong><small>课程目录</small></div>${items}
    <div class="side-actions">
      <button class="btn sm" data-side="quiz"><svg class="ico" viewBox="0 0 16 16"><use href="#i-list"/></svg>刷题${manifest.quiz && manifest.quiz.total ? `（${manifest.quiz.total}）` : ''}</button>
      <button class="btn sm" data-side="notes"><svg class="ico" viewBox="0 0 16 16"><use href="#i-pencil"/></svg>批注</button>
    </div>
    <div class="side-foot">${esc(manifest.subtitle || '')}<br>v${esc(manifest.version || '')}</div>`;
  arrangeLessonLinks(side, manifest.nav || []);
  side.querySelectorAll('[data-side]').forEach((b) => {
    b.onclick = () => go(b.dataset.side === 'quiz' ? `#/quiz/${manifest.id}` : `#/notes/${manifest.id}`);
  });
  side.querySelectorAll('a[data-section]').forEach((a) => {
    a.addEventListener('click', (e) => {
      // 阅读器内：直接滚动，不重新加载 iframe
      if (a.dataset.toc === '1') return; // 目录模式下由阅读器接管（点击展开/收起）
      const reader = state.reader;
      if (reader && a.classList.contains('has-lesson-sub')) {
        const group = document.getElementById(a.getAttribute('aria-controls'));
        if (group) {
          e.preventDefault();
          const open = group.inert;
          setSideDisclosure(a, group, open);
          if (open && !a.classList.contains('on')) reader.goto(a.dataset.section);
          else markSideActive(reader.fy.api.currentSection());
          return;
        }
      }
      if (reader) {
        e.preventDefault();
        reader.goto(a.dataset.section || '');
      }
    });
  });
}

// 可选的 parent 指向同一存档中的课次 sectionId。
function arrangeLessonLinks(side, nav) {
  const links = new Map([...side.querySelectorAll('a[data-section]')]
    .map((link) => [link.dataset.section, link]));
  const groups = new Map();
  for (const entry of nav) {
    if (!entry.parent || entry.parent === entry.sectionId) continue;
    const parent = links.get(entry.parent);
    const child = links.get(entry.sectionId);
    if (!parent || !child) continue;
    // 新版阅读器会为普通章节自动生成标题目录。逐课目录使用显式子项。
    const parentItem = parent.closest('.side-item');
    const childItem = child.closest('.side-item');
    if (parentItem) parentItem.classList.remove('side-item');
    if (childItem) childItem.classList.remove('side-item');
    let group = groups.get(entry.parent);
    if (!group) {
      group = document.createElement('div');
      group.id = 'lesson-children-' + entry.parent;
      group.dataset.lessonChildren = entry.parent;
      group.inert = true;
      const inner = document.createElement('div');
      inner.className = 'lesson-children-inner';
      group.append(inner);
      parent.classList.add('has-lesson-sub');
      parent.setAttribute('aria-controls', group.id);
      parent.setAttribute('aria-expanded', 'false');
      (parentItem || parent).after(group);
      groups.set(entry.parent, group);
    }
    child.dataset.lessonParent = entry.parent;
    group.querySelector('.lesson-children-inner').append(childItem || child);
  }
}

export function setSideDisclosure(link, panel, open) {
  const container = panel.classList.contains('side-sub') ? panel.parentElement : panel;
  container.classList.toggle('open', open);
  panel.inert = !open;
  link.setAttribute('aria-expanded', String(open));
}

export function markSideActive(sectionId, { expand = false } = {}) {
  const links = [...document.querySelectorAll('#side a[data-section]')];
  const active = links.find((link) => link.dataset.section === sectionId);
  const parent = active?.dataset.lessonParent
    ? links.find((link) => link.dataset.section === active.dataset.lessonParent)
    : null;
  const owner = parent || active;
  const panel = owner?.hasAttribute('aria-controls')
    ? document.getElementById(owner.getAttribute('aria-controls'))
    : null;
  if (expand && panel) setSideDisclosure(owner, panel, true);
  const visible = parent && panel?.inert ? parent : active;
  links.forEach((link) => link.classList.toggle('on', link === visible));
}

/* ---------------------------------------------------------------- 启动 */
async function boot() {
  initSidebarResize();
  try {
    if (localStorage.getItem('fuyan.sideCollapsed') === '1') {
      document.body.classList.add('side-collapsed');
    }
  } catch (_) {}
  // 主题（auto 时跟随系统切换）
  let theme = 'light';
  try { theme = localStorage.getItem('fuyan.theme') || 'auto'; } catch (_) {}
  applyTheme(theme);
  bindSystemTheme();

  try {
    const cr = await api.getConfig();
    state.config = cr.config;
    state.aiReady = !!cr.hasKey;
    try { const h = await api.health(); state.version = h.version || ''; } catch (_) {}
    if (state.config && state.config.ui && state.config.ui.theme && !localStorage.getItem('fuyan.theme')) {
      applyTheme(state.config.ui.theme);
    }
    restoreSidebarWidth();
  } catch (e) {
    console.warn('读取配置失败', e);
  }

  bindHeader();

  window.addEventListener('hashchange', () => {
    recordNav();
    route();
  });
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
      e.preventDefault();
      toggleSidebar();
      return;
    }
    const el = e.target;
    const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
    if (typing) return;
    // ⌥⇧←/→ 是「调侧栏宽度」，不能再触发前进/后退
    if (e.altKey && !e.shiftKey && e.key === 'ArrowLeft') { e.preventDefault(); navBack(); }
    if (e.altKey && !e.shiftKey && e.key === 'ArrowRight') { e.preventDefault(); navForward(); }
    if (e.key === 'Escape') {
      const cmdk = $('#cmdk');
      if (cmdk && !cmdk.hidden) cmdk.hidden = true;
    }
  });

  await reloadArchives();
  if (!location.hash) location.hash = '#/';
  nav.stack = [hashNow()];
  nav.idx = 0;
  await route();
  updateNavButtons();
  $('#boot').classList.add('gone');
  setTimeout(() => {
    $('#boot').remove();
    showUpdateNotice();
  }, 500);
  startUpdateChecks();

  const params = new URLSearchParams(location.search);
  if (params.has('e2e')) {
    import('./e2e.js').then((m) => m.run(params.get('e2e') || 'reader')).catch((e) => {
      document.title = 'E2E ERROR ' + e.message;
    });
  }
}

function bindHeader() {
  $('#btn-search').onclick = () => openSearch();
  const appearance=$('#appearance');
  appearance.onclick=e=>{
    const button=e.target.closest('[data-choice]');
    if(!button) return;
    appearance.hidePopover();
    toggleTheme(e,button.dataset.choice);
  };
  $('#side-shade').onclick=()=>setSidebarCollapsed(true);
  $('#side').addEventListener('click',e=>{
    if(innerWidth<=760 && e.target.closest('.side-sub-item, [data-side], a:not([data-toc])')) setSidebarCollapsed(true);
  });
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape' && !e.isComposing && $('#side').classList.contains('show') &&
       !document.querySelector(':popover-open,#modal-root > *,#cmdk:not([hidden])')) setSidebarCollapsed(true);
  });
  window.addEventListener('resize',()=>{
    document.body.classList.remove('switching');
    if(innerWidth>760) $('#side').classList.remove('show');
    syncSidebarToggle();
  });
  $('#btn-settings').onclick = () => go('#/settings');
  $('#btn-back').onclick = navBack;
  $('#btn-forward').onclick = navForward;
  if ($('#btn-sidebar')) $('#btn-sidebar').onclick = toggleSidebar;
  if ($('#side-edge-toggle')) $('#side-edge-toggle').onclick = toggleSidebar;
  $('#btn-update').onclick = () => openUpdateBox();
  $('#btn-notes').onclick = () => {
    if (!state.archiveId) return toast('先打开一个存档', 'bad');
    go(`#/notes/${state.archiveId}`);
  };
  $('#btn-quiz').onclick = () => {
    if (!state.archiveId) return toast('先打开一个存档', 'bad');
    if (!state.questions.length) return toast('这个存档没有题库', 'bad');
    go(`#/quiz/${state.archiveId}`);
  };
}

/* ---------------------------------------------------------------- 软件更新 */
let updateInfo = null;
let updateCheck = null;
let lastUpdateCheck = 0;
let updateNoticeTimer;
const shownUpdates = new Set();

function checkUpdateSoon() {
  if (updateCheck) return updateCheck;
  lastUpdateCheck = Date.now();
  updateCheck = api.appUpdate().then((r) => {
    updateInfo = r;
    const btn = $('#btn-update');
    if (r.hasUpdate) {
      btn.hidden = false;
      btn.title = r.message || '有新版本';
      btn.innerHTML = `<svg class="ico" viewBox="0 0 16 16"><use href="#i-up"/></svg><em>v${esc(r.remote.version)}</em>`;
    } else {
      btn.hidden = true;
    }
    return r;
  }).catch((error) => error.data || { ok: false, message: error.message })
    .finally(() => { updateCheck = null; });
  return updateCheck;
}

function updateKey(info) {
  return JSON.stringify([info.remote.version, info.remote.update]);
}

function showUpdateNotice() {
  clearTimeout(updateNoticeTimer);
  if ($('#boot') || document.hidden || !updateInfo?.hasUpdate || shownUpdates.has(updateKey(updateInfo))) return;
  if ($('#modal-root').childElementCount || !$('#cmdk').hidden) {
    updateNoticeTimer = setTimeout(showUpdateNotice, 2000);
    return;
  }
  openUpdateBox();
}

function startUpdateChecks() {
  const refresh = () => { void checkUpdateSoon().then(showUpdateNotice); };
  const onReturn = () => {
    if (document.hidden) return;
    if (Date.now() - lastUpdateCheck >= 60000) refresh();
    else showUpdateNotice();
  };
  refresh();
  setInterval(refresh, 5 * 60 * 1000);
  window.addEventListener('focus', onReturn);
  document.addEventListener('visibilitychange', onReturn);
}

export function openUpdateBox(info = updateInfo) {
  const r = info || {};
  const remote = r.remote || {};
  const local = r.local || {};
  const canOpen = /^https?:\/\//.test(remote.url || '');
  const changes = (r.changes || []).map(({ version, notes }) => `<section>
    <h4>v${esc(version)}</h4>
    <div class="md note-rich-text">${notes ? renderNoteMarkdown(notes) : '暂无更新说明'}</div>
  </section>`).join('');
  if (r.hasUpdate) shownUpdates.add(updateKey(r));
  const box = openModal(
    `<h3 id="software-update-title">${r.hasUpdate ? '发现软件新版本' : '软件更新'}</h3>
     <p class="sub">当前 v${esc(local.version || '')}${remote.version ? ` · 远端 v${esc(remote.version)}` : ''}</p>
     ${r.platform === 'darwin' ? '<div class="note" style="margin-bottom:12px">macOS 版不支持自动安装：检测到新版本时请手动替换程序包。</div>' : ''}
     ${r.ok ? '' : `<div class="note" style="margin-bottom:12px">${esc(r.message || '检查失败')}</div>`}
     ${r.ok && r.hasUpdate ? `<div class="verdict ok" style="margin:0 0 12px"><b>${esc(r.message)}</b></div>` : ''}
     ${changes ? `<div class="note software-update-notes" aria-label="更新内容">${changes}</div>` : ''}
     <p class="sub" data-u="status" role="status" hidden></p>
     <progress data-u="progress" max="100" style="width:100%" hidden></progress>
     <div class="foot">
       <button class="btn" data-u="close">${r.hasUpdate ? '暂不更新' : '关闭'}</button>
       <button class="btn" data-u="recheck">重新检查</button>
       ${canOpen ? '<button class="btn" data-u="open">浏览器下载</button>' : ''}
       ${r.canInstall ? '<button class="btn primary" data-u="download">下载并更新</button>' : ''}
       <button class="btn primary" data-u="install" hidden>重启并安装</button>
       ${r.configured === false ? '<button class="btn" data-u="settings">去设置更新源</button>' : ''}
     </div>`,
    {
      onMount(el) {
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-modal', 'true');
        el.setAttribute('aria-labelledby', 'software-update-title');
        el.querySelector('[data-u=close]').onclick = closeModal;
        el.querySelector('[data-u=recheck]').onclick = async () => {
          const recheck = el.querySelector('[data-u=recheck]');
          recheck.disabled = true;
          const result = await checkUpdateSoon();
          if (el.isConnected) openUpdateBox(result);
        };
        const o = el.querySelector('[data-u=open]');
        if (o) o.onclick = () => api.openExternal(remote.url).catch(() => {});
        const s = el.querySelector('[data-u=settings]');
        if (s) s.onclick = () => { closeModal(); go('#/settings'); };
        bindUpdateJob(el, remote.version);
      },
    }
  );
  return box;
}

// The installer stops Node before asking the native window to close.
let installingAfterSave=false;
function bindUpdateJob(box, version) {
  const status = box.querySelector('[data-u=status]');
  const progress = box.querySelector('[data-u=progress]');
  const download = box.querySelector('[data-u=download]');
  const install = box.querySelector('[data-u=install]');
  let timer;
  let restarting = false;
  let restartDeadline = 0;

  function draw(job) {
    if (job.version && job.version !== version && !restarting) return;
    clearTimeout(timer);
    const { phase, error, bytes, received } = job;
    const fetching = phase === 'downloading' || phase === 'verifying';
    const active = fetching || phase === 'ready' || phase === 'installing';
    const percent = bytes ? Math.floor(received * 100 / bytes) : null;
    const messages = {
      downloading: percent === null ? '正在连接发布服务器…' : `正在下载更新 · ${percent}%`,
      verifying: '正在校验并准备安装…',
      ready: '下载和校验完成。可以重启并安装。',
      installing: '正在安装，软件会自动重新连接…',
      installed: `已更新到 v${job.version}`,
      'rolled-back': '新版未能启动，已恢复旧版。',
      error: '更新未完成。',
    };
    status.hidden = !messages[phase];
    status.textContent = [messages[phase], error].filter(Boolean).join(' ');
    progress.hidden = !fetching;
    if (percent === null) progress.removeAttribute('value');
    else progress.value = percent;
    if (download) download.hidden = active || phase === 'installed';
    install.hidden = phase !== 'ready';
    install.disabled = false;
    if (restarting && phase === 'installed') { location.reload(); return; }
    if (restarting && ['rolled-back', 'error'].includes(phase)) restarting = false;
    box.querySelector('[data-u=recheck]').disabled = restarting;
    if (fetching || restarting || phase === 'installing') timer = setTimeout(poll, 650);
  }

  async function poll() {
    if (!box.isConnected && !restarting) return;
    if (restarting && Date.now() > restartDeadline) {
      restarting = false;
      draw({ phase: 'error', error: '软件暂未重新连接，请稍后从快捷方式打开。' });
      return;
    }
    try {
      draw(await api.appUpdateStatus());
    } catch (error) {
      if (restarting) timer = setTimeout(poll, 850);
    }
  }

  if (download) download.onclick = async () => {
    draw({ phase: 'downloading' });
    try { draw(await api.appUpdateDownload(version)); }
    catch (error) { draw({ phase: 'error', error: error.message }); }
  };
  install.onclick = async () => {
    install.disabled = true;
    current?.checkpoint?.();
    if (!await drain()) {
      install.disabled = false;
      status.hidden = false;
      status.textContent = '学习记录尚未保存，请检查磁盘并重试。';
      return;
    }
    restarting = true;
    restartDeadline = Date.now() + 60000;
    try {
      const job=await api.appUpdateInstall();
      installingAfterSave=job.phase==='installing';
      draw(job);
    }
    catch (error) { restarting = false; draw({ phase: 'error', error: error.message }); }
  };
  void poll();
}

/* 供视图调用 */
export const App = {
  go,
  expandTo,
  loadArchive,
  loadUserData,
  reloadArchives,
  setCrumbs,
  renderSide,
  markSideActive,
  setSideDisclosure,
  updateNoteCount,
  archiveCache,
  updateHeader,
  openUpdateBox,
  emit,
  state,
};

window.__fuyanApp = App;
window.addEventListener('fuyan:save-error',e=>toast('保存失败，请检查磁盘后重试 · '+e.detail,'bad'));
window.finishStudy=async token=>{
  let ok=false;
  try {
    if (!installingAfterSave) current?.checkpoint?.();
    ok=await drain();
  } finally {
    window.chrome?.webview?.postMessage({type:'study-flush',token,ok});
  }
};
document.addEventListener('visibilitychange',()=>{
  if(document.hidden && !installingAfterSave) current?.checkpoint?.();
});

// Windows 用 Edge 应用窗口打开，快捷键文案换成 Ctrl / Alt；功能键本身两边都监听。
(() => {
  if (!/Windows/i.test(navigator.userAgent || '')) return;
  document.documentElement.dataset.platform = 'win';
  const back = document.querySelector('#btn-back');
  const fwd = document.querySelector('#btn-forward');
  const search = document.querySelector('#btn-search');
  const kbd = search && search.querySelector('kbd');
  const resizer = document.querySelector('#side-resizer');
  const sb = document.querySelector('#btn-sidebar');
  const edge = document.querySelector('#side-edge-toggle');
  if (back) back.title = '后退（Alt+←）';
  if (fwd) fwd.title = '前进（Alt+→）';
  if (search) search.title = '全局搜索（Ctrl+K）';
  if (kbd) kbd.textContent = 'Ctrl K';
  if (resizer) resizer.title = '拖动调整目录宽度（双击恢复默认；Alt+Shift+←/→ 也可调整）';
  if (sb) sb.title = '收起/展开侧栏（Ctrl+\\）';
  if (edge) edge.title = '展开侧栏（Ctrl+\\）';
})();

boot().catch((e) => {
  console.error('启动失败', e);
  const b = $('#boot');
  if (b) {
    b.classList.remove('gone');
    b.innerHTML = `<div class="boot-mark"><img src="/brand/logo.svg" width="80" height="80" alt=""></div>
      <div class="boot-text">启动失败</div>
      <div class="boot-tip">${esc(e.message || e)}<br>可以关掉窗口重新打开；若仍失败请查看数据目录里的 native.log。</div>`;
  }
});

// A single pointer sample per frame, scoped to the glass under the cursor.
const followLight = matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)');
let lightFrame, lit;
document.addEventListener('pointerout', e=>{
  if (!lit || lit.contains(e.relatedTarget)) return;
  lit.style.removeProperty('--mx');
  lit.style.removeProperty('--my');
  lit=null;
});
document.addEventListener('pointermove', e=>{
  if(!followLight.matches || e.pointerType==='touch') return;
  const surface=e.target.closest('.arc.tile,.lens,.has-folio .reader-actions');
  if(!surface && !lit) return;
  cancelAnimationFrame(lightFrame);
  lightFrame=requestAnimationFrame(()=>{
    if(lit && lit!==surface){
      lit.style.removeProperty('--mx');
      lit.style.removeProperty('--my');
    }
    lit=surface;
    if(!lit) return;
    const rect=lit.getBoundingClientRect();
    lit.style.setProperty('--mx',(e.clientX-rect.left)+'px');
    lit.style.setProperty('--my',(e.clientY-rect.top)+'px');
  });
},{passive:true});
