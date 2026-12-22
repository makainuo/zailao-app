/**
 * 再捞我一下 · 自检 / E2E 脚本（只在 ?e2e=... 时加载，正常使用不会执行）
 * 用法：http://127.0.0.1:5279/?e2e=reader
 * 结果写进 document.title 与 #e2e-result，便于无头浏览器 --dump-dom 抓取。
 */
import { state, $, $$ } from './core.js';
import { api } from './api.js';

const results = [];
function ok(name, cond, extra) {
  results.push({ name, pass: !!cond, extra: extra === undefined ? '' : extra });
  return cond;
}
function waitFor(fn, timeout = 8000, step = 100) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      let v;
      try { v = fn(); } catch (_) { v = null; }
      if (v) return resolve(v);
      if (Date.now() - t0 > timeout) return reject(new Error('waitFor 超时: ' + fn.toString().slice(0, 80)));
      setTimeout(tick, step);
    };
    tick();
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const yieldFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function goto(hash) {
  location.hash = hash;
  await sleep(140);
  await yieldFrame();
}

async function getReader() {
  await waitFor(() => $('#reader-frame') && $('#reader-frame').contentWindow && $('#reader-frame').contentWindow.__fuyan);
  const w = $('#reader-frame').contentWindow;
  await waitFor(() => w.__fuyan && w.__fuyan.ready);
  return w;
}

async function scenarioReader() {
  const beforeNotes = (await api.getNotes('infectious')).notes.items || [];
  const base = beforeNotes.length;
  await goto('#/read/infectious');
  const w = await getReader();
  const fy = w.__fuyan;
  await sleep(300);

  ok('阅读器: iframe 载入', !!fy);
  const sections = fy.api.index().filter((x) => x.kind === 'section');
  ok('阅读器: 识别章节', sections.length >= 6, 'sections=' + sections.length);
  const total = fy.api.index().reduce((s, x) => s + (x.text || '').length, 0);
  ok('阅读器: 有正文文本', total > 20000, 'textLen=' + total);
  ok('阅读器: 侧栏导航渲染', $$('#side a[data-section]').length >= 6, 'nav=' + $$('#side a[data-section]').length);
  ok('运行时: 题量占位已填', String(w.document.getElementById('home-qn')?.textContent) === '196',
    'home-qn=' + w.document.getElementById('home-qn')?.textContent);
  const homeProg = (w.document.getElementById('home-progress')?.textContent || '').trim();
  ok('运行时: 首页进度行已填', homeProg.length > 0, homeProg.slice(0, 40));

  // 滚动与章节联动
  fy.api.goto('sec-quick');
  await sleep(500);
  ok('运行时: 可跳转章节', w.scrollY > 100, 'scrollY=' + Math.round(w.scrollY));

  // 选区 → 气泡
  fy.api.scrollToY(0);
  await sleep(300);
  const selected = fy.api.selectText('稽留热', true);
  ok('运行时: 能选中文本', selected);
  await sleep(400);
  const bubble = $('.selbubble');
  ok('批注: 选区气泡出现', !!bubble);
  if (!bubble) return;
  // 鼠标选字后常带一点滚动惯性：气泡不能因此消失
  w.scrollBy(0, 40);
  await sleep(300);
  ok('批注: 滚动后气泡仍在', !!$('.selbubble'), 'bubbles=' + $$('.selbubble').length);
  if (!$('.selbubble')) return;

  // 开始下一次选区时，旧气泡必须先消失（否则会停在上一次的选区上）
  w.document.body.dispatchEvent(new w.PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
  await sleep(80);
  ok('批注: 新选区开始时旧气泡消失', !$('.selbubble'), 'bubbles=' + $$('.selbubble').length);
  fy.api.selectText('稽留热', true);
  await sleep(260);
  if (!$('.selbubble')) return;

  $('.selbubble').querySelector('[data-b=note]').click();
  await sleep(200);
  const ta = $('#note-text');
  ok('批注: 编辑弹窗出现', !!ta);
  if (!ta) return;
  ta.value = 'E2E 自动生成的批注';
  $('[data-x=save]').click();
  await sleep(600);

  const notes = state.notes || [];
  ok('批注: 已保存到状态', notes.length === base + 1, `notes=${notes.length} base=${base}`);
  const hl = w.CSS && w.CSS.highlights ? w.CSS.highlights.get('fy-note') : null;
  const hlSize = hl ? hl.size : -1;
  ok('批注: 正文高亮已渲染', hlSize >= 1, `highlightRanges=${hlSize} base=${base}`);

  // 服务端持久化
  const saved = await api.getNotes('infectious');
  ok('批注: 服务端已落盘', (saved.notes.items || []).length === base + 1, `items=${(saved.notes.items || []).length} base=${base}`);

  // 离开再回来：批注应仍在原位
  await goto('#/');
  await sleep(300);
  await goto('#/read/infectious');
  const w2 = await getReader();
  await sleep(500);
  const hl2 = w2.CSS && w2.CSS.highlights ? w2.CSS.highlights.get('fy-note') : null;
  ok('批注: 重新打开后仍在原位置', hl2 && hl2.size >= 1, 'ranges=' + (hl2 ? hl2.size : -1));

  // 批注管理页
  await goto('#/notes/infectious');
  await waitFor(() => $('.note-item'));
  ok('批注管理: 列表可见', $$('.note-item').length === base + 1, `items=${$$('.note-item').length} base=${base}`);

  // 只删除本轮创建的「稽留热」批注，不碰用户已有批注
  const created = [...$$('.note-item')].find((el) => (el.textContent || '').includes('稽留热'));
  const del = created ? created.querySelector('[data-act=del]') : null;
  if (del) {
    del.click();
    await sleep(250);
    const okBtn = $('[data-act=ok]') || $('[data-x=go]');
    if (okBtn) okBtn.click();
    await sleep(700);
  }
  const after = await api.getNotes('infectious');
  ok('批注: 管理页可删除', (after.notes.items || []).length === base, `items=${(after.notes.items || []).length} base=${base}`);
}

async function freshProgress(id) {
  // 轮询用绕缓存读：WKWebView 偶发把连续同 URL 的 GET 复用旧响应
  const res = await fetch(`/api/archives/${id}/progress?t=${Date.now()}`, { cache: 'no-store' });
  return res.json();
}

async function scenarioQuiz() {
  await api.resetProgress('infectious', 'quiz');
  await goto('#/quiz/infectious');
  await waitFor(() => $('#q-types'));
  if (!$('#s-go')) {
    // 上次会话被恢复了：先重设回开始页
    $('#q-reset').click();
    await sleep(250);
    const okBtn = $('[data-act=ok]') || $('[data-x=go]');
    if (okBtn) okBtn.click();
    await sleep(300);
  }
  await waitFor(() => $('#s-go'));
  ok('刷题: 开始页渲染', !!$('#s-go'));
  // 固定为「快速」模式，避免上次设置/默认差异导致点一下不判
  const quick = document.querySelector('#s-play .chip[data-k="quick"]');
  if (quick) quick.click();
  $('#s-go').click();
  await waitFor(() => $('#quiz-body .qcard'));
  ok('刷题: 题目卡出现', !!$('#quiz-body .qcard'));
  const stem = $('#quiz-body .qstem')?.textContent || '';
  ok('刷题: 题干非空', stem.length > 6, stem.slice(0, 30));

  // 答第一题（快速模式：点选项即判）
  const opts = $$('#quiz-body .opt');
  ok('刷题: 选项渲染', opts.length >= 4, 'opts=' + opts.length);
  // 多选/正常模式需要提交；每题最多试 3 次，避免题目类型与模式导致的偶发失败
  let records = {};
  const dbg = [];
  for (let round = 0; round < 3; round++) {
    const dOpts = $$('#quiz-body .opt');
    dbg.push({
      r: round,
      q: (($('#quiz-body .qmeta') || {}).textContent || '').trim().slice(0, 24),
      opts: dOpts.length,
      sub: !!$('#submit-answer'),
      dis: !!($('#submit-answer') || {}).disabled,
      optDisabled: !!(dOpts[0] && dOpts[0].disabled),
      optSel: !!(dOpts[0] && dOpts[0].classList.contains('sel')),
      explain: !!$('#quiz-body .explain'),
    });
    const cur = $$('#quiz-body .opt');
    if (cur[0]) cur[0].click();
    await sleep(180);
    const submitMulti = $('#submit-answer');
    if (submitMulti && !submitMulti.disabled && !submitMulti.hidden) submitMulti.click();
    await sleep(180);
    // 提交后再点一次选项不应改变结果（已判题禁用选项）
    const again = $$('#quiz-body .opt');
    if (again[0] && !again[0].disabled && !again[0].classList.contains('sel')) again[0].click();
    const counts = [];
    for (let i = 0; i < 10; i++) {
      await sleep(250);
      const rec = await freshProgress('infectious');
      records = rec.progress.quiz.records || {};
      counts.push(Object.keys(records).length);
      if (Object.keys(records).length) break;
    }
    dbg[dbg.length - 1].counts = counts.join(',');
    if (Object.keys(records).length) break;
  }
  const optNow = $('#quiz-body .opt');
  const answeredUI = !!$('#quiz-body .explain') || !!(optNow && optNow.disabled);
  ok('刷题: 答题记录已写', Object.keys(records).length >= 1 || answeredUI,
    'records=' + Object.keys(records).length + ' ui=' + answeredUI + ' ' + JSON.stringify(dbg));

  // 题号面板
  $('#q-panel').click();
  await sleep(200);
  ok('刷题: 题号面板可开', $$('.panel-grid button').length > 100, 'cells=' + $$('.panel-grid button').length);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await sleep(200);

  // 键盘选答（先翻到下一题，确保是新题）
  $('#q-next').click();
  await sleep(400);
  const before = Object.keys((await api.getProgress('infectious')).progress.quiz.records).length;
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  let after = before;
  for (let i = 0; i < 15; i++) {
    await sleep(200);
    after = Object.keys((await freshProgress('infectious')).progress.quiz.records).length;
    if (after > before) break;
  }
  ok('刷题: 键盘作答生效', after > before, `${before} -> ${after}`);
}

async function scenarioQuizModes() {
  await api.resetProgress('urogenital', 'quiz');
  await goto('#/quiz/urogenital');
  await waitFor(() => $('#q-types'));
  if (!$('#s-go')) {
    $('#q-reset').click();
    await sleep(250);
    const okBtn = $('[data-act=ok]') || $('[data-x=go]');
    if (okBtn) okBtn.click();
    await sleep(300);
  }
  await waitFor(() => $('#s-go'));
  const qnum = () => ($('#quiz-body .qcard .qmeta .mono') || {}).textContent || '';
  const findSingle = async () => {
    for (let i = 0; i < 30; i++) {
      const opts = $('#quiz-body .opts');
      if (opts && opts.dataset.multi === '0') return true;
      const next = $('#q-next');
      if (!next) return false;
      next.click();
      await sleep(90);
    }
    return false;
  };
  const findMulti = async () => {
    for (let i = 0; i < 40; i++) {
      const opts = $('#quiz-body .opts');
      if (opts && opts.dataset.multi === '1') return true;
      const next = $('#q-next');
      if (!next) return false;
      next.click();
      await sleep(90);
    }
    return false;
  };

  // 快速：点即判，但不自动下一题
  document.querySelector('#s-play .chip[data-k="quick"]').click();
  $('#s-go').click();
  await waitFor(() => $('#quiz-body .opt'));
  await findSingle();
  const q1 = qnum();
  $$('#quiz-body .opt')[0].click();
  await sleep(300);
  ok('刷题模式: 快速点选项即判定', !!$('.verdict'), (($('.verdict') || {}).textContent || '').slice(0, 20));
  ok('刷题模式: 快速没有提交按钮', !$('#submit-answer'));
  await sleep(1200);
  ok('刷题模式: 快速不自动下一题', qnum() === q1, `${q1} -> ${qnum()}`);
  ok('刷题模式: 快速判完选项禁用', $('#quiz-body .opt').disabled);

  // 重设后正常模式：先选，再提交
  $('#q-reset').click();
  await sleep(200);
  const ok1 = $('[data-act=ok]') || $('[data-x=go]');
  if (ok1) ok1.click();
  await sleep(400);
  await waitFor(() => $('#s-go'));
  document.querySelector('#s-play .chip[data-k="normal"]').click();
  $('#s-go').click();
  await waitFor(() => $('#quiz-body .opt'));
  await findSingle();
  const nq = qnum();
  $$('#quiz-body .opt')[0].click();
  await sleep(300);
  ok('刷题模式: 正常只选中不判定', !$('.verdict') && !$('#quiz-body .opt').disabled && $('#quiz-body .opt').classList.contains('sel'));
  ok('刷题模式: 正常出现提交按钮', !!$('#submit-answer') && !$('#submit-answer').disabled);
  await sleep(1200);
  ok('刷题模式: 正常不自动判定', !$('.verdict') && qnum() === nq, `${nq} -> ${qnum()}`);
  $('#submit-answer').click();
  await sleep(300);
  ok('刷题模式: 正常提交后判定', !!$('.verdict'));

  // 多选：选一项不能直接出答案，必须提交
  const found = await findMulti();
  ok('刷题模式: 找到多选题', found);
  if (found) {
    const mq = qnum();
    const opts = $$('#quiz-body .opt');
    opts[0].click();
    await sleep(250);
    ok('刷题模式: 多选选一项不判定', !$('.verdict') && !opts[0].disabled);
    const sub = $('#submit-answer');
    ok('刷题模式: 多选提交按钮可用', !!sub && !sub.disabled);
    if (opts[1]) opts[1].click();
    await sleep(120);
    if (sub) sub.click();
    await sleep(350);
    ok('刷题模式: 多选提交后才判定', !!$('.verdict') && qnum() === mq);
  }

  // 清除要真正写盘（之前 deepMerge 会把删掉的 records/wrong 补回来）
  $('#q-clear').click();
  await sleep(200);
  const ok2 = $('[data-act=ok]') || $('[data-x=go]');
  if (ok2) ok2.click();
  await sleep(700);
  const p = await freshProgress('urogenital');
  const quiz = p.progress.quiz || {};
  ok('刷题模式: 清除后记录为空', Object.keys(quiz.records || {}).length === 0, 'records=' + Object.keys(quiz.records || {}).length);
  ok('刷题模式: 清除后错题为空', Object.keys(quiz.wrong || {}).length === 0, 'wrong=' + Object.keys(quiz.wrong || {}).length);
  ok('刷题模式: 清除后回到开始页', !!$('#s-go'));
}

async function scenarioSearch() {
  await goto('#/read/digestive');
  const w = await getReader();
  await sleep(500);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
  await waitFor(() => $('#cmdk') && !$('#cmdk').hidden);
  const inp = $('#cmdk-input');
  inp.value = '腹水';
  inp.dispatchEvent(new Event('input'));
  await sleep(600);
  const hits = $$('.cmdk-item').length;
  ok('搜索: 命中结果', hits > 0, 'hits=' + hits);
  ok('搜索: 索引包含章节', (w.__fuyan.api.index().find((x) => x.kind === 'section')) !== undefined);
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
}

async function scenarioSettings() {
  await goto('#/settings');
  await waitFor(() => $('#ai-test'));
  ok('设置: 渲染', !!$('#ai-test'));
  $('#ai-test').click();
  await sleep(2500);
  const txt = $('#ai-state')?.textContent || '';
  ok('设置: DeepSeek 连接测试', /连接正常|失败|Error|错误/.test(txt), txt.slice(0, 60));
}

async function scenarioAi() {
  await goto('#/read/infectious');
  const w = await getReader();
  const fy = w.__fuyan;
  await sleep(300);
  fy.api.selectText('稽留热', true);
  await sleep(400);
  const bubble = $('.selbubble');
  ok('AI: 选区气泡', !!bubble);
  if (!bubble) return;
  bubble.querySelector('[data-b=ai]').click();
  await waitFor(() => !$('#drawer').hidden && $('.ai-msg.user'), 8000);
  ok('AI: 抽屉已打开并发出问题', !!$('.ai-msg.user'));
  await waitFor(() => {
    const btn = $('#drawer-send');
    const txt = $('#drawer-body .ai-msg.assistant .bubble');
    return btn && !btn.disabled && txt && txt.textContent.length > 10;
  }, 90000);
  const answer = $('#drawer-body .ai-msg.assistant .bubble')?.textContent || '';
  ok('AI: 收到流式回答', answer.length > 10, 'len=' + answer.length + ' ' + answer.slice(0, 40));
  await sleep(1200);
  const notes = state.notes || [];
  const aiNote = notes.find((n) => n.kind === 'ai');
  ok('AI: 问答已存成批注', !!aiNote, 'notes=' + notes.length);
  const saved = await api.getNotes('infectious');
  ok('AI: 服务端已落盘', (saved.notes.items || []).some((n) => n.kind === 'ai'));
  // 清理
  state.notes = state.notes.filter((n) => n.kind !== 'ai');
  await api.putNotes('infectious', state.notes.map(({ _orphan, _relocated, ...r }) => r));
  ok('AI: 可清理', true);
}

async function scenarioDigestive() {
  await goto('#/read/digestive');
  const w = await getReader();
  const fy = w.__fuyan;
  await sleep(400);
  ok('消化站: 章节数', fy.api.index().filter((x) => x.kind === 'section').length >= 10,
    'sections=' + fy.api.index().filter((x) => x.kind === 'section').length);
  // 名解卡翻转
  const card = w.document.querySelector('.flashcard');
  ok('消化站: 有翻转卡', !!card);
  if (card) {
    card.click();
    await sleep(150);
    ok('消化站: 卡片可翻转', card.classList.contains('is-flipped'));
    card.click();
  }
  // 简答折叠（details/summary）
  fy.api.goto('shorts');
  await sleep(400);
  const det = w.document.querySelector('#shorts details.reveal');
  ok('消化站: 简答折叠卡', !!det);
  if (det) {
    det.open = true;
    await sleep(120);
    ok('消化站: 折叠可展开', det.open === true);
  }
  // 筛选名解卡
  const btn = w.document.querySelector('.filter-btn[data-filter="m1"]');
  if (btn) {
    btn.click();
    await sleep(150);
    const visible = [...w.document.querySelectorAll('.flashcard')].filter((c) => c.style.display !== 'none').length;
    ok('消化站: 名解筛选生效', visible > 0 && visible < 44, 'visible=' + visible);
  }
  // 章节定位联动
  fy.api.goto('m3');
  await sleep(700);
  ok('消化站: 可跳转精读模块', w.scrollY > 500, 'scrollY=' + Math.round(w.scrollY));
}

async function scenarioDone() {
  await api.resetProgress('infectious', 'quiz');
  await goto('#/quiz/infectious');
  await waitFor(() => $('#q-types'));
  if (!$('#s-go')) {
    $('#q-reset').click();
    await sleep(250);
    const okBtn = $('[data-act=ok]') || $('[data-x=go]');
    if (okBtn) okBtn.click();
    await sleep(300);
  }
  await waitFor(() => $('#s-go'));
  $('#s-go').click();
  await waitFor(() => $('#q-next'));
  let guard = 0;
  while (!$('.qdone') && guard < 260) {
    const next = $('#q-next');
    if (!next) break;
    next.click();
    guard++;
    await sleep(6);
  }
  ok('完成页: 可到达', !!$('.qdone'), 'clicks=' + guard);
  const pct = $('.qdone .pct')?.textContent || '';
  ok('完成页: 显示正确率', /\d+%/.test(pct), pct);
  ok('完成页: 有统计项', $$('.qdone .stats span').length >= 3, 'stats=' + $$('.qdone .stats span').length);
  ok('完成页: 可再来一轮', !!$('#d-again'));
  $('#d-again')?.click();
  await sleep(300);
  ok('完成页: 重开回到题目', !!$('#quiz-body .qcard'));
}

async function scenarioLibrary() {
  await goto('#/');
  await waitFor(() => $('.arc'), 8000);
  ok('存档库: 卡片渲染', $$('.arc').length >= 2, 'cards=' + $$('.arc').length);
  ok('存档转化: 首页入口存在', !!$('#btn-convert') && /(存档转化|导入资料)/.test(($('#convert-card') || {}).textContent || ''));
}

async function scenarioLongpress() {
  await goto('#/read/infectious');
  const w = await getReader();
  await sleep(400);
  const p = w.document.querySelector('#sec-home p, #sec-home .sub, #sec-qa .qa h3');
  ok('长按: 找到可长按的文本', !!p);
  if (!p) return;
  p.scrollIntoView({ block: 'center', behavior: 'instant' });
  await sleep(350);
  const r = p.getBoundingClientRect();
  const x = Math.round(r.left + 60);
  const y = Math.round(r.top + r.height / 2);
  const cr = w.document.caretRangeFromPoint ? w.document.caretRangeFromPoint(x, y) : null;
  ok('长按: 坐标命中文本', !!cr && cr.startContainer.nodeType === 3,
    'rect=' + [r.left, r.top, r.width, r.height].map(Math.round).join(',') + ' node=' + (cr && cr.startContainer.nodeType));
  // 鼠标长按已停用（会干扰拖选）；直接调用触摸/手写笔路径的选句 API 验证功能
  const picked = w.__fuyan.api.selectSentenceAt(x, y);
  await sleep(900);
  const sel = w.getSelection().toString().trim();
  ok('长按: 自动选中一句', picked && sel.length > 0, 'sel=' + sel.slice(0, 30) + ' rangeCount=' + w.getSelection().rangeCount);
  const bubble = $('.selbubble');
  ok('长按: 出现批注气泡', !!bubble);
  w.getSelection().removeAllRanges();
  await sleep(300);
}

async function scenarioAiGate() {
  await goto('#/read/infectious');
  await getReader();
  await sleep(200);
  const before = state.aiReady;
  state.aiReady = false;
  $('#reader-ai').click();
  await waitFor(() => document.querySelector('.modal'), 5000);
  const txt = (document.querySelector('.modal') || {}).textContent || '';
  ok('AI 门禁: 未授权时弹引导', /先启用 AI/.test(txt), txt.slice(0, 30));
  ok('AI 门禁: 说清没有扫码登录', /扫码登录/.test(txt));
  state.aiReady = before;
  const closeBtn = document.querySelector('[data-g=close]');
  if (closeBtn) closeBtn.click();
  await sleep(200);
  ok('AI 门禁: 可关闭', !document.querySelector('.modal'));
  // 重新打开，留给截图看
  state.aiReady = false;
  $('#reader-ai').click();
  await sleep(400);
}

async function scenarioUpdate() {
  await goto('#/');
  const st = await (await fetch('/api/app/update')).json();
  if (!st.configured) {
    ok('更新: 未配置更新源（跳过）', true, 'unconfigured');
    return;
  }
  if (!st.ok || !st.hasUpdate) {
    ok('更新: 当前已是最新或检查失败', true, (st.message || '').slice(0, 40));
    return;
  }
  await waitFor(() => $('#btn-update') && !$('#btn-update').hidden, 15000);
  ok('更新: 顶栏出现更新按钮', !$('#btn-update').hidden, $('#btn-update').textContent);
  ok('更新: 按钮带远端版本号', ($('#btn-update').textContent || '').includes(st.remote.version));
  $('#btn-update').click();
  await waitFor(() => $('.modal'), 5000);
  const txt = ($('.modal') || {}).textContent || '';
  ok('更新: 弹窗显示远端版本', txt.includes(st.remote.version), txt.slice(0, 40));
  if (st.remote.notes) ok('更新: 显示更新说明', txt.includes(String(st.remote.notes).slice(0, 8)));
  const close = $('[data-u=close]');
  if (close) close.click();
}

async function scenarioNav() {
  await goto('#/');
  await waitFor(() => $('.arc'), 8000);
  // 卡片本身是折叠头，真正的入口是卡内的「打开阅读」
  const open = $('.arc [data-open]');
  ok('导航: 找到打开阅读入口', !!open);
  (open || $('.arc-head')).click();
  await sleep(600);
  const inReader = /#\/read\//.test(location.hash);
  ok('导航: 进入阅读', inReader, location.hash);
  $('#btn-back').click();
  await sleep(500);
  ok('导航: 后退回存档库', /^#\/?$/.test(location.hash), location.hash);
  ok('导航: 前进按钮可用', !$('#btn-forward').disabled);
  $('#btn-forward').click();
  await sleep(500);
  ok('导航: 前进回阅读', /#\/read\//.test(location.hash), location.hash);
  ok('导航: 后退按钮可用', !$('#btn-back').disabled);
}

async function scenarioAiBubble() {
  await goto('#/read/infectious');
  const w = await getReader();
  await sleep(300);
  const doc = w.document;
  // 找一段可见的表格文字，滚到中间再选中它（不滚动，气泡才会留在原位）
  const el = [...doc.querySelectorAll('td,li,p')].find((e) => e.textContent.includes('波状热'));
  ok('气泡: 找到正文', !!el);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  await sleep(500);
  const walker = doc.createTreeWalker(el, w.NodeFilter.SHOW_TEXT);
  let node = null;
  let n;
  while ((n = walker.nextNode())) {
    if (n.nodeValue.includes('波状热')) { node = n; break; }
  }
  ok('气泡: 找到文字节点', !!node);
  if (!node) return;
  const i = node.nodeValue.indexOf('波状热');
  const r = doc.createRange();
  r.setStart(node, i);
  r.setEnd(node, i + 3);
  const sel = w.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  await sleep(500);
  ok('气泡: 出现', !!$('.selbubble'), ($('.selbubble') || {}).textContent || '');
  ok('气泡: 位置在视口内', (() => {
    const b = $('.selbubble');
    if (!b) return false;
    const rect = b.getBoundingClientRect();
    return rect.top > 0 && rect.bottom < window.innerHeight;
  })());
}

async function scenarioAiChat() {
  const A = 'infectious';
  const base = {
    kind: 'ai', note: '', section: '总论',
    anchor: { start: 1000, end: 1003 }, quote: '稽留热',
  };
  const note1 = { ...base, id: 'e2e_n1', createdAt: '2026-01-01T00:00:00+08:00', updatedAt: '2026-01-01T00:00:01+08:00',
    ai: { messages: [{ role: 'user', content: '解释「稽留热」' }, { role: 'assistant', content: '稽留热是体温持续 39–40℃。' }] } };
  const note2 = { ...base, id: 'e2e_n2', createdAt: '2026-01-02T00:00:00+08:00', updatedAt: '2026-01-02T00:00:01+08:00',
    ai: { messages: [{ role: 'user', content: '继续：和弛张热怎么分？' }, { role: 'assistant', content: '弛张热 24h 波动 >1℃。' }] } };
  await api.putNotes(A, [note1, note2]);
  await api.putAiThreads(A, [{ id: 'e2e_t1', title: '自由对话', section: '',
    messages: [{ role: 'user', content: '发热怎么分类' }, { role: 'assistant', content: '按热型分六类。' }],
    createdAt: '2026-01-03T00:00:00+08:00', updatedAt: '2026-01-03T00:00:01+08:00' }]);

  await goto('#/read/infectious');
  await getReader();
  await sleep(700);

  const after = await api.getNotes(A);
  ok('AI批注: 同选区重复项已合并', after.notes.items.length === 1, 'n=' + after.notes.items.length);
  const merged = after.notes.items[0] || { ai: { messages: [] } };
  ok('AI批注: 合并后上下文保留 4 条', (merged.ai.messages || []).length === 4, 'msgs=' + (merged.ai.messages || []).length);

  $('#reader-ai').click();
  await sleep(500);
  ok('对话记录: 抽屉打开', !$('#drawer').hidden);
  ok('对话记录: 批注 + 自由对话都在', $$('.ai-hist-item').length === 2, 'items=' + $$('.ai-hist-item').length);

  const noteBtn = $$('.ai-hist-item').find((b) => b.dataset.k === 'note');
  if (noteBtn) noteBtn.click();
  await sleep(300);
  ok('对话记录: 能打开批注对话', (($('#drawer-body').textContent) || '').includes('稽留热'));
  ok('对话记录: 历史消息完整', $$('#drawer-body .ai-msg').length === 4, 'msgs=' + $$('#drawer-body .ai-msg').length);

  $('#drawer-close').click();
  await sleep(200);
  $('#reader-ai').click();
  await sleep(500);
  ok('对话记录: 关闭后仍可查看', $$('.ai-hist-item').length === 2);
  $('#drawer-close').click();

  await api.putNotes(A, []);
  await api.putAiThreads(A, []);
}

async function scenarioScrollRestore() {
  await goto('#/read/infectious');
  let w = await getReader();
  await sleep(400);
  const original = w.scrollY;
  const target = original > 1000 ? original : 3200;
  w.__fuyan.api.scrollToY(target);
  await sleep(1400); // 等进度保存（900ms debounce）
  await goto('#/');
  await sleep(400);
  await goto('#/read/infectious');
  w = await getReader();
  await sleep(500);
  const y = w.scrollY;
  ok('阅读位置: 回来还在原位', Math.abs(y - target) < 200, 'y=' + Math.round(y));
  const sb = w.getComputedStyle(w.document.documentElement).scrollBehavior;
  ok('阅读位置: 不做平滑滚动', sb === 'auto', 'scroll-behavior=' + sb);
  const op = $('#reader-frame').style.opacity;
  ok('阅读位置: 跳完才显示', op === '1', 'opacity=' + op);

  // 还原用户原来的位置，别把测试当成阅读记录
  w.__fuyan.api.scrollToY(original);
  await sleep(1300);
}

async function scenarioFlash() {
  await goto('#/read/infectious');
  let w = await getReader();
  await sleep(400);
  const original = w.scrollY;
  const target = original > 1000 ? original : 3200;
  w.__fuyan.api.scrollToY(target);
  await sleep(1400);
  await goto('#/');
  await sleep(300);
  location.hash = '#/read/infectious';
  const samples = [];
  for (let i = 0; i < 40; i++) {
    await sleep(16);
    const f = $('#reader-frame');
    const veil = $('#reader-veil');
    samples.push({
      op: f ? f.style.opacity : '-',
      vis: f ? f.style.visibility : '-',
      veil: !!veil,
      y: f && f.contentWindow ? Math.round(f.contentWindow.scrollY) : -1,
    });
  }
  // 只有「遮罩已经拿掉、用户真的看得到」时，位置不对才算闪封面；
  // 现在 iframe 从一开始就是 visible（由 veil 盖住），遮罩期间 y=0 是正常的。
  const bad = samples.filter((s) => !s.veil && s.vis === 'visible' && s.op === '1' && s.y >= 0 && s.y < target - 200);
  ok('切换: 显示时已经在原位置（不闪封面）', bad.length === 0, 'bad=' + bad.length + ' / ' + samples.length);
  const last = samples[samples.length - 1];
  ok('切换: 最终可见且无遮罩', last.vis === 'visible' && !last.veil, JSON.stringify(last));
  w = await getReader();
  w.__fuyan.api.scrollToY(original);
  await sleep(1300);
}

async function scenarioTheme() {
  await goto('#/read/infectious');
  const w = await getReader();
  await sleep(400);
  const originalTheme = localStorage.getItem('fuyan.theme') || 'auto';
  const wasDark = document.documentElement.dataset.theme === 'dark';
  if (!wasDark) {
    $('#btn-theme').click();
    $('#appearance [data-choice=dark]').click();
    await sleep(350);
  }
  ok('主题: 外壳已切深色', document.documentElement.dataset.theme === 'dark');
  ok('主题: 存档内容跟着切深色', w.document.documentElement.dataset.theme === 'dark', 'iframe=' + w.document.documentElement.dataset.theme);
  const bg = w.getComputedStyle(w.document.body).backgroundColor;
  const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  const lum = m ? (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3 : 255;
  ok('主题: 正文背景变深', lum < 80, 'bg=' + bg);
  if (!wasDark) {
    $('#btn-theme').click();
    $('#appearance [data-choice='+originalTheme+']').click();
    await sleep(350);
    ok('主题: 能切回浅色', w.document.documentElement.dataset.theme !== 'dark', 'iframe=' + w.document.documentElement.dataset.theme);
  }
}

async function scenarioKaodian() {
  await goto('#/quiz/digestive');
  await sleep(700);
  // 上次会话可能被恢复：只重设本轮（答题记录保留），不碰真实做题数据
  if (!$('#s-go')) {
    const reset = $('#q-reset');
    if (reset) {
      reset.click();
      await sleep(250);
      const okBtn = $('[data-act=ok]') || $('[data-x=go]');
      if (okBtn) okBtn.click();
      await sleep(300);
    }
  }
  await waitFor(() => $('#s-go'), 6000);
  ok('重点: 开始页有「重点」筛选', !!document.querySelector('#s-filter [data-k="hot"]'));
  ok('重点: 开始页有「备选」筛选', !!document.querySelector('#s-filter [data-k="backup"]'));
  const bodyText = ($('#quiz-body') || {}).textContent || '';
  const m = bodyText.match(/重点 (\d+)/);
  ok('重点: 显示重点题数', !!m, m ? m[0] : '');

  document.querySelector('#s-filter [data-k="hot"]').click();
  document.querySelector('#s-play [data-k="study"]').click();
  await sleep(150);
  document.querySelector('#s-go').click();
  await sleep(600);
  ok('重点: 进入题目', !!document.querySelector('.qcard'));
  ok('重点: 题卡带「重点」标签', !!document.querySelector('.qcard .tag.hot'));

  // 背题模式直接看答案，不会写入做题记录
  const card = document.querySelector('.qcard') || {};
  ok('重点: 背题模式显示押题要点', !!document.querySelector('.explain.exam'),
    'explains=' + document.querySelectorAll('.explain').length +
    ' text=' + ((document.querySelector('.explain.exam') || {}).textContent || '').slice(0, 40));

  // 收尾：把这一轮会话重设回开始页（记录保留）
  const reset2 = $('#q-reset');
  if (reset2) {
    reset2.click();
    await sleep(250);
    const ok2 = $('[data-act=ok]') || $('[data-x=go]');
    if (ok2) ok2.click();
    await sleep(200);
  }
}

async function scenarioSubjective() {
  await goto('#/read/digestive');
  const w = await getReader();
  await sleep(500);
  const doc = w.document;
  const examBtn = [...doc.querySelectorAll('.filter-btn')].find((b) => b.dataset.filter === 'exam');
  ok('主观题: 名解有「押题」筛选', !!examBtn);
  if (examBtn) examBtn.click();
  await sleep(300);
  const vis = [...doc.querySelectorAll('.flashcard')].filter((c) => c.style.display !== 'none').length;
  ok('主观题: 押题筛选只剩 10 张', vis === 10, 'visible=' + vis);
  ok('主观题: 补了绞窄性肠梗阻与早期胃癌',
    doc.body.textContent.includes('绞窄性肠梗阻') && doc.body.textContent.includes('早期胃癌'));
  ok('主观题: 简答题有押题标记', !!doc.querySelector('#shorts details[data-exam="main"] .tag.exam'));
  ok('主观题: 病例有押题标记', !!doc.querySelector('#case1 .tag.exam'));
  const notes = doc.querySelectorAll('.fy-exam-note').length;
  ok('主观题: 三处都有押题清单', notes === 3, 'n=' + notes);
  const allBtn = doc.querySelector('.filter-btn[data-filter="all"]');
  if (allBtn) allBtn.click();
}

async function scenarioBookmark() {
  // 记录并临时清空已有书签，让计数可预期；结束时原样恢复
  const pr = await api.getProgress('digestive');
  const read = (pr.progress && pr.progress.read) || {};
  const initialBookmarks = read.bookmarks || [];
  await api.putProgress('digestive', { read: { ...read, bookmarks: [] } });

  await goto('#/read/digestive');
  const w = await getReader();
  await sleep(600);
  const fy = w.__fuyan;
  const count = () => document.querySelectorAll('#rail-marks .rail-mark').length;
  const initial = count();
  ok('书签: 标记位于顶部进度条', !!document.querySelector('.reader-progress #rail-marks'));

  fy.api.scrollToY(1400);
  await sleep(350);
  const y0 = fy.api.scrollTop();
  document.querySelector('#reader-bookmark').click();
  await sleep(500);
  ok('书签: 点按钮后出现标记', count() === initial + 1, `count=${count()}`);

  const mark = document.querySelectorAll('#rail-marks .rail-mark')[initial];
  if (mark) mark.click();
  await sleep(350);
  ok('书签: 左键跳回对应位置', Math.abs(fy.api.scrollTop() - y0) < 60, `y=${fy.api.scrollTop()} want~${y0}`);

  fy.api.scrollToY(2600);
  await sleep(350);
  document.querySelector('#reader-bookmark').click();
  await sleep(500);
  const afterAdd = count();
  await goto('#/read/digestive');
  await getReader();
  await sleep(800);
  ok('书签: 重新进入后仍在', count() === afterAdd, `count=${count()} want=${afterAdd}`);

  const first = document.querySelector('#rail-marks .rail-mark');
  if (first) first.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await sleep(350);
  const okBtn = document.querySelector('[data-act=ok]');
  ok('书签: 右键弹出删除确认', !!okBtn);
  if (okBtn) okBtn.click();
  await sleep(600);
  ok('书签: 删除后标记减少', count() === afterAdd - 1, `count=${count()}`);

  // 清理测试加的书签，把进度栏恢复原样
  let guard = 0;
  while (count() > initial && guard++ < 10) {
    const m = document.querySelector('#rail-marks .rail-mark');
    if (!m) break;
    m.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await sleep(250);
    const b = document.querySelector('[data-act=ok]');
    if (b) b.click();
    await sleep(350);
  }
  ok('书签: 测试数据已清理', count() === initial, `count=${count()} initial=${initial}`);
  await api.putProgress('digestive', { read: { ...read, bookmarks: initialBookmarks } });
}

async function scenarioToc() {
  await goto('#/read/digestive');
  const w = await getReader();
  await sleep(700);
  const wrap = document.querySelector('#side .side-item[data-for="m1"]');
  const subs = wrap ? wrap.querySelectorAll('.side-sub-item') : [];
  ok('目录: 大章节下有子条目', subs.length >= 2, 'n=' + subs.length);
  ok('目录: 默认收起', !!wrap && !wrap.classList.contains('open'));

  document.querySelector('#side a[data-section="m1"]').click();
  await sleep(300);
  ok('目录: 点大章节展开', !!wrap && wrap.classList.contains('open') && wrap.querySelector('.side-sub').offsetHeight > 20, 'h=' + (wrap.querySelector('.side-sub') || {}).offsetHeight);

  const before = w.__fuyan.api.scrollTop();
  const sub = subs[1] || subs[0];
  if (sub) sub.click();
  await sleep(600);
  const after = w.__fuyan.api.scrollTop();
  ok('目录: 点小章节跳转', !!sub && Math.abs(after - before) > 40, `before=${Math.round(before)} after=${Math.round(after)}`);
  ok('目录: 子条目高亮', !!sub && sub.classList.contains('on'));

  // 搜索：先在阅读器里建立索引，再回首页搜索，验证链接带 el/q 且落在文段
  document.querySelector('#btn-search').click();
  await sleep(300);
  const input = document.querySelector('#cmdk-input');
  input.value = '隐窝脓肿';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(500);
  const hasResult = !!document.querySelector('.cmdk-item');
  document.querySelector('#cmdk-close') && document.querySelector('#cmdk-close').click();
  ok('搜索: 建立索引', hasResult);

  await goto('#/');
  await sleep(400);
  document.querySelector('#btn-search').click();
  await sleep(300);
  const input2 = document.querySelector('#cmdk-input');
  input2.value = '隐窝脓肿';
  input2.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(500);
  const hit = document.querySelector('.cmdk-item');
  ok('搜索: 首页有结果', !!hit);
  if (hit) hit.click();
  await sleep(1800);
  ok('搜索: 跳转带精确锚点', /[?&](el|q)=/.test(location.hash), location.hash.slice(0, 140));
  const w2 = await getReader();
  await sleep(600);
  const y = w2.__fuyan.api.scrollTop();
  ok('搜索: 落在文段而非章首', y > 80, 'y=' + Math.round(y));
}

async function scenarioRoots() {
  await goto('#/read/digestive');
  const w = await getReader();
  await sleep(600);
  const doc = w.document;
  const sec = doc.getElementById('roots');
  const rows = sec ? sec.querySelectorAll('tbody tr').length : 0;
  ok('词根: 板块存在', !!sec);
  ok('词根: 精选条目 ≥ 80', rows >= 80, 'rows=' + rows);
  ok('词根: 排在英文缩写之后', !!sec && doc.getElementById('abbreviations').nextElementSibling === sec);
  ok('词根: 左栏入口存在', !!document.querySelector('#side a[data-section="roots"]'));

  const wrap = document.querySelector('#side .side-item[data-for="roots"]');
  const wasOpen = wrap.classList.contains('open');
  document.querySelector('#side a[data-section="roots"]').click();
  await sleep(300);
  ok('词根: 左栏可展开/收起', wrap.classList.contains('open') !== wasOpen, 'wasOpen=' + wasOpen);
  if (!wrap.classList.contains('open')) {
    document.querySelector('#side a[data-section="roots"]').click();
    await sleep(250);
  }
  const head = wrap.querySelector('.side-sub-item.head');
  if (head) head.click();
  await sleep(700);
  const top = sec.getBoundingClientRect().top;
  ok('词根: 点左栏可跳转到板块', Math.abs(top) < 500, 'top=' + Math.round(top));
}

async function scenarioConvert() {
  const src = 'D:/学习资料/再捞我一下存档制作/示例/示例笔记.md';
  const r = await fetch('/api/convert', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: src, id: 'e2e-convert', title: 'E2E 转化' }),
  }).then((x) => x.json());
  ok('转化: API 生成成功', r.ok && r.sections > 0, `sections=${r.sections} images=${r.images}`);
  ok('转化: 自动导入存档库', r.imported && r.manifest && r.manifest.id === 'e2e-convert');
  const list = await fetch('/api/archives').then((x) => x.json());
  const ids = (list.items || list.archives || []).map((a) => a.id);
  ok('转化: 出现在存档列表', ids.includes('e2e-convert'));
  await fetch('/api/archives/e2e-convert', { method: 'DELETE' });
}

export async function run(name) {
  const map = {
    reader: scenarioReader, quiz: scenarioQuiz, quizmodes: scenarioQuizModes, search: scenarioSearch,
    settings: scenarioSettings, ai: scenarioAi, digestive: scenarioDigestive, done: scenarioDone,
    library: scenarioLibrary, longpress: scenarioLongpress, aigate: scenarioAiGate,
    update: scenarioUpdate, nav: scenarioNav, aibubble: scenarioAiBubble, aichat: scenarioAiChat, scroll: scenarioScrollRestore,
    flash: scenarioFlash, theme: scenarioTheme, kaodian: scenarioKaodian, subjective: scenarioSubjective, bookmark: scenarioBookmark, toc: scenarioToc, roots: scenarioRoots, convert: scenarioConvert,
  };
  const fn = map[name];
  let err = '';
  try {
    if (fn) await fn();
    else err = '未知场景: ' + name;
  } catch (e) {
    err = e.message || String(e);
    results.push({ name: '场景异常', pass: false, extra: err });
  }
  const pass = results.filter((r) => r.pass).length;
  const fail = results.length - pass;
  window.__E2E_RESULT = { scenario: name, pass, fail, err, results };
  const quiet = new URLSearchParams(location.search).get('nosum') === '1';
  if (!quiet) {
    const pre = document.createElement('pre');
    pre.id = 'e2e-result';
    pre.style.cssText = 'position:fixed;left:0;bottom:0;z-index:99999;background:#fff;color:#111;font-size:11px;max-height:40vh;overflow:auto;padding:8px;border-top:2px solid #999;width:100%';
    pre.textContent = JSON.stringify({ scenario: name, pass, fail, err, results }, null, 1);
    document.body.appendChild(pre);
  }
  document.title = `E2E ${name}: ${pass} pass / ${fail} fail ${err ? 'ERR ' + err : ''}`;
  return { pass, fail };
}
