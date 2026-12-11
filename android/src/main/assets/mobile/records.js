'use strict';

let missingNotes = new Set();
let paintReadingRecordList;

function readingNotes(progress) {
  return Array.isArray(progress.notes) ? progress.notes : [];
}

function readingBookmarks(progress) {
  return Array.isArray(progress.bookmarks) ? progress.bookmarks : [];
}

function recordId(prefix) {
  return prefix + (crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
}

function readingSection(id) {
  const nav = state.course.manifest.nav || [];
  return nav.find(item => item.sectionId === id)?.title || '正文';
}

function recordDialog(title) {
  const dialog = element('dialog', 'panel-dialog');
  dialog.setAttribute('aria-label', title);
  const panel = element('section', 'settings-panel record-panel');
  const head = element('header', 'dialog-head');
  head.append(element('h2', '', title), button('关闭', () => dialog.close()));
  panel.append(head);
  dialog.append(panel);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  return { dialog, panel };
}

function addReadingBookmark(position) {
  const { progress } = state.course;
  const list = readingBookmarks(progress);
  if (list.some(bookmark => bookmark.sectionId === position.section
      && Math.abs((bookmark.offset ?? bookmark.y) - position.offset) < 12)) {
    flash('这里已有书签。');
    return;
  }
  progress.bookmarks = [...list, {
    id: recordId('bm_'), y: position.y, pct: position.pct, offset: position.offset,
    sectionId: position.section, section: readingSection(position.section), at: new Date().toISOString(),
  }];
  saveLocal();
  paintReadingRecordList?.();
  if (!document.querySelector('dialog[open]')) flash('已添加书签。');
}

function jumpToBookmark(bookmark) {
  const section = bookmark.sectionId || '';
  readerMessage('record-bookmark-go', {
    section, y: bookmark.y, pct: bookmark.pct, offset: bookmark.offset,
  });
}

function saveReadingNote(selection, note, existing) {
  const { progress } = state.course;
  const list = readingNotes(progress);
  const now = new Date().toISOString();
  const record = existing ? { ...existing, note, updatedAt: now } : {
    id: recordId('a_'), kind: 'note', anchor: selection.anchor, quote: selection.text, note,
    section: readingSection(progress.position?.section), createdAt: now, updatedAt: now,
  };
  progress.notes = existing ? list.map(item => item.id === existing.id ? record : item) : [...list, record];
  saveLocal();
  readerMessage('record-notes', progress.notes);
  clearReadingSelection();
}

function matchingNote(selection) {
  return readingNotes(state.course.progress).find(note => note.kind !== 'ai'
    && note.anchor?.quote === selection.anchor.quote
    && (note.anchor.start === selection.anchor.start
      || (note.anchor.prefix === selection.anchor.prefix && note.anchor.suffix === selection.anchor.suffix)));
}

function clearReadingSelection() {
  root.querySelector('.selection-actions')?.remove();
  readerMessage('record-clear-selection');
}

function showReadingSelection(selection) {
  root.querySelector('.selection-actions')?.remove();
  if (!selection?.anchor?.quote || !selection.text || document.querySelector('dialog[open]')) return;
  const workspace = root.querySelector('.workspace');
  if (!workspace) return;
  const bar = element('div', 'selection-actions');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', '所选文字');
  bar.addEventListener('pointerdown', event => event.preventDefault());
  const note = matchingNote(selection);
  bar.append(button('高亮', () => {
    if (note) {
      clearReadingSelection();
      flash('这段文字已有高亮。');
    } else {
      saveReadingNote(selection, '');
      flash('已高亮。');
    }
  }, 'button primary'), button('批注', () => {
    clearReadingSelection();
    openNoteEditor(selection, note);
  }), button('取消', clearReadingSelection));
  workspace.append(bar);
}

function openNoteEditor(selection, existing) {
  const { dialog, panel } = recordDialog(existing ? '编辑批注' : '添加批注');
  const quote = element('blockquote', 'record-quote', existing?.quote || selection?.text);
  const label = element('label', 'record-edit');
  label.append(element('span', '', '批注内容'));
  const input = element('textarea');
  input.rows = 4;
  input.maxLength = 4000;
  input.value = existing?.note || '';
  label.append(input);
  panel.append(quote, label, button('保存批注', () => {
    saveReadingNote(selection, input.value.trim(), existing);
    dialog.close();
    flash('已保存批注。');
  }, 'button primary'));
  dialog.showModal();
}

function openReadingRecords(initialTab = 'bookmarks') {
  if (!state.readerReady) return;
  clearReadingSelection();
  const { dialog, panel } = recordDialog('阅读记录');
  const toolbar = element('nav', 'record-tools');
  const list = element('div', 'record-list');
  let tab = initialTab;
  let deleting = '';

  function paint() {
    toolbar.replaceChildren();
    list.replaceChildren();
    const bookmarks = tab === 'bookmarks';
    for (const [key, title] of [['bookmarks', '书签'], ['notes', '批注']]) {
      const choice = button(title, () => { tab = key; deleting = ''; paint(); },
        key === tab ? 'button chip active' : 'button chip');
      choice.setAttribute('aria-pressed', String(key === tab));
      toolbar.append(choice);
    }
    if (bookmarks) toolbar.append(button('添加书签', () => readerMessage('record-bookmark-capture'), 'button primary'));
    const { progress } = state.course;
    const records = bookmarks ? readingBookmarks(progress) : readingNotes(progress);
    if (!records.length) {
      list.append(element('p', 'muted', bookmarks ? '这里还没有书签。' : '长按正文，可高亮或添加批注。'));
      return;
    }
    for (const record of [...records].reverse()) {
      const row = element('article', 'record-row');
      const label = bookmarks ? record.section || '正文' : record.quote || record.anchor?.quote || '批注';
      row.append(element('strong', '', label));
      if (bookmarks && Number.isFinite(record.pct)) row.append(element('p', 'muted', Math.round(record.pct * 100) + '%'));
      if (!bookmarks && record.note) row.append(element('p', '', record.note));
      const missing = !bookmarks && missingNotes.has(record.id);
      if (missing) row.append(element('p', 'muted', '原文已改动，暂时无法定位。'));
      const actions = element('div', 'record-tools');
      if (deleting === record.id) {
        actions.append(button('确认删除', () => {
          progress[tab] = records.filter(item => item.id !== record.id);
          if (!bookmarks) readerMessage('record-notes', progress.notes);
          saveLocal();
          deleting = '';
          paint();
        }), button('取消', () => { deleting = ''; paint(); }));
      } else {
        const jump = button('跳到原文', () => {
          dialog.close();
          if (bookmarks) jumpToBookmark(record);
          else readerMessage('record-note-go', record.id);
        }, 'button primary');
        jump.disabled = missing;
        actions.append(jump);
        if (!bookmarks && record.kind !== 'ai') actions.append(button('编辑', () => {
          dialog.close();
          openNoteEditor(null, record);
        }));
        actions.append(button('删除', () => { deleting = record.id; paint(); }));
      }
      row.append(actions);
      list.append(row);
    }
  }

  panel.append(toolbar, list);
  paintReadingRecordList = paint;
  dialog.addEventListener('close', () => { paintReadingRecordList = undefined; }, { once: true });
  paint();
  dialog.showModal();
}

function handleReaderRecord(type, value) {
  if (type === 'record-bookmark' && Number.isFinite(value?.y)) addReadingBookmark(value);
  if (type === 'record-selection') showReadingSelection(value);
  if (type === 'record-note-status' && Array.isArray(value)) {
    missingNotes = new Set(value);
    paintReadingRecordList?.();
  }
  if (type === 'record-missing') flash('原文已改动，暂时无法定位。');
  if (type === 'record-note-tap' && !document.querySelector('dialog[open]')) {
    const note = readingNotes(state.course.progress).find(item => item.id === value && item.kind !== 'ai');
    if (note) openNoteEditor(null, note);
  }
}
