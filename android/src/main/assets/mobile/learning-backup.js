'use strict';

const courseKey = /^[-A-Za-z0-9_][-A-Za-z0-9._]{0,79}$/;
let learningPort;
let backupResponse;

window.addEventListener('message', event => {
  if (event.source !== null || event.data !== 'zailao-learning@1' || !event.ports.length) return;
  learningPort?.close();
  learningPort = event.ports[0];
  learningPort.onmessage = message => {
    try { backupResponse?.(JSON.parse(message.data)); }
    catch (_) { flash('无法读取备份结果。'); }
  };
});

function snapshotLearning() {
  const at = new Date().toISOString();
  const courses = Object.create(null);
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index) || '';
    if (!key.startsWith('progress:')) continue;
    const id = key.slice('progress:'.length);
    if (!courseKey.test(id)) continue;
    const progress = readLocal(id);
    const quiz = { records: {}, wrong: {}, fav: {} };
    quiz.records = Object.fromEntries(Object.entries(progress.answers).filter(([key]) => key.startsWith('q:'))
      .map(([key, answer]) => [key.slice(2), { ok: answer === 'right', at: progress.answerTimes?.[key] || progress.updatedAt || at }]));
    for (const [target, values] of [['wrong', progress.wrong], ['fav', progress.starred]]) {
      quiz[target] = Object.fromEntries(Object.keys(values).filter(key => key.startsWith('q:') && values[key])
        .map(key => [key.slice(2), true]));
    }
    const position = progress.position || {};
    courses[id] = {
      progress: {
        schema: 'fuyan/progress@1', archiveId: id, updatedAt: progress.updatedAt || at, quiz,
        naming: progress.mastery?.naming, modules: progress.mastery?.modules,
        read: { anchor: position.section || '', scrollY: position.y || 0, offset: position.offset,
          bookmarks: readingBookmarks(progress) },
        zailaoAndroid: { position: progress.position, lastQuestion: progress.lastQuestion,
          session: progress.session, mode: progress.mode },
      },
      annotations: { schema: 'fuyan/notes@1', archiveId: id, updatedAt: at, items: readingNotes(progress) },
    };
  }
  return { meta: { schema: 'fuyan/backup@1', kind: 'all', reason: 'android', at }, courses };
}

function validDate(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function number(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function listRecords(value, type) {
  if (!Array.isArray(value)) return [];
  const records = [];
  for (const item of value) {
    if (!item || typeof item.id !== 'string' || !item.id) continue;
    if (type === 'notes') {
      const anchor = object(item.anchor);
      if (typeof anchor.quote !== 'string' || !anchor.quote || anchor.quote.length > 4000) continue;
      records.push({ id: item.id, kind: item.kind === 'ai' ? 'ai' : 'note',
        quote: String(item.quote || anchor.quote).slice(0, 4000), note: String(item.note || '').slice(0, 20000),
        section: String(item.section || ''), createdAt: item.createdAt, updatedAt: item.updatedAt,
        anchor: { quote: anchor.quote, start: Math.max(0, number(anchor.start)), end: Math.max(0, number(anchor.end)),
          prefix: String(anchor.prefix || '').slice(-64), suffix: String(anchor.suffix || '').slice(0, 64) } });
    } else {
      if (!Number.isFinite(item.y) || item.y < 0) continue;
      records.push({ id: item.id, y: item.y, offset: number(item.offset),
        pct: Number.isFinite(item.pct) ? Math.max(0, Math.min(1, item.pct)) : undefined,
        section: String(item.section || ''), sectionId: String(item.sectionId || ''), at: item.at });
    }
  }
  return records;
}

function decodeProgress(source) {
  const read = object(source.read);
  const mobile = object(source.zailaoAndroid);
  const quiz = object(source.quiz);
  const records = Object.entries(object(quiz.records))
    .filter(([, record]) => record && typeof record.ok === 'boolean');
  const flags = values => Object.fromEntries(Object.entries(object(values)).filter(([, value]) => value)
    .map(([id]) => ['q:' + id, true]));
  const mobilePosition = object(mobile.position);
  const section = typeof read.anchor === 'string' ? read.anchor : String(mobilePosition.section || '');
  const y = number(read.scrollY, number(mobilePosition.y));
  const samePosition = section === mobilePosition.section && Math.abs(y - number(mobilePosition.y)) < 1;
  const recent = records.reduce((latest, record) => !latest || validDate(record[1].at) > validDate(latest[1].at) ? record : latest, null);
  return {
    updatedAt: source.updatedAt,
    answers: Object.fromEntries(records.map(([id, answer]) => ['q:' + id, answer.ok ? 'right' : 'wrong'])),
    answerTimes: Object.fromEntries(records.map(([id, answer]) => ['q:' + id, answer.at || source.updatedAt])),
    wrong: flags(quiz.wrong), starred: flags(quiz.fav),
    mastery: { naming: object(source.naming), modules: object(source.modules) },
    position: { section, y, offset: number(read.offset, samePosition ? number(mobilePosition.offset) : 0),
      anchor: samePosition && typeof mobilePosition.anchor === 'string' ? mobilePosition.anchor : undefined },
    bookmarks: listRecords(read.bookmarks, 'bookmarks'),
    lastQuestion: typeof mobile.lastQuestion === 'string' ? mobile.lastQuestion : recent ? 'q:' + recent[0] : '',
    session: decodeSession(mobile.session),
    mode: mobile.mode === 'quiz' ? 'quiz' : 'read',
  };
}

function decodeSession(session) {
  if (!Array.isArray(session?.ids)) return undefined;
  const settings = Object.fromEntries(Object.entries(object(session.settings))
    .filter(([key, value]) => Object.hasOwn(ZailaoStudy.defaults, key) && typeof value === 'string'));
  return { settings, ids: session.ids.filter(id => typeof id === 'string'),
    current: typeof session.current === 'string' ? session.current : '',
    selected: Array.isArray(session.selected) ? session.selected.filter(Number.isInteger) : [],
    revealed: session.revealed === true, status: ['right', 'wrong'].includes(session.status) ? session.status : '' };
}

function combineList(current, incoming, date) {
  const entries = new Map(current.map(item => [item.id, item]));
  for (const entry of incoming) {
    const old = entries.get(entry.id);
    if (!old || validDate(date(entry)) >= validDate(date(old))) entries.set(entry.id, entry);
  }
  return [...entries.values()];
}

function mergeCourse(current, data, replace) {
  let result = { ...current };
  if (data.progress) {
    const incoming = decodeProgress(data.progress);
    if (replace) {
      result = { ...result, ...incoming };
    } else {
      const preferBackup = validDate(incoming.updatedAt) >= validDate(current.updatedAt);
      if (preferBackup) {
        for (const key of ['updatedAt', 'position', 'lastQuestion', 'session', 'mode']) result[key] = incoming[key];
      }
      result.answers = { ...current.answers };
      result.answerTimes = { ...current.answerTimes };
      for (const [key, value] of Object.entries(incoming.answers)) {
        const saved = incoming.answerTimes[key] || incoming.updatedAt;
        const local = result.answerTimes[key] || current.updatedAt;
        if (!result.answers[key] || validDate(saved) >= validDate(local)) {
          result.answers[key] = value;
          result.answerTimes[key] = saved;
        }
      }
      result.wrong = { ...current.wrong, ...incoming.wrong };
      result.starred = { ...current.starred, ...incoming.starred };
      result.mastery = {};
      for (const key of ['naming', 'modules']) {
        result.mastery[key] = { mastered: { ...object(current.mastery?.[key]?.mastered),
          ...object(incoming.mastery?.[key]?.mastered) } };
      }
      result.bookmarks = combineList(readingBookmarks(current), incoming.bookmarks, bookmark => bookmark.at);
    }
  }
  if (data.annotations) {
    const notes = listRecords(data.annotations.items, 'notes');
    result.notes = replace ? notes : combineList(readingNotes(current), notes, note => note.updatedAt || note.createdAt);
  }
  return result;
}

function restoreLearning(backup, replace) {
  const writes = [];
  for (const [id, data] of Object.entries(backup.courses || {})) {
    if (!courseKey.test(id)) continue;
    const key = 'progress:' + id;
    writes.push({ key, old: localStorage.getItem(key), value: JSON.stringify(mergeCourse(readLocal(id), data, replace)) });
  }
  const applied = [];
  try {
    for (const item of writes) {
      localStorage.setItem(item.key, item.value);
      applied.push(item);
    }
  } catch (error) {
    for (const item of applied.reverse()) {
      if (item.old == null) localStorage.removeItem(item.key);
      else localStorage.setItem(item.key, item.old);
    }
    throw error;
  }
  return writes.length;
}

function openLearningBackup() {
  const { dialog, panel } = recordDialog('学习记录备份');
  const status = element('p', 'muted', '将书签、批注和学习进度保存为 ZIP，可在其他设备恢复。');
  status.setAttribute('role', 'status');
  const actions = element('div', 'record-tools');
  const preview = element('div', 'record-list');
  panel.append(status, actions, preview);
  let busy = false;

  function send(action) {
    if (busy) return;
    if (!learningPort) {
      status.textContent = '备份服务正在启动，请稍后再试。';
      return;
    }
    preview.replaceChildren();
    const command = { action };
    if (action === 'export') {
      command.backup = snapshotLearning();
      if (!Object.keys(command.backup.courses).length) {
        status.textContent = '当前没有可导出的学习记录。';
        return;
      }
    }
    busy = true;
    for (const control of actions.children) control.disabled = true;
    status.textContent = action === 'export' ? '请选择保存位置。' : '请选择学习记录备份 ZIP。';
    try { learningPort.postMessage(JSON.stringify(command)); }
    catch (_) { respond({ result: 'error', error: '无法打开备份操作。' }); }
  }

  function respond(response) {
    if (!dialog.open) return;
    busy = false;
    for (const control of actions.children) control.disabled = false;
    if (response.result === 'exported') status.textContent = '学习记录已导出。';
    if (response.result === 'cancelled') status.textContent = '已取消。';
    if (response.result === 'error') status.textContent = response.error;
    if (response.result !== 'preview') return;
    const backup = response.backup;
    const ids = Object.keys(backup.courses || {});
    const titles = new Map(state.installed.map(course => [course.id, course.title]));
    status.textContent = '备份包含 ' + ids.length + ' 门课程的学习记录。';
    preview.replaceChildren(element('p', 'muted', ids.map(id => titles.get(id) || id).join('、')));
    const restore = replace => {
      try {
        const count = restoreLearning(backup, replace);
        dialog.close();
        paintHome();
        flash('已恢复 ' + count + ' 门课程的学习记录。');
      } catch (_) {
        status.textContent = '恢复失败，当前学习记录仍在。请检查设备可用空间。';
      }
    };
    const options = element('div', 'record-tools');
    options.append(button('合并恢复', () => restore(false), 'button primary'),
      button('替换同课程记录', () => {
        status.textContent = '确认后，备份会替换这些课程的现有记录。';
        options.replaceChildren(button('确认替换', () => restore(true), 'button primary'),
          button('返回', () => respond(response)));
      }));
    preview.append(options);
  }

  actions.append(button('导出备份', () => send('export'), 'button primary'),
    button('导入备份', () => send('import')));
  backupResponse = respond;
  dialog.addEventListener('close', () => { backupResponse = undefined; }, { once: true });
  dialog.showModal();
}
