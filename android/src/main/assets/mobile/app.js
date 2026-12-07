'use strict';

const root = document.querySelector('#app');
const notice = document.querySelector('#notice');
const readerOrigin = 'https://course.zailao.local';
const labels = { single: '单选题', multi: '多选题', truefalse: '判断题', fill: '填空题', explain: '名词解释', short: '简答题', case: '病例分析' };
const subjectArt = new Set(['cardiovascular', 'digestive', 'endocrine', 'hematology', 'immunology', 'infectious', 'musculoskeletal', 'neurology', 'obstetrics', 'respiratory', 'urogenital']);
const state = {
  installed: [], listing: null, loading: false, catalogError: '', homeError: '',
  tab: 'local', pending: new Set(), course: null, mode: '', frame: null, toc: null, serial: 0,
};
let noticeTimer;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(label, action, classes = 'button') {
  const node = element('button', classes, label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function flash(text) {
  notice.textContent = text;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4300);
}

function dismissNotice() {
  notice.hidden = true;
  clearTimeout(noticeTimer);
}

async function api(path, method = 'GET') {
  const response = await fetch('/api/' + path, { method, headers: { 'X-Zailao-App': '1' } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '操作未完成，请稍后重试。');
  return data;
}

function readLocal(id) {
  try {
    return JSON.parse(localStorage.getItem('progress:' + id)) || {};
  } catch (_) {
    return {};
  }
}

function saveLocal() {
  try {
    localStorage.setItem('progress:' + state.course.manifest.id, JSON.stringify(state.course.progress));
  } catch (_) {
    flash('学习进度暂时无法保存。');
  }
}

async function refreshLibrary() {
  try {
    state.installed = await api('library');
    state.homeError = '';
  } catch (error) {
    state.homeError = error.message;
  }
  if (!state.course) paintHome();
}

function pageTab(tab) {
  state.tab = tab;
  paintHome();
  if (tab === 'online' && !state.listing) loadCatalog();
}

async function loadCatalog() {
  if (state.loading) return;
  state.loading = true;
  state.catalogError = '';
  if (!state.course) paintHome();
  try {
    state.listing = (await api('catalog')).archives;
  } catch (_) {
    state.catalogError = '暂时无法连接在线课程库。';
  } finally {
    state.loading = false;
    if (!state.course) paintHome();
  }
}

function empty(container, title, detail, action) {
  const panel = element('section', 'empty');
  panel.append(element('h2', '', title));
  if (detail) panel.append(element('p', '', detail));
  if (action) panel.append(action);
  container.append(panel);
}

function paintHome() {
  root.replaceChildren();
  const main = element('main', 'home');
  const brand = element('div', 'brand');
  const logo = element('img');
  logo.src = '/brand/logo.svg';
  logo.alt = '';
  brand.append(logo, element('h1', '', '再捞我一下'));

  const head = element('header', 'home-heading');
  const importLink = element('a', 'button', '导入课程');
  importLink.href = '/import';
  head.append(element('h2', '', '课程库'), importLink);
  const tabbar = element('nav', 'tabs');
  tabbar.setAttribute('aria-label', '课程来源');
  for (const [value, title] of [['local', '已下载'], ['online', '在线课程']]) {
    const tab = button(title, () => pageTab(value), 'tab');
    if (state.tab === value) {
      tab.classList.add('active');
      tab.setAttribute('aria-current', 'page');
    }
    tabbar.append(tab);
  }
  main.append(brand, head, tabbar);
  root.append(main);

  if (state.tab === 'local') {
    if (state.homeError) {
      empty(main, '无法打开课程库', state.homeError, button('重试', refreshLibrary, 'button primary'));
    } else if (!state.installed.length) {
      empty(main, '还没有下载课程', '下载或导入课程后，可以离线阅读和刷题。',
        button('查看在线课程', () => pageTab('online'), 'button primary'));
    } else {
      paintCards(main, state.installed);
    }
  } else if (state.loading) {
    empty(main, '正在读取在线课程');
  } else if (state.catalogError) {
    empty(main, state.catalogError, '已下载课程仍可离线打开。', button('重试', loadCatalog, 'button primary'));
  } else if (state.listing) {
    if (!state.listing.length) empty(main, '课程库暂无课程', '', button('刷新', loadCatalog));
    else paintCards(main, state.listing);
  }
}

function paintCards(main, items) {
  const cards = element('div', 'cards');
  for (const item of items) {
    const installed = state.installed.find(course => course.id === item.id);
    const online = state.tab === 'online';
    const update = online && installed && installed.version !== item.version;
    const download = online && (!installed || update);
    const card = element('article', 'card');
    const description = element('div');
    description.append(element('h3', '', item.title));
    if (item.subtitle) description.append(element('p', 'muted', item.subtitle));
    const art = element('div', 'card-art');
    const image = element('img');
    image.src = '/brand/subjects/' + (subjectArt.has(item.id) ? item.id : 'default') + '.svg';
    image.alt = '';
    art.append(image);
    const actions = element('div', 'card-actions');
    const pending = state.pending.has(item.id);
    const label = pending ? '下载中…' : update ? '更新' : download ? '下载' : '打开';
    const versions = update ? 'v' + installed.version + ' → v' + item.version : 'v' + (item.version || '1');
    const count = Number(item.quiz?.total);
    const open = button(label, () => download ? install(item.id) : openCourse(item.id), 'button primary');
    open.disabled = pending;
    actions.append(element('span', 'card-meta', versions + (count > 0 ? ' · ' + count + ' 题' : '')), open);
    card.append(description, art, actions);
    cards.append(card);
  }
  main.append(cards);
}

async function install(id) {
  if (state.pending.has(id)) return;
  state.pending.add(id);
  paintHome();
  try {
    const manifest = await api('install?id=' + encodeURIComponent(id), 'POST');
    await refreshLibrary();
    flash(manifest.title + '已下载，可离线使用。');
  } catch (error) {
    flash(error.message);
  } finally {
    state.pending.delete(id);
    if (!state.course) paintHome();
  }
}

window.zailaoImported = async (manifest, error) => {
  if (error) flash(error);
  if (!manifest) return;
  state.tab = 'local';
  await refreshLibrary();
  flash(manifest.title + '已导入。');
};

async function openCourse(id) {
  const serial = ++state.serial;
  try {
    const data = await api('course?id=' + encodeURIComponent(id));
    if (serial !== state.serial) return;
    const progress = readLocal(id);
    state.course = { ...data, progress, quiz: null };
    state.mode = 'read';
    dismissNotice();
    paintCourse();
  } catch (error) {
    if (serial === state.serial) flash(error.message);
  }
}

function closeToc() {
  if (!state.toc?.classList.contains('open')) return false;
  state.toc.classList.remove('open');
  state.scrim.hidden = true;
  state.tocToggle.setAttribute('aria-expanded', 'false');
  return true;
}

window.zailaoBack = () => {
  if (closeToc()) return true;
  if (!state.course) return false;
  if (state.mode === 'quiz') {
    switchMode('read');
    return true;
  }
  state.serial++;
  state.course = null;
  state.frame = null;
  paintHome();
  return true;
};

function switchMode(mode) {
  if (mode === state.mode) return;
  closeToc();
  state.mode = mode;
  paintCourse();
}

function paintCourse() {
  const { manifest, questions } = state.course;
  root.replaceChildren();
  state.frame = null;
  state.toc = null;
  const main = element('main', 'course');
  const bar = element('header', 'bar');
  const back = button('‹', () => window.zailaoBack(), 'button back');
  back.setAttribute('aria-label', state.mode === 'quiz' ? '返回正文' : '返回课程库');
  bar.append(back, element('h1', '', manifest.title));
  if (state.mode === 'read' && manifest.nav?.some(entry => entry.sectionId)) {
    state.tocToggle = button('目录', () => {
      if (closeToc()) return;
      state.toc.classList.add('open');
      state.scrim.hidden = false;
      state.tocToggle.setAttribute('aria-expanded', 'true');
    }, 'button toc-picker');
    state.tocToggle.setAttribute('aria-expanded', 'false');
    state.tocToggle.setAttribute('aria-controls', 'course-toc');
    bar.append(state.tocToggle);
  }
  if (questions.length) {
    const tabs = element('nav', 'course-tabs');
    tabs.setAttribute('aria-label', '复习方式');
    for (const [key, label] of [['read', '阅读'], ['quiz', '刷题']]) {
      const tab = button(label, () => switchMode(key));
      if (state.mode === key) {
        tab.classList.add('active');
        tab.setAttribute('aria-current', 'page');
      }
      tabs.append(tab);
    }
    bar.append(tabs);
  }
  main.append(bar);
  root.append(main);
  if (state.mode === 'read') paintReader(main);
  else paintQuiz(main);
}

function paintReader(main) {
  const { manifest } = state.course;
  const workspace = element('div', 'workspace');
  const frame = element('iframe', 'reader');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.title = manifest.title + '正文';
  frame.src = readerOrigin + '/read/' + encodeURIComponent(manifest.id) + '/content.html';
  state.frame = frame;
  state.readerReady = false;
  workspace.append(frame);

  const nav = manifest.nav || [];
  if (nav.some(entry => entry.sectionId)) {
    workspace.classList.add('has-toc');
    const scrim = button('', closeToc, 'scrim');
    scrim.setAttribute('aria-label', '关闭目录');
    scrim.hidden = true;
    const toc = element('nav', 'toc');
    toc.id = 'course-toc';
    toc.setAttribute('aria-label', '章节目录');
    toc.append(element('h2', '', '目录'));
    for (const entry of nav) {
      if (entry.group) {
        toc.append(element('p', 'toc-group', entry.group));
      } else if (entry.sectionId) {
        const link = button(entry.title, () => {
          readerMessage('goto', entry.sectionId);
          markSection(entry.sectionId);
          closeToc();
        }, '');
        link.dataset.section = entry.sectionId;
        toc.append(link);
      }
    }
    state.toc = toc;
    state.scrim = scrim;
    workspace.append(scrim, toc);
  }
  main.append(workspace);
}

function readerMessage(type, value) {
  state.frame?.contentWindow?.postMessage({ type, value }, '*');
}

function markSection(id) {
  state.toc?.querySelectorAll('[data-section]').forEach(link => {
    const current = link.dataset.section === id;
    link.classList.toggle('current', current);
    if (current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}

window.addEventListener('message', event => {
  if (!state.frame || event.source !== state.frame.contentWindow || event.origin !== 'null') return;
  const { type, value } = event.data || {};
  const { manifest, progress, questions } = state.course;
  const nav = (manifest.nav || []).filter(entry => entry.sectionId);
  if (type === 'ready' && !state.readerReady) {
    state.readerReady = true;
    const attempts = questions.map(question => storedAnswer(progress, question)).filter(Boolean);
    const counted = attempts.filter(answer => answer === 'right').length;
    readerMessage('setup', {
      sections: nav.map(entry => ({ id: entry.sectionId, title: entry.title })),
      counts: Object.fromEntries(nav.filter(entry => entry.count != null).map(entry => [entry.anchor, entry.count])),
      total: questions.length,
      position: progress.position,
      mastery: progress.mastery || {},
      summary: '已做 ' + attempts.length + ' / ' + questions.length + ' · 正确 ' + counted,
    });
    markSection(progress.position?.section || nav[0]?.sectionId);
  } else if (type === 'position' && Number.isFinite(value?.y) && Number.isFinite(value?.offset)) {
    progress.position = value;
    markSection(value.section);
    saveLocal();
  } else if (type === 'section') {
    markSection(value);
  } else if (type === 'mastery' && value && typeof value === 'object') {
    progress.mastery = { ...progress.mastery, ...value };
    saveLocal();
  }
});

function makeQuiz(filter, topic, index = 0) {
  const { questions, progress } = state.course;
  const list = questions.filter(q => (!topic || q.topic === topic)
    && (filter !== 'wrong' || storedAnswer(progress, q) === 'wrong'));
  return { filter, topic, list, index: Math.max(0, Math.min(list.length - 1, index)), selected: [], revealed: false, status: '' };
}

function storedAnswer(progress, question) {
  const key = answerKey(question);
  return Object.prototype.hasOwnProperty.call(progress.answers || {}, key) ? progress.answers[key] : '';
}

function answerKey(question) {
  return 'q:' + (question.id || question.stem || question.stem_zh);
}

function recordAnswer(question, status) {
  const { progress, quiz } = state.course;
  progress.answers = progress.answers || {};
  progress.answers[answerKey(question)] = status;
  quiz.status = status;
  saveLocal();
}

function paintQuiz(main) {
  const course = state.course;
  if (!course.quiz) {
    const lastIndex = course.questions.findIndex(question => answerKey(question) === course.progress.lastQuestion);
    course.quiz = makeQuiz('all', '', lastIndex);
  }
  const quiz = course.quiz;
  const panel = element('section', 'quiz');
  const toolbar = element('div', 'quiz-toolbar');
  const filters = [
    ['范围', quiz.filter, [['all', '全部题目'], ['wrong', '错题']], filter => makeQuiz(filter, quiz.topic)],
    ['主题', quiz.topic, [['', '全部主题'], ...[...new Set(course.questions.map(q => q.topic).filter(Boolean))]
      .map(topic => [topic, topic])], topic => makeQuiz(quiz.filter, topic)],
  ];
  for (const [label, value, options, change] of filters) {
    const select = element('select');
    select.setAttribute('aria-label', label);
    for (const [key, title] of options) {
      const option = element('option', '', title);
      option.value = key;
      select.append(option);
    }
    select.value = value;
    select.addEventListener('change', () => {
      course.quiz = change(select.value);
      redrawQuiz(main);
    });
    toolbar.append(select);
  }
  const done = course.questions.filter(question => storedAnswer(course.progress, question)).length;
  toolbar.append(element('span', 'progress', '已做 ' + done + ' / ' + course.questions.length));
  panel.append(toolbar);
  main.append(panel);
  const question = quiz.list[quiz.index];
  if (!question) {
    empty(panel, quiz.filter === 'wrong' ? '当前范围没有错题' : '当前主题没有题目');
    return;
  }

  const article = element('article', 'question');
  const label = [labels[question.type] || '题目', question.topic].filter(Boolean).join(' · ');
  article.append(element('p', 'q-type', label));
  if (question.caseText) article.append(element('p', 'q-case preserve', question.caseText));
  const stem = question.stem || question.stem_zh || question.stemEn || '';
  article.append(element('h2', 'q-stem', stem));
  const english = question.stemEn || question.stem_en;
  if (english && stem !== english) article.append(element('p', 'q-english preserve', english));

  const choices = question.type === 'truefalse' ? ['正确', '错误'] : (question.options || []);
  const expected = answerIndices(question, choices.length);
  if (choices.length) paintOptions(article, main, quiz, question, choices, expected);
  paintFeedback(article, main, quiz, question, choices, expected);
  const navigation = element('div', 'q-nav');
  for (const [label, direction] of [['上一题', -1], ['下一题', 1]]) {
    if (direction === 1) navigation.append(element('span', 'muted', (quiz.index + 1) + ' / ' + quiz.list.length));
    const target = quiz.index + direction;
    const step = button(label, () => {
      Object.assign(quiz, { index: target, selected: [], revealed: false, status: '' });
      if (quiz.filter === 'all' && !quiz.topic) {
        course.progress.lastQuestion = answerKey(quiz.list[target]);
        saveLocal();
      }
      redrawQuiz(main);
    });
    step.disabled = target < 0 || target >= quiz.list.length;
    navigation.append(step);
  }
  article.append(navigation);
  panel.append(article);
}

function answerIndices(question, length) {
  if (!length) return [];
  if (question.type === 'truefalse') {
    const value = String(question.answerText?.[0] ?? '').toLowerCase().trim();
    if (['true', '正确', '对', '√'].includes(value)) return [0];
    if (['false', '错误', '错', '×'].includes(value)) return [1];
  }
  const raw = Array.isArray(question.answer) ? question.answer : [question.answer];
  return [...new Set(raw.filter(index => Number.isInteger(index) && index >= 0 && index < length))];
}

function optionText(choice) {
  return typeof choice === 'string' ? choice : (choice?.zh || choice?.en || '');
}

function paintOptions(article, main, quiz, question, choices, expected) {
  const options = element('div', 'options');
  choices.forEach((choice, index) => {
    const selected = quiz.selected.includes(index);
    const option = button('', () => {
      if (question.type !== 'multi') quiz.selected = [index];
      else if (selected) quiz.selected = quiz.selected.filter(value => value !== index);
      else quiz.selected.push(index);
      redrawQuiz(main, true);
    }, 'option');
    option.setAttribute('aria-pressed', String(selected));
    if (selected) option.classList.add('selected');
    if (quiz.revealed) {
      option.disabled = true;
      if (expected.includes(index)) option.classList.add('right');
      else if (selected && expected.length) option.classList.add('wrong');
    }
    const text = optionText(choice);
    const words = element('span', 'preserve', text);
    if (choice?.en && choice.en !== text) words.append(element('span', 'q-english', '\n' + choice.en));
    option.append(element('span', 'option-letter', String.fromCharCode(65 + index)), words);
    options.append(option);
  });
  article.append(options);
}

function paintFeedback(article, main, quiz, question, choices, expected) {
  if (!quiz.revealed) {
    const actions = element('div', 'q-actions');
    const check = button(choices.length ? '提交答案' : '查看参考答案', () => {
      quiz.revealed = true;
      if (expected.length) {
        const right = quiz.selected.length === expected.length && expected.every(value => quiz.selected.includes(value));
        recordAnswer(question, right ? 'right' : 'wrong');
      }
      redrawQuiz(main, true);
    }, 'button primary');
    check.disabled = choices.length > 0 && !quiz.selected.length;
    actions.append(check);
    article.append(actions);
    return;
  }
  const feedback = element('div', 'q-feedback');
  if (quiz.status) {
    const right = quiz.status === 'right';
    feedback.append(element('strong', right ? 'correct' : 'incorrect', right ? '回答正确' : '答错了'));
  }
  const answers = expected.length
    ? expected.map(index => String.fromCharCode(65 + index) + '  ' + optionText(choices[index]))
    : (Array.isArray(question.answerText) ? question.answerText : [question.answerText]).filter(Boolean);
  if (answers.length) feedback.append(element('p', 'preserve', '参考答案\n' + answers.join('\n')));
  if (question.explain) feedback.append(element('p', 'preserve', question.explain));
  if (!answers.length && !question.explain) feedback.append(element('p', 'muted', '这道题没有提供参考答案。'));
  article.append(feedback);
  if (!expected.length) {
    const actions = element('div', 'q-actions');
    for (const [status, label] of [['right', '已掌握'], ['wrong', '需要复习']]) {
      const mark = button(label, () => {
        recordAnswer(question, status);
        redrawQuiz(main, true);
      }, quiz.status === status ? 'button primary' : 'button');
      mark.setAttribute('aria-pressed', String(quiz.status === status));
      actions.append(mark);
    }
    article.append(actions);
  }
}

function redrawQuiz(main, retainScroll = false) {
  const old = main.querySelector('.quiz');
  const scroll = old.scrollTop;
  old.remove();
  paintQuiz(main);
  if (retainScroll) main.querySelector('.quiz').scrollTop = scroll;
}

paintHome();
refreshLibrary();
