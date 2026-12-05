/* macOS 适配：窄窗口给侧栏一个开关（app.css 在 <=760px 会把 .side 移出画布） */
(function () {
  function init() {
    const side = document.getElementById('side');
    const navbtns = document.querySelector('.navbtns');
    if (!side || !navbtns) return;
    if (document.getElementById('mac-menu')) return;

    const btn = document.createElement('button');
    btn.id = 'mac-menu';
    btn.className = 'tool icon mac-menu';
    btn.type = 'button';
    btn.title = '菜单';
    btn.innerHTML = '<svg class="ico" viewBox="0 0 16 16"><use href="#i-sidebar"/></svg>';
    navbtns.appendChild(btn);

    const mask = document.createElement('div');
    mask.className = 'mac-side-mask';
    mask.hidden = true;
    document.body.appendChild(mask);

    const close = () => { side.classList.remove('show'); mask.hidden = true; };
    btn.addEventListener('click', () => {
      const open = !side.classList.contains('show');
      side.classList.toggle('show', open);
      mask.hidden = !open;
    });
    mask.addEventListener('click', close);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    window.addEventListener('hashchange', close);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
