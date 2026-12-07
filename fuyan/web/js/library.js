/* 再捞我一下 · 存档库 */
import { state, $, esc, fmtDate, toast, openModal, closeModal, confirmDialog } from './core.js';
import { api } from './api.js';
import { App } from './app.js';
import { subjectArtSvg, subjectArtUrl } from './subject-art.js';

function statLine(m) {
  const parts = [];
  const nav = m.nav || [];
  for (const n of nav) {
    if (n.count) parts.push(`<span><b>${n.count}</b>${esc(n.title)}</span>`);
    if (parts.length >= 3) break;
  }
  if (m.quiz && m.quiz.total) parts.push(`<span><b>${m.quiz.total}</b>题库</span>`);
  return parts.join('') || '<span class="muted">无统计</span>';
}

function sourceLabel(m) {
  const s = m.source || {};
  if (s.kind === 'quark') return '历史导入（旧网盘通道）';
  return `本地导入${s.file ? ' · ' + esc(s.file) : ''}`;
}

/* 学科线稿图标：文件名 = 存档 id，放在 /brand/subjects/。
   新增一门课时把 id 加进 SUBJECT_ART 并放同名 SVG；未收录的用 default.svg。
   设计规则见 docs/06-器官线稿图标实验.md。 */
const artVar = (id) => `--art:url('${subjectArtUrl(id)}')`;

const SUBJECT_COLORS = ['#A2534A', '#3F8279', '#5A63C4', '#A9813C', '#8068A8', '#4F8563', '#B4645C', '#4E7A96'];
const SUBJECT_ACCENTS = { digestive: '#A2534A', infectious: '#3F8279' };
function colorHash(id) {
  let h = 0;
  for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SUBJECT_COLORS[h % SUBJECT_COLORS.length];
}
function subjectColor(a, index = 0) {
  if (!a) return SUBJECT_COLORS[0];
  if (SUBJECT_ACCENTS[a.id]) return SUBJECT_ACCENTS[a.id];
  if (a.accent && !/^#b4552d$/i.test(a.accent)) return a.accent;
  return colorHash(a.id || index);
}

function card(m, index = 0) {
  const color = subjectColor(m, index);
  const qTotal = (m.quiz && m.quiz.total) || 0;
  return `<article class="arc tile" data-id="${esc(m.id)}" data-color="${esc(color)}" data-title="${esc(m.title)}" tabindex="0" role="button" aria-label="打开 ${esc(m.title)}" style="--arc-accent:${esc(color)};--c:${esc(color)};">
    <div class="tile-stage">
      <div class="tile-top">
        <span class="tile-ver">v${esc(m.version || '')}</span>
        <div class="tile-acts">
          ${qTotal ? `<button class="tile-btn" type="button" data-quiz="${esc(m.id)}" title="开始刷题">刷题</button>` : ''}
          <button class="tile-btn icon" type="button" data-more="${esc(m.id)}" title="更多操作"><svg class="ico" viewBox="0 0 16 16"><use href="#i-more"/></svg></button>
        </div>
      </div>
      <div class="tile-art">${subjectArtSvg(m.id)}</div>
    </div>
    <div class="tile-dock">
      <div class="tile-title">${esc(m.title)}</div>
      <div class="tile-sub">${esc(m.subtitle || sourceLabel(m))}</div>
      <div class="tile-foot">
        <div class="tile-nums">${statLine(m)}</div>
        <span class="tile-go" aria-hidden="true">→</span>
      </div>
    </div>
  </article>`;
}

function onlineCard(it, idx = 0) {
  const installed = (state.archives || []).some((a) => a.id === it.id);
  const color = subjectColor(it, idx + 2);
  return `
    <div class="arc" data-catalog-id="${esc(it.id)}" style="--arc-accent:${esc(color)};--c:${esc(color)};${artVar(it.id)}">
      <button class="arc-head" type="button" aria-expanded="false" title="展开在线存档信息">
        <span class="arc-art"></span>
        <span class="arc-title">${esc(it.title || it.id)}</span>
        ${installed ? '<span class="tag plain">已安装</span>' : ''}
        <span class="arc-badge">${it.version ? 'v' + esc(it.version) : '在线'}</span>
        <span class="arc-chev"><svg class="ico" viewBox="0 0 16 16"><use href="#i-chevron"/></svg></span>
      </button>
      <div class="arc-body">
        <div class="sub">${esc(it.subtitle || '')}</div>
        <div class="nums">${it.notes ? `<span>${esc(it.notes)}</span>` : ''}</div>
        <div class="meta">
          <span class="tag plain">${it.size ? Math.round(it.size / 1024) + ' KB' : '在线'}</span>
          <span>${esc(it.updatedAt || '')}</span>
          <div class="acts"><button class="btn sm" data-curl='${esc(JSON.stringify(it.url || ''))}'>${installed ? '重新下载' : '下载导入'}</button></div>
        </div>
      </div>
    </div>`;
}

function renderLibrarySide(archives, activeId) {
  const side = document.getElementById('side');
  if (!side) return;
  side.hidden = false;
  const recent = archives.find((a) => a.id === activeId) || archives[0];
  const courses = archives.map((a, i) => `
    <a href="#/read/${encodeURIComponent(a.id)}" class="${a.id === activeId ? 'on' : ''}" title="${esc(a.title)}" style="--c:${esc(subjectColor(a, i))};${artVar(a.id)}">
      <span class="course-art"></span>
      <span class="t">${esc(a.title)}</span>
    </a>`).join('');
  side.innerHTML = `
    <div class="grp">库</div>
    <a href="#/" class="on"><svg class="ico" viewBox="0 0 16 16"><use href="#i-grid"/></svg>存档库<span class="n">${archives.length}</span></a>
    ${recent ? `<a href="#/read/${encodeURIComponent(recent.id)}"><svg class="ico" viewBox="0 0 16 16"><use href="#i-clock"/></svg>最近学习</a>
    <a href="#/notes/${encodeURIComponent(recent.id)}"><svg class="ico" viewBox="0 0 16 16"><use href="#i-pencil"/></svg>批注</a>` : ''}
    <a href="#/settings"><svg class="ico" viewBox="0 0 16 16"><use href="#i-sliders"/></svg>设置</a>
    ${courses ? `<div class="grp">课程</div>${courses}` : ''}
    <div class="side-foot">本地优先<br>v${esc(state.version || '')}</div>`;
}

export async function render() {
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
    try { progress = (await api.getProgress(recent.id)).progress; } catch (_) {}
  }
  const totalQ = archives.reduce((n, a) => n + ((a.quiz && a.quiz.total) || 0), 0);
  const doneQ = progress && progress.quiz && progress.quiz.records ? Object.keys(progress.quiz.records).length : 0;
  const readAnchor = progress && progress.read ? progress.read.anchor : '';
  const readNav = recent ? (recent.nav || []).find((n) => n.sectionId === readAnchor) : null;
  const accent = subjectColor(recent, archives.indexOf(recent));
  const recentStats = recent ? statLine(recent) : '';
  const donePct = recent && recent.quiz && recent.quiz.total ? Math.min(100, Math.round(doneQ / recent.quiz.total * 100)) : 0;
  const continueCard = recent ? `
    <div class="continue-card" data-id="${esc(recent.id)}" data-color="${esc(accent)}" data-title="${esc(recent.title)}">
      <div class="continue-cover" style="--c:${esc(accent)};${artVar(recent.id)}">
        <span class="cc-art"></span>
      </div>
      <div class="continue-body">
        <div class="kicker">继续学习</div>
        <h2>${esc(recent.title)}</h2>
        <p class="cc-sub">${esc(recent.subtitle || '')}</p>
        <div class="cc-stats">${recentStats || ''}</div>
        ${recent.quiz && recent.quiz.total ? `<div class="cc-progress-row">
          <div class="cc-progress"><span style="width:${donePct}%"></span></div>
          <em>${donePct}%</em>
        </div>` : ''}
        <div class="cc-foot">
          <span>${readNav ? '上次读到《' + esc(readNav.title) + '》' : '还没开始阅读'}${recent.quiz && recent.quiz.total ? ` · 已做 ${doneQ} / ${recent.quiz.total} 题` : ''}</span>
        </div>
      </div>
      <a class="btn primary" href="#/read/${encodeURIComponent(recent.id)}" data-expand-read="${esc(recent.id)}">继续阅读</a>
    </div>` : '';
  main.innerHTML = `<div class="wrap">
    <div class="lib-hero">
      <h1>我的存档</h1>
      <p>${archives.length} 门课程 · ${totalQ} 道题。继续上次的进度，或导入一份新资料。</p>
    </div>
    ${continueCard}
    <div class="lib-bar">
      <button class="btn soft" data-import="zip"><svg class="ico" viewBox="0 0 16 16"><use href="#i-plus"/></svg>导入存档包</button>
      <button class="btn" data-import="url"><svg class="ico" viewBox="0 0 16 16"><use href="#i-link"/></svg>从链接导入</button>
      <span class="spacer"></span>
      <span class="muted small">共 ${archives.length} 个存档</span>
    </div>
    <div class="convert-card" id="convert-card">
      <div class="convert-ic" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 20h16"/>
        </svg>
      </div>
      <div class="convert-txt">
        <b>导入资料</b>
        <span>选择你的讲义或题库。识别出的题目会单独展示，原文也能继续阅读。</span>
      </div>
      <button class="btn soft" id="btn-convert">选择文件</button>
    </div>
    <section class="lib-section">
      <div class="col-head"><h3>本地存档</h3><span>${archives.length} 门</span></div>
      ${archives.length ? `<div class="lib-bento">${archives.map((m, i) => card(m, i)).join('')}</div>`
        : `<div class="lib-empty"><div class="big">还没有存档</div>
           <p>选择一份复习资料，或导入已有的课程存档包。</p></div>`}
    </section>
    <section class="lib-section">
      <div class="col-head"><h3>GitHub 在线存档</h3><span>作者发布</span></div>
      <div id="online-catalog"></div>
    </section>
  </div>`;

  renderLibrarySide(archives, recent ? recent.id : '');
  main.querySelectorAll('[data-import]').forEach((b) => {
    b.onclick = () => doImport(b.dataset.import, b);
  });
  const btnConvert = $('#btn-convert');
  if (btnConvert) {
    btnConvert.onclick = async () => {
      const old = btnConvert.textContent;
      btnConvert.disabled = true;
      btnConvert.textContent = '正在识别资料…';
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
        btnConvert.disabled = false;
        btnConvert.textContent = old;
      }
    };
  }
  bindCards(main);

  loadCatalog();
}

/** 在线存档库（GitHub 上的 archives.json） */
async function loadCatalog() {
  const host = $('#online-catalog');
  if (!host) return;
  host.innerHTML = '<div class="col-empty">正在读取在线存档库…</div>';
  try {
    const r = await api.catalog();
    if (!r.configured) {
      host.innerHTML = `<div class="col-empty">还没有配置在线存档库。<br>在设置里填入 archives.json 地址即可。</div>`;
      return;
    }
    if (!r.ok) {
      host.innerHTML = `<div class="col-empty">读取在线存档库失败：${esc(r.message || '未知错误')}<br>
        <button class="btn sm" id="catalog-retry" style="margin-top:8px">重试</button></div>`;
      const rb = $('#catalog-retry');
      if (rb) rb.onclick = () => loadCatalog();
      return;
    }
    if (!r.items.length) {
      host.innerHTML = `<div class="col-empty">作者还没有发布在线存档。</div>`;
      return;
    }
    host.innerHTML = `<div class="lib-grid online-grid">${r.items.map((it, idx) => onlineCard(it, idx)).join('')}</div>`;
    bindArcToggles(host);
    host.querySelectorAll('[data-curl]').forEach((b) => {
      b.onclick = async (e) => {
        e.stopPropagation();
        const url = JSON.parse(b.dataset.curl);
        if (!url) return toast('这个条目没有下载地址', 'bad');
        b.disabled = true;
        b.textContent = '下载中…';
        try {
          const res = await api.importUrl(url);
          toast(`已导入「${res.manifest.title}」`, 'ok');
          await App.reloadArchives();
          await render();
        } catch (e) {
          b.disabled = false;
          b.textContent = '下载导入';
          toast(e.message, 'bad', 5000);
        }
      };
    });
  } catch (e) {
    host.innerHTML = `<div class="col-empty">读取在线存档库失败：${esc(e.message || '网络不可用')}<br>
      <button class="btn sm" id="catalog-retry" style="margin-top:8px">重试</button></div>`;
    const rb = $('#catalog-retry');
    if (rb) rb.onclick = () => loadCatalog();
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
  root.querySelectorAll('.arc.tile').forEach((tile) => {
    const launch = () => {
      const id = tile.dataset.id;
      if (!id) return;
      App.expandTo(tile, `#/read/${encodeURIComponent(id)}`, {
        id,
        title: tile.dataset.title || '',
        color: tile.dataset.color || '',
      });
    };
    tile.onclick = (e) => {
      if (e.target.closest('[data-quiz],[data-more]')) return;
      launch();
    };
    tile.onkeydown = (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === tile) {
        e.preventDefault();
        launch();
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

export function destroy() {}
