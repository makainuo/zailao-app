/* 再捞我一下 · 刷题引擎
   语义对齐好友的 shauti-app（Kotlin 版）：
   顺序/随机 · 快速/正常/背题 · 全部/未做/做错/已做/收藏 · 题号面板 · 会话断点续刷
   错题 = 曾经错过就一直在（做对不移除） · 重做做错保留记录只重置进度 · 完成页 */
import { state, $, $$, esc, toast, openModal, closeModal, confirmDialog, debounce, fmtClock } from './core.js';
import { api } from './api.js';
import { App } from './app.js';

const TYPES = {
  linked: { label: '本条练习', match: () => true },
  choice: { label: '选择题', match: (q) => q.type === 'single' || q.type === 'multi' },
  single: { label: '单选题', match: (q) => q.type === 'single' },
  multi: { label: '多选题', match: (q) => q.type === 'multi' },
  truefalse: { label: '判断题', match: (q) => q.type === 'truefalse' },
  text: { label: '名解 / 简答', match: (q) => q.type === 'explain' || q.type === 'short' },
  explain: { label: '名词解释', match: (q) => q.type === 'explain' },
  short: { label: '简答题', match: (q) => q.type === 'short' },
  case: { label: '病例分析', match: (q) => q.type === 'case' },
  fill: { label: '填空题', match: (q) => q.type === 'fill' },
};
const QTYPE_LABEL = { single: '单选', multi: '多选', truefalse: '判断', fill: '填空', explain: '名词解释', short: '简答', case: '病例分析' };
const MODE_LABEL = { seq: '顺序', random: '随机' };
const PLAY_LABEL = { quick: '快速', normal: '正常', study: '背题' };
const FILTER_LABEL = { all: '全部', undone: '未做', wrong: '做错', done: '已做', fav: '收藏', hot: '重点', backup: '备选' };

let S = null;          // 当前会话
let archiveId = '';
let manifest = null;
let questions = [];
let progress = null;
let destroyed = false;
let startTs = 0;
let tickTimer = null;

const saveSoon = debounce(() => saveSession(), 500);

/** 计时 = 本次进入刷题后的累计（S.spentMs） + 本次停留 */
function elapsedSec() {
  const spent = Number(S && S.spentMs) || 0;
  return (spent + (startTs ? Date.now() - startTs : 0)) / 1000;
}
function accumulateTime() {
  if (!S || !startTs) return;
  const d = Date.now() - startTs;
  // 超过 6 小时的间隔视为「上次没关」，不计入
  if (d > 0 && d < 6 * 3600 * 1000) S.spentMs = (Number(S.spentMs) || 0) + d;
  startTs = Date.now();
}

/* ---------------------------------------------------------------- 数据 */
function poolFor(type) {
  return questions.filter(TYPES[type].match);
}

function availableTypes() {
  const groups = manifest.reviewSchema === 'zailao-review@1'
    ? ['single', 'multi', 'explain', 'short', 'case', 'fill', 'truefalse']
    : ['choice', 'truefalse', 'fill', 'text', 'case'];
  return groups.filter((type) => poolFor(type).length);
}

function applyFilter(list, filter) {
  const recs = (progress.quiz && progress.quiz.records) || {};
  const wrong = (progress.quiz && progress.quiz.wrong) || {};
  const fav = (progress.quiz && progress.quiz.fav) || {};
  switch (filter) {
    case 'undone': return list.filter((q) => typeof recs[q.id]?.ok!=='boolean');
    case 'wrong': return list.filter((q) => wrong[q.id]);
    case 'done': return list.filter((q) => typeof recs[q.id]?.ok==='boolean');
    case 'fav': return list.filter((q) => fav[q.id]);
    case 'hot': return list.filter((q) => q.hot === 'main');
    case 'backup': return list.filter((q) => q.hot === 'backup');
    default: return list;
  }
}

function buildOrder() {
  let list = poolFor(S.type);
  if (S.topic) list = list.filter((q) => q.topic === S.topic);
  if (S.tag) list = list.filter((q) => (q.tags || []).includes(S.tag));
  list = applyFilter(list, S.filter);
  const ids = list.map((q) => q.id);
  if (S.mode === 'random') {
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
  }
  return ids;
}

function qById(id) {
  return questions.find((q) => q.id === id);
}

function records() {
  progress.quiz = progress.quiz || { records: {}, wrong: {}, fav: {} };
  progress.quiz.records = progress.quiz.records || {};
  progress.quiz.wrong = progress.quiz.wrong || {};
  progress.quiz.fav = progress.quiz.fav || {};
  return progress.quiz;
}

function isJudged(q) {
  return !!(S && S.judged && S.judged[q.id]);
}

function isStudy() {
  return !!(S && S.play === 'study');
}

/** 当前题是否必须先点「提交答案」才判定 */
function needsSubmit(q) {
  if (!S || !q || isStudy() || isJudged(q)) return false;
  if (q.type === 'multi') return true;
  return S.play === 'normal' && (q.type === 'single' || q.type === 'truefalse');
}

function canSubmit(q) {
  if (!S || !q) return false;
  const a = S.answers ? S.answers[q.id] : undefined;
  if (q.type === 'multi') return Array.isArray(a) && a.length > 0;
  if (q.type === 'truefalse') return typeof a === 'boolean';
  if (q.type === 'single') return typeof a === 'number';
  return false;
}

async function saveSession() {
  if (!S || destroyed) return;
  accumulateTime();
  progress.sessions = progress.sessions || {};
  if (S.type !== 'linked') progress.sessions[S.type] = S;
  try {
    await api.putProgress(archiveId, { sessions: progress.sessions, quiz: progress.quiz });
  } catch (_) {}
}

async function persistSessions() {
  try {
    await api.putProgress(archiveId, { sessions: progress.sessions || {}, quiz: progress.quiz });
  } catch (_) {}
}

/* ---------------------------------------------------------------- 渲染 */
export async function render(params, query) {
  const hash=location.hash;
  archiveId = params.id || state.archiveId;
  const a = await App.loadArchive(archiveId);
  manifest = a.manifest;
  questions = a.questions || [];
  const p = await api.getProgress(archiveId);
  if(location.hash!==hash)return;
  progress = p.progress;
  state.progress = progress;
  destroyed = false;

  App.setCrumbs(`<a href="#/">存档库</a><span class="sep">/</span><a href="#/course/${esc(archiveId)}">${esc(manifest.title)}</a><span class="sep">/</span><b>刷题</b>`);
  document.title = `刷题 · ${manifest.title} · 再捞我一下`;
  App.renderSide(manifest, '');
  $('#side').hidden = true;

  const types = availableTypes();
  if (!types.length) {
    $('#main').innerHTML = `<div class="wrap"><div class="empty"><div class="big">这个存档没有题库</div></div></div>`;
    return;
  }
  // Keep a linked exercise separate from the user's regular sessions.
  const entry = query?.get('entry');
  let linked = [];
  if (entry) {
    try {
      const response = await fetch('/archive/' + encodeURIComponent(archiveId) + '/content.json',{cache:'no-store'});
      const book = await response.json();
      const ids = book.blocks?.[entry]?.questions;
      if (book.schema === 'fuyan/content@1' && Array.isArray(ids)) {
        const byId = new Map(questions.map(q => [q.id,q]));
        linked = [...new Set(ids)].map(id => byId.get(id)).filter(Boolean);
      }
    } catch (_) {}
    if (!linked.length) toast('本条没有可用练习，已打开完整题库');
  }
  if(location.hash!==hash)return;
  // 优先沿用上次的题型
  const savedTypes = Object.keys(progress.sessions || {});
  const requested = query?.get('type');
  const type = (types.includes(requested) && requested) || savedTypes.find((t) => types.includes(t)) || types[0];
  S = (progress.sessions && progress.sessions[type]) || null;
  if (S) {
    S.type = type;
    S.spentMs = Number(S.spentMs) || 0;
    if (S.spentMs > 6 * 3600 * 1000) S.spentMs = 0; // 旧数据没有 spentMs，别把几天前的时间算进来
    S.answers = S.answers || {};
    S.eliminated = (S.eliminated && typeof S.eliminated === 'object') ? S.eliminated : {};
    // 旧版没有 judged：只有 records 才代表真正判过；正常模式/多选的草稿不算
    if (!S.judged || typeof S.judged !== 'object') {
      S.judged = {};
      const rr = (progress.quiz && progress.quiz.records) || {};
      for (const id of S.order || []) {
        if (S.answers[id] === undefined) continue;
        const q = qById(id);
        if ((q && q.type === 'multi') || S.play === 'normal') {
          if (rr[id]) S.judged[id] = true;
        } else {
          S.judged[id] = true;
        }
      }
    }
    startTs = S.done ? 0 : Date.now();
  }

  const main = $('#main');
  main.className = 'main';
  main.innerHTML = shellHtml(types);
  bindShell();
  const set=query?.get('set');
  const sprint=['wrong','fav','hot','undone'].includes(set)?applyFilter(questions,set):[];
  if(set&&!sprint.length)toast('这个范围暂时没有题目，已打开普通题库');
  if(sprint.length){
    questions=sprint;
    $('#q-types').innerHTML=`<button class="chip on" id="practice-return">← 专项练习</button><span>${FILTER_LABEL[set]} · ${sprint.length} 题</span>`;
    $('#practice-return').onclick=()=>App.go('#/practice/'+archiveId);
    for(const b of ['#q-reset','#q-wrong','#q-clear'])$(b).hidden=true;
    begin('linked',{filter:set,mode:'seq',play:'quick'},sprint.map(q=>q.id));
  }else if (linked.length) {
    questions = linked;
    $('#q-types').innerHTML = '<button class="chip on" id="linked-return">← 返回原文</button><span>本条练习 · ' + linked.length + ' 题</span>';
    $('#linked-return').onclick = () => App.go('#/read/' + archiveId);
    for (const button of ['#q-reset','#q-wrong','#q-clear']) $(button).hidden = true;
    begin('linked',{filter:'all',mode:'seq',play:'quick'}, linked.map(q => q.id));
  } else if (S && S.order && S.order.length) {
    if (S.done) renderDone();
    else renderQuestion();
  } else {
    renderStart(types, type);
  }
  window.addEventListener('keydown', onKey);
  tickTimer = setInterval(() => {
    const t = $('#quiz-clock');
    if (t && S && !S.done) t.textContent = '用时 ' + fmtClock(elapsedSec());
  }, 1000);
}

function shellHtml(types) {
  const t = S ? S.type : types[0];
  const counts = Object.fromEntries(types.map((x) => [x, poolFor(x).length]));
  return `<div class="quiz">
    <div class="quiz-top">
      <span class="title">刷题</span>
      <div class="chips" id="q-types">${types.map((x) => `<button class="chip ${S && S.type === x ? 'on' : ''}" data-type="${x}">${TYPES[x].label} <span class="muted">${counts[x]}</span></button>`).join('')}</div>
      <span class="spacer"></span>
      <div class="progress"><i id="q-bar"></i></div>
      <button class="btn sm" id="q-panel">题号</button>
      <button class="btn sm" id="q-reset" title="只重设本轮，不删除答题记录与错题标记">重设</button>
      <button class="btn sm" id="q-wrong" title="把错题重新排一遍，错题标记保留">重做做错</button>
      <button class="btn sm danger" id="q-clear" title="清空这个题型的答题记录和错题标记">清除</button>
    </div>
    <div class="quiz-body" id="quiz-body"></div>
    <div class="qnav" id="quiz-nav" hidden>
      <button class="btn" id="q-prev">← 上一题</button>
      <span class="muted small" id="q-clock">用时 00:00</span>
      <button class="btn primary" id="q-next">下一题 →</button>
      <span class="qnav-hints">A–E 选答 · 右键排除 · ← → 切题</span>
    </div>
  </div>`;
}

function bindShell() {
  $$('#q-types .chip').forEach((b) => {
    b.onclick = () => {
      const type = b.dataset.type;
      $$('#q-types .chip').forEach((x) => x.classList.toggle('on', x === b));
      S = (progress.sessions && progress.sessions[type]) || null;
      if (S) {
        S.type = type;
        S.spentMs = Number(S.spentMs) || 0;
        startTs = S.done ? 0 : Date.now();
      }
      const types = availableTypes();
      if (S && S.order && S.order.length) {
        if (S.done) renderDone();
        else renderQuestion();
      } else {
        renderStart(types, type);
      }
    };
  });
  $('#q-panel').onclick = () => {
    if (!S || !S.order.length) return toast('还没开始刷题', 'bad');
    openPanel();
  };
  $('#q-reset').onclick = async () => {
    if (!S) {
      const types = availableTypes();
      return renderStart(types, currentStartType());
    }
    const type = S.type;
    const wrongList = S.filter === 'wrong';
    const answer = await askReset(type, wrongList);
    if (!answer.ok) return;
    delete progress.sessions[type];
    if (answer.clearWrong) {
      const r = records();
      for (const q of poolFor(type)) delete r.wrong[q.id];
    }
    S = null;
    await persistSessions();
    const types = availableTypes();
    renderStart(types, types.includes(type) ? type : types[0]);
    if (answer.clearWrong) toast('已重设并清空本题型错题标记', 'ok');
  };
  $('#q-wrong').onclick = async () => {
    const type = S ? S.type : currentStartType();
    const wrongCount = applyFilter(poolFor(type), 'wrong').length;
    if (!wrongCount) return toast('没有做错的题', 'ok');
    const ok = await confirmDialog('重做做错？', `会把 ${wrongCount} 道错题重新排一遍。原来的答题记录保留，错题标记不会消失。`, { okText: '重做' });
    if (!ok) return;
    if (!S) {
      const playChip = document.querySelector('#s-play .chip.on');
      const play = playChip ? playChip.dataset.k : 'quick';
      begin(type, { filter: 'wrong', mode: 'seq', play, topic: '', tag: '' });
      return;
    }
    S.filter = 'wrong';
    S.mode = 'seq';
    S.topic = '';
    S.tag = '';
    S.idx = 0;
    S.answers = {};
    S.judged = {};
    S.eliminated = {};
    S.startedAt = Date.now();
    S.spentMs = 0;
    S.done = false;
    S.order = buildOrder();
    startTs = Date.now();
    saveSession();
    renderQuestion();
  };
  $('#q-clear').onclick = async () => {
    const type = S ? S.type : currentStartType();
    const ok = await confirmDialog('清除这个题型的记录？', '会清空本存档该题型的答题进度与错题标记（批注不受影响）。', { okText: '清除', danger: true });
    if (!ok) return;
    const ids = new Set(poolFor(type).map((q) => q.id));
    const r = records();
    for (const id of ids) {
      delete r.records[id];
      delete r.wrong[id];
    }
    delete progress.sessions[type];
    if (S && S.type === type) S = null;
    startTs = 0;
    // 这里 S 可能已经是 null，不能再走 saveSession（它有 !S return）
    await persistSessions();
    const types = availableTypes();
    renderStart(types, types.includes(type) ? type : types[0]);
    toast('已清除', 'ok');
  };
  $('#q-prev').onclick = () => go(-1);
  $('#q-next').onclick = () => go(1);
}

/* ---------------------------------------------------------------- 开始页 */
function renderStart(types, type) {
  $$('#q-types .chip').forEach((chip) => chip.classList.toggle('on', chip.dataset.type === type));
  const list = poolFor(type);
  const undone = applyFilter(list, 'undone').length;
  const wrong = applyFilter(list, 'wrong').length;
  const hotN = list.filter((q) => q.hot === 'main').length;
  const topics = [...new Set(list.map((q) => q.topic).filter(Boolean))];
  const tags = [...new Set(list.flatMap((q) => q.tags || []))];
  const body = $('#quiz-body');
  $('#quiz-nav').hidden = true;
  body.innerHTML = `<div class="qcard" style="max-width:760px">
    <div class="qmeta"><span class="tag">${TYPES[type].label}</span><span>${list.length} 题</span><span>未做 ${undone}</span><span>做错 ${wrong}</span>${hotN ? `<span class="hot-n">重点 ${hotN}</span>` : ''}</div>
    <h2 style="font-family:var(--serif);margin:6px 0 16px">开始一轮刷题</h2>
    <div style="display:grid;gap:14px">
      <div><div class="muted small" style="margin-bottom:6px">范围</div><div class="chips" id="s-filter">
        ${Object.entries(FILTER_LABEL).map(([k, v]) => `<button class="chip ${k === 'all' ? 'on' : ''}" data-k="${k}">${v}</button>`).join('')}
      </div></div>
      <div><div class="muted small" style="margin-bottom:6px">顺序</div><div class="chips" id="s-mode">
        <button class="chip on" data-k="seq">顺序</button><button class="chip" data-k="random">随机</button>
      </div></div>
      <div><div class="muted small" style="margin-bottom:6px">作答</div><div class="chips" id="s-play">
        <button class="chip on" data-k="quick">快速（点即判）</button><button class="chip" data-k="normal">正常（先选再提交）</button><button class="chip" data-k="study">背题（直接看答案）</button>
      </div><div class="muted small" style="margin-top:7px;line-height:1.65">快速：单选/判断点选项即判；正常：先选再点「提交答案」；多选题两种模式都需要提交。</div></div>
      ${topics.length > 1 ? `<div><div class="muted small" style="margin-bottom:6px">专题</div>
        <select id="s-topic"><option value="">全部专题</option>${topics.map((t) => `<option>${esc(t)}</option>`).join('')}</select></div>` : ''}
      ${tags.length ? `<div><div class="muted small" style="margin-bottom:6px">标签</div>
        <select id="s-tag"><option value="">全部标签</option>${tags.map((t) => `<option>${esc(t)}</option>`).join('')}</select></div>` : ''}
    </div>
    <div class="foot" style="display:flex;gap:8px;justify-content:flex-end;margin-top:22px">
      <button class="btn" id="s-mock">模拟卷 30 题</button>
      <button class="btn primary" id="s-go">开始刷题 →</button>
    </div>
  </div>`;
  const pick = (sel, key) => {
    $$(sel + ' .chip').forEach((b) => {
      b.onclick = () => { $$(sel + ' .chip').forEach((x) => x.classList.toggle('on', x === b)); startOpts[key] = b.dataset.k; };
    });
  };
  const startOpts = { filter: 'all', mode: 'seq', play: 'quick', topic: '', tag: '' };
  pick('#s-filter', 'filter');
  pick('#s-mode', 'mode');
  pick('#s-play', 'play');
  const topicSel = $('#s-topic');
  const tagSel = $('#s-tag');
  if (topicSel) topicSel.onchange = () => (startOpts.topic = topicSel.value);
  if (tagSel) tagSel.onchange = () => (startOpts.tag = tagSel.value);
  $('#s-go').onclick = () => begin(type, startOpts);
  $('#s-mock').onclick = () => {
    const shuffled = [...list].sort(() => Math.random() - 0.5).slice(0, 30);
    begin(type, startOpts, shuffled.map((q) => q.id));
  };
}

function askReset(type, defaultClearWrong) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(v);
    };
    openModal(
      `<h3>重设这一轮？</h3>
       <p class="sub">会清掉本轮进度并回到开始页，重新选范围和模式；答题记录保留。</p>
       <label style="display:flex;gap:9px;align-items:flex-start;margin:14px 0;font-size:13px;line-height:1.55">
         <input type="checkbox" id="reset-wrong" style="margin-top:3px" ${defaultClearWrong ? 'checked' : ''}>
         <span>同时清空「${esc(TYPES[type] ? TYPES[type].label : '本题型')}」的错题标记
           <br><span class="muted small">清空后「做错」列表会变空，答题记录仍保留</span></span>
       </label>
       <div class="foot"><button class="btn" data-x="cancel">取消</button>
         <button class="btn primary" data-x="go">重设</button></div>`,
      {
        onMount(box) {
          box.querySelector('[data-x=cancel]').onclick = () => finish({ ok: false });
          box.querySelector('[data-x=go]').onclick = () =>
            finish({ ok: true, clearWrong: !!box.querySelector('#reset-wrong').checked });
        },
        onClose() { if (!settled) { settled = true; resolve({ ok: false }); } },
      }
    );
  });
}

function currentStartType() {
  const on = document.querySelector('#q-types .chip.on');
  return (on && on.dataset.type) || (S && S.type) || availableTypes()[0];
}

function begin(type, opts, forcedOrder) {
  S = {
    type,
    filter: opts.filter,
    mode: opts.mode,
    play: opts.play,
    topic: opts.topic || '',
    tag: opts.tag || '',
    order: forcedOrder || null,
    idx: 0,
    answers: {},
    judged: {},
    eliminated: {},
    startedAt: Date.now(),
    spentMs: 0,
    done: false,
  };
  if (!S.order) S.order = buildOrder();
  if (!S.order.length) {
    toast('这个范围里没有题目，换个筛选试试', 'bad');
    S = null;
    return;
  }
  startTs = Date.now();
  progress.sessions = progress.sessions || {};
  if (type !== 'linked') progress.sessions[type] = S;
  saveSession();
  renderQuestion();
}

/* ---------------------------------------------------------------- 题目 */
function currentQ() {
  const id = S.order[S.idx];
  return qById(id);
}

function renderQuestion() {
  if (!S) return;
  const q = currentQ();
  if (!q) return renderDone();
  $('#quiz-nav').hidden = false;
  const body = $('#quiz-body');
  const ans = S.answers[q.id];
  const answered = isJudged(q);
  const rec = records().records[q.id];
  const r = records();
  const fav = !!r.fav[q.id];
  const study = isStudy();
  const showAnswer = study || answered;

  const bar = $('#q-bar');
  if (bar) bar.style.width = ((S.idx + (answered ? 1 : 0)) / S.order.length * 100).toFixed(1) + '%';
  const clock = $('#q-clock');
  if (clock) clock.textContent = '用时 ' + fmtClock(elapsedSec());

  let optsHtml = '';
  if (q.type === 'single' || q.type === 'multi') {
    const multi = q.type === 'multi';
    const picked = multi ? (Array.isArray(ans) ? ans : []) : (typeof ans === 'number' ? [ans] : []);
    const elim = Array.isArray(S.eliminated?.[q.id]) ? S.eliminated[q.id] : [];
    optsHtml = `<div class="opts" data-multi="${multi ? 1 : 0}">${(q.options || []).map((o, i) => {
      const letter = String.fromCharCode(65 + i);
      const isAns = (q.answer || []).includes(i);
      const isSel = picked.includes(i);
      const isElim = (!showAnswer || !isAns) && elim.includes(i);
      let cls = 'opt';
      if (showAnswer) {
        if (isAns) cls += !answered ? ' ok' : isSel ? ' ok hit' : ' ok missed';
        else if (isSel) cls += ' bad';
        else cls += ' dim';
      } else if (isSel) cls += ' sel';
      if (isElim) cls += ' elim';
      return `<button class="${cls}" data-opt="${i}" ${showAnswer ? 'disabled' : ''}>
        <span class="k">${letter}</span><span class="zh">${esc(o.zh)}${o.en ? `<span class="en">${esc(o.en)}</span>` : ''}</span>${!showAnswer ? `<span class="opt-elim" role="button" tabindex="-1" data-elim="${i}" title="${isElim ? '取消排除' : '排除此项（也可右键选项）'}">${isElim ? '↺' : '×'}</span>` : ''}</button>`;
    }).join('')}</div>`;
  } else if (q.type === 'truefalse') {
    optsHtml = `<div class="opts">${['正确', '错误'].map((label, i) => {
      const val = i === 0;
      const isAns = (q.answerText || [])[0] === (val ? 'true' : 'false');
      const isSel = typeof ans === 'boolean' && ans === val;
      let cls = 'opt';
      if (showAnswer) {
        if (isAns) cls += !answered ? ' ok' : isSel ? ' ok hit' : ' ok missed';
        else if (isSel) cls += ' bad';
        else cls += ' dim';
      } else if (isSel) cls += ' sel';
      return `<button class="${cls}" data-tf="${val}" ${showAnswer ? 'disabled' : ''}><span class="k">${i === 0 ? '√' : '×'}</span><span class="zh">${label}</span></button>`;
    }).join('')}</div>`;
  } else {
    // 文本题 / 填空题
    const answerText = (q.answerText && q.answerText.length ? q.answerText.join('；') : '') || q.explain || '';
    const seenOnly = ans === 'seen';
    optsHtml = `<div style="margin-top:18px">
      ${showAnswer || seenOnly ? `<div class="explain"><div class="h">参考答案</div>${esc(answerText || '（无参考答案）')}</div>` : `<button class="btn primary" id="reveal">查看答案</button>`}
      ${seenOnly ? `<div style="margin-top:14px;display:flex;gap:10px"><button class="btn primary" id="self-ok">我会了</button><button class="btn" id="self-bad">不会</button></div>` : ''}
      ${ans === 'ok' ? '<div class="verdict ok"><b>已自评：会</b></div>' : ''}
      ${ans === 'bad' ? '<div class="verdict bad"><b>已自评：不会</b></div>' : ''}
      ${ans === 'ok' || ans === 'bad' ? `<div class="explain"><div class="h">解析</div>${esc(q.explain || answerText || '')}</div>` : ''}
    </div>`;
  }

  let verdict = '';
  const graded = answered && rec && (q.type === 'single' || q.type === 'multi' || q.type === 'truefalse');
  if (graded) {
    const ico = (id) => `<svg class="ico" viewBox="0 0 16 16"><use href="#${id}"/></svg>`;
    verdict = `<div class="verdict ${rec.ok ? 'ok' : 'bad'}"><b>${rec.ok ? ico('i-check') + '正确' : ico('i-close') + '错误'}</b><span>${rec.ok ? '' : '正确答案：' + correctLetters(q)}</span></div>`;
  }

  const previous=body.querySelector('.qcard');
  const stable=previous?.dataset.question===String(q.id);
  const y=stable?body.scrollTop:0;
  const template=document.createElement('template');
  template.innerHTML = `<div class="qcard" data-question="${esc(String(q.id))}">
    <div class="qmeta">
      <span class="tag">${QTYPE_LABEL[q.type] || q.type}</span>
      ${q.hot === 'main' ? '<span class="tag hot">重点</span>' : q.hot === 'backup' ? '<span class="tag warm">备选</span>' : ''}
      ${q.topic ? `<span class="tag plain">${esc(q.topic)}</span>` : ''}
      ${(q.tags || []).filter((t) => t !== '重点' && t !== '备选').slice(0, 3).map((t) => `<span class="tag plain">${esc(t)}</span>`).join('')}
      <span class="spacer"></span>
      <span class="mono">${S.idx + 1} / ${S.order.length}</span>
      <button class="btn sm" id="q-fav" title="收藏">${fav ? '<svg class="ico" viewBox="0 0 16 16"><use href="#i-star-fill"/></svg>' : '<svg class="ico" viewBox="0 0 16 16"><use href="#i-star"/></svg>'}</button>
    </div>
    ${q.stemEn ? `<div class="qstem-en">${esc(q.stemEn)}</div>` : ''}
    ${q.caseText ? `<div class="explain qcase"><div class="h">病例资料</div>${esc(q.caseText)}</div>` : ''}
    <div class="qstem">${esc(q.stem)}</div>
    ${optsHtml}
    ${needsSubmit(q) ? `<div style="margin-top:16px"><button class="btn primary" id="submit-answer" ${canSubmit(q) ? '' : 'disabled'}>提交答案</button></div>` : ''}
    ${verdict}
    ${showAnswer && (q.explain || (q.answerText && q.answerText.length)) && (q.type === 'single' || q.type === 'multi' || q.type === 'truefalse')
      ? `<div class="explain"><div class="h">解析</div>${esc(q.explain || '')}</div>` : ''}
    ${showAnswer && q.examNote ? `<div class="explain exam"><div class="h">押题要点</div>${esc(q.examNote)}</div>` : ''}
    ${answered && (q.type === 'fill' || q.type === 'explain' || q.type === 'short') ? '' : ''}
  </div>`;

  const fresh=template.content.firstElementChild;
  if(stable && previous.querySelector('.opts') && fresh.querySelector('.opts')){
    const opts=previous.querySelector('.opts');
    const newOpts=fresh.querySelector('.opts');
    const buttons=opts.querySelectorAll('.opt');
    newOpts.querySelectorAll('.opt').forEach((next,i)=>{
      const old=buttons[i];
      old.className=next.className;old.disabled=next.disabled;
      old.removeAttribute('aria-label');
      old.querySelector('[data-elim]')?.remove();
      if(next.querySelector('[data-elim]'))old.append(next.querySelector('[data-elim]'));
    });
    while(opts.nextSibling)opts.nextSibling.remove();
    while(newOpts.nextSibling)previous.append(newOpts.nextSibling);
    previous.querySelector('#q-fav').replaceWith(fresh.querySelector('#q-fav'));
  }else body.replaceChildren(fresh);
  const nextBtn = $('#q-next');
  if (nextBtn) nextBtn.textContent = S.idx >= S.order.length - 1 ? '完成 →' : '下一题 →';
  bindQuestion(q, ans, showAnswer);
  body.scrollTop=y;
  if(stable){
    const card=body.querySelector('.qcard');
    card.style.animation='none';
    for(const option of card.querySelectorAll('.hit,.missed,.bad')){
      option.setAttribute('aria-label', (option.classList.contains('missed')?'漏选':option.classList.contains('bad')?'错选':'选对')+' '+option.textContent);
    }
  }
}

function isMultiCorrect(q, sel) {
  const a = [...(q.answer || [])].sort().join(',');
  const b = [...sel].sort().join(',');
  return a === b;
}

function correctLetters(q) {
  if (q.type === 'truefalse') return (q.answerText || [])[0] === 'true' ? '正确' : '错误';
  return (q.answer || []).map((i) => String.fromCharCode(65 + i)).join('');
}

function bindQuestion(q, ans, showAnswer) {
  const body = $('#quiz-body');
  const favBtn = body.querySelector('#q-fav');
  if (favBtn) {
    favBtn.onclick = () => {
      const r = records();
      if (r.fav[q.id]) delete r.fav[q.id];
      else r.fav[q.id] = true;
      saveSession();
      renderQuestion();
    };
  }
  body.querySelectorAll('[data-opt]').forEach((btn) => {
    btn.onclick = () => onPick(q, Number(btn.dataset.opt));
    btn.oncontextmenu = (e) => {
      if (showAnswer) return;
      e.preventDefault();
      toggleElim(q, Number(btn.dataset.opt));
    };
  });
  body.querySelectorAll('[data-elim]').forEach((el) => {
    el.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleElim(q, Number(el.dataset.elim));
    };
  });
  body.querySelectorAll('[data-tf]').forEach((btn) => {
    btn.onclick = () => onPickTF(q, btn.dataset.tf === 'true');
  });
  const sub = body.querySelector('#submit-answer');
  if (sub) sub.onclick = () => {
    if (canSubmit(q)) submit(q, S.answers[q.id]);
  };
  const reveal = body.querySelector('#reveal');
  if (reveal) {
    reveal.onclick = () => {
      S.answers[q.id] = 'seen';
      renderQuestion();
    };
  }
  const selfOk = body.querySelector('#self-ok');
  if (selfOk) selfOk.onclick = () => selfGrade(q, true);
  const selfBad = body.querySelector('#self-bad');
  if (selfBad) selfBad.onclick = () => selfGrade(q, false);
}

function toggleElim(q, i) {
  if (!S || isStudy() || isJudged(q)) return;
  S.eliminated = S.eliminated || {};
  const cur = Array.isArray(S.eliminated[q.id]) ? [...S.eliminated[q.id]] : [];
  const at = cur.indexOf(i);
  if (at >= 0) cur.splice(at, 1);
  else cur.push(i);
  S.eliminated[q.id] = cur;
  saveSoon();
  renderQuestion();
}

function onPick(q, i) {
  if (!S || isStudy() || isJudged(q)) return;
  if (S.eliminated && Array.isArray(S.eliminated[q.id])) {
    S.eliminated[q.id] = S.eliminated[q.id].filter((x) => x !== i);
  }
  if (q.type === 'multi') {
    const cur = Array.isArray(S.answers[q.id]) ? [...S.answers[q.id]] : [];
    const at = cur.indexOf(i);
    if (at >= 0) cur.splice(at, 1);
    else cur.push(i);
    S.answers[q.id] = cur;
    saveSoon();
    renderQuestion();
    return;
  }
  // 单选：快速模式点即判；正常模式只记录选择，等「提交答案」
  if (S.play === 'quick') return submit(q, i);
  S.answers[q.id] = i;
  saveSoon();
  renderQuestion();
}

function onPickTF(q, val) {
  if (!S || isStudy() || isJudged(q)) return;
  if (S.play === 'quick') return submit(q, val);
  S.answers[q.id] = val;
  saveSoon();
  renderQuestion();
}

function submit(q, ans) {
  if (!S || isStudy() || isJudged(q)) return;
  if (q.type === 'multi') {
    if (!Array.isArray(ans) || !ans.length) return;
  } else if (q.type === 'truefalse') {
    if (typeof ans !== 'boolean') return;
  } else if (q.type === 'single') {
    if (typeof ans !== 'number') return;
  }
  const recs = records();
  const ok = q.type === 'multi' ? isMultiCorrect(q, ans) : (q.type === 'truefalse' ? ((q.answerText || [])[0] === (ans ? 'true' : 'false')) : q.answer.includes(ans));
  recs.records[q.id] = { ok, ans, at: new Date().toISOString() };
  if (!ok) recs.wrong[q.id] = true;
  S.answers[q.id] = ans;
  S.judged = S.judged || {};
  S.judged[q.id] = true;
  saveSession();
  renderQuestion();
}

function selfGrade(q, ok) {
  const recs = records();
  recs.records[q.id] = { ok, ans: ok ? 'ok' : 'bad', at: new Date().toISOString() };
  if (!ok) recs.wrong[q.id] = true;
  S.answers[q.id] = ok ? 'ok' : 'bad';
  S.judged = S.judged || {};
  S.judged[q.id] = true;
  saveSession();
  renderQuestion();
}

/* ---------------------------------------------------------------- 导航 */
function go(delta) {
  if (!S) return;
  const next = S.idx + delta;
  if (next < 0) return;
  if (next >= S.order.length) return finish();
  S.idx = next;
  saveSoon();
  renderQuestion();
}

function finish() {
  S.done = true;
  S.finishedAt = Date.now();
  accumulateTime();
  startTs = 0;
  saveSession();
  renderDone();
}

function renderDone() {
  if (!S) return;
  $('#quiz-nav').hidden = true;
  const recs = records();
  let ok = 0;
  let bad = 0;
  let seen = 0;
  for (const id of S.order) {
    if (!S.judged || !S.judged[id]) continue;
    const rec = recs.records[id];
    if (!rec) continue;
    seen++;
    if (rec.ok) ok++;
    else bad++;
  }
  const total = S.order.length;
  const pct = seen ? Math.round((ok / Math.max(1, seen)) * 100) : 0;
  const used = (Number(S.spentMs) || 0) / 1000;
  $('#quiz-body').innerHTML = `<div class="qdone">
    <div class="pct ${pct >= 60 ? 'ok' : 'bad'}">${pct}%</div>
    <p class="muted">${S.type==='linked'&&S.filter!=='all'?'专项练习':TYPES[S.type].label} · 正确率</p>
    <div class="stats">
      <span><b style="color:var(--ok)">${ok}</b>正确</span>
      <span><b style="color:var(--bad)">${bad}</b>错误</span>
      <span><b>${total}</b>总题数</span>
      <span><b>${fmtClock(used)}</b>用时</span>
    </div>
    <div style="display:flex;gap:10px;justify-content:center">
      <button class="btn" id="d-back">返回存档</button>
      <button class="btn" id="d-wrong">重做错题</button>
      <button class="btn primary" id="d-again">再来一轮</button>
    </div>
  </div>`;
  $('#d-back').onclick = () => App.go(S.type==='linked'&&S.filter!=='all'?'#/practice/'+archiveId:`#/read/${archiveId}`);
  $('#d-again').onclick = () => {
    S.idx = 0;
    S.answers = {};
    S.judged = {};
    S.eliminated = {};
    S.done = false;
    S.startedAt = Date.now();
    S.spentMs = 0;
    startTs = Date.now();
    S.order = buildOrder();
    saveSession();
    renderQuestion();
  };
  $('#d-wrong').onclick = () => {
    const ids = S.order.filter((id) => records().wrong[id]);
    if (!ids.length) return toast('这一轮没有错题', 'ok');
    S.filter = 'wrong';
    S.idx = 0;
    S.answers = {};
    S.judged = {};
    S.eliminated = {};
    S.done = false;
    S.startedAt = Date.now();
    startTs = Date.now();
    S.order = ids;
    saveSession();
    renderQuestion();
  };
}

/* ---------------------------------------------------------------- 题号面板 */
function openPanel() {
  const recs = records();
  const html = `<h3>题号</h3><p class="sub">绿=对，红=错，蓝框=当前；★ 是收藏</p>
    <div class="panel-grid">${S.order.map((id, i) => {
      const rec = recs.records[id];
      let cls = '';
      if (S.judged && S.judged[id] && rec) cls = rec.ok ? 'ok' : 'bad';
      if (recs.fav[id]) cls += ' fav';
      if (i === S.idx) cls += ' cur';
      return `<button class="${cls}" data-jump="${i}">${i + 1}</button>`;
    }).join('')}</div>`;
  openModal(html, {
    wide: true,
    onMount(box) {
      box.querySelectorAll('[data-jump]').forEach((b) => {
        b.onclick = () => {
          S.idx = Number(b.dataset.jump);
          saveSoon();
          closeModal();
          renderQuestion();
        };
      });
    },
  });
}

/* ---------------------------------------------------------------- 键盘 */
function onKey(e) {
  if (!S || S.done || e.isComposing || e.keyCode===229 || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey ||
      document.querySelector(':popover-open,#modal-root > *,#cmdk:not([hidden]),#drawer:not([hidden]),#side.show') ||
      !window.getSelection().isCollapsed || e.target.closest?.('[contenteditable=true]') ||
      (e.key==='Enter' && e.target.closest?.('button,a'))) return;
  if (e.target && e.target.closest && e.target.closest('input,textarea,select')) return;
  const q = currentQ();
  if (!q) return;
  const k = e.key.toLowerCase();
  if (/^[1-5]$/.test(k)) {
    const idx = Number(k) - 1;
    if ((q.type === 'single' && q.options[idx]) || (q.type === 'multi' && q.options[idx])) onPick(q, idx);
  } else if (/^[a-e]$/.test(k)) {
    const idx = k.charCodeAt(0) - 97;
    if ((q.type === 'single' || q.type === 'multi') && q.options[idx]) onPick(q, idx);
  } else if (k === 'arrowright' || k === 'enter') {
    if (needsSubmit(q)) {
      if (canSubmit(q)) submit(q, S.answers[q.id]);
      return;
    }
    go(1);
  } else if (k === 'arrowleft') go(-1);
}

export function checkpoint() { if (S && !destroyed) saveSession(); }
export function destroy() {
  window.removeEventListener('keydown', onKey);
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (S) saveSession(); // 先存（内部会累计本次用时），再把 destroyed 置位
  destroyed = true;
  S = null;
  startTs = 0;
}
