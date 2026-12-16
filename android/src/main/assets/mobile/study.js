'use strict';

window.ZailaoStudy = (() => {
  const modes = { normal: '标准', quick: '快速', study: '背题' };
  const scopes = { all: '全部', unseen: '未做', wrong: '错题', done: '已做', starred: '收藏' };
  const defaults = { mode: 'normal', scope: 'all', type: '', topic: '', tag: '' };

  function id(question) {
    return 'q:' + (question.id || question.stem || question.stem_zh || question.stemEn || '');
  }

  function normalize(progress) {
    progress.answers ??= {};
    progress.starred ??= {};
    if (!progress.wrong) {
      progress.wrong = Object.fromEntries(Object.entries(progress.answers)
        .filter(([, answer]) => answer === 'wrong').map(([key]) => [key, true]));
    }
    return progress;
  }

  function answer(progress, question) {
    return progress.answers[id(question)] || '';
  }

  function session(questions, progress, settings = progress.session?.settings, start, locate) {
    const config = { ...defaults, ...settings };
    if (!Object.hasOwn(modes, config.mode)) config.mode = defaults.mode;
    if (!Object.hasOwn(scopes, config.scope)) config.scope = defaults.scope;
    const saved = start === undefined ? progress.session : null;
    const eligible = questions.filter(question => (!config.type || question.type === config.type)
      && (!config.topic || question.topic === config.topic)
      && (!config.tag || (question.tags || []).includes(config.tag)));
    const matches = eligible.filter(question => {
      const key = id(question);
      switch (config.scope) {
        case 'unseen': return !answer(progress, question);
        case 'wrong': return Boolean(progress.wrong[key]);
        case 'done': return Boolean(answer(progress, question));
        case 'starred': return Boolean(progress.starred[key]);
        default: return true;
      }
    });
    const focus = locate || saved?.current || (start === undefined ? progress.lastQuestion : '');
    const byId = new Map(eligible.map(question => [id(question), question]));
    let list = matches;
    if (saved?.ids?.length) {
      const seen = new Set(saved.ids);
      list = [...saved.ids.map(key => byId.get(key)).filter(Boolean),
        ...matches.filter(question => !seen.has(id(question)))];
    }
    const found = list.findIndex(question => id(question) === focus);
    const index = found >= 0 ? found : Math.max(0, Math.min(list.length - 1, start || 0));
    const restore = Boolean(saved && found >= 0 && saved.current === focus);
    return { config, list, index, selected: restore ? saved.selected || [] : [],
      revealed: restore ? Boolean(saved.revealed) : false, status: restore ? saved.status || '' : '' };
  }

  function persist(progress, quiz) {
    const current = quiz.list[quiz.index];
    progress.session = {
      settings: quiz.config, ids: quiz.list.map(id), current: current ? id(current) : '',
      selected: quiz.selected, revealed: quiz.revealed, status: quiz.status,
    };
    if (current) progress.lastQuestion = id(current);
  }

  function record(progress, question, status) {
    const key = id(question);
    progress.answers[key] = status;
    progress.answerTimes ??= {};
    progress.answerTimes[key] = new Date().toISOString();
    if (status === 'wrong') progress.wrong[key] = true;
  }

  return { modes, scopes, defaults, normalize, id, answer, session, persist, record };
})();
