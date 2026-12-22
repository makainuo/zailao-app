/**
 * 再捞我一下 · 存档内容运行时
 * 在存档文档里跑：翻转/折叠/筛选/标记/锚点跳转/批注高亮/选区
 * 与外壳通信：window.__fuyan.host（由父页面注入回调）
 */
(function () {
  'use strict';
  if (window.__fuyan) return;

  const doc = document;
  const state = {
    host: null,
    sections: [],
    notes: [],
    progress: null,
    proj: null,
    activeNote: '',
    selTimer: 0,
    lastSel: '',
    suppressUntil: 0,
  };

  /* -------------------------------------------------------------- 文本投影 */
  function buildProjection() {
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const v = node.nodeValue;
        if (!v || !v.trim()) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('script,style,noscript,template,textarea')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = [];
    const map = new Map();
    let text = '';
    let n;
    while ((n = walker.nextNode())) {
      nodes.push({ node: n, start: text.length });
      map.set(n, text.length);
      text += n.nodeValue;
    }
    return { nodes, map, text };
  }

  function proj() {
    if (!state.proj) state.proj = buildProjection();
    return state.proj;
  }
  function invalidate() {
    state.proj = null;
  }

  function pointAt(off) {
    const p = proj();
    if (!p.nodes.length) return null;
    if (off <= 0) return { node: p.nodes[0].node, offset: 0 };
    let lo=0, hi=p.nodes.length;
    while (lo+1 < hi) {
      const mid=(lo+hi) >>> 1;
      if (p.nodes[mid].start <= off) lo=mid;
      else hi=mid;
    }
    const it=p.nodes[lo];
    return { node:it.node, offset:Math.min(off-it.start,it.node.nodeValue.length) };
  }

  // element 边界/空白文本节点：用 comparePoint 找最近的正文边界。
  // 旧实现直接取 child.firstChild，遇到列表项/段落边界会把 start/end 挪到相邻行。
  function boundaryOffset(node, offset, bias) {
    const r = doc.createRange();
    try {
      r.setStart(node, Math.max(0, Math.min(offset, node.childNodes.length)));
    } catch (_) {
      return 0;
    }
    r.collapse(true);
    const p = proj();
    if (bias === 'end') {
      for (let i = p.nodes.length - 1; i >= 0; i--) {
        const it = p.nodes[i];
        try {
          if (r.comparePoint(it.node, it.node.nodeValue.length) <= 0) {
            return it.start + it.node.nodeValue.length;
          }
        } catch (_) {}
      }
      return 0;
    }
    for (let i = 0; i < p.nodes.length; i++) {
      const it = p.nodes[i];
      try {
        if (r.comparePoint(it.node, 0) >= 0) return it.start;
      } catch (_) {}
    }
    return p.text.length;
  }

  function offsetOf(node, offset, bias = 'start') {
    const p = proj();
    if (!node) return 0;
    if (node.nodeType === 3) {
      const st = p.map.get(node);
      if (st != null) return st + offset;
      // 纯空白节点不在投影里：换算成父元素边界
      const parent = node.parentNode;
      if (!parent) return 0;
      const idx = Array.prototype.indexOf.call(parent.childNodes, node);
      return boundaryOffset(parent, idx + (bias === 'end' ? 1 : 0), bias);
    }
    if (node.nodeType === 1) return boundaryOffset(node, offset, bias);
    return 0;
  }

  function rangeOf(a, b) {
    if (b < a) [a, b] = [b, a];
    const s = pointAt(a);
    // An exclusive end at a node boundary still belongs to the previous text node.
    const e = pointAt(b > a ? b-1 : b);
    if (e && b > a) e.offset = Math.min(e.offset+1,e.node.length);
    if (!s || !e) return null;
    try {
      const r = doc.createRange();
      r.setStart(s.node, s.offset);
      r.setEnd(e.node, e.offset);
      return r;
    } catch (_) {
      return null;
    }
  }

  /* -------------------------------------------------------------- 批注高亮 */
  const HL = { note: null, ai: null, active: null };
  const noteRanges = [];

  function ensureHighlights() {
    if (!window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return false;
    if (!HL.note) HL.note = new Highlight();
    if (!HL.ai) HL.ai = new Highlight();
    if (!HL.active) HL.active = new Highlight();
    if (!HL.memo) HL.memo = new Highlight();
    CSS.highlights.set('fy-memo', HL.memo);
    CSS.highlights.set('fy-note', HL.note);
    CSS.highlights.set('fy-ai', HL.ai);
    CSS.highlights.set('fy-active', HL.active);
    return true;
  }

  const structured = doc.documentElement.dataset.reader === 'structured';
  // Prefer stable entry ids and both sides of the quote. Never guess between equal matches.
  function relocate(item, projection) {
    const a = item.anchor || {}, q = a.quote || item.quote;
    if (!q || typeof q !== 'string') return null;
    if (!structured) {
      // Retain the historical nearest-quote behavior for unstructured archives.
      if (Number.isInteger(a.start) && a.start>=0 && projection.text.startsWith(q,a.start)) return a.start;
      const near=projection.text.indexOf(q,Math.max(0,(a.start || 0)-400));
      const pos=near>=0 ? near : projection.text.indexOf(q);
      return pos>=0 ? pos : null;
    }
    const key = a.entry || item.block?.split?.('/').pop();
    const entry = structured && key ? doc.getElementById(key) : null;
    if (a.entry && !entry) return null;
    const inside = pos => !entry || entry.contains(pointAt(pos)?.node);
    if (Number.isInteger(a.start) && a.start >= 0 && projection.text.startsWith(q,a.start) && inside(a.start))
      return a.start;
    const left = String(a.prefix || '').slice(-48), right = String(a.suffix || '').slice(0,48);
    let best = null, score = -1;
    for (let pos = projection.text.indexOf(q); pos >= 0; pos = projection.text.indexOf(q,pos+1)) {
      if (!inside(pos)) continue;
      let l = 0, r = 0;
      while (l < left.length && left[left.length-l-1] === projection.text[pos-l-1]) l++;
      while (r < right.length && right[r] === projection.text[pos+q.length+r]) r++;
      if (l+r > score) { best = pos; score = l+r; }
      else if (l+r === score) best = null;
    }
    return best;
  }

  function renderNotes() {
    clearNoteHover();
    noteRanges.length = 0;
    if (!ensureHighlights()) return;
    HL.note.clear();
    HL.ai.clear();
    HL.memo.clear();
    HL.active.clear();
    const p = proj();
    for (const it of state.notes) {
      const a = it.anchor || {};
      const start = relocate(it,p);
      if (start == null) { it._orphan = true; continue; }
      const end = start + (a.quote || it.quote).length;
      it._relocated = start !== a.start;
      it._orphan = false;
      const r = rangeOf(start, end);
      if (!r) { it._orphan = true; continue; }
      noteRanges.push({ id: it.id, start, end, range: r });
      if (it.highlight===false) HL.memo.add(r);
      else if (it.kind === 'ai') HL.ai.add(r);
      else HL.note.add(r);
    }
    noteRanges.sort((a,b)=>(a.end-a.start)-(b.end-b.start));
    if (state.activeNote) {
      const match = noteRanges.find(x => x.id === state.activeNote);
      if (match) HL.active.add(match.range);
    }
  }

  function focusNote(id) {
    const it = state.notes.find((x) => x.id === id);
    if (!it) return false;
    state.activeNote = id;
    renderNotes();
    const r = noteRanges.find(x => x.id === id)?.range;
    if (!r) return false;
    const target = r.startContainer;
    activateCourseView(target.nodeType === 1 ? target : target.parentElement);
    const rect = r.getBoundingClientRect();
    const y = rect.top + window.scrollY - window.innerHeight * 0.35;
    window.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
    return true;
  }

  /* -------------------------------------------------------------- 交互：原站控件 */
  function qaToggle(el) {
    el.classList.toggle('open');
    const body = el.querySelector('.body');
    if (body) {
      if (el.classList.contains('open')) {
        body.classList.remove('hide');
        body.style.maxHeight = '';
      } else {
        body.classList.add('hide');
      }
    }
    const tog = el.querySelector('.toggle');
    if (tog) tog.textContent = el.classList.contains('open') ? '收起 ▴' : '显示答案 ▸';
  }

  function bindQa(root) {
    root.querySelectorAll('.qa').forEach((qa) => {
      const head = qa.querySelector('header');
      if (!head) return;
      head.style.cursor = 'pointer';
      head.addEventListener('click', (e) => {
        if (e.target.closest('a,button,.no')) return;
        qaToggle(qa);
      });
    });
  }

  function bindFlips(root) {
    root.querySelectorAll('.card[data-id], .flashcard').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('.mark,button:not(.flashcard),a')) return;
        if (card.classList.contains('flashcard')) {
          const on = card.classList.toggle('is-flipped');
          card.setAttribute('aria-pressed', String(on));
        } else {
          card.classList.toggle('flipped');
        }
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          card.click();
        }
      });
      if (!card.hasAttribute('tabindex')) card.tabIndex = 0;
    });
  }

  function applyMastered() {
    const m = (state.progress && state.progress.naming && state.progress.naming.mastered) || {};
    doc.querySelectorAll('[data-act="mastered"]').forEach((el) => {
      const on = !!m[el.dataset.key];
      el.classList.toggle('mastered', on);
      const card = el.closest('.card');
      if (card) card.classList.toggle('mastered', on);
      if (!el.dataset.savedText && el.dataset.orig) el.textContent = el.dataset.orig;
    });
    const mods = (state.progress && state.progress.modules && state.progress.modules.mastered) || {};
    doc.querySelectorAll('.master-btn[data-act="module-mastered"]').forEach((b) => {
      const on = !!mods[b.dataset.key];
      b.classList.toggle('is-done', on);
      if (!b.dataset.orig) b.dataset.orig = b.textContent;
      const caption=on ? '已掌握 ✓' : '标记已掌握';
      if (b.textContent !== caption) { b.textContent=caption; invalidate(); }
    });
  }

  function onAction(ev) {
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'expand-all' || act === 'collapse-all') {
      ev.preventDefault();
      const scope = btn.dataset.scope || '.qa';
      doc.querySelectorAll(scope).forEach((qa) => {
        const open = act === 'expand-all';
        qa.classList.toggle('open', open);
        const body = qa.querySelector('.body');
        if (body) body.classList.toggle('hide', !open);
      });
      doc.querySelectorAll('details.reveal').forEach((d) => {
        if (!btn.dataset.scope || d.closest(scope)) d.open = act === 'expand-all';
      });
    } else if (act === 'flip-mode') {
      ev.preventDefault();
      const grid = doc.querySelector('#naming-cards, #flashGrid, .cards');
      if (grid) grid.classList.toggle('quiz-mode');
      btn.classList.toggle('on');
    } else if (act === 'shuffle') {
      ev.preventDefault();
      const grid = doc.querySelector('#naming-cards, .cards');
      if (!grid) return;
      const items = [...grid.children];
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      items.forEach((x) => grid.appendChild(x));
      toastLocal('已打乱');
    } else if (act === 'tab') {
      ev.preventDefault();
      const qt = btn.dataset.qt;
      doc.querySelectorAll('.quick-tabs .chip, .quick-tabs button').forEach((x) => x.classList.toggle('on', x === btn));
      const mix = doc.getElementById('quick-mix');
      const nums = doc.getElementById('quick-nums');
      if (mix) mix.style.display = qt === 'mix' ? '' : 'none';
      if (nums) nums.style.display = qt === 'nums' ? '' : 'none';
    } else if (act === 'filter-flash') {
      ev.preventDefault();
      const f = btn.dataset.filter;
      doc.querySelectorAll('.filter-btn').forEach((x) => x.classList.toggle('active', x === btn));
      doc.querySelectorAll('.flashcard').forEach((c) => {
        const tags = (c.dataset.tag || '').split(/\s+/);
        const show = f === 'all'
          ? true
          : f === 'exam'
            ? !!c.dataset.exam
            : tags.includes(f);
        c.style.display = show ? '' : 'none';
      });
      const vis = doc.querySelector('#flashVisible');
      if (vis) vis.textContent = String([...doc.querySelectorAll('.flashcard')].filter((c) => c.style.display !== 'none').length);
    } else if (act === 'mastered') {
      ev.preventDefault();
      ev.stopPropagation();
      const key = btn.dataset.key;
      const cur = !!(state.progress && state.progress.naming && state.progress.naming.mastered && state.progress.naming.mastered[key]);
      if (!state.progress) state.progress = {};
      state.progress.naming = state.progress.naming || { mastered: {} };
      state.progress.naming.mastered = state.progress.naming.mastered || {};
      if (cur) delete state.progress.naming.mastered[key];
      else state.progress.naming.mastered[key] = true;
      applyMastered();
      hostCall('updateProgress', { naming: state.progress.naming });
    } else if (act === 'module-mastered') {
      ev.preventDefault();
      const key = btn.dataset.key;
      const cur = !!(state.progress && state.progress.modules && state.progress.modules.mastered && state.progress.modules.mastered[key]);
      if (!state.progress) state.progress = {};
      state.progress.modules = state.progress.modules || { mastered: {} };
      state.progress.modules.mastered = state.progress.modules.mastered || {};
      if (cur) delete state.progress.modules.mastered[key];
      else state.progress.modules.mastered[key] = true;
      applyMastered();
      if (state.notes?.length) renderNotes();
      hostCall('updateProgress', { modules: state.progress.modules });
    } else if (act === 'seg') {
      ev.preventDefault();
      const mode = btn.dataset.mode;
      const wrap = btn.closest('.compare') || doc.querySelector('.compare');
      if (!wrap) return;
      wrap.classList.remove('hide-a', 'hide-b');
      if (mode === 'hide-a') wrap.classList.add('hide-a');
      if (mode === 'hide-b') wrap.classList.add('hide-b');
      btn.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === btn));
    }
  }

  function toastLocal(msg) {
    let el = doc.getElementById('fy-toast');
    if (!el) {
      el = doc.createElement('div');
      el.id = 'fy-toast';
      el.style.cssText = 'position:fixed;left:50%;bottom:30px;transform:translateX(-50%);z-index:9999;background:#1c2430;color:#fff;padding:8px 16px;border-radius:9px;font-size:13px;font-family:system-ui,sans-serif;opacity:0;transition:.2s';
      doc.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 1400);
  }

  /* -------------------------------------------------------------- 选区 */
  function selectionInfo() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    if (!doc.body.contains(range.commonAncestorContainer)) return null;
    const text = range.toString().replace(/\s+\n/g, '\n').trim();
    if (!text || text.length > 1200) return null;
    const a = offsetOf(range.startContainer, range.startOffset, 'start');
    const b = offsetOf(range.endContainer, range.endOffset, 'end');
    const p = proj();
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    const rect = range.getBoundingClientRect();
    return {
      text,
      anchor: {
        start,
        end,
        ...(structured ? { entry: pointAt(start)?.node.parentElement?.closest('.study-entry')?.id } : {}),
        quote: p.text.slice(start, end),
        prefix: p.text.slice(Math.max(0, start - 24), start),
        suffix: p.text.slice(end, end + 24),
      },
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height, bottom: rect.bottom },
    };
  }

  function emitSelection() {
    const info = selectionInfo();
    if (!info) return;
    state.lastSel = info.text;
    hostCall('onSelection', info);
  }

  function clearSelectionUi() {
    hostCall('onSelectionClear');
  }

  function onSelChange() {
    clearTimeout(state.selTimer);
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) clearNoteHover();
    if (!sel || sel.isCollapsed) {
      if (Date.now() > state.suppressUntil) clearSelectionUi();
      return;
    }
    state.selTimer = setTimeout(emitSelection, 140);
  }

  /* 长按：选中光标下的句子（中文到标点，英文到词边界） */
  function longPressSelect(x, y) {
    let range = null;
    if (doc.caretRangeFromPoint) range = doc.caretRangeFromPoint(x, y);
    else if (doc.caretPositionFromPoint) {
      const pos = doc.caretPositionFromPoint(x, y);
      if (pos) {
        range = doc.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.collapse(true);
      }
    }
    if (!range || !range.startContainer || range.startContainer.nodeType !== 3) return false;
    const node = range.startContainer;
    const text = node.nodeValue;
    const off = range.startOffset;
    const isCJK = /[\u4e00-\u9fa5]/.test(text);
    let a = off;
    let b = off;
    if (isCJK) {
      const stop = /[。！？；：\n]/;
      while (a > 0 && !stop.test(text[a - 1]) && off - a < 80) a--;
      while (b < text.length && !stop.test(text[b]) && b - off < 80) b++;
      if (b < text.length) b++;
    } else {
      const word = /[A-Za-z0-9'-]/;
      while (a > 0 && word.test(text[a - 1])) a--;
      while (b < text.length && word.test(text[b])) b++;
    }
    if (b <= a) return false;
    const r = doc.createRange();
    r.setStart(node, a);
    r.setEnd(node, b);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    state.suppressUntil = Date.now() + 400;
    setTimeout(emitSelection, 30);
    return true;
  }

  /* 点击或悬停在已有批注上 */
  function noteAtPoint(x, y) {
    if (!noteRanges.length) return '';
    const caret = doc.caretRangeFromPoint?.(x, y);
    if (!caret) return '';
    const offset = offsetOf(caret.startContainer, caret.startOffset, 'start');
    for (const { id, start, end, range } of noteRanges) {
      if (offset < start || offset > end) continue;
      for (const rect of range.getClientRects()) {
        if (x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom) return id;
      }
    }
    return '';
  }

  const NOTE_HOVER_DELAY = 500;
  const NOTE_HOVER_TOLERANCE = 6;
  let noteHover = null;

  function clearNoteHover() {
    if (!noteHover) return;
    clearTimeout(noteHover.timer);
    if (noteHover.shown) hostCall('onAnnotationHover', null);
    noteHover = null;
  }

  function trackNoteHover(e) {
    const { clientX: x, clientY: y } = e;
    const id = e.pointerType === 'mouse' && e.buttons === 0 && window.getSelection()?.isCollapsed
      && !e.target.closest('[data-act],button,a,.mark,input,textarea,select,summary')
      ? noteAtPoint(x, y) : '';
    if (id && noteHover?.id === id) {
      if (noteHover.shown) return;
      if (Math.hypot(x - noteHover.startX, y - noteHover.startY) <= NOTE_HOVER_TOLERANCE) {
        noteHover.point = { x, y };
        return;
      }
    }
    clearNoteHover();
    if (!id) return;
    noteHover = {
      id, startX: x, startY: y, point: { x, y }, shown: false,
      timer: setTimeout(() => {
        const point = noteHover.point;
        if (noteAtPoint(point.x, point.y) !== id) { clearNoteHover(); return; }
        noteHover.shown = true;
        hostCall('onAnnotationHover', { id, ...point });
      }, NOTE_HOVER_DELAY),
    };
  }

  /* -------------------------------------------------------------- 滚动与分区 */
  function sectionEl(id) {
    if (!id) return null;
    return doc.getElementById(id) || doc.querySelector(`[data-section="${id}"]`);
  }

  function activateCourseView(element) {
    if (!element) return;
    if (structured) {
      hostCall('onEntry',element);
      for (let parent = element; parent; parent = parent.parentElement) {
        if (parent.matches('details')) parent.open = true;
        if (parent.matches('.dual > .exam,.dual > .teach')) {
          const selector = parent.matches('.exam') ? '.q-e' : '.q-t';
          parent.parentElement.querySelector(':scope > ' + selector).checked = true;
        }
      }
    }
    const view = element.closest('[data-course-view]');
    if (!view) return;
    const wasHidden = view.hidden;
    doc.querySelectorAll('[data-course-view]').forEach((panel) => {
      panel.hidden = panel !== view;
    });
    if (wasHidden) hostCall('onSectionChange', view.dataset.courseView);
  }

  function currentSection() {
    if (!state.sections.length) return '';
    if (structured && doc.documentElement.classList.contains('paged'))
      return doc.querySelector('section.chapter-live')?.id || '';
    const top = window.scrollY + 110;
    let cur = state.sections[0].id;
    for (const s of state.sections) {
      const el = sectionEl(s.id);
      if (!el || el.closest('[data-course-view][hidden]')) continue;
      const y = el.getBoundingClientRect().top + window.scrollY;
      if (y <= top) cur = s.id;
    }
    return cur;
  }

  let lastSection = '';
  let progressFrame = 0;
  function scheduleReadingProgress() {
    if (progressFrame) return;
    progressFrame = window.requestAnimationFrame(() => {
      progressFrame = 0;
      const max = api.scrollMax();
      const pct = max > 0 ? Math.max(0, Math.min(1, window.scrollY / max)) : 0;
      hostCall('onScrollProgress', pct);
    });
  }

  let scrollTimer = 0;
  function onScroll() {
    scheduleReadingProgress();
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      const cur = currentSection();
      if (cur && cur !== lastSection) {
        lastSection = cur;
        hostCall('onSectionChange', cur);
      }
      hostCall('onScroll', { y: window.scrollY, section: cur });
    }, 90);
  }

  /* -------------------------------------------------------------- 宿主回调 */
  function hostCall(name, payload) {
    try {
      if (state.host && typeof state.host[name] === 'function') state.host[name](payload);
    } catch (e) {
      console.warn('[fuyan] host callback failed:', name, e);
    }
  }

  /* -------------------------------------------------------------- 对外 API */
  function visibleText(entry) {
    if(!entry || window.scrollY<3 || entry.getBoundingClientRect().top>=60)return null;
    const y=Math.min(160,Math.round(innerHeight*.44));
    for(const dy of [0,18,-19,38]) {
      const r=doc.caretRangeFromPoint?.(innerWidth*.46,y+dy);
      const node=r?.startContainer;
      if(node?.nodeType!==3 || !entry.contains(node) || !node.nodeValue.trim() ||
         node.parentElement.closest('button,label,summary,footer'))continue;
      const rect=r.getBoundingClientRect();
      if(!rect.height || Math.abs(rect.top-y)>75)continue;
      const offset=offsetOf(node,r.startOffset,'start');
      const start=Math.max(0,offset-18);
      return {start,quote:proj().text.slice(start,offset+22),delta:offset-start,y:rect.top};
    }
    return null;
  }
  function anchorY(point) {
    const a=point?.text;
    if(!a?.quote || !Number.isFinite(a.y))return null;
    const p=proj(), entry=doc.getElementById(point.entry);
    if(!entry)return null;
    let pos=p.text.indexOf(a.quote),best=null,dist=Infinity;
    while(pos>=0){
      const n=pointAt(pos+a.delta);
      if(n && entry.contains(n.node) && Math.abs(pos-a.start)<dist){
        const r=doc.createRange();
        r.setStart(n.node,n.offset);r.collapse(true);
        const box=r.getBoundingClientRect();
        if(box.height){best=window.scrollY+box.top-a.y;dist=Math.abs(pos-a.start);}
      }
      if(!dist)break;
      pos=p.text.indexOf(a.quote,pos+1);
    }
    return best==null?null:Math.max(0,best);
  }
  const api = {
    anchorY,
    containingNote(start,end){return noteRanges.find(x=>x.start<=start && x.end>=end)?.id;},
    selectCourseSection(id) {
      const element = sectionEl(id) || doc.querySelector('[data-course-view]');
      if (!element?.closest('[data-course-view]')) return '';
      activateCourseView(element);
      return element.id;
    },
    goto(id) {
      const el = sectionEl(id);
      if (!el) return false;
      activateCourseView(el);
      if (el.matches('.chapter-live,.page-live')) {
        window.scrollTo(0,0);
        return true;
      }
      if (el.classList.contains('workspace-section')) {
        el.scrollIntoView({ block: 'start', behavior: 'auto' });
        return true;
      }
      const y = el.getBoundingClientRect().top + window.scrollY - 8;
      window.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
      return true;
    },
    gotoElement(id) {
      const el = doc.getElementById(id);
      if (!el) return false;
      activateCourseView(el);
      if (el.matches('.page-live > h3,.page-live,.chapter-live')) {
        window.scrollTo(0,0);
        return true;
      }
      el.scrollIntoView({ block: 'start', behavior: 'auto' });
      el.classList.add('fy-flash');
      setTimeout(() => el.classList.remove('fy-flash'), 1600);
      return true;
    },
    setSections(list) {
      state.sections = list || [];
      lastSection = currentSection();
    },
    setNotes(items) {
      state.notes = (items || []).map((x) => ({ ...x }));
      invalidate();
      renderNotes();
      return state.notes.filter((x) => x._orphan).map((x) => x.id);
    },
    setProgress(p) {
      state.progress = p || null;
      applyMastered();
    },
    /** 跟随外壳的日间/夜间：存档里的 [data-theme="dark"] 会自动换成深色变量 */
    setTheme(t) {
      const dark = t === 'dark';
      doc.documentElement.dataset.theme = dark ? 'dark' : 'light';
      doc.documentElement.toggleAttribute('data-paper',t==='paper');
      doc.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    },
    focusNote(id) {
      return focusNote(id);
    },
    clearActiveNote() {
      state.activeNote = '';
      renderNotes();
    },
    setHomeProgress(text) {
      const el = doc.getElementById('home-progress');
      if (el) el.textContent = text || '';
    },
    setMeta(meta) {
      meta = meta || {};
      if (meta.quizTotal != null) {
        const q = doc.getElementById('home-qn');
        if (q) q.textContent = String(meta.quizTotal);
        const f = doc.getElementById('foot-n');
        if (f) f.textContent = String(meta.quizTotal);
      }
      if (meta.counts) {
        for (const [anchor, n] of Object.entries(meta.counts)) {
          const el = doc.getElementById('n-' + anchor);
          if (el && n != null) el.textContent = String(n);
        }
      }
    },
    index() {
      const out = [];
      const seen = new Set();
      // 正文标题大多没有 id：按 DOM 顺序补一个稳定 id，目录/搜索才能定位
      let auto = 0;
      doc.querySelectorAll('h2,h3,h4').forEach((h) => {
        if (!h.id) h.id = 'fy-h-' + (++auto);
      });
      // 章节
      const secEls = state.sections.length
        ? state.sections.map((s) => ({ id: s.id, title: s.title }))
        : [...doc.querySelectorAll('section[id],article[id]')].map((el) => ({ id: el.id, title: (el.querySelector('h1,h2,h3') || el).textContent.trim().slice(0, 60) }));
      for (const s of secEls) {
        const el = sectionEl(s.id);
        if (!el || seen.has(s.id)) continue;
        seen.add(s.id);
        out.push({ kind: 'section', id: s.id, sectionId: s.id, title: s.title, text: (el.textContent || '').replace(/\s+/g, ' ').trim() });
      }
      // 小节标题
      doc.querySelectorAll('h2,h3,h4').forEach((h) => {
        if (seen.has(h.id)) return;
        seen.add(h.id);
        let text = '';
        let cur = h.nextElementSibling;
        let guard = 0;
        while (cur && guard < 4) {
          text += ' ' + (cur.textContent || '');
          if (text.length > 400) break;
          cur = cur.nextElementSibling;
          guard++;
        }
        out.push({ kind: 'heading', level: Number(h.tagName.slice(1)) || 2, id: h.id, sectionId: h.closest('section[id],article[id]') ? h.closest('section[id],article[id]').id : '', title: h.textContent.trim(), text: text.replace(/\s+/g, ' ').trim() });
      });
      return out;
    },
    noteAtRange(start,end) {
      return noteRanges.find(x => x.start === start && x.end === end &&
        state.notes.find(n => n.id === x.id)?.kind !== 'ai')?.id;
    },
    readingPoint() {
      if (!structured) return null;
      const entry = doc.querySelector('.page-live') || doc.elementFromPoint(window.innerWidth/2, 72)?.closest('.study-entry');
      if (!entry) return null;
      return {
        entry: entry.id, text:visibleText(entry), offset: Math.round(window.scrollY-entry.offsetTop),
        exam: [...entry.querySelectorAll('.q-e:checked')].map(node => node.id),
        opened: [...entry.querySelectorAll('details')].flatMap((node,i) => node.open ? [node.id || i] : []),
      };
    },
    resumePoint(point) {
      if (!structured || !point?.entry || !Number.isFinite(point.offset)) return null;
      const entry = doc.getElementById(point.entry);
      if (!entry?.matches('.study-entry')) return null;
      hostCall('onEntry',entry);
      entry.querySelectorAll('.dual > .q-e').forEach(node => {
        if (point.exam?.includes?.(node.id)) node.checked = true;
        else node.parentElement.querySelector(':scope > .q-t').checked = true;
      });
      entry.querySelectorAll('details').forEach((node,i) => {
        node.open = !!point.opened?.includes?.(node.id || i);
      });
      const box = entry.getBoundingClientRect();
      return anchorY(point) ?? Math.max(0,window.scrollY + box.top + Math.min(point.offset,Math.max(0,box.height-48)));
    },
    scrollTop() { return window.scrollY; },
    scrollMax() { return Math.max(0, doc.documentElement.scrollHeight - window.innerHeight); },
    scrollToY(y) { window.scrollTo({ top: y || 0 }); },
    // 滚到某段文字第一次出现的位置（可限定在某个 section 内），用于搜索结果精确跳转
    scrollToText(query, sectionId) {
      const raw = (query || '').trim();
      if (!raw) return false;
      const root = sectionId ? sectionEl(sectionId) : doc.body;
      if (!root) return false;
      const terms = [raw];
      const first = raw.split(/\s+/)[0];
      if (first && first !== raw) terms.push(first);
      for (const q of terms) {
        const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = walker.nextNode())) {
          const i = n.nodeValue.indexOf(q);
          if (i < 0) continue;
          const card = n.parentElement.closest('details');
          const reveal = card && !n.parentElement.closest('summary');
          if (reveal) {
            card.classList.add('fy-details-instant');
            card.open = true;
          }
          const r = doc.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + q.length);
          activateCourseView(n.parentElement);
          const rect = r.getBoundingClientRect();
          if (reveal) card.classList.remove('fy-details-instant');
          window.scrollTo({ top: Math.max(0, rect.top + window.scrollY - window.innerHeight * 0.3) });
          return true;
        }
      }
      return false;
    },
    currentSection() { return currentSection(); },
    selectSentenceAt(x, y) { return longPressSelect(x, y); },
    selectionInfo() { return selectionInfo(); },
    textSlice(a, b) { return proj().text.slice(a, b); },
    selectText(query, noScroll) {
      // 简单实现：在正文里找第一处并选中
      const p = proj();
      const i = p.text.indexOf(query);
      if (i < 0) return false;
      const r = rangeOf(i, i + query.length);
      if (!r) return false;
      activateCourseView(r.startContainer.parentElement);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      if (!noScroll) {
        const rect = r.getBoundingClientRect();
        window.scrollTo({ top: Math.max(0, rect.top + window.scrollY - window.innerHeight * 0.35), behavior: 'auto' });
      }
      return true;
    },
    textLength() { return proj().text.length; },
  };

  /* -------------------------------------------------------------- 初始化 */
  function init() {
    ensureHighlights();
    bindQa(doc.body);
    bindFlips(doc.body);
    applyMastered();

    doc.addEventListener('click', onAction, true);
    if (structured) doc.addEventListener('click', event => {
      const link = event.target.closest('a[href^="#"]');
      const target = link && doc.getElementById(link.hash.slice(1));
      if (!target || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      activateCourseView(target);
      if (target.matches('.page-live,.chapter-live')) window.scrollTo(0,0);
      else target.scrollIntoView({ block: 'start' });
    });
    doc.addEventListener('pointermove', trackNoteHover, { passive: true });
    doc.documentElement.addEventListener('pointerleave', clearNoteHover);
    doc.addEventListener('pointerdown', clearNoteHover, true);
    doc.addEventListener('pointercancel', clearNoteHover);
    doc.addEventListener('wheel', clearNoteHover, { passive: true, capture: true });
    doc.addEventListener('scroll', clearNoteHover, { passive: true, capture: true });
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') clearNoteHover(); });
    window.addEventListener('blur', clearNoteHover);

    doc.addEventListener('mouseup', (e) => {
      if (e.target.closest('[data-act],button,a,.mark')) return;
      setTimeout(() => {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) {
          // 诊断：释放点与选区端点差出一行以上时记录下来（偶发错位时用）
          try {
            const rng = sel.getRangeAt(0);
            const caret = doc.caretRangeFromPoint ? doc.caretRangeFromPoint(e.clientX, e.clientY) : null;
            const caretRect = caret && caret.getBoundingClientRect ? caret.getBoundingClientRect() : null;
            const a = doc.createRange(); a.setStart(rng.startContainer, rng.startOffset); a.collapse(true);
            const b = doc.createRange(); b.setStart(rng.endContainer, rng.endOffset); b.collapse(true);
            const ar = a.getBoundingClientRect();
            const br = b.getBoundingClientRect();
            const dy = caretRect ? Math.min(Math.abs(caretRect.top - ar.top), Math.abs(caretRect.top - br.top)) : 0;
            if (dy > 28) {
              hostCall('onSelectionOffset', {
                dy: Math.round(dy), text: rng.toString().slice(0, 40),
                mouse: [Math.round(e.clientX), Math.round(e.clientY)],
                caret: caretRect ? [Math.round(caretRect.left), Math.round(caretRect.top)] : null,
                start: [Math.round(ar.top), Math.round(ar.left)],
                end: [Math.round(br.top), Math.round(br.left)],
                startType: rng.startContainer.nodeType, endType: rng.endContainer.nodeType,
                scrollY: Math.round(window.scrollY), zoom: window.devicePixelRatio,
              });
            }
          } catch (_) {}
          emitSelection();
        } else {
          const id = noteAtPoint(e.clientX, e.clientY);
          if (id) hostCall('onAnnotationClick', id);
        }
      }, 10);
    });

    // 长按选句只给触摸/手写笔。鼠标拖选时如果按住不动超过 620ms，
    // 旧逻辑会把正在拖的选区替换成“整句”，这是鼠标选字不稳定的主要原因之一。
    doc.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      // 开始新的点选/拖选：旧气泡立即失效，别让它停在上一次的选区上
      hostCall('onSelectionStart');
      if (e.pointerType === 'mouse') return;
      if (e.target.closest('[data-act],button:not(.flashcard),a,.mark,input,textarea,select,summary')) return;
      const sx = e.clientX;
      const sy = e.clientY;
      let moved = false;
      const onMove = (ev) => {
        if (Math.abs(ev.clientX - sx) > 6 || Math.abs(ev.clientY - sy) > 6) moved = true;
      };
      const cleanup = () => {
        clearTimeout(timer);
        doc.removeEventListener('pointermove', onMove);
        doc.removeEventListener('pointerup', cleanup);
        doc.removeEventListener('pointercancel', cleanup);
        doc.removeEventListener('selectionchange', onSel);
      };
      const onSel = () => {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) cleanup();
      };
      const timer = setTimeout(() => {
        cleanup();
        if (moved) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) return;
        longPressSelect(sx, sy);
      }, 620);
      doc.addEventListener('pointermove', onMove);
      doc.addEventListener('pointerup', cleanup);
      doc.addEventListener('pointercancel', cleanup);
      doc.addEventListener('selectionchange', onSel);
    });

    doc.addEventListener('selectionchange', onSelChange);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => {
      clearNoteHover();
      invalidate();
      scheduleReadingProgress();
    });
    if (typeof ResizeObserver === 'function') new ResizeObserver(scheduleReadingProgress).observe(doc.body);
    // 翻转/展开会改变可见文字，投影缓存失效
    doc.addEventListener('click', () => setTimeout(invalidate, 30));
    doc.addEventListener('toggle', () => setTimeout(invalidate, 30), true);

    state.proj = null;
    window.__fuyan.ready = true;
    doc.dispatchEvent(new Event('fuyan:ready'));
  }

  window.__fuyan = {
    ready: false,
    api,
    state,
    _internals: { buildProjection, offsetOf, rangeOf, renderNotes, emitSelection },
  };
  // host 由外层页面注入：必须落到 state.host 上，hostCall 才找得到
  Object.defineProperty(window.__fuyan, 'host', {
    get() { return state.host; },
    set(v) {
      state.host = v;
      scheduleReadingProgress();
    },
    configurable: true,
  });

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})();
