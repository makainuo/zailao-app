'use strict';

const root = document.querySelector('#app');
const notice = document.querySelector('#notice');
const readerOrigin = 'https://course.zailao.local';
const labels = { single: '单选题', multi: '多选题', truefalse: '判断题', fill: '填空题', explain: '名词解释', short: '简答题', case: '病例分析' };
const subjectArt = new Set(['cardiovascular', 'digestive', 'endocrine', 'hematology', 'immunology', 'infectious', 'musculoskeletal', 'neurology', 'obstetrics', 'respiratory', 'urogenital']);
const state = {
  installed: [], listing: null, loading: false, catalogError: '', homeError: '',
  tab: 'local', pending: new Set(), course: null, mode: '', frame: null, toc: null, serial: 0,
  revision: 0, recent: '', openGroups: new Set(), target: null,
};
const appearanceDefaults = { theme: 'light', size: 'normal', spacing: 'normal' };
const appearance = { ...appearanceDefaults, ...readSetting('appearance', {}) };
const wideReader = matchMedia('(min-width: 740px)');
let wideTocHidden = readSetting('wideTocHidden', false) === true;
let noticeTimer;
let nextCourseCheck = 0;
const COURSE_CHECK_INTERVAL = 15 * 60 * 1000;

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

function readSetting(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('zailao:' + key)) ?? fallback;
  } catch (_) {
    return fallback;
  }
}

function writeSetting(key, value) {
  try { localStorage.setItem('zailao:' + key, JSON.stringify(value)); }
  catch (_) { flash('设置暂时无法保存。'); }
}

function readLocal(id) {
  try {
    return ZailaoStudy.normalize(JSON.parse(localStorage.getItem('progress:' + id)) || {});
  } catch (_) {
    return ZailaoStudy.normalize({});
  }
}

function saveLocal() {
  try {
    state.course.progress.updatedAt = new Date().toISOString();
    localStorage.setItem('progress:' + state.course.manifest.id, JSON.stringify(state.course.progress));
  } catch (_) {
    flash('学习进度暂时无法保存。');
  }
}

function rememberCourse() {
  const { manifest, progress } = state.course;
  state.recent = manifest.id;
  progress.mode = state.mode;
  writeSetting('recent', manifest.id);
  saveLocal();
}

function applyAppTheme() {
  document.documentElement.dataset.theme = appearance.theme;
  api('appearance?theme=' + encodeURIComponent(appearance.theme), 'POST').catch(() => {});
}

async function refreshLibrary() {
  try {
    state.installed = await api('library');
    state.revision++;
    state.homeError = '';
  } catch (error) {
    state.homeError = error.message;
  }
  if (!state.course) paintHome();
  if (!state.homeError) loadCatalog({ automatic: true });
}

function pageTab(tab) {
  state.tab = tab;
  paintHome();
  if (tab === 'online' && (!state.listing || performance.now() >= nextCourseCheck)) loadCatalog();
}

async function loadCatalog({ automatic = false, force = false } = {}) {
  if (state.loading || (automatic && !force
      && (!state.installed.length || performance.now() < nextCourseCheck))) return;
  nextCourseCheck = performance.now() + COURSE_CHECK_INTERVAL;
  state.loading = true;
  state.catalogError = '';
  if (!state.course && state.tab === 'online') paintHome();
  try {
    state.listing = (await api('catalog')).archives;
  } catch (_) {
    nextCourseCheck = performance.now() + 60 * 1000;
    if (!state.listing) state.catalogError = '暂时无法连接在线课程库。';
  } finally {
    state.loading = false;
    if (!state.course && state.tab === 'online') paintHome();
    else paintCourseUpdates();
  }
}

function isCourseUpdate(local, online) {
  if (!local || !online) return false;
  const parse = value => {
    const match = /^v?(\d+(?:\.\d+)*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/i.exec(String(value || ''));
    return match && { parts: match[1].split('.').map(Number), prerelease: match[2]?.split('.') || [] };
  };
  const current = parse(local.version);
  const next = parse(online.version);
  if (!current || !next) return false;
  for (let index = 0; index < Math.max(next.parts.length, current.parts.length); index++) {
    const diff = (next.parts[index] || 0) - (current.parts[index] || 0);
    if (diff) return diff > 0;
  }
  const left = current.prerelease;
  const right = next.prerelease;
  if (!left.length || !right.length) return left.length > 0 && !right.length;
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    const a = left[index];
    const b = right[index];
    if (a === b) continue;
    const numericA = /^\d+$/.test(a);
    const numericB = /^\d+$/.test(b);
    if (numericA && numericB) {
      const diff = Number(b) - Number(a);
      if (!diff) continue;
      return diff > 0;
    }
    if (numericA !== numericB) return numericA;
    return b > a;
  }
  return right.length > left.length;
}

function paintCourseUpdates() {
  const panel = root.querySelector('.course-updates');
  if (!panel) return;
  const online = new Map((state.listing || []).map(course => [course.id, course]));
  const updates = state.installed.flatMap(local => {
    const newer = online.get(local.id);
    return isCourseUpdate(local, newer) ? [{ local, newer }] : [];
  });
  panel.replaceChildren();
  panel.hidden = !updates.length;
  if (panel.hidden) return;
  const heading = element('h3', '', '课程可更新');
  heading.id = 'course-updates-title';
  panel.append(heading);
  for (const {local, newer} of updates) {
    const row = element('div', 'course-update-row');
    const description = element('div');
    const versions = 'v' + local.version + ' → v' + newer.version;
    description.append(element('strong', '', local.title), element('p', '', versions));
    const pending = state.pending.has(local.id);
    const action = button(pending ? '更新中…' : '更新', () => install(newer), 'button primary');
    action.setAttribute('aria-label', pending ? local.title + '更新中' : '更新' + local.title);
    action.disabled = pending;
    row.append(description, action);
    panel.append(row);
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
  brand.append(logo, element('h1', '', '再捞我一下'),
    button('检查更新', () => openAppUpdate(), 'button app-update-entry'));

  const head = element('header', 'home-heading');
  const controls = element('div', 'home-controls');
  const searchButton = button('搜索', () => openSearch(), 'button search-button');
  searchButton.disabled = !state.installed.length;
  const display = button('外观', showAppearance);
  const importLink = element('a', 'button', '导入课程');
  importLink.href = '/import';
  controls.append(searchButton, display, importLink, button('备份', () => openLearningBackup()));
  head.append(element('h2', '', '课程库'), controls);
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
  const updateBanner = element('section', 'update-banner');
  updateBanner.hidden = true;
  updateBanner.setAttribute('aria-live', 'polite');
  main.append(brand, updateBanner, head);
  if (state.tab === 'local') {
    const courseUpdates = element('section', 'course-updates');
    courseUpdates.hidden = true;
    courseUpdates.setAttribute('aria-live', 'polite');
    courseUpdates.setAttribute('aria-labelledby', 'course-updates-title');
    main.append(courseUpdates);
    paintContinue(main);
  }
  main.append(tabbar);
  root.append(main);
  window.zailaoPaintUpdateBanner?.();
  paintCourseUpdates();

  if (state.tab === 'local') {
    if (state.homeError) {
      empty(main, '无法打开课程库', state.homeError, button('重试', refreshLibrary, 'button primary'));
    } else if (!state.installed.length) {
      empty(main, '还没有下载课程', '下载或导入课程后，可以离线阅读和刷题。',
        button('查看在线课程', () => pageTab('online'), 'button primary'));
    } else {
      paintCards(main, state.installed);
    }
  } else if (state.loading && !state.listing) {
    empty(main, '正在读取在线课程');
  } else if (state.catalogError) {
    empty(main, state.catalogError, '已下载课程仍可离线打开。', button('重试', loadCatalog, 'button primary'));
  } else if (state.listing) {
    if (!state.listing.length) empty(main, '课程库暂无课程', '', button('刷新', loadCatalog));
    else paintCards(main, state.listing);
  }
}

function paintContinue(main) {
  const recent = state.recent || readSetting('recent', '');
  const visited = state.installed.map(item => [item, readLocal(item.id)]);
  const entry = visited.find(([item]) => item.id === recent)
    || visited.find(([, progress]) => progress.position || progress.lastQuestion);
  if (!entry) return;
  const [course, progress] = entry;
  const hero = element('section', 'continue-card');
  const copy = element('div');
  copy.append(element('span', 'continue-label', '继续学习'), element('h2', '', course.title));
  const section = course.nav?.find(item => item.sectionId === progress.position?.section);
  if (section) copy.append(element('p', 'muted', section.title));
  const actions = element('div', 'continue-actions');
  const quizFirst = progress.mode === 'quiz' && course.quiz?.total > 0;
  actions.append(button('继续阅读', () => openCourse(course.id, { mode: 'read' }), quizFirst ? 'button' : 'button primary'));
  if (course.quiz?.total > 0) {
    actions.append(button(progress.lastQuestion ? '继续刷题' : '开始刷题',
      () => openCourse(course.id, { mode: 'quiz' }), quizFirst ? 'button primary' : 'button'));
  }
  hero.append(copy, actions);
  main.append(hero);
}

function showAppearance() {
  let changed = false;
  const dialog = element('dialog', 'panel-dialog');
  const card = element('section', 'settings-panel');
  const header = element('header', 'dialog-head');
  header.append(element('h2', '', '阅读外观'), button('完成', () => dialog.close(), 'button primary'));
  card.append(header);
  const groups = [
    ['theme', '配色', { light: '日间', paper: '纸色', dark: '夜间' }],
    ['size', '字号', { normal: '标准', large: '大字', small: '紧凑' }],
    ['spacing', '行距', { normal: '标准', wide: '宽松' }],
  ];
  for (const [key, label, options] of groups) {
    const field = element('fieldset', 'setting-field');
    field.append(element('legend', '', label));
    for (const [value, title] of Object.entries(options)) {
      const option = button(title, () => {
        if (appearance[key] === value) return;
        changed = true;
        appearance[key] = value;
        writeSetting('appearance', appearance);
        if (key === 'theme') applyAppTheme();
        for (const choice of field.querySelectorAll('button')) {
          const active = choice.dataset.value === value;
          choice.classList.toggle('active', active);
          choice.setAttribute('aria-pressed', String(active));
        }
      }, 'button chip');
      option.dataset.value = value;
      option.classList.toggle('active', appearance[key] === value);
      option.setAttribute('aria-pressed', String(appearance[key] === value));
      field.append(option);
    }
    card.append(field);
  }
  dialog.append(card);
  document.body.append(dialog);
  dialog.addEventListener('close', () => {
    dialog.remove();
    // Updating the inert iframe under a modal can leave WebView unable to
    // scroll it. Apply all changes together after Done or Android Back.
    if (changed) readerMessage('appearance', appearance);
  }, { once: true });
  dialog.showModal();
}

function paintCards(main, items) {
  const cards = element('div', 'cards');
  for (const item of items) {
    const installed = state.installed.find(course => course.id === item.id);
    const online = state.tab === 'online';
    const update = online && isCourseUpdate(installed, item);
    const download = online && (!installed || update);
    const card = element('article', 'card');
    const description = element('div');
    description.append(element('h3', '', item.title));
    const subtitle = item.subtitle?.replace(/(^|\s)v\d+(?:\.\d+){1,2}(?=\s|$)/gi, '').trim();
    if (subtitle) description.append(element('p', 'muted', subtitle));
    const art = element('div', 'card-art');
    const image = element('img');
    image.src = '/brand/subjects/' + (subjectArt.has(item.id) ? item.id : 'default') + '.svg';
    image.alt = '';
    art.append(image);
    const actions = element('div', 'card-actions');
    const pending = state.pending.has(item.id);
    const label = pending ? '下载中…' : update ? '更新' : download ? '下载' : '打开';
    const versions = update ? 'v' + installed.version + ' → v' + item.version : 'v' + (installed?.version || item.version || '1');
    const count = Number(item.quiz?.total);
    const open = button(label, () => download ? install(item) : openCourse(item.id), 'button primary');
    open.disabled = pending;
    actions.append(element('span', 'card-meta', versions + (count > 0 ? ' · ' + count + ' 题' : '')), open);
    card.append(description, art, actions);
    cards.append(card);
  }
  main.append(cards);
}

async function install(item) {
  const { id, version } = item;
  if (state.pending.has(id)) return;
  const local = state.installed.find(course => course.id === id);
  if (local && !isCourseUpdate(local, item)) return;
  state.pending.add(id);
  paintHome();
  try {
    const query = new URLSearchParams({ id, version, from: local?.version || '' });
    const manifest = await api('install?' + query, 'POST');
    await refreshLibrary();
    flash(local ? manifest.title + '已更新到 v' + manifest.version + '。' : manifest.title + '已下载，可离线使用。');
  } catch (error) {
    flash(error.message);
    await refreshLibrary();
    loadCatalog({ automatic: true, force: true });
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

async function openCourse(id, { mode = 'read', target = null, question = '' } = {}) {
  const serial = ++state.serial;
  try {
    const data = await api('course?id=' + encodeURIComponent(id));
    if (serial !== state.serial) return;
    const progress = readLocal(id);
    state.course = { ...data, progress, quiz: null, outline: [] };
    state.openGroups.clear();
    state.target = target;
    state.mode = (questionsAvailable(data) && (mode === 'quiz' || question)) ? 'quiz' : 'read';
    if (question) {
      let quiz = ZailaoStudy.session(data.questions, progress, progress.session?.settings, 0, question);
      if (!quiz.list[quiz.index] || ZailaoStudy.id(quiz.list[quiz.index]) !== question) {
        quiz = ZailaoStudy.session(data.questions, progress, { mode: quiz.config.mode }, 0, question);
      }
      state.course.quiz = quiz;
      ZailaoStudy.persist(progress, state.course.quiz);
    }
    rememberCourse();
    dismissNotice();
    paintCourse();
  } catch (error) {
    if (serial === state.serial) flash(error.message);
  }
}

function questionsAvailable(course) {
  return course.questions.length > 0;
}

function closeToc() {
  if (!state.toc?.classList.contains('open')) return false;
  state.toc.classList.remove('open');
  state.scrim.hidden = true;
  syncTocToggle();
  return true;
}

function syncTocToggle() {
  if (!state.toc) return;
  const wide = wideReader.matches;
  const expanded = wide ? !wideTocHidden : state.toc.classList.contains('open');
  state.toc.parentElement.classList.toggle('toc-hidden', wide && !expanded);
  state.tocToggle.textContent = wide ? (expanded ? '隐藏目录' : '显示目录') : '目录';
  state.tocToggle.setAttribute('aria-expanded', String(expanded));
}

function toggleToc() {
  if (wideReader.matches) {
    wideTocHidden = !wideTocHidden;
    writeSetting('wideTocHidden', wideTocHidden);
    syncTocToggle();
    return;
  }
  if (closeToc()) return;
  state.toc.classList.add('open');
  state.scrim.hidden = false;
  syncTocToggle();
}

wideReader.addEventListener('change', () => {
  closeToc();
  syncTocToggle();
});

window.zailaoBack = () => {
  const dialog = document.querySelector('dialog[open]');
  if (dialog) {
    dialog.close();
    return true;
  }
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
  rememberCourse();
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
  const tools = element('div', 'course-tools');
  tools.append(button('搜索', () => openSearch(), 'button tool'));
  if (state.mode === 'read' && manifest.nav?.some(entry => entry.sectionId)) {
    state.tocToggle = button('目录', toggleToc, 'button toc-picker');
    state.tocToggle.setAttribute('aria-expanded', 'false');
    state.tocToggle.setAttribute('aria-controls', 'course-toc');
    tools.append(state.tocToggle);
  }
  if (state.mode === 'read') {
    tools.append(button('外观', showAppearance, 'button tool'),
      button('记录', () => openReadingRecords(), 'button tool'));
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
    tools.append(tabs);
  }
  bar.append(tools);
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
    state.toc = toc;
    state.scrim = scrim;
    paintOutline();
    workspace.append(scrim, toc);
    syncTocToggle();
  }
  main.append(workspace);
}

function paintOutline() {
  if (!state.toc) return;
  const { manifest, outline, progress } = state.course;
  const toc = state.toc;
  const previousScroll = toc.scrollTop;
  toc.replaceChildren(element('h2', '', '目录'));
  const nav = manifest.nav || [];
  const known = new Set(nav.filter(entry => entry.sectionId).flatMap(entry => [entry.sectionId, entry.anchor]));
  const explicit = nav.filter(entry => entry.sectionId);
  const bySection = new Map();
  for (const entry of outline) {
    if (known.has(entry.id)) continue;
    if (!bySection.has(entry.section)) bySection.set(entry.section, []);
    bySection.get(entry.section).push(entry);
  }
  const active = progress.position?.section || explicit[0]?.sectionId;
  const parents = new Set(explicit.map(entry => entry.parent).filter(Boolean));
  const containers = new Map();
  let group = toc;
  for (const entry of nav) {
    if (entry.group) {
      group = element('section', 'toc-block');
      group.append(element('h3', 'toc-group', entry.group));
      toc.append(group);
      continue;
    }
    if (!entry.sectionId) continue;
    const section = entry.sectionId;
    const children = bySection.get(section) || [];
    const explicitParent = containers.get(entry.parent);
    const row = element('div', 'toc-row');
    const link = outlineLink(entry.title, { id: section, section });
    const parent = explicitParent || group;
    row.append(link);
    parent.append(row);
    if (!children.length && !parents.has(section) && !parents.has(entry.anchor)) continue;

    const subtree = element('div', 'toc-children');
    const defaultOpen = active === section || explicit.some(child => child.sectionId === active
      && [section, entry.anchor].includes(child.parent));
    const openKey = 'open:' + section;
    const closedKey = 'closed:' + section;
    subtree.hidden = state.openGroups.has(closedKey) || (!defaultOpen && !state.openGroups.has(openKey));
    const toggle = button(subtree.hidden ? '▸' : '▾', () => {
      subtree.hidden = !subtree.hidden;
      state.openGroups.delete(subtree.hidden ? openKey : closedKey);
      state.openGroups.add(subtree.hidden ? closedKey : openKey);
      toggle.setAttribute('aria-expanded', String(!subtree.hidden));
      toggle.textContent = subtree.hidden ? '▸' : '▾';
    }, 'toc-toggle');
    toggle.setAttribute('aria-label', entry.title + '的小节');
    toggle.setAttribute('aria-expanded', String(!subtree.hidden));
    row.append(toggle);
    for (const heading of children) {
      const sub = outlineLink(heading.title, { id: heading.id, section, exact: true });
      sub.dataset.level = heading.level;
      subtree.append(sub);
    }
    parent.append(subtree);
    containers.set(section, subtree);
    if (entry.anchor) containers.set(entry.anchor, subtree);
  }
  markSection(active, progress.position?.anchor);
  toc.scrollTop = previousScroll;
}

function outlineLink(title, target) {
  const link = button(title, () => {
    state.target = target;
    goToPendingTarget();
    markSection(target.section, target.id);
    closeToc();
  }, 'toc-link');
  link.dataset.section = target.section;
  link.dataset.anchor = target.id;
  return link;
}

function goToPendingTarget() {
  if (state.readerReady && state.target) {
    readerMessage('goto', state.target);
    state.target = null;
  }
}

function readerMessage(type, value) {
  state.frame?.contentWindow?.postMessage({ type, value }, '*');
}

function markSection(id, anchor = id) {
  state.toc?.querySelectorAll('[data-section]').forEach(link => {
    const current = link.dataset.anchor === anchor;
    link.classList.toggle('in-section', link.dataset.anchor === id);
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
    const attempts = questions.map(question => ZailaoStudy.answer(progress, question)).filter(Boolean);
    const counted = attempts.filter(answer => answer === 'right').length;
    readerMessage('setup', {
      sections: nav.map(entry => ({ id: entry.sectionId, title: entry.title })),
      counts: Object.fromEntries(nav.filter(entry => entry.count != null).map(entry => [entry.anchor, entry.count])),
      total: questions.length,
      position: state.target ? null : progress.position,
      mastery: progress.mastery || {},
      notes: readingNotes(progress),
      appearance,
      summary: '已做 ' + attempts.length + ' / ' + questions.length + ' · 正确 ' + counted,
    });
    markSection(progress.position?.section || nav[0]?.sectionId);
    goToPendingTarget();
  } else if (type === 'outline' && Array.isArray(value)) {
    state.course.outline = value;
    paintOutline();
  } else if (type === 'position' && Number.isFinite(value?.y) && Number.isFinite(value?.offset)) {
    const jumped = value.anchor && value.section && value.section !== progress.position?.section;
    if (!value.anchor && progress.position?.section === value.section
        && Math.abs((progress.position?.y ?? Infinity) - value.y) < 2) {
      value.anchor = progress.position.anchor;
    }
    progress.position = value;
    if (jumped) paintOutline();
    else markSection(value.section, value.anchor);
    saveLocal();
  } else if (type === 'section') {
    markSection(value);
  } else if (type === 'mastery' && value && typeof value === 'object') {
    progress.mastery = { ...progress.mastery, ...value };
    saveLocal();
  } else if (typeof type === 'string' && type.startsWith('record-')) {
    handleReaderRecord(type, value);
  }
});

applyAppTheme();
paintHome();
refreshLibrary();
