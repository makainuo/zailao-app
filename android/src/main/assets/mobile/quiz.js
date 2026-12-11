'use strict';

function paintQuiz(main, retainScroll = false, reveal = false) {
  const previous = main.querySelector('.quiz-shell');
  const scroll = previous?.querySelector('.quiz-scroll').scrollTop || 0;
  previous?.remove();
  const course = state.course;
  const progress = course.progress;
  if (!course.quiz) {
    course.quiz = ZailaoStudy.session(course.questions, progress);
    saveQuiz();
  }
  const quiz = course.quiz;
  const question = quiz.list[quiz.index];
  const shell = element('section', 'quiz-shell');
  const top = element('header', 'quiz-top');
  const done = course.questions.filter(item => ZailaoStudy.answer(progress, item)).length;
  top.append(element('span', 'quiz-progress', '已做 ' + done + ' / ' + course.questions.length));
  const actions = element('div', 'quiz-top-actions');
  const info = [ZailaoStudy.modes[quiz.config.mode], ZailaoStudy.scopes[quiz.config.scope], quiz.config.type && labels[quiz.config.type],
    quiz.config.topic, quiz.config.tag].filter(Boolean).join(' · ');
  const filter = button('筛选', () => showQuizFilters(main));
  filter.title = info;
  actions.append(element('span', 'quiz-filter-summary', info), filter);
  top.append(actions);
  shell.append(top);
  const body = element('div', 'quiz-scroll');
  shell.append(body);
  main.append(shell);
  if (!question) {
    empty(body, '当前范围没有题目', '', button('调整筛选', () => showQuizFilters(main), 'button primary'));
    return;
  }

  const choices = question.type === 'truefalse' ? ['正确', '错误'] : (question.options || []);
  const expected = quizAnswerIndices(question, choices.length);
  const study = quiz.config.mode === 'study';
  const visibleAnswer = quiz.revealed || study;
  const article = element('article', 'question');
  const heading = element('div', 'question-head');
  const label = [labels[question.type] || '题目', question.topic].filter(Boolean).join(' · ');
  heading.append(element('p', 'q-type', label));
  const starred = Boolean(progress.starred[ZailaoStudy.id(question)]);
  const star = button(starred ? '已收藏' : '收藏', () => {
    if (starred) delete progress.starred[ZailaoStudy.id(question)];
    else progress.starred[ZailaoStudy.id(question)] = true;
    saveQuiz();
    paintQuiz(main, true);
  }, starred ? 'button chip active' : 'button chip');
  star.setAttribute('aria-pressed', String(starred));
  heading.append(star);
  article.append(heading);
  if (question.caseText) article.append(element('p', 'q-case preserve', question.caseText));
  const stem = question.stem || question.stem_zh || question.stemEn || '';
  article.append(element('h2', 'q-stem', stem));
  const english = question.stemEn || question.stem_en;
  if (english && stem !== english) article.append(element('p', 'q-english preserve', english));

  if (choices.length) {
    const quick = quiz.config.mode === 'quick' && question.type !== 'multi' && expected.length === 1;
    const options = element('div', 'options');
    choices.forEach((choice, index) => {
      const selected = quiz.selected.includes(index);
      const option = button('', () => {
        if (question.type !== 'multi') quiz.selected = [index];
        else if (selected) quiz.selected = quiz.selected.filter(value => value !== index);
        else quiz.selected.push(index);
        if (quick) revealQuizAnswer(main, question, expected);
        else {
          saveQuiz();
          paintQuiz(main, true);
        }
      }, 'option');
      option.setAttribute('aria-pressed', String(selected));
      if (selected) option.classList.add('selected');
      if (visibleAnswer) {
        option.disabled = true;
        if (expected.includes(index)) option.classList.add('right');
        else if (selected && expected.length) option.classList.add('wrong');
      }
      const text = quizOptionText(choice);
      const words = element('span', 'preserve', text);
      if (choice?.en && choice.en !== text) words.append(element('span', 'q-english', '\n' + choice.en));
      option.append(element('span', 'option-letter', String.fromCharCode(65 + index)), words);
      options.append(option);
    });
    article.append(options);
  }

  if (visibleAnswer) paintQuizExplanation(article, main, question, choices, expected);
  body.append(article);
  const dock = element('footer', 'quiz-dock');
  const back = button('上一题', () => moveQuiz(main, quiz.index - 1));
  const numbers = button((quiz.index + 1) + ' / ' + quiz.list.length, () => showQuestionNumbers(main), 'button number-button');
  numbers.setAttribute('aria-label', '题号面板，第 ' + (quiz.index + 1) + ' 题，共 ' + quiz.list.length + ' 题');
  back.disabled = quiz.index === 0;
  const forward = button('下一题', () => moveQuiz(main, quiz.index + 1), 'button primary');
  forward.disabled = quiz.index === quiz.list.length - 1;
  if (!visibleAnswer) {
    const submit = button(choices.length ? '提交答案' : '查看答案', () => revealQuizAnswer(main, question, expected), 'button primary submit');
    submit.disabled = choices.length > 0 && !quiz.selected.length;
    dock.append(submit);
    forward.classList.remove('primary');
  }
  dock.append(back, numbers, forward);
  shell.append(dock);
  if (retainScroll) body.scrollTop = scroll;
  if (reveal) article.querySelector('.q-feedback')?.scrollIntoView({ block: 'start' });
}

function quizAnswerIndices(question, length) {
  if (!length) return [];
  if (question.type === 'truefalse') {
    const value = String(question.answerText?.[0] ?? '').toLowerCase().trim();
    if (['true', '正确', '对', '√'].includes(value)) return [0];
    if (['false', '错误', '错', '×'].includes(value)) return [1];
  }
  const raw = Array.isArray(question.answer) ? question.answer : [question.answer];
  return [...new Set(raw.filter(index => Number.isInteger(index) && index >= 0 && index < length))];
}

function quizOptionText(option) {
  return typeof option === 'string' ? option : (option?.zh || option?.en || '');
}

function revealQuizAnswer(main, question, expected) {
  const { progress, quiz } = state.course;
  quiz.revealed = true;
  if (expected.length) {
    const right = quiz.selected.length === expected.length && expected.every(value => quiz.selected.includes(value));
    quiz.status = right ? 'right' : 'wrong';
    ZailaoStudy.record(progress, question, quiz.status);
  }
  saveQuiz();
  paintQuiz(main, true, true);
}

function paintQuizExplanation(article, main, question, choices, expected) {
  const { quiz, progress } = state.course;
  const feedback = element('div', 'q-feedback');
  feedback.setAttribute('aria-live', 'polite');
  if (quiz.status) {
    const right = quiz.status === 'right';
    feedback.append(element('strong', right ? 'correct' : 'incorrect',
      expected.length ? (right ? '回答正确' : '答错了') : (right ? '已掌握' : '需要复习')));
  }
  const answers = expected.length
    ? expected.map(index => String.fromCharCode(65 + index) + '  ' + quizOptionText(choices[index]))
    : (Array.isArray(question.answerText) ? question.answerText : [question.answerText]).filter(Boolean);
  if (answers.length) {
    feedback.append(element('h3', '', '参考答案'), element('p', 'preserve', answers.join('\n')));
  }
  if (question.explain) {
    feedback.append(element('h3', '', '解析'), element('p', 'preserve', question.explain));
  }
  if (!answers.length && !question.explain) feedback.append(element('p', 'muted', '这道题没有提供参考答案。'));
  article.append(feedback);
  if (!expected.length && quiz.config.mode !== 'study') {
    const actions = element('div', 'q-actions');
    for (const [status, label] of [['right', '已掌握'], ['wrong', '需要复习']]) {
      const mark = button(label, () => {
        quiz.status = status;
        ZailaoStudy.record(progress, question, status);
        saveQuiz();
        paintQuiz(main, true);
      }, quiz.status === status ? 'button primary' : 'button');
      mark.setAttribute('aria-pressed', String(quiz.status === status));
      actions.append(mark);
    }
    article.append(actions);
  }
}

function moveQuiz(main, index) {
  const quiz = state.course.quiz;
  if (!quiz.list[index]) return;
  Object.assign(quiz, { index, selected: [], revealed: false, status: '' });
  saveQuiz();
  paintQuiz(main);
}

function saveQuiz() {
  ZailaoStudy.persist(state.course.progress, state.course.quiz);
  saveLocal();
}

function quizDialog(title) {
  const dialog = element('dialog', 'panel-dialog');
  const panel = element('section', 'settings-panel');
  const header = element('header', 'dialog-head');
  header.append(element('h2', '', title), button('关闭', () => dialog.close()));
  panel.append(header);
  dialog.append(panel);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  return { dialog, panel };
}

function showQuizFilters(main) {
  const { quiz, questions, progress } = state.course;
  const { dialog, panel } = quizDialog('刷题设置');
  const form = element('form', 'quiz-form');
  const unique = array => [...new Set(array.filter(Boolean))];
  const pairs = array => array.map(value => [value, value]);
  const fields = [
    ['mode', '模式', Object.entries(ZailaoStudy.modes)],
    ['scope', '范围', Object.entries(ZailaoStudy.scopes)],
    ['type', '题型', [['', '全部题型'], ...unique(questions.map(q => q.type)).map(type => [type, labels[type] || type])]],
    ['topic', '主题', [['', '全部主题'], ...pairs(unique(questions.map(q => q.topic)))]],
    ['tag', '标签', [['', '全部标签'], ...pairs(unique(questions.flatMap(q => q.tags || [])))]],
  ];
  for (const [name, label, options] of fields) {
    const field = element('label', 'quiz-form-field');
    const select = element('select');
    select.name = name;
    for (const [value, title] of options) {
      const option = element('option', '', title);
      option.value = value;
      select.append(option);
    }
    select.value = quiz.config[name];
    if (select.selectedIndex < 0) select.selectedIndex = 0;
    field.append(element('span', '', label), select);
    form.append(field);
  }
  const apply = element('button', 'button primary', '应用筛选');
  apply.type = 'submit';
  form.append(apply);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const config = Object.fromEntries(new FormData(form).entries());
    const sameRange = ['scope','type','topic','tag'].every(key => config[key] === quiz.config[key]);
    const current = sameRange && quiz.list[quiz.index] ? ZailaoStudy.id(quiz.list[quiz.index]) : '';
    state.course.quiz = ZailaoStudy.session(questions, progress, config, 0, current);
    saveQuiz();
    dialog.close();
    paintQuiz(main);
  });
  panel.append(form);
  dialog.showModal();
}

function showQuestionNumbers(main) {
  const { quiz, progress } = state.course;
  const { dialog, panel } = quizDialog('题号面板');
  const grid = element('div', 'number-grid');
  quiz.list.forEach((question, index) => {
    const key = ZailaoStudy.id(question);
    const result = ZailaoStudy.answer(progress, question);
    const star = Boolean(progress.starred[key]);
    const jump = button(String(index + 1) + (star ? ' ★' : ''), () => {
      dialog.close();
      moveQuiz(main, index);
    }, 'button number-cell');
    if (result) jump.classList.add(result);
    const status = result === 'right' ? '已答对' : result === 'wrong' ? '曾答错' : '未做';
    jump.setAttribute('aria-label', '第 ' + (index + 1) + ' 题，' + status + (star ? '，已收藏' : ''));
    if (index === quiz.index) jump.setAttribute('aria-current', 'step');
    grid.append(jump);
  });
  panel.append(grid);
  dialog.showModal();
  grid.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
}
