/* 再捞我一下 · 存档库 */
import { state, $, esc, fmtDate, toast, openModal, closeModal, confirmDialog } from './core.js';
import { api } from './api.js';
import { App } from './app.js';
import { subjectArtSvg, subjectArtUrl, subjectArtColor, resolveSubjectKey } from './subject-art.js';

const catalogDownloads = new Map();
let renderId = 0;

function sourceLabel(m) {
  const s = m.source || {};
  if (s.kind === 'quark') return '历史导入（旧网盘通道）';
  return `本地导入${s.file ? ' · ' + esc(s.file) : ''}`;
}

/* 学科线稿图标：文件名 = 存档 id，放在 /brand/subjects/。
   新增一门课时把 id 加进 SUBJECT_ART 并放同名 SVG；未收录的用 default.svg。
   设计规则见 docs/06-器官线稿图标实验.md。 */
const artVar = (id, title = '') => `--art:url('${subjectArtUrl(id, title)}')`;

const SUBJECT_COLORS = ['#C44D4B', '#2B7A78', '#B5653B', '#2F7D63', '#3A7CA5', '#A63446', '#5356C8', '#4A6572', '#B07D2B', '#6C5CE7', '#B85D7B', '#5A63C4'];
function colorHash(id) {
  let h = 0;
  for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SUBJECT_COLORS[h % SUBJECT_COLORS.length];
}
function subjectColor(a, index = 0) {
  if (!a) return SUBJECT_COLORS[0];
  const key = resolveSubjectKey(a.id, a.title);
  if (key !== 'default') return subjectArtColor(a.id, a.title);
  if (a.accent && !/^#b4552d$/i.test(a.accent)) return a.accent;
  return colorHash(a.id || index);
}

function briefMeta(m) {
  const qTotal = (m.quiz && m.quiz.total) || 0;
  const sub = String(m.subtitle || '').trim();
  if (qTotal && sub) return `${qTotal} 题 · ${sub}`;
  if (qTotal) return `${qTotal} 道题`;
  if (sub) return sub;
  return sourceLabel(m);
}

const examBadge = '<span class="tile-exam-badge">待做</span>';

function examDate(exam) {
  const [, month, day] = exam.date.split('-');
  return `<div class="tile-exam-date"><time datetime="${esc(exam.date)}">${Number(month)}月${Number(day)}日</time>${exam.period ? ` · ${esc(exam.period)}` : ''}</div>`;
}

function examLabel(exam) {
  return exam ? `，考试日期 ${esc(exam.date)}` : '';
}

const localUpdateButton = '<button class="tile-btn tile-update" type="button" hidden>更新</button>';

function heroTile(m, index, progress, exam) {
  const color = subjectColor(m, index);
  const qTotal = (m.quiz && m.quiz.total) || 0;
  const doneQ=progress?.done || 0;
  const readAnchor=progress?.last;
  const donePct = qTotal ? Math.min(100, Math.round(doneQ / qTotal * 100)) : 0;
  const statusLine = `${readAnchor ? '上次读到《' + esc(readAnchor) + '》' : '准备开始阅读'}${qTotal ? ` · 已做 ${doneQ} / ${qTotal} 题` : ''}`;

  return `<article class="arc tile tile-hero" data-id="${esc(m.id)}" data-color="${esc(color)}" data-title="${esc(m.title)}" tabindex="0" role="button" aria-label="进入课程 ${esc(m.title)}${examLabel(exam)}" style="--arc-accent:${esc(color)};--c:${esc(color)};">
    <div class="hero-copy">
      <div class="hero-top">
        <span class="hero-kicker">${readAnchor ? "继续学习" : "开始学习"}</span>
        <span class="tile-index">v${esc(m.version || '')}</span>
        ${localUpdateButton}
      </div>
      <h2 class="hero-title">${esc(m.title)}</h2>
      ${exam ? examDate(exam) : ''}
      <p class="hero-sub">${esc(m.subtitle || sourceLabel(m))}</p>
      <div class="hero-status">${statusLine}</div>
      <div class="hero-actions">
        <button type="button" class="btn primary sm" data-resume>${readAnchor ? "继续阅读" : "开始阅读"} →</button>
        ${qTotal ? `<button class="btn sm" type="button" data-quiz="${esc(m.id)}">刷题 · ${qTotal}</button>` : ''}
        <button class="btn sm ghost" type="button" data-more="${esc(m.id)}" title="更多操作"><svg class="ico" viewBox="0 0 16 16"><use href="#i-more"/></svg></button>
      </div>
    </div>
    <div class="tile-art hero-art">${subjectArtSvg(m.id, m.title)}</div>
    <div class="tile-bar"><span style="width:${donePct}%"></span></div>
  </article>`;
}

function card(m, index = 0, orderNo = 1, exam) {
  const color = subjectColor(m, index);
  const qTotal = (m.quiz && m.quiz.total) || 0;
  const idxStr = String(orderNo).padStart(2, '0');
  return `<article class="arc tile" data-id="${esc(m.id)}" data-color="${esc(color)}" data-title="${esc(m.title)}" tabindex="0" role="button" aria-label="打开 ${esc(m.title)}${examLabel(exam)}" style="--arc-accent:${esc(color)};--c:${esc(color)};">
    <div class="tile-head">
      <div class="tile-version">
        <span class="tile-index">${idxStr} · v${esc(m.version || '')}</span>
        ${localUpdateButton}
      </div>
      <div class="tile-acts">
        ${qTotal ? `<button class="tile-btn" type="button" data-quiz="${esc(m.id)}" title="开始刷题">刷题</button>` : ''}
        <button class="tile-btn icon" type="button" data-more="${esc(m.id)}" title="更多操作"><svg class="ico" viewBox="0 0 16 16"><use href="#i-more"/></svg></button>
      </div>
    </div>
    <div class="tile-art">${subjectArtSvg(m.id, m.title)}</div>
    <div class="tile-meta">
      <div class="tile-title">${esc(m.title)}</div>
      ${exam ? examDate(exam) : ''}
      <div class="tile-sub-row">
        <span class="tile-sub">${esc(briefMeta(m))}</span>
        <span class="tile-go" aria-hidden="true">→</span>
      </div>
    </div>
    <div class="tile-bar"><span style="width:0%"></span></div>
  </article>`;
}

function pendingExamTile(exam) {
  const color = subjectArtColor(exam.subject);
  return `<article class="arc tile tile-exam" data-pending-subject="${esc(exam.subject)}" data-pending-title="${esc(exam.title)}" data-pending-date="${esc(exam.date)}" data-pending-period="${esc(exam.period || '')}" tabindex="0" role="button" aria-label="${esc(exam.title)} 待做，点击导入或复制 Agent 制作指令" style="--c:${esc(color)}">
    <div class="tile-head">${examBadge}</div>
    <div class="tile-art">${subjectArtSvg(exam.subject)}</div>
    <div class="tile-meta">
      <div class="tile-title">${esc(exam.title)}</div>
      ${examDate(exam)}
      <div class="tile-sub-row">
        <span class="tile-sub">导入存档 · 或复制 Agent 指令</span>
        <span class="tile-go" aria-hidden="true">→</span>
      </div>
    </div>
  </article>`;
}

function buildAgentPrompt(exam) {
  const dateLine = exam.date ? `${exam.date}${exam.period ? ' ' + exam.period : ''}` : '待定';
  return [
    `请帮我为「再捞我一下」制作《${exam.title}》课程存档包（fuyan/archive@1），要求导入后直接填进首页对应的「${exam.title}」待做卡片槽位：`,
    ``,
    `1. 存档目录与槽位 ID（关键，勿修改）：`,
    `   - ZIP 根目录为 \`${exam.subject}/\`，\`manifest.json\` 的 \`"id"\` 必须严格写为 \`"${exam.subject}"\`，\`"title"\` 写为 \`"${exam.title}"\`。`,
    `   - 这样导入后会自动替换首页「${exam.title}（${dateLine}）」待做卡，并自动匹配对应学科解剖线稿图标。`,
    `2. 请维护唯一源稿 source.json 和 assets/，运行 tools/structured/build.py 生成一个双端 ZIP。`,
    `   - content 使用 fuyan/content@1，按课程重点自定 panes 和 groups。每个 block 只归入一个分组，交叉引用用跳转。`,
    `   - 构建器生成 manifest.json、content.json、兼容旧版的 content.html、questions.json 和图片。不要分别改写两份正文。`,
    `   - 更新旧课时保留条目 ID、掌握键和题目 ID，版本号递增。检查目录、批注和关联题。`,
    `3. 制作规范见应用目录 docs/双端结构化存档.md。示例见 tools/structured/panes-example.json。`,
    `4. 打包要求：ZIP 内中文文件名必须带 UTF-8 标志位（推荐用 Python \`zipfile\` 打包，避免 Windows 解压乱码）。`,
    ``,
    `下面我会提供本课程的课件、重点或题库资料，请据此整理并输出可直接导入的 \`${exam.subject}.zip\`。`,
  ].join('\n');
}

function openPendingExamModal(exam) {
  const promptText = buildAgentPrompt(exam);
  openModal(
    `<h3>${esc(exam.title)}</h3>
     <p class="sub">待做槽位 · <code>manifest.id = "${esc(exam.subject)}"</code>${exam.date ? ` · 考试 ${esc(exam.date)}` : ''}</p>
     <p style="font-size:13px;line-height:1.65;color:var(--ink-2);margin:0 0 12px">
       用 AI Agent（Claude / Codex / Antigravity 等）制作本课存档时，只要把 <code>manifest.json</code> 的 <code>id</code> 设为 <code>${esc(exam.subject)}</code>，导入 <code>.zip</code> 后就会自动替换首页这张待做卡片并匹配专属图标。
     </p>
     <div class="btns" style="display:flex;flex-direction:column;gap:8px">
       <button class="btn primary" type="button" data-pa="copy-prompt">复制给 AI / Agent 的制作指令</button>
       <button class="btn" type="button" data-pa="zip"><svg class="ico" viewBox="0 0 16 16"><use href="#i-plus"/></svg>已有存档包（.zip）直接导入</button>
       <button class="btn soft" type="button" data-pa="doc"><svg class="ico" viewBox="0 0 16 16"><use href="#i-book"/></svg>直接识别讲义 / 题库文档导入</button>
     </div>`,
    {
      onMount(box) {
        box.querySelector('[data-pa="copy-prompt"]').onclick = async (e) => {
          const b = e.currentTarget;
          try {
            await navigator.clipboard.writeText(promptText);
            b.textContent = '已复制！直接粘贴给你的 Agent 即可';
            toast(`已复制「${exam.title}」Agent 制作指令（id=${exam.subject}）`, 'ok', 4200);
          } catch (_) {
            // fallback textarea copy
            const ta = document.createElement('textarea');
            ta.value = promptText;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            b.textContent = '已复制！直接粘贴给你的 Agent 即可';
            toast(`已复制「${exam.title}」Agent 制作指令（id=${exam.subject}）`, 'ok', 4200);
          }
        };
        box.querySelector('[data-pa="zip"]').onclick = async (e) => {
          closeModal();
          await doImport('zip', e.currentTarget);
        };
        box.querySelector('[data-pa="doc"]').onclick = async () => {
          closeModal();
          await runConvert($('#btn-convert'));
        };
      },
    }
  );
}

function onlineCard(it, idx = 0) {
  const available = hasCatalogUpdate(it);
  const older = it.versionOrder < 0;
  const label = available ? '更新' : older ? '本地版本较新' : it.localVersion ? '重新下载' : '下载导入';
  const color = subjectColor(it, idx + 2);
  return `
    <div class="arc" data-catalog-id="${esc(it.id)}" style="--arc-accent:${esc(color)};--c:${esc(color)};${artVar(it.id, it.title)}">
      <button class="arc-head" type="button" aria-expanded="false" title="展开在线存档信息">
        <span class="arc-art"></span>
        <span class="arc-title">${esc(it.title || it.id)}</span>
        ${available ? '<span class="tag bad">可更新</span>' : it.localVersion ? '<span class="tag plain">已安装</span>' : ''}
        <span class="arc-badge">${it.version ? 'v' + esc(it.version) : '在线'}</span>
        <span class="arc-chev"><svg class="ico" viewBox="0 0 16 16"><use href="#i-chevron"/></svg></span>
      </button>
      <div class="arc-body">
        <div class="sub">${esc(it.subtitle || '')}</div>
        <div class="nums">${it.notes ? `<span>${esc(it.notes)}</span>` : ''}</div>
        <div class="meta">
          <span class="tag plain">${it.size ? Math.round(it.size / 1024) + ' KB' : '在线'}</span>
          <span>${esc(it.updatedAt || '')}</span>
          <div class="acts"><button class="btn sm${available ? ' primary' : ''}" type="button" data-catalog-download ${older || !it.url ? 'disabled' : ''}>${label}</button></div>
        </div>
      </div>
    </div>`;
}

export function renderLibrarySide(archives, activeId, screen='library') {
  const side = document.getElementById('side');
  if (!side) return;
  side.hidden = false;

  const courses = archives.map((a, i) => `
    <a href="#/course/${encodeURIComponent(a.id)}" class="course-shortcut${screen==='course'&&a.id===activeId?' on':''}" title="${esc(a.title)}" style="--c:${esc(subjectColor(a, i))};${artVar(a.id, a.title)}">
      <span class="course-art"></span>
      <span class="t">${esc(a.title)}</span>
    </a>`).join('');
  side.innerHTML = `
    <div class="side-heading"><strong>再捞我一下</strong><small>学习空间</small></div>
    <a href="#/" class="${screen==='library'?'on':''}" title="我的课程"><svg class="ico" viewBox="0 0 16 16"><use href="#i-grid"/></svg>我的课程<span class="n">${archives.length}</span></a>
    <a href="#/practice" title="专项练习" class="${screen==='practice'?'on':''}"><svg class="ico" viewBox="0 0 16 16"><use href="#i-list"/></svg>专项练习</a>
    <a href="#/records" title="学习记录" class="${screen==='records'?'on':''}"><svg class="ico" viewBox="0 0 16 16"><use href="#i-clock"/></svg>学习记录</a>
    <a href="#/annotations" class="${screen==='annotations'?'on':''}" title="我的批注"><svg class="ico" viewBox="0 0 16 16"><use href="#i-pencil"/></svg>我的批注</a>
    <a href="#/settings" title="设置"><svg class="ico" viewBox="0 0 16 16"><use href="#i-sliders"/></svg>设置</a>
    ${courses ? `<div class="grp">课程</div>${courses}` : ''}
    <div class="side-foot">本地存储 · v${esc(state.version || '')}</div>`;
}

export async function render({ tab = 'local' } = {}) {
  const seq = ++renderId;
  document.title = '再捞我一下';
  const main = document.getElementById('main');
  main.className = 'main scroll';
  App.setCrumbs('<b>再捞我一下</b>');
  const archives = state.archives || [];
  let recentId = state.archiveId;
  if (!recentId) {
    try { recentId = localStorage.getItem('fuyan.lastArchive') || ''; } catch (_) {}
  }
  const recent = archives.find((a) => a.id === recentId) || archives[0];
  let progress = null;
  if (recent) {
    try { progress = await api.study(recent.id); } catch (_) {}
  }
  if (seq !== renderId) return;
  const totalQ = archives.reduce((n, a) => n + ((a.quiz && a.quiz.total) || 0), 0);
  const today = new Date().toLocaleDateString('sv-SE');
  const configured = state.config?.ui?.exams;
  const exams = (Array.isArray(configured) ? configured : [])
    .filter((e) => e?.subject && e.title && typeof e.date === 'string'
      && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const examByArchive = new Map();
  let orderNo = recent ? 2 : 1;
  const examTiles = exams.map((exam) => {
    const archive = archives.find((a) => a.id === exam.subject)
      || archives.find((a) => resolveSubjectKey(a.id, a.title) === exam.subject);
    if (!archive) return pendingExamTile(exam);
    examByArchive.set(archive.id, exam);
    return archive === recent ? '' : card(archive, archives.indexOf(archive), orderNo++, exam);
  });
  const otherTiles = archives
    .filter((a) => a !== recent && !examByArchive.has(a.id))
    .map((a) => card(a, archives.indexOf(a), orderNo++));
  const bentoHtml = recent || exams.length
    ? `<div class="bento-board">
        ${recent ? heroTile(recent, archives.indexOf(recent), progress, examByArchive.get(recent.id)) : ''}
        ${examTiles.join('')}
        ${otherTiles.join('')}
        <button class="tile-add" type="button" id="tile-add-btn">
          <span class="tile-add-ic"><svg class="ico" viewBox="0 0 16 16"><use href="#i-plus"/></svg></span>
          <b>导入新课程</b>
          <span>存档包 · 链接 · 讲义识别</span>
        </button>
      </div>`
    : `<div class="lib-empty"><div class="big">还没有存档</div>
         <p>选择一份复习资料，或导入已有的课程存档包。</p></div>`;

  main.innerHTML = `<div class="wrap lib-wrap">
    <header class="lib-header">
      <div class="lib-title-group">
        <h1>我的课程</h1>
        <p>${archives.length} 门课程 · ${totalQ} 道题${exams.length ? ` · ${exams.length} 场待考` : ''}</p>
      </div>
      <div class="lib-head-right">
        <div class="lib-seg" role="tablist" aria-label="存档来源">
          <button class="seg-btn${tab === 'local' ? ' on' : ''}" type="button" role="tab" aria-selected="${tab === 'local'}" data-tab="local">本地 <span>${archives.length}</span></button>
          <button class="seg-btn${tab === 'online' ? ' on' : ''}" type="button" role="tab" aria-selected="${tab === 'online'}" data-tab="online">在线 <span id="online-tab-count">·</span></button>
        </div>
        <div class="lib-head-acts" id="convert-card">
          <button class="btn sm" type="button" id="btn-convert">导入资料</button>
          <button class="btn sm primary" type="button" id="btn-import-open"><svg class="ico" viewBox="0 0 16 16"><use href="#i-plus"/></svg>导入存档</button>
        </div>
      </div>
    </header>
    <div id="tab-local" ${tab === 'online' ? 'hidden' : ''}>${bentoHtml}</div>
    <div id="tab-online" ${tab === 'local' ? 'hidden' : ''}>
      <div class="col-head"><h3>GitHub 在线存档</h3><span>作者发布</span></div>
      <div id="online-catalog"></div>
    </div>
  </div>`;

  renderLibrarySide(archives, recent ? recent.id : '');
  for(const link of document.querySelectorAll('#side a')){
    const label=link.title || link.textContent.trim();
    link.title=label;
    link.setAttribute('aria-label',label);
  }

  main.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.onclick = () => {
      const tab = btn.dataset.tab;
      main.querySelectorAll('[data-tab]').forEach((b) => {
        const on = b === btn;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      $('#tab-local').hidden = tab !== 'local';
      $('#tab-online').hidden = tab !== 'online';
    };
  });

  const btnConvert = $('#btn-convert');
  if (btnConvert) btnConvert.onclick = () => runConvert(btnConvert);
  const btnImportOpen = $('#btn-import-open');
  if (btnImportOpen) btnImportOpen.onclick = () => openImportModal();
  const tileAddBtn = $('#tile-add-btn');
  if (tileAddBtn) tileAddBtn.onclick = () => openImportModal();
  bindCards(main);

  loadCatalog();
}

async function runConvert(btn) {
  const old = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '识别中…'; }
  try {
    const r = await api.convertPick();
    if (r.canceled) return;
    const count = r.questionCount
      ? `识别出 ${r.questionCount} 道题${r.practiceCount < r.questionCount ? `，其中 ${r.practiceCount} 道可判分或对照答案` : ''}`
      : '已导入为讲义';
    toast(`「${r.title}」${count}`, 'ok', 4000);
    await App.reloadArchives();
    App.go('#/read/' + encodeURIComponent(r.id));
  } catch (e) {
    toast(e.message || '转化失败', 'bad', 6000);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = old; }
  }
}

function openImportModal() {
  openModal(
    `<h3>导入新课程或资料</h3>
     <p class="sub">支持已打包的 <code>.zip</code> 课程存档，或直接识别你的讲义 / 题库文件。</p>
     <div class="btns" style="display:flex;flex-direction:column;gap:8px">
       <button class="btn" data-imp="zip"><svg class="ico" viewBox="0 0 16 16"><use href="#i-plus"/></svg>选择本地存档包（.zip）</button>
       <button class="btn" data-imp="url"><svg class="ico" viewBox="0 0 16 16"><use href="#i-link"/></svg>从网络链接导入（.zip 直链）</button>
       <button class="btn soft" data-imp="doc"><svg class="ico" viewBox="0 0 16 16"><use href="#i-book"/></svg>识别讲义或题库文档（Word / MD / PDF）</button>
     </div>`,
    {
      onMount(box) {
        box.querySelector('[data-imp=zip]').onclick = async (e) => {
          closeModal();
          await doImport('zip', e.currentTarget);
        };
        box.querySelector('[data-imp=url]').onclick = () => {
          closeModal();
          openUrlImport();
        };
        box.querySelector('[data-imp=doc]').onclick = async () => {
          closeModal();
          await runConvert($('#btn-convert'));
        };
      },
    }
  );
}

/** 在线存档库（GitHub 上的 archives.json） */
async function loadCatalog() {
  const host = $('#online-catalog');
  if (!host) return;
  host.innerHTML = '<div class="col-empty">正在读取在线存档库…</div>';
  try {
    const r = await api.catalog();
    if (!host.isConnected) return;
    if (!r.configured) {
      host.innerHTML = `<div class="col-empty">还没有配置在线存档库。<br>在设置里填入 archives.json 地址即可。</div>`;
      return;
    }
    $('#online-tab-count').textContent = String(r.items.length);
    if (!r.items.length) {
      host.innerHTML = `<div class="col-empty">作者还没有发布在线存档。</div>`;
      return;
    }
    host.innerHTML = `<div class="lib-grid online-grid">${r.items.map((it, idx) => onlineCard(it, idx)).join('')}</div>`;
    bindArcToggles(host);
    const entries = new Map(r.items.map((it) => [it.id, it]));
    const localButtons = new Map();
    $('#tab-local').querySelectorAll('.tile[data-id]').forEach((tile) => {
      const entry = entries.get(tile.dataset.id);
      const button = $('.tile-update', tile);
      button.hidden = !hasCatalogUpdate(entry);
      if (button.hidden) return;
      button.title = `v${entry.localVersion} → v${entry.version}`;
      button.setAttribute('aria-label', `更新${entry.title || tile.dataset.title}到 v${entry.version}`);
      localButtons.set(entry.id, button);
    });
    host.querySelectorAll('[data-catalog-id]').forEach((card) => {
      const entry = entries.get(card.dataset.catalogId);
      const onlineButton = $('[data-catalog-download]', card);
      if (onlineButton.disabled) return;
      bindCatalogDownload(entry, [onlineButton, localButtons.get(entry.id)].filter(Boolean));
    });
  } catch (e) {
    if (!host.isConnected) return;
    host.innerHTML = `<div class="col-empty">${esc(e.data?.message || `读取在线存档库失败：${e.message || '网络不可用'}`)}<br>
      <button class="btn sm" id="catalog-retry" style="margin-top:8px">重试</button></div>`;
    $('#catalog-retry', host).onclick = loadCatalog;
  }
}

function hasCatalogUpdate(entry) {
  return entry?.versionOrder > 0 && Boolean(entry.url);
}

function bindCatalogDownload(entry, buttons) {
  const labels = buttons.map((button) => button.textContent);
  const update = hasCatalogUpdate(entry);
  const setBusy = (busy) => buttons.forEach((button, i) => {
    button.disabled = busy;
    button.textContent = busy ? (update ? '更新中…' : '下载中…') : labels[i];
  });
  const pending = catalogDownloads.get(entry.id);
  if (pending) {
    setBusy(true);
    void pending.then(() => setBusy(false));
  }
  for (const button of buttons) {
    button.onclick = async (e) => {
      e.stopPropagation();
      if (catalogDownloads.has(entry.id) || !entry.version) return;
      const previous=entry.localVersion ?? null;
      const expected={id:entry.id,version:entry.version,previous};
      if (previous && !await confirmDialog(update?'更新课程？':'重新下载课程？',
        '「'+entry.title+'」 v'+previous+' → v'+entry.version+'。替换前将备份课程，学习记录与批注保留。',{okText:update?'更新':'重新下载'})) return;
      if (catalogDownloads.has(entry.id) || !button.isConnected) return;
      setBusy(true);
      const download = api.importUrl(entry.url, expected)
        .then(async (res) => {
          await App.reloadArchives();
          toast(`已${update ? '更新' : '导入'}「${res.manifest.title}」${update ? ` · v${res.manifest.version}` : ''}`, 'ok');
          if ($('#online-catalog')) {
            await render({ tab: $('#tab-online').hidden ? 'local' : 'online' });
          }
        })
        .catch((error) => toast(error.message, 'bad', 5000))
        .finally(() => {
          catalogDownloads.delete(entry.id);
          setBusy(false);
        });
      catalogDownloads.set(entry.id, download);
    };
  }
}

async function doImport(kind, btn) {
  if (kind === 'url') return openUrlImport();
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = '等待选择…';
  try {
    const r = await api.pickImport('zip');
    if (r.canceled) return;
    toast(`已导入「${r.manifest.title}」`, 'ok');
    await App.reloadArchives();
    await render();
  } catch (e) {
    toast(e.message, 'bad', 4200);
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

function openUrlImport(prefill = '') {
  openModal(
    `<h3>从链接导入</h3>
     <p class="sub">GitHub Releases / 对象存储 / 任何 http(s) 直链，文件需是 <code>.zip</code> 存档包。</p>
     <label class="field"><span>存档包地址</span>
       <input id="url-input" type="text" placeholder="https://github.com/…/传染病学_v1.3.0_infectious.zip" value="${esc(prefill)}">
     </label>
     <div class="foot"><button class="btn" data-u="cancel">取消</button>
       <button class="btn primary" data-u="go">下载并导入</button></div>`,
    {
      onMount(box) {
        const input = box.querySelector('#url-input');
        const go = box.querySelector('[data-u=go]');
        box.querySelector('[data-u=cancel]').onclick = closeModal;
        const run = async () => {
          const url = input.value.trim();
          if (!/^https?:\/\//i.test(url)) return toast('请填写 http(s) 链接', 'bad');
          go.disabled = true;
          go.textContent = '下载中…';
          try {
            const r = await api.importUrl(url);
            toast(`已导入「${r.manifest.title}」`, 'ok');
            closeModal();
            await App.reloadArchives();
            await render();
          } catch (e) {
            go.disabled = false;
            go.textContent = '下载并导入';
            toast(e.message, 'bad', 5000);
          }
        };
        go.onclick = run;
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
      },
    }
  );
}

/* ---------------------------------------------------------------- 更多 */
function bindArcToggles(root) {
  root.querySelectorAll('.arc-head').forEach((h) => {
    h.onclick = (e) => {
      e.stopPropagation();
      const arc = h.closest('.arc');
      const open = arc.classList.toggle('open');
      h.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
  });
}

function bindCards(root) {
  bindArcToggles(root);
  root.querySelectorAll('.arc.tile[data-id]').forEach((tile) => {
    const resume=tile.querySelector('[data-resume]');
    if(resume)resume.onclick=()=>App.go('#/read/'+encodeURIComponent(tile.dataset.id));
    const launch = () => {
      const id = tile.dataset.id;
      if (!id) return;
      App.expandTo(tile, `#/course/${encodeURIComponent(id)}`, {
        id,
        title: tile.dataset.title || '',
        color: tile.dataset.color || '',
      });
    };
    tile.onclick = (e) => {
      if (e.target.closest('button')) return;
      launch();
    };
    tile.onkeydown = (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === tile) {
        e.preventDefault();
        launch();
      }
    };
  });
  root.querySelectorAll('.tile-exam[data-pending-subject]').forEach((tile) => {
    const openPending = () => openPendingExamModal({
      subject: tile.dataset.pendingSubject || '',
      title: tile.dataset.pendingTitle || '',
      date: tile.dataset.pendingDate || '',
      period: tile.dataset.pendingPeriod || '',
    });
    tile.onclick = openPending;
    tile.onkeydown = (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === tile) {
        e.preventDefault();
        openPending();
      }
    };
  });
  root.querySelectorAll('[data-expand-read]').forEach((btn) => {
    btn.onclick = (e) => {
      e.preventDefault();
      const id = btn.dataset.expandRead;
      const cardEl = btn.closest('.continue-card');
      App.expandTo(cardEl, `#/read/${encodeURIComponent(id)}`, {
        id,
        title: cardEl?.dataset.title || '',
        color: cardEl?.dataset.color || '',
      });
    };
  });
  root.querySelectorAll('[data-open]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); App.go(`#/read/${b.dataset.open}`); };
  });
  root.querySelectorAll('[data-quiz]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); if (!b.disabled) App.go(`#/quiz/${b.dataset.quiz}`); };
  });
  root.querySelectorAll('[data-more]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); openMore(b.dataset.more); };
  });
}

function findArchive(id) {
  return (state.archives || []).find((a) => a.id === id) || {};
}

function openMore(id) {
  const m = findArchive(id);
  openModal(
    `<h3>${esc(m.title)}</h3><p class="sub">${esc(m.subtitle || '')} · v${esc(m.version || '')}</p>
     <div class="btns" style="display:flex;flex-direction:column;gap:8px">
       <button class="btn" data-a="open">打开阅读</button>
       <button class="btn" data-a="quiz" ${m.quiz && m.quiz.total ? '' : 'disabled'}>开始刷题</button>
       <button class="btn" data-a="notes">批注管理</button>
       <button class="btn" data-a="export">导出存档包（.zip）</button>
       <button class="btn danger" data-a="delete">删除存档</button>
     </div>`,
    {
      onMount(box) {
        box.querySelector('[data-a=open]').onclick = () => { closeModal(); App.go(`#/read/${id}`); };
        box.querySelector('[data-a=quiz]').onclick = () => { closeModal(); App.go(`#/quiz/${id}`); };
        box.querySelector('[data-a=notes]').onclick = () => { closeModal(); App.go(`#/notes/${id}`); };
        box.querySelector('[data-a=export]').onclick = async () => {
          const b = box.querySelector('[data-a=export]');
          b.disabled = true; b.textContent = '正在打包…';
          try {
            const r = await api.exportArchive(id);
            b.textContent = '已导出';
            toast('已导出：' + r.zip, 'ok', 4000);
            api.reveal(r.zip).catch(() => {});
          } catch (e) {
            b.disabled = false; b.textContent = '导出存档包（.zip）';
            toast(e.message, 'bad');
          }
        };
        box.querySelector('[data-a=delete]').onclick = async () => {
          closeModal();
          const ok = await confirmDialog('删除存档？', `「${m.title}」的内容与题库会被删除；批注与进度会保留，并在删除前自动备份一份。`, { okText: '删除', danger: true });
          if (!ok) return;
          try {
            await api.deleteArchive(id);
            if (state.archiveId === id) {
              state.archiveId = '';
              state.questions = [];
              state.notes = [];
              state.progress = null;
            }
            App.updateHeader();
            toast('已删除（批注与备份保留）', 'ok');
            await App.reloadArchives();
            await render();
          } catch (e) { toast(e.message, 'bad'); }
        };
      },
    }
  );
}

export function destroy() { renderId++; }
