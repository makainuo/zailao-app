'use strict';

let homeUpdate;
let homeUpdatePoll;
let homeUpdateRequest = 0;
let refreshUpdateDialog;

window.zailaoPaintUpdateBanner = () => {
  const banner = document.querySelector('.update-banner');
  if (!banner) return;
  banner.hidden = !homeUpdate?.version;
  if (banner.hidden) return;
  const ready = homeUpdate.phase === 'ready';
  const revision = homeUpdate.version + ':' + ready;
  if (banner.dataset.revision === revision) return;
  const copy = element('div');
  copy.append(element('strong', '', '发现新版 v' + homeUpdate.version));
  if (ready) copy.append(element('p', '', '更新包已下载。'));
  banner.replaceChildren(copy, button('查看更新', openAppUpdate, 'button primary'));
  banner.dataset.revision = revision;
};

function syncUpdateBanner(model) {
  homeUpdate = model;
  window.zailaoPaintUpdateBanner();
}

async function refreshUpdateBanner() {
  clearTimeout(homeUpdatePoll);
  const request = ++homeUpdateRequest;
  try {
    const model = await api('updates/status');
    if (request !== homeUpdateRequest) return;
    syncUpdateBanner(model);
    if (model.phase === 'checking' || model.phase === 'downloading') {
      homeUpdatePoll = setTimeout(refreshUpdateBanner, 350);
    }
  } catch (_) {
    // The course library remains available during background checks.
  }
}

window.zailaoAppForeground = () => {
  refreshUpdateBanner();
  refreshUpdateDialog?.();
  loadCatalog({ automatic: true });
};

function openAppUpdate() {
  if (document.querySelector('dialog[open]')) return;
  const dialog = element('dialog', 'panel-dialog');
  dialog.setAttribute('aria-label', '应用更新');
  const panel = element('section', 'settings-panel update-panel');
  const header = element('header', 'dialog-head');
  header.append(element('h2', '', '应用更新'), button('关闭', () => dialog.close()));
  const versions = element('p', 'update-version muted');
  const status = element('p', 'update-status', '正在读取版本…');
  status.setAttribute('role', 'status');
  const progress = element('progress');
  progress.setAttribute('aria-label', '更新下载进度');
  progress.hidden = true;
  const actions = element('div', 'update-actions');
  panel.append(header, versions, status, progress, actions);
  dialog.append(panel);
  document.body.append(dialog);

  let timer;
  let renderedPhase;
  const percent = model => model.size ? Math.min(100, Math.floor(model.received * 100 / model.size)) : 0;

  function paint(model) {
    if (!dialog.open) return;
    syncUpdateBanner(model);
    clearTimeout(timer);
    const download = model.phase === 'downloading';
    versions.textContent = '当前版本 v' + model.current + (model.version ? ' · 新版 v' + model.version : '');
    progress.hidden = !download;
    progress.max = model.size || 1;
    progress.value = model.received;
    const labels = {
      idle: '可从 GitHub 检查安卓新版。',
      checking: '正在检查更新…',
      current: '已是最新版本。',
      available: '新版可下载。',
      downloading: '正在下载 ' + percent(model) + '%',
      ready: '下载和校验完成。请在安卓系统中确认安装。',
    };
    const description = model.phase === 'error' ? model.error : labels[model.phase];
    if (status.textContent !== description) status.textContent = description;
    if (renderedPhase !== model.phase) {
      renderedPhase = model.phase;
      actions.replaceChildren();
      if (model.phase === 'available' || (model.phase === 'error' && model.version)) {
        actions.append(button('下载更新', () => request('download'), 'button primary'));
      } else if (model.phase === 'ready') {
        const install = button('安装更新', () => {
          install.disabled = true;
          request('install').finally(() => { install.disabled = false; });
        }, 'button primary');
        actions.append(install);
      }
      if (['idle', 'current', 'error'].includes(model.phase)) {
        actions.append(button('检查更新', () => request('check'), model.version ? 'button' : 'button primary'));
      }
    }
    if (download || model.phase === 'checking') timer = setTimeout(refresh, 300);
  }

  function failed(error) {
    if (!dialog.open) return;
    status.textContent = error.message || '暂时无法更新，请重试。';
    progress.hidden = true;
    renderedPhase = '';
    actions.replaceChildren(button('重试', refresh, 'button primary'));
  }

  async function request(action) {
    try {
      const model = await api('updates/' + action, 'POST');
      if (action !== 'install') paint(model);
    } catch (error) {
      failed(error);
    }
  }

  async function refresh() {
    try {
      const model = await api('updates/status');
      if (!dialog.open) return;
      paint(model);
      if (model.phase === 'idle') await request('check');
    } catch (error) {
      failed(error);
    }
  }

  window.zailaoUpdateNotice = message => {
    if (dialog.open) status.textContent = message;
    else flash(message);
  };
  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    dialog.remove();
    refreshUpdateDialog = undefined;
    window.zailaoUpdateNotice = flash;
    refreshUpdateBanner();
  }, { once: true });
  dialog.showModal();
  refreshUpdateDialog = refresh;
  refresh();
}

refreshUpdateBanner();
