/* 再捞我一下 · 阅读器（同源 iframe + 内容运行时） */
import { state, $, esc, toast, openModal, closeModal, confirmDialog, debounce, fmtDate } from './core.js';
import { api } from './api.js';
import { App } from './app.js';
import { bindDrawer, openDrawer, askWithSelection, closeDrawer, openChat, mergeDuplicateAiNotes } from './ai.js';
import { renderNoteMarkdown } from './note-format.js';

import { mountFolio } from './folio.js';
import {paint,preferences,enableFigures} from './reading-style.js';
let releaseFigures;
let folio;
let iframe = null;
let currentId = '';
let bubble = null;
let pendingSel = null;
let bubbleHideTimer = 0;
let bubbleHeld = false;
let notePreview = null;

// 鼠标可能在气泡外释放：始终兜底解锁，避免气泡卡住不消失
document.addEventListener('mouseup', () => {
  if (bubbleHeld) setTimeout(() => { bubbleHeld = false; }, 250);
}, true);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  hideNotePreview();
  if (bubble) hideBubble();
});
let enteredAt = 0;
let lastSection = '';
// 本次会话里每个存档最后停在哪：从批注/刷题返回时优先用它，
// 不等服务端 PUT 落盘（destroy 里的保存是异步的，快速返回会读到旧位置）
const lastPositions = new Map();
const POSITION_TTL = 2 * 60 * 60 * 1000;

const saveProgressSoon = debounce(() => flushProgress(), 900);

function sectionTop(anchor) {
  try {
    const w = iframe && iframe.contentWindow;
    if (!w || !anchor) return null;
    const el = w.document.getElementById(anchor);
    if (!el) return null;
    return el.getBoundingClientRect().top + (w.scrollY || 0);
  } catch (_) {
    return null;
  }
}

function sectionOffset(anchor, y) {
  const top = sectionTop(anchor);
  return top == null ? null : Math.round(y - top);
}

function rememberPosition() {
  if (!currentId || !state.reader || !state.reader.fy) return;
  const api = state.reader.fy.api;
  if (!api) return;
  if (!state.progress) state.progress = {};
  const y = api.scrollTop ? api.scrollTop() : 0;
  const anchor = api.currentSection?.() || lastSection || state.progress.read?.anchor || '';
  const desktop = api.readingPoint?.() || null;
  const offset = sectionOffset(anchor,y);
  state.progress.read = { ...(state.progress.read || {}), anchor, offset, scrollY:y, desktop };
  lastPositions.set(currentId, { y, anchor, offset, desktop, at: Date.now() });
}

// 外壳切日夜时，把主题同步进存档 iframe（只注册一次）
window.addEventListener('fuyan:theme', () => {
  const fy = state.reader && state.reader.fy;
  if (fy && fy.api && fy.api.setTheme) fy.api.setTheme(document.documentElement.dataset.theme || 'light');
});

/* ---------------------------------------------------------------- 渲染 */
export async function render(params, query) {
  const id = params.id || state.archiveId;
  if (!id) return App.go('#/');
  // 记住最后一门课：退出后重开，「继续学习」才不会回到列表第一门
  try { localStorage.setItem('fuyan.lastArchive', id); } catch (_) {}
  const { manifest } = await App.loadArchive(id);
  await App.loadUserData(id);
  currentId = id;
  enteredAt = Date.now();
  lastSection = '';
  // 老数据里同一个词查过多次会叠出多条 AI 批注：进存档时合并一次
  await mergeDuplicateAiNotes().catch(() => {});
  if(currentId!==id)return;

  App.setCrumbs(`<a href="#/">存档库</a><span class="sep">/</span><a href="#/course/${encodeURIComponent(id)}">${esc(manifest.title)}</a><span class="sep">·</span><span>${esc(manifest.subtitle || '')}</span>`);
  document.title = `${manifest.title} · 再捞我一下`;

  if (manifest.accent) {
    document.documentElement.style.setProperty('--course-accent', manifest.accent);
  }

  const sections = (manifest.nav || []).filter((n) => n.sectionId).map((n) => ({ id: n.sectionId, title: n.title }));
  App.renderSide(manifest, '');

  const main = $('#main');
  main.className = 'main';
  main.innerHTML = `<div class="reader">
    <div class="reader-progress"><i id="read-bar" aria-hidden="true"></i><div class="rail-marks" id="rail-marks"></div></div>
    <iframe id="reader-frame" title="${esc(manifest.title)}" src="/archive/${encodeURIComponent(id)}/content.html" style="opacity:1;visibility:visible"></iframe>
    <div id="reader-veil" style="position:absolute;inset:0;background:var(--bg);z-index:2"></div>
    <div class="reader-loading" id="reader-loading">正在载入内容…</div>
    <div id="reader-type-panel" popover></div>
    <div class="reader-actions">
      <button class="btn" id="reader-type" title="阅读排版" popovertarget="reader-type-panel">Aa</button>
      <button class="btn primary" id="reader-ai" title="问 DeepSeek（也可以先选中正文）"><svg class="ico" viewBox="0 0 16 16"><use href="#i-sparkle"/></svg>问 AI</button>
      <button class="btn" id="reader-bookmark" title="在当前位置加书签（左键标记跳转 · 右键删除）"><svg class="ico" viewBox="0 0 16 16"><use href="#i-bookmark"/></svg>书签</button>
    </div>
  </div>`;

  iframe = $('#reader-frame');
  bindDrawer();
  $('#reader-ai').onclick = () => openChat();
  $('#reader-bookmark').onclick = () => addBookmark();
  const readBar = $('#read-bar');

  let setupDone = false;
  const setup = () => {
    if (setupDone) return;
    setupDone = true;
    const w = iframe.contentWindow;
    const fy = w && w.__fuyan;
    if (!fy || !fy.api) return;
    paint(w.document);
    preferences($('#reader-type-panel'),fy,w);
    releaseFigures=enableFigures(w.document);
    if (w.document.documentElement.dataset.reader === 'structured') {
      w.document.addEventListener('click', ev => {
        const button = ev.target.closest('button[data-practice]');
        if (button) App.go('#/quiz/' + encodeURIComponent(id) + '?entry=' + encodeURIComponent(button.dataset.practice));
      });
    }
    const total = (manifest.quiz && manifest.quiz.total) || 0;
    const counts = {};
    for (const n of manifest.nav || []) if (n.count && n.anchor) counts[n.anchor] = n.count;

    // 先登记 reader，再回填统计（applyHomeProgress 依赖 state.reader）
    state.reader = {
      id,
      manifest,
      fy,
      goto(sectionId) {
        if (!fy.api.goto(sectionId)) return;
        if (!w.document.documentElement.classList.contains('paged')) selectSideHeading();
        App.markSideActive(sectionId);
        state.reader.sectionTitle = titleOfSection(manifest, sectionId);
      },
      focusNote(noteId) {
        return fy.api.focusNote(noteId);
      },
      sections,
      sectionTitle: titleOfSection(manifest, lastSection) || (sections[0] ? sections[0].title : ''),
      getIndex: () => fy.api.index(),
    };

    fy.api.setMeta({ quizTotal: total, counts });
    fy.api.setSections(sections);
    try {
      buildSideToc(fy.api.index ? fy.api.index() : []);
    } catch (_) {}
    fy.api.setProgress(state.progress);
    // setNotes 会返回「重新定位失败」的批注 id，回写到 state，批注页的「失效」才有内容
    const orphans = fy.api.setNotes(cleanNotes(state.notes));
    if (Array.isArray(orphans) && orphans.length) {
      const lost = new Set(orphans);
      state.notes.forEach((n) => { n._orphan = lost.has(n.id); });
    }
    if (fy.api.setTheme) fy.api.setTheme(document.documentElement.dataset.theme || 'light');
    applyHomeProgress();
    renderBookmarks();

    // 恢复阅读位置期间，暂时不把「程序化滚动」当成用户位置保存（否则会把 clamped 值写回去）
    let restoring = true;
    let suppressUntil = 0;
    const suppressSaves = () => { suppressUntil = Date.now() + 350; };
    const savingLocked = () => restoring || Date.now() < suppressUntil;

    if (w.document.documentElement.dataset.reader === 'structured') {
      // Changing answer mode or a fold need not produce a scroll event.
      const rememberDisplay = () => {
        if (restoring || iframe?.contentWindow !== w) return;
        rememberPosition();
        saveProgressSoon();
      };
      w.document.addEventListener('change', rememberDisplay);
      w.document.addEventListener('toggle', rememberDisplay, true);
    }
    fy.host = {
      onSelection(info) { showBubble(info); },
      onSelectionStart() { hideBubble(); },
      onSelectionClear() { scheduleHideBubble(); },
      onSectionChange(sid) {
        lastSection = sid;
        const heading = $('#side .side-sub-item.on');
        if (heading && heading.closest('.side-item').dataset.for !== sid) selectSideHeading();
        App.markSideActive(sid);
        if (state.reader) state.reader.sectionTitle = titleOfSection(manifest, sid);
        if (savingLocked()) return;
        state.progress.read = { ...(state.progress.read || {}), anchor: sid };
        rememberPosition();
        saveProgressSoon();
      },
      onScrollProgress(pct) {
        readBar.style.transform = `scaleX(${pct})`;
      },
      onScroll({ y }) {
        syncBubble();
        if (savingLocked()) return;
        state.progress.read = { ...(state.progress.read || {}), scrollY: y, anchor: lastSection };
        rememberPosition();
        saveProgressSoon();
      },
      onAnnotationClick(noteId) {
        hideBubble();
        hideNotePreview();
        openNoteView(noteId);
      },
      onAnnotationHover(info) {
        if (!iframe || iframe.contentWindow !== w) return;
        if (info) showNotePreview(info);
        else hideNotePreview();
      },
      onSelectionOffset(info) {
        try { api.clientLog('sel-offset', info).catch(() => {}); } catch (_) {}
      },
      updateProgress(patch) {
        // 名解「已背」/ 模块「已掌握」走这里：必须把对应字段一起发上去
        Object.assign(state.progress, patch || {});
        flushProgress(patch);
      },
    };

    // ---------------- 恢复阅读位置 ----------------
    const wantSection = query.get('s');
    const wantEl = query.get('el');
    const wantQ = query.get('q');
    const wantNote = query.get('note');
    const mem = lastPositions.get(id);
    const fresh = mem && Date.now() - mem.at < POSITION_TTL ? mem : null;
    // 从批注/刷题返回：用本次会话刚记下的位置，不等服务端落盘
    if (fresh && !wantSection && !wantEl && !wantQ && !wantNote) {
      state.progress.read = {
        ...(state.progress.read || {}),
        scrollY: fresh.y, offset: fresh.offset, desktop: fresh.desktop,
        anchor: fresh.anchor || (state.progress.read || {}).anchor,
      };
    }
    const read = state.progress.read || {};
    // 只有真的带 ?s= 时才切课程视图；传 null 有的存档会返回 truthy，导致位置被当成 0
    const selected = wantSection ? fy.api.selectCourseSection?.(wantSection) : false;
    if (selected) App.markSideActive(selected);
    const savedY = selected ? 0 : read.scrollY;
    let target = (wantEl || wantQ || wantNote) ? 0 : Math.max(0, Number(savedY) || 0);
    // 章节 + 章节内偏移：换缩放/上方内容重排后仍能落回同一段
    if (!wantSection && !wantEl && !wantQ && !wantNote && read.anchor && Number.isFinite(Number(read.offset))) {
      const top = sectionTop(read.anchor);
      if (top != null) target = Math.max(0, top + Number(read.offset));
    }

    if (!wantSection && !wantEl && !wantQ && !wantNote)
      target = fy.api.resumePoint?.(read.desktop) ?? target;
    folio = mountFolio(w, fy, iframe, id, selectSideHeading, () => {
      if (restoring || iframe?.contentWindow !== w) return;
      rememberPosition();
      saveProgressSoon();
    });
    if (folio) target = folio.start(read,target,wantSection || wantEl || wantQ || wantNote);
    const startedAt = Date.now();
    const DEADLINE = 3000;
    let finished = false;
    let shown = false;

    const show = () => {
      if (shown || !iframe) return;
      shown = true;
      const veil = $('#reader-veil');
      if (veil) veil.remove();
      $('#reader-loading')?.remove();
      iframe.style.visibility = 'visible';
      iframe.style.opacity = '1';
      window.dispatchEvent(new CustomEvent('fuyan:reader-shown'));
      // WKWebView 在 pageZoom≠1 或父层带合成滤镜时，iframe 的滚轮偶尔会被吞掉。
      // 先让浏览器按默认行为滚；80ms 后 scrollY 仍没变才手动补一次，不与原生滚动叠加。
      if (!iframe.dataset.wheelFix) {
        iframe.dataset.wheelFix = '1';
        let wheelTimer = 0;
        let wheelSawScroll = false;
        // 原生滚动到底有没有发生，要以 scroll 事件为准；
        // 只看 scrollY 会被平滑滚动/合成滚动骗到，80ms 后再补一次会把选区带跑。
        w.addEventListener('scroll', () => { wheelSawScroll = true; }, { passive: true });
        w.addEventListener('wheel', (ev) => {
          if (ev.ctrlKey || ev.metaKey || !ev.deltaY) return;
          const sel = w.getSelection();
          if (sel && !sel.isCollapsed) return;
          clearTimeout(wheelTimer);
          const before = w.scrollY;
          wheelSawScroll = false;
          wheelTimer = setTimeout(() => {
            if (!iframe || wheelSawScroll || Math.abs(w.scrollY - before) > 1) return;
            const cur = w.getSelection();
            if (cur && !cur.isCollapsed) return;
            w.scrollBy(0, ev.deltaY);
            try { api.clientLog('wheel-fallback', { before, after: w.scrollY, delta: ev.deltaY }).catch(() => {}); } catch (_) {}
          }, 220);
        }, { passive: true });
        // 开始拖选/点击时取消待执行的补滚，避免拖到一半页面又动一下
        ['pointerdown', 'mousedown', 'touchstart'].forEach((evt) =>
          w.addEventListener(evt, () => clearTimeout(wheelTimer), { passive: true }));
      }
      if (wantEl) fy.api.gotoElement(wantEl);
      else if (wantQ) fy.api.scrollToText(wantQ, wantSection || '');
      const initialSection = wantSection || fy.api.currentSection();
      if (initialSection) App.markSideActive(initialSection, { expand: true });
      // WKWebView 在 iframe 被遮住/离屏时滚动后偶尔不重绘，显示出来是一片空白。
      // 显示后再把当前位置滚一次，并触发一次合成层刷新。
      if (!wantEl && !wantQ && !wantSection && !wantNote) {
        const yNow = fy.api.scrollTop ? fy.api.scrollTop() : null;
        requestAnimationFrame(() => {
          if (!iframe) return;
          if (yNow != null) fy.api.scrollToY(yNow);
          iframe.style.transform = 'translateZ(0)';
          requestAnimationFrame(() => { if (iframe) iframe.style.transform = ''; });
        });
      }
    };

    const finish = ({ save = true } = {}) => {
      if (finished) return;
      finished = true;
      const cur = fy.api.currentSection ? fy.api.currentSection() : '';
      if (cur) lastSection = cur;
      const y = fy.api.scrollTop ? fy.api.scrollTop() : 0;
      if (save) {
        const anchor = cur || read.anchor || '';
        state.progress.read = {
          ...(state.progress.read || {}),
          scrollY: y,
          anchor,
          offset: sectionOffset(anchor, y),
        };
        rememberPosition();
        saveProgressSoon(); // 写入的是真实到达的位置，不是 clamped 值
      }
      if (cur) {
        App.markSideActive(cur);
        if (state.reader) state.reader.sectionTitle = titleOfSection(manifest, cur);
      }
      // 诊断：失败时能用 server.log 还原「目标/实际/等待多久」
      try {
        api.clientLog('reader-restore', {
          id, target: Math.round(target), y: Math.round(y),
          anchor: (cur || read.anchor || ''), waited: Date.now() - startedAt,
          save: !!save, max: fy.api.scrollMax ? fy.api.scrollMax() : null,
        }).catch(() => {});
      } catch (_) {}
      show();
      restoring = false;
      suppressSaves();
    };

    const attempt = () => {
      if (!iframe || finished) return;
      // 明确跳章节：直接按章节定位
      if (wantSection && !wantEl && !wantQ) {
        fy.api.goto(wantSection);
        requestAnimationFrame(() => finish({ save: false }));
        return;
      }
      // 跳元素/搜索词/批注：先显示，位置交给 show() 里的精确定位
      if (wantEl || wantQ || wantNote) {
        finish({ save: false });
        return;
      }
      // 没记到像素位置时，用章节锚点兜底（不要再 scrollToY(0) 把 goto 覆盖掉）
      if (target <= 40 && !w.document.documentElement.classList.contains('paged')) {
        if (read.anchor) { try { fy.api.goto(read.anchor); } catch (_) {} }
        else fy.api.scrollToY(0);
        requestAnimationFrame(() => finish({ save: false }));
        return;
      }
      const max = fy.api.scrollMax ? fy.api.scrollMax() : 0;
      // 少数情况下隐藏/切换中的 iframe 会报 max=0（不是真的没内容）：别为它等到超时
      if (max <= 0 && Date.now() - startedAt > 400) {
        fy.api.scrollToY(target);
        requestAnimationFrame(() => finish({ save: false }));
        return;
      }
      // 内容（图片/字体）还没撑开时，等它够高再滚；旧实现 360ms 后就放弃并显示顶部
      if (max + 6 < target && Date.now() - startedAt < DEADLINE) {
        setTimeout(attempt, 60);
        return;
      }
      if (max + 6 < target) {
        // 等到超时仍不够高：退到章节开头，至少不是封面；绝不把 clamped 值写回
        if (read.anchor) { try { fy.api.goto(read.anchor); } catch (_) {} }
        requestAnimationFrame(() => finish({ save: false }));
        return;
      }
      fy.api.scrollToY(target);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!iframe || finished) return;
        const y = fy.api.scrollTop ? fy.api.scrollTop() : target;
        if (Math.abs(y - target) > 8 && Date.now() - startedAt < DEADLINE) {
          setTimeout(attempt, 80);
          return;
        }
        finish();
      }));
    };

    setTimeout(attempt, 60);
    setTimeout(show, 2000); // 兜底：内容异常时也要看得见（后台仍会继续尝试到 3s）
    if (wantNote) {
      setTimeout(() => {
        if (!iframe) return;
        const ok = fy.api.focusNote(wantNote);
        if (ok) openNoteView(wantNote);
        else toast('这条批注的原文位置已失效', 'bad');
        suppressSaves();
      }, 260);
    }
  };

  iframe.addEventListener('load', () => {
    const w = iframe.contentWindow;
    if (w.__fuyan && w.__fuyan.ready) setup();
    else iframe.contentDocument.addEventListener('fuyan:ready', setup, { once: true });
  });

  // Ctrl+K 之外的站内查找（顶栏搜索）由 search.js 使用 state.reader
}

/* ---------------------------------------------------------------- 侧栏目录 */
function selectSideHeading(button) {
  const previous = $('#side .side-sub-item.on');
  if (previous) {
    previous.classList.remove('on');
    previous.removeAttribute('aria-current');
  }
  if (button) {
    button.classList.add('on');
    button.setAttribute('aria-current', 'location');
  }
}

function buildSideToc(items) {
  const bySection = new Map();
  for (const it of items || []) {
    if (it.kind !== 'heading' || !it.sectionId) continue;
    const lvl = Number(it.level) || 2;
    if (lvl > 3) continue;
    if (!bySection.has(it.sectionId)) bySection.set(it.sectionId, []);
    bySection.get(it.sectionId).push(it);
  }
  document.querySelectorAll('#side .side-item').forEach((wrap) => {
    const sid = wrap.dataset.for;
    const a = wrap.querySelector('a[data-section]');
    const sub = wrap.querySelector('.side-sub');
    if (!a || !sub || !sid || !bySection.has(sid) || a.dataset.toc === '1') return;
    const heads = bySection.get(sid);
    sub.innerHTML = `<div class="side-sub-inner"><button class="side-sub-item head" data-el="">本章开头</button>` +
      heads.map((h) => `<button class="side-sub-item l${Number(h.level) || 2}" data-el="${esc(h.id)}" title="${esc(h.title)}">${esc(h.title)}</button>`).join('') +
      `</div>`;
    sub.hidden = false;
    sub.id = 'side-toc-' + sid;
    a.dataset.toc = '1';
    a.classList.add('has-sub');
    a.setAttribute('aria-controls', sub.id);
    App.setSideDisclosure(a, sub, false);
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const opening = sub.inert;
      App.setSideDisclosure(a, sub, opening);
      if (opening && folio?.pct()!=null && sid!==state.reader?.fy.api.currentSection()) state.reader?.goto(sid);
    });
    sub.querySelectorAll('.side-sub-item').forEach((b) => {
      b.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const reader = state.reader;
        if (!reader) return;
        const el = b.dataset.el;
        if (!el) {
          reader.goto(sid);
        } else {
          if (!reader.fy.api.gotoElement(el)) return;
          App.markSideActive(sid);
        }
        if (el || folio?.pct()==null) selectSideHeading(b);
      };
    });
  });
}

function titleOfSection(manifest, sid) {
  const n = (manifest.nav || []).find((x) => x.sectionId === sid);
  return n ? n.title : '';
}

/* ---------------------------------------------------------------- 书签 */
function bookmarkList() {
  const r = (state.progress && state.progress.read) || {};
  return Array.isArray(r.bookmarks) ? r.bookmarks : [];
}

function saveBookmarks(list) {
  rememberPosition();
  state.progress.read = { ...(state.progress.read || {}), bookmarks: list };
  flushProgress();
}

function renderBookmarks() {
  const wrap = $('#rail-marks');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const bm of bookmarkList()) {
    const pct = Math.max(0, Math.min(1, Number(bm.pct) || 0));
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'rail-mark';
    el.style.left = (pct * 100).toFixed(2) + '%';
    el.title = `${bm.section || '阅读位置'} · ${Math.round(pct * 100)}%\n左键跳转 · 右键删除`;
    el.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const fy = state.reader && state.reader.fy;
      const y=Math.max(0,Number(bm.y)||0);
      if (fy?.api?.scrollToY) fy.api.scrollToY(fy.api.resumePoint?.(bm.desktop) ?? folio?.oldBookmark(y) ?? y);
      el.classList.add('active');
      setTimeout(() => el.classList.remove('active'), 700);
    };
    el.oncontextmenu = async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const ok = await confirmDialog('删除这个书签？', `${bm.section || '阅读位置'} · ${Math.round(pct * 100)}%`, { okText: '删除' });
      if (!ok) return;
      saveBookmarks(bookmarkList().filter((x) => x.id !== bm.id));
      renderBookmarks();
      toast('已删除书签');
    };
    wrap.appendChild(el);
  }
}

function addBookmark() {
  const fy = state.reader && state.reader.fy;
  if (!fy || !fy.api) return;
  const y = fy.api.scrollTop ? fy.api.scrollTop() : 0;
  const max = fy.api.scrollMax ? fy.api.scrollMax() : 1;
  const pct = folio?.pct() ?? (max > 0 ? Math.min(1, y / max) : 0);
  const list = [...bookmarkList()];
  const point=fy.api.readingPoint?.();
  if (list.some((b) => point && b.desktop ? point.entry===b.desktop.entry && Math.abs(point.offset-b.desktop.offset)<12 :
    !point && !b.desktop && Math.abs((Number(b.y) || 0) - y) < 12)) {
    toast('这个位置已经有书签了');
    return;
  }
  const section = (point && iframe.contentDocument.getElementById(point.entry)?.querySelector('h3')?.textContent) || (state.reader && state.reader.sectionTitle) || titleOfSection(state.reader.manifest, lastSection) || '';
  list.push({
    id: 'bm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    y,
    desktop: point || null,
    pct,
    section,
    at: new Date().toISOString(),
  });
  saveBookmarks(list);
  renderBookmarks();
  toast('已加书签，左键标记可跳转，右键可删除');
}

function applyHomeProgress() {
  if (!state.reader || !state.reader.fy) return;
  const p = state.progress || {};
  const recs = (p.quiz && p.quiz.records) || {};
  const done = Object.keys(recs).length;
  const ok = Object.values(recs).filter((r) => r.ok).length;
  const total = (state.questions || []).length;
  const txt = done ? `已做 ${done} / ${total} · 正确 ${ok} · 错误 ${done - ok}` : `题库 ${total} 题，点右侧「刷题」开始`;
  state.reader.fy.api.setHomeProgress(txt);
}

/* ---------------------------------------------------------------- 选区气泡 */
function selectionRect() {
  try {
    const w = iframe && iframe.contentWindow;
    const sel = w && w.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (!r || (!r.width && !r.height)) return null;
    return r;
  } catch (_) {
    return null;
  }
}

function positionBubble(b, rect) {
  if (!b || !iframe || !rect) return;
  const fr = iframe.getBoundingClientRect();
  const bw = b.offsetWidth || 240;
  const bh = b.offsetHeight || 34;
  let left = fr.left + rect.left + rect.width / 2;
  left = Math.max(bw / 2 + 8, Math.min(left, window.innerWidth - bw / 2 - 8));
  // CSS 是 translate(-50%,-100%)，top 是气泡的底边
  let bottom = fr.top + rect.top - 8;
  if (bottom - bh < 58) bottom = fr.top + rect.bottom + 12 + bh; // 上方放不下就放选区下面
  bottom = Math.max(bh + 8, Math.min(bottom, window.innerHeight - 8));
  b.style.left = left + 'px';
  b.style.top = bottom + 'px';
}

function syncBubble() {
  if (!bubble) return;
  const r = selectionRect();
  if (!r) { scheduleHideBubble(); return; }
  positionBubble(bubble, r);
}

function scheduleHideBubble(delay = 180) {
  clearTimeout(bubbleHideTimer);
  bubbleHideTimer = setTimeout(() => {
    if (!bubble) return;
    if (bubbleHeld) { scheduleHideBubble(300); return; }
    if (selectionRect()) return; // 选区还在就别移除（滚动/重排后继续可用）
    if (bubble.matches(':hover')) { scheduleHideBubble(400); return; }
    hideBubble();
  }, delay);
}

function showBubble(info) {
  if (!info || !iframe) return;
  clearTimeout(bubbleHideTimer);
  const same = bubble && pendingSel && info.anchor && pendingSel.anchor
    && info.anchor.start === pendingSel.anchor.start
    && info.anchor.end === pendingSel.anchor.end;
  pendingSel = info;
  if (same && bubble) {
    // 同样的选区重复上报（mouseup + selectionchange 各一次）：只挪位置，不重建
    positionBubble(bubble, info.rect || selectionRect());
    return;
  }
  hideBubble();
  const rect = iframe.getBoundingClientRect();
  const b = document.createElement('div');
  b.className = 'selbubble';
  const matched=state.reader.fy.api.containingNote(info.anchor.start,info.anchor.end);
  const existing=state.notes.find(n=>n.id===matched);
  b.innerHTML = `<button data-b="highlight">${existing && existing.highlight!==false?'取消高亮':'高亮'}</button><button data-b="note"><svg class="ico" viewBox="0 0 16 16"><use href="#i-pencil"/></svg>批注</button>
    <button class="ai" data-b="ai"><svg class="ico" viewBox="0 0 16 16"><use href="#i-sparkle"/></svg>问 DeepSeek</button>
    <button data-b="find"><svg class="ico" viewBox="0 0 16 16"><use href="#i-search"/></svg>站内查</button>`;
  b.style.left = rect.left + info.rect.left + info.rect.width / 2 + 'px';
  b.style.top = rect.top + info.rect.top - 8 + 'px';
  document.body.appendChild(b);
  bubble = b;
  positionBubble(b, info.rect || selectionRect());
  requestAnimationFrame(() => { if (bubble === b) positionBubble(b, selectionRect() || info.rect); });
  // 点气泡时不要丢选区：mousedown preventDefault，并临时锁住“选区清了就移除气泡”
  b.addEventListener('mousedown', (e) => {
    bubbleHeld = true;
    e.preventDefault();
    e.stopPropagation();
  });
  b.addEventListener('mouseup', () => {
    setTimeout(() => { bubbleHeld = false; }, 300);
  });
  b.addEventListener('mouseleave', () => {
    if (!bubbleHeld) scheduleHideBubble(80);
  });
  b.querySelectorAll('[data-b]').forEach((btn) => {
    btn.onclick = async () => {
      const act = btn.dataset.b;
      const sel = pendingSel;
      hideBubble();
      if (!sel) return;
      iframe.contentWindow.getSelection().removeAllRanges();
      if (act==='highlight'){
        const old=state.notes;
        const hit=state.reader.fy.api.containingNote(sel.anchor.start,sel.anchor.end);
        const existing=old.find(n=>n.id===hit);
        const cid=currentId;
        if(existing){
          if(existing.highlight!==false && existing.kind!=='ai' && !existing.note?.trim() && !existing.messages?.length)
            state.notes=old.filter(n=>n!==existing);
          else state.notes=old.map(n=>n===existing?{...n,highlight:n.highlight===false,updatedAt:new Date().toISOString()}:n);
        }else{
          const now=new Date().toISOString();
          state.notes=old.concat({id:'h_'+crypto.randomUUID(),kind:'note',anchor:sel.anchor,quote:sel.text,
            block:sel.anchor.entry,note:'',highlight:true,section:state.reader.sectionTitle,createdAt:now,updatedAt:now});
        }
        refreshHighlights();
        try{await persistNotes();}catch(err){if(cid===currentId){state.notes=old;refreshHighlights();}toast(err.message,'bad');}
      }else if (act === 'note') openNoteEditor(sel);
      else if (act === 'ai') {
        const sec = state.reader ? state.reader.sectionTitle : '';
        askWithSelection({ text: sel.text, anchor: sel.anchor }, sec, () => {
          refreshHighlights();
        });
      } else if (act === 'find') {
        const { openSearch } = await import('./search.js');
        openSearch(sel.text);
      }
    };
  });
}

function hideBubble() {
  clearTimeout(bubbleHideTimer);
  bubbleHeld = false;
  if (bubble) {
    bubble.remove();
    bubble = null;
  }
}

/* ---------------------------------------------------------------- 批注编辑 / 查看 */
function showNotePreview({ id, x, y }) {
  hideNotePreview();
  if (bubble || $('#modal-root').firstElementChild) return;
  const note = state.notes.find((item) => item.id === id);
  if (!note) return;
  const isAi = note.kind === 'ai';
  const reply = isAi && note.ai?.messages?.findLast((m) => m.role === 'assistant')?.content;
  const contents = [reply, note.note].filter((value) => typeof value === 'string' && value.trim());
  if (!contents.length) return;

  const preview = document.createElement('div');
  preview.className = 'note-hover-preview';
  preview.setAttribute('role', 'tooltip');
  const heading = document.createElement('div');
  heading.className = 'note-hover-heading';
  heading.innerHTML = `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#i-${isAi ? 'sparkle' : 'pencil'}"/></svg>
    ${isAi ? 'AI 问答批注' : '批注'}`;
  preview.append(heading);
  for (const text of contents) {
    const body = document.createElement('div');
    body.className = 'md note-rich-text note-hover-body';
    body.innerHTML = renderNoteMarkdown(text);
    preview.append(body);
  }
  // 悬停只供查看，键盘焦点仍留在阅读器。
  preview.querySelectorAll('a').forEach((link) => { link.tabIndex = -1; });
  document.body.append(preview);
  notePreview = preview;
  const truncated = [...preview.querySelectorAll('.note-hover-body')].filter((body) => body.scrollHeight > body.clientHeight);
  if (truncated.length) {
    truncated.forEach((body) => body.classList.add('is-truncated'));
    const hint = document.createElement('small');
    hint.textContent = '点击高亮查看完整批注';
    preview.append(hint);
  }

  const frame = iframe.getBoundingClientRect();
  const cursorX = frame.left + x;
  const cursorY = frame.top + y;
  const { offsetWidth: width, offsetHeight: height } = preview;
  const above = cursorY - height - 18;
  const top = above >= frame.top + 8 ? above : cursorY + 20;
  preview.style.left = Math.max(8, Math.min(cursorX - 10, window.innerWidth - width - 8)) + 'px';
  preview.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px';
}

function hideNotePreview() {
  notePreview?.remove();
  notePreview = null;
}

const notePreviewMarkup = `<details class="note-editor-preview" open hidden>
  <summary>预览</summary><div class="md note-rich-text" data-note-preview></div>
</details>`;

function bindNotePreview(box, input) {
  const preview = box.querySelector('[data-note-preview]');
  const update = () => {
    const source = input.value.trim();
    preview.parentElement.hidden = !source;
    preview.innerHTML = renderNoteMarkdown(source);
  };
  const scheduleUpdate = debounce(() => { if (input.isConnected) update(); }, 120);
  input.addEventListener('input', scheduleUpdate);
  update();
}

export function cleanNotes(items) {
  return (items || []).map((n) => {
    const { _orphan, _relocated, ...rest } = n;
    return rest;
  });
}

export async function persistNotes() {
  await api.putNotes(currentId || state.archiveId, cleanNotes(state.notes));
  App.updateNoteCount();
  refreshHighlights();
}

export function refreshHighlights() {
  if (state.reader && state.reader.fy) {
    state.reader.fy.api.setNotes(cleanNotes(state.notes));
  }
}

function openNoteEditor(sel) {
  const sectionTitle = state.reader ? state.reader.sectionTitle : '';
  // 同一段文字只留一条批注：已有就改成编辑，不再叠一条
  const existingId = state.reader?.fy.api.noteAtRange?.(sel.anchor.start,sel.anchor.end);
  const existing = existingId && (state.notes || []).find(n => n.id === existingId);
  openModal(
    `<h3>${existing ? '编辑批注' : '新建批注'}</h3><p class="sub">${esc(sectionTitle || '正文')} · 会一直贴在这段文字上</p>
     <div class="quote">${esc(sel.text)}</div>
     <label class="field"><span>你的批注（可留空，只做标记）</span>
       <textarea id="note-text" rows="5" placeholder="支持 Markdown 和 LaTeX（$…$）">${existing ? esc(existing.note || '') : ''}</textarea></label>
     ${notePreviewMarkup}
     <div class="foot"><button class="btn" data-x="cancel">取消</button>
       <button class="btn primary" data-x="save">保存批注</button></div>`,
    {
      onMount(box) {
        const input = box.querySelector('#note-text');
        bindNotePreview(box, input);
        box.querySelector('[data-x=cancel]').onclick = closeModal;
        box.querySelector('[data-x=save]').onclick = async () => {
          const text = input.value.trim();
          const now = new Date().toISOString();
          if (existing) {
            existing.note = text;
            existing.anchor = { ...sel.anchor };
            if (sel.anchor.entry) existing.block = sel.anchor.entry;
            existing.updatedAt = now;
          } else {
            state.notes.push({
              id: 'a_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
              kind: 'note',
              anchor: { ...sel.anchor },
              ...(sel.anchor.entry ? { block: sel.anchor.entry } : {}),
              quote: sel.text,
              note: text,
              section: sectionTitle,
              createdAt: now,
              updatedAt: now,
            });
          }
          closeModal();
          try {
            await persistNotes();
            toast(existing ? '批注已更新' : '已保存批注', 'ok');
          } catch (e) {
            toast('保存失败：' + e.message, 'bad');
          }
        };
      },
    }
  );
}

export function openNoteView(noteId) {
  const note = state.notes.find((n) => n.id === noteId);
  if (!note) return;
  const isAi = note.kind === 'ai';
  const msgs = (note.ai && note.ai.messages) || [];
  const aiHtml = isAi
    ? msgs.map((m) => m.role === 'user'
        ? `<div class="ai-msg user"><div class="who">你问</div><div class="bubble md note-rich-text">${renderNoteMarkdown(m.content)}</div></div>`
        : `<div class="ai-msg assistant"><div class="who">DeepSeek</div><div class="bubble md note-rich-text">${renderNoteMarkdown(m.content)}</div></div>`).join('')
    : '';
  openModal(
    `<h3>${isAi ? 'AI 问答批注' : '我的批注'}</h3>
     <p class="sub">${esc(note.section || '')} · ${fmtDate(note.createdAt)}</p>
     <div class="quote">${esc(note.quote || '')}</div>
     ${isAi ? `<div style="max-height:300px;overflow:auto;padding-right:4px">${aiHtml}</div>` : ''}
     <label class="field" style="margin-top:12px"><span>${isAi ? '补充我的批注' : '批注内容'}</span>
       <textarea id="nv-text" rows="4" placeholder="支持 Markdown 和 LaTeX（$…$）">${esc(note.note || '')}</textarea></label>
     ${notePreviewMarkup}
     <div class="foot">
       <button class="btn" data-n="close">关闭</button>
       <button class="btn" data-n="goto">定位</button>
       ${isAi ? '<button class="btn" data-n="reask">继续追问</button>' : ''}
       <button class="btn danger" data-n="del">删除</button>
       <button class="btn primary" data-n="save">保存修改</button>
     </div>`,
    {
      wide: isAi,
      onMount(box) {
        const input = box.querySelector('#nv-text');
        bindNotePreview(box, input);
        box.querySelector('[data-n=close]').onclick = closeModal;
        box.querySelector('[data-n=goto]').onclick = () => {
          closeModal();
          if (state.reader) state.reader.focusNote(note.id);
        };
        box.querySelector('[data-n=del]').onclick = async () => {
          closeModal();
          await deleteNote(note.id);
        };
        box.querySelector('[data-n=save]').onclick = async () => {
          note.note = input.value.trim();
          note.updatedAt = new Date().toISOString();
          closeModal();
          try {
            await persistNotes();
            toast('已更新', 'ok');
          } catch (e) {
            toast(e.message, 'bad');
          }
        };
        const re = box.querySelector('[data-n=reask]');
        if (re) re.onclick = () => {
          closeModal();
          openDrawer({ quote: note.quote, anchor: note.anchor, sectionTitle: note.section || '', title: '继续追问' });
          // 复用已有会话
          import('./ai.js').then((m) => m.ask('（继续上面的问题）'));
        };
      },
    }
  );
}

export async function deleteNote(noteId) {
  const note = state.notes.find((n) => n.id === noteId);
  if (!note) return;
  const ok = await confirmDialog('删除这条批注？', note.quote ? `「${note.quote.slice(0, 60)}」\n删除后无法恢复。` : '删除后无法恢复。', {
    okText: '删除',
    danger: true,
  });
  if (!ok) return;
  state.notes = state.notes.filter((n) => n.id !== noteId);
  try {
    await persistNotes();
    toast('已删除', 'ok');
  } catch (e) {
    toast(e.message, 'bad');
  }
}

/* ---------------------------------------------------------------- 进度 */
async function flushProgress(patch) {
  if (!currentId) return;
  const body = patch && typeof patch === 'object' ? patch : { read: (state.progress && state.progress.read) || {} };
  try {
    await api.putProgress(currentId, body);
  } catch (_) {}
}

export function checkpoint() {
  if(!currentId || !state.reader?.fy || !enteredAt || $('#reader-veil'))return;
  rememberPosition();
  const seconds=Math.floor((Date.now()-enteredAt)/1000);
  enteredAt+=seconds*1000;
  const stats=state.progress.stats ||= {};
  stats.seconds=(stats.seconds||0)+seconds;
  flushProgress({read:state.progress.read,stats});
}

export function destroy() {
  hideNotePreview();
  hideBubble();
  closeDrawer();
  if (currentId && state.reader?.fy && !$('#reader-veil')) {
    // 先抓「此刻」的真实位置：state.progress 可能还停在 900ms 防抖之前
    if (state.reader && state.reader.fy && state.reader.fy.api) {
      if (!state.progress) state.progress = {};
      const api = state.reader.fy.api;
      const y = api.scrollTop ? api.scrollTop() : 0;
      const anchor = api.currentSection ? api.currentSection() : ((state.progress.read && state.progress.read.anchor) || lastSection);
      const desktop = api.readingPoint?.() || null;
      const offset = sectionOffset(anchor || '', y);
      state.progress.read = { ...(state.progress.read || {}), scrollY: y, anchor: anchor || '', offset, desktop };
      lastPositions.set(currentId, { y, anchor: anchor || '', offset, desktop, at: Date.now() });
    }
    const secs = Math.round((Date.now() - enteredAt) / 1000);
    try {
      api.clientLog('reader-leave', {
        id: currentId,
        y: Math.round((state.progress.read && state.progress.read.scrollY) || 0),
        anchor: (state.progress.read && state.progress.read.anchor) || '',
      }).catch(() => {});
    } catch (_) {}
    // 阅读位置与时长合并成一次写入，避免两次 PUT 互相覆盖
    const patch = { read: (state.progress && state.progress.read) || {} };
    if (secs > 3) {
      patch.stats = { seconds: ((state.progress.stats && state.progress.stats.seconds) || 0) + secs };
    }
    api.putProgress(currentId, patch).catch(() => {});
  }
  releaseFigures?.();releaseFigures=null;
  folio?.dispose();
  folio=null;
  state.reader = null;
  iframe = null;
  currentId = '';
  document.documentElement.style.removeProperty('--accent');
  document.documentElement.style.removeProperty('--accent-weak');
}

export function findInPage(query) {
  if (!state.reader) return false;
  return state.reader.fy.api.selectText(query);
}
