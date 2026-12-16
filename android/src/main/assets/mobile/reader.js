'use strict';

(() => {
  const appOrigin = 'https://app.zailao.local';
  const fy = window.__fuyan;
  if (!fy) return;
  let configured = false;
  let locatedNotes = new Map();

  const send = (type, value) => parent.postMessage({ type, value }, appOrigin);

  function sectionTop(id) {
    const section = id && document.getElementById(id);
    return section ? section.getBoundingClientRect().top + window.scrollY : 0;
  }

  function setup(data) {
    const { headings } = ZailaoContent.index(document, data.sections);
    fy.api.setSections(data.sections);
    fy.api.setProgress(data.mastery);
    fy.api.setMeta({ quizTotal: data.total, counts: data.counts });
    fy.api.setHomeProgress(data.summary);
    appearance(data.appearance);
    const position = data.position;
    const section = position?.section || data.sections[0]?.id;
    if (section) fy.api.selectCourseSection(section);
    if (position) {
      jumpToPosition(position);
    }
    send('section', section);
    fy.host = {
      onSectionChange: id => send('section', id),
      onScroll: ({ y, section }) => send('position', { y, section, offset: y - sectionTop(section) }),
      onSelection: selection => send('record-selection', selection),
      onSelectionClear: () => send('record-selection', null),
      onSelectionStart: () => send('record-selection', null),
      onAnnotationClick: id => send('record-note-tap', id),
      updateProgress: progress => send('mastery', progress),
    };
    configured = true;
    syncNotes(data.notes || []);
    send('outline', headings);
  }

  function appearance(settings) {
    if (!settings) return;
    fy.api.setTheme(settings.theme === 'dark' ? 'dark' : 'light');
    document.documentElement.dataset.mobileTheme = settings.theme;
    document.documentElement.dataset.mobileSize = settings.size;
    document.documentElement.dataset.mobileSpacing = settings.spacing;
  }

  function goTo(target) {
    const anchor = document.getElementById(target.id);
    if (!anchor) {
      if (target.section) fy.api.goto(target.section);
      return;
    }
    ZailaoContent.reveal(anchor);
    if (!target.exact && target.id === target.section) fy.api.goto(target.id);
    else fy.api.gotoElement(target.id);
    const y = window.scrollY;
    const section = target.section || fy.api.currentSection();
    send('position', { y, section, offset: y - sectionTop(section), anchor: target.id });
  }

  function jumpToPosition(position) {
    const section = position.section && document.getElementById(position.section);
    const anchor = position.anchor && document.getElementById(position.anchor);
    if (section) {
      fy.api.selectCourseSection(section.id);
      fy.api.scrollToY(sectionTop(section.id) + (position.offset || 0));
    } else if (anchor) {
      fy.api.gotoElement(anchor.id);
    } else {
      const y = Number.isFinite(position.pct) ? fy.api.scrollMax() * position.pct : position.y;
      fy.api.scrollToY(y);
    }
  }

  function snapshotPosition() {
    const section = fy.api.currentSection();
    const y = fy.api.scrollTop();
    const max = fy.api.scrollMax();
    return { section, y, offset: y - sectionTop(section), pct: max > 0 ? y / max : 0 };
  }

  function locateAnchor(anchor, text) {
    if (text.slice(anchor.start, anchor.end) === anchor.quote) return anchor;
    let best;
    let tied = false;
    for (let start = text.indexOf(anchor.quote); start !== -1; start = text.indexOf(anchor.quote, start + 1)) {
      const end = start + anchor.quote.length;
      const prefixMatches = anchor.prefix && text.slice(Math.max(0, start - anchor.prefix.length), start) === anchor.prefix;
      const suffixMatches = anchor.suffix && text.slice(end, end + anchor.suffix.length) === anchor.suffix;
      const score = Number(Boolean(prefixMatches)) + Number(Boolean(suffixMatches));
      if (!best || score > best.score) {
        best = { start, end, score };
        tied = false;
      } else if (score === best.score) tied = true;
    }
    return best && !tied ? { ...anchor, start: best.start, end: best.end } : null;
  }

  function syncNotes(items) {
    const { text } = fy._internals.buildProjection();
    locatedNotes = new Map();
    const missing = [];
    for (const item of items) {
      const anchor = item.anchor?.quote ? locateAnchor(item.anchor, text) : null;
      if (anchor) locatedNotes.set(item.id, { ...item, anchor });
      else missing.push(item.id);
    }
    fy.api.setNotes([...locatedNotes.values()]);
    send('record-note-status', missing);
  }

  function focusRecord(id) {
    const note = locatedNotes.get(id);
    if (!note) {
      send('record-missing', id);
      return;
    }
    const range = fy._internals.rangeOf(note.anchor.start, note.anchor.end);
    const target = range?.startContainer?.parentElement;
    if (target) ZailaoContent.reveal(target);
    fy.api.focusNote(id);
  }

  window.addEventListener('message', event => {
    if (event.source !== parent || event.origin !== appOrigin) return;
    const { type, value } = event.data || {};
    if (type === 'setup' && !configured) setup(value);
    if (type === 'goto' && configured && typeof value?.id === 'string') goTo(value);
    if (type === 'appearance' && configured) appearance(value);
    if (!configured) return;
    if (type === 'record-bookmark-capture') send('record-bookmark', snapshotPosition());
    if (type === 'record-bookmark-go') jumpToPosition(value);
    if (type === 'record-notes' && Array.isArray(value)) syncNotes(value);
    if (type === 'record-note-go') focusRecord(value);
    if (type === 'record-clear-selection') window.getSelection()?.removeAllRanges();
  });

  function prepare() {
    document.querySelectorAll('table').forEach(table => {
      const parent = table.parentElement;
      if (parent.matches('.table-wrap, .table-scroll, .mobile-table-scroll')) return;
      const scroll = document.createElement('div');
      scroll.className = 'mobile-table-scroll';
      table.before(scroll);
      scroll.append(table);
    });
    document.addEventListener('click', event => {
      const link = event.target.closest('a[href^="#"]');
      if (!link) return;
      let id;
      try { id = decodeURIComponent(link.hash.slice(1)); } catch (_) { return; }
      if (id && fy.api.gotoElement(id)) event.preventDefault();
    });
    send('ready');
  }

  if (fy.ready) prepare();
  else document.addEventListener('fuyan:ready', prepare, { once: true });
})();
