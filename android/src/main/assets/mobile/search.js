'use strict';

const searchCache = new Map();
let cachedRevision = -1;

function searchCourse(manifest) {
  if (cachedRevision !== state.revision) {
    searchCache.clear();
    cachedRevision = state.revision;
  }
  if (!searchCache.has(manifest.id)) {
    const id = encodeURIComponent(manifest.id);
    const build = Promise.all([api('content?id=' + id), api('course?id=' + id)]).then(([content, course]) => {
      const doc = new DOMParser().parseFromString(content.html, 'text/html');
      const nav = (course.manifest.nav || []).filter(entry => entry.sectionId)
        .map(entry => ({ id: entry.sectionId, title: entry.title }));
      const { passages } = ZailaoContent.index(doc, nav);
      const sections = new Map(nav.map(entry => [entry.id, entry.title]));
      const records = passages.map(({ id, section, title, body, normalized, heading }) => ({
        type: '正文', title, body, normalized, heading, course: manifest,
        section: sections.get(section) || '',
        target: { id, section, exact: true },
      }));
      for (const question of course.questions) {
        const title = question.stem || question.stem_zh || question.stemEn || '题目';
        const info = [question.caseText, title, question.stemEn || question.stem_en,
          ...(question.options || []).map(quizOptionText), question.answerText?.join?.(' '), question.explain];
        const body = ZailaoContent.text(info.filter(Boolean).join(' '));
        records.push({
          title, body, normalized: ZailaoContent.key(body), type: '题库', heading: false,
          course: manifest, section: question.topic || '', question: ZailaoStudy.id(question),
        });
      }
      return records;
    }).catch(error => {
      if (searchCache.get(manifest.id) === build) searchCache.delete(manifest.id);
      throw error;
    });
    searchCache.set(manifest.id, build);
  }
  return searchCache.get(manifest.id);
}

function matchingRecords(books, terms, filter) {
  const results = [];
  for (const records of books) {
    for (const record of records) {
      if (filter !== 'all' && record.type !== filter) continue;
      const title = ZailaoContent.key(record.title);
      const section = ZailaoContent.key(record.section);
      if (!terms.every(term => record.normalized.includes(term)
          || title.includes(term) || section.includes(term))) continue;
      const first = terms.join(' ');
      const score = (record.normalized.includes(first) ? 3 : 0)
        + (title.includes(first) && (record.heading || record.type === '题库') ? 6 : 0)
        + (record.heading ? 2 : 0);
      results.push({ ...record, score });
    }
  }
  return results.sort((a, b) => b.score - a.score);
}

function resultSnippet(value, first) {
  const body = ZailaoContent.text(value);
  const normalized = ZailaoContent.key(body);
  const found = normalized.indexOf(first);
  const start = Math.max(0, found - 32);
  const end = Math.min(body.length, start + 122);
  const snippet = element('span', 'search-excerpt');
  if (start) snippet.append('…');
  if (found >= start && found < end && normalized.length === body.length) {
    snippet.append(body.slice(start, found));
    const match = found + first.length;
    snippet.append(element('mark', '', body.slice(found, match)), body.slice(match, end));
  } else {
    snippet.append(body.slice(start, end));
  }
  if (end < body.length) snippet.append('…');
  return snippet;
}

function openSearch() {
  if (!state.installed.length || document.querySelector('dialog[open]')) return;
  const dialog = element('dialog', 'search-dialog');
  const panel = element('section', 'search-panel');
  const header = element('header', 'dialog-head');
  const heading = element('h2', '', '搜索');
  heading.id = 'search-title';
  dialog.setAttribute('aria-labelledby', heading.id);
  header.append(heading, button('关闭', () => dialog.close()));
  const input = element('input', 'search-input');
  input.type = 'search';
  input.placeholder = '搜索知识点、题干或解析';
  input.setAttribute('aria-label', '搜索关键词');
  input.enterKeyHint = 'search';
  const options = element('div', 'search-options');
  const scope = element('select');
  scope.setAttribute('aria-label', '搜索课程');
  const all = element('option', '', '全部已下载课程');
  all.value = '';
  scope.append(all);
  for (const course of state.installed) {
    const option = element('option', '', course.title);
    option.value = course.id;
    scope.append(option);
  }
  scope.value = state.course?.manifest.id || '';
  const kinds = element('select');
  kinds.setAttribute('aria-label', '搜索内容类型');
  for (const [key, label] of [['all','全部内容'], ['正文','正文'], ['题库','题库']]) {
    const option = element('option', '', label);
    option.value = key;
    kinds.append(option);
  }
  options.append(scope, kinds);
  const status = element('p', 'search-status muted', '输入关键词即可搜索已下载的课程。');
  status.setAttribute('role', 'status');
  const list = element('div', 'search-results');
  panel.append(header, input, options, status, list);
  dialog.append(panel);
  document.body.append(dialog);
  let revision = 0;
  let timer;

  async function render(ticket) {
    const query = ZailaoContent.key(input.value);
    const terms = query.split(' ').filter(Boolean);
    list.replaceChildren();
    if (!terms.length) {
      status.textContent = '输入关键词即可搜索已下载的课程。';
      return;
    }
    status.textContent = '正在搜索…';
    const selected = state.installed.filter(course => !scope.value || scope.value === course.id);
    const loaded = await Promise.allSettled(selected.map(searchCourse));
    if (!dialog.open || ticket !== revision) return;
    const records = loaded.flatMap(entry => entry.status === 'fulfilled' ? [entry.value] : []);
    const results = matchingRecords(records, terms, kinds.value);
    const limit = 60;
    status.textContent = results.length ? results.length + ' 条结果' + (results.length > limit ? ' · 显示前 ' + limit + ' 条' : '')
      : records.length ? '没有找到匹配内容。' : '暂时无法搜索这门课。';
    for (const record of results.slice(0, limit)) {
      const result = button('', () => {
        dialog.close();
        openCourse(record.course.id, { target: record.target, question: record.question });
      }, 'search-result');
      const type = [record.course.title, record.type, record.section].filter(Boolean).join(' · ');
      result.append(element('span', 'search-kicker', type),
        element('strong', '', record.title), resultSnippet(record.body, terms[0]));
      list.append(result);
    }
    list.scrollTop = 0;
  }

  function schedule() {
    const ticket = ++revision;
    clearTimeout(timer);
    list.replaceChildren();
    timer = setTimeout(() => render(ticket), 105);
  }

  input.addEventListener('input', schedule);
  scope.addEventListener('change', schedule);
  kinds.addEventListener('change', schedule);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      input.blur();
      clearTimeout(timer);
      render(++revision);
    }
  });
  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    dialog.remove();
  }, { once: true });
  dialog.showModal();
  input.focus();
}
