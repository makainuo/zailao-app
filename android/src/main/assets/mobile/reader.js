'use strict';

(() => {
  const appOrigin = 'https://app.zailao.local';
  const fy = window.__fuyan;
  if (!fy) return;
  let configured = false;

  const send = (type, value) => parent.postMessage({ type, value }, appOrigin);

  function sectionTop(id) {
    const section = id && document.getElementById(id);
    return section ? section.getBoundingClientRect().top + window.scrollY : 0;
  }

  function setup(data) {
    fy.api.setSections(data.sections);
    fy.api.setProgress(data.mastery);
    fy.api.setMeta({ quizTotal: data.total, counts: data.counts });
    fy.api.setHomeProgress(data.summary);
    const position = data.position;
    const section = position?.section || data.sections[0]?.id;
    if (section) fy.api.selectCourseSection(section);
    if (position) {
      const available = section && document.getElementById(section);
      fy.api.scrollToY(available ? sectionTop(section) + position.offset : position.y);
    }
    send('section', section);
    fy.host = {
      onSectionChange: id => send('section', id),
      onScroll: ({ y, section }) => send('position', { y, section, offset: y - sectionTop(section) }),
      updateProgress: progress => send('mastery', progress),
    };
    configured = true;
  }

  window.addEventListener('message', event => {
    if (event.source !== parent || event.origin !== appOrigin) return;
    const { type, value } = event.data || {};
    if (type === 'setup' && !configured) setup(value);
    if (type === 'goto' && configured && typeof value === 'string') {
      if (!fy.api.goto(value)) return;
      const y = window.scrollY;
      send('position', { y, section: value, offset: y - sectionTop(value) });
    }
  });

  function prepare() {
    document.querySelectorAll('table').forEach(table => {
      const parent = table.parentElement;
      if (parent.classList.contains('table-wrap')) return;
      const scroll = document.createElement('div');
      scroll.className = 'mobile-table-scroll';
      table.before(scroll);
      scroll.append(table);
    });
    document.addEventListener('click', event => {
      const link = event.target.closest('a[href^="#"]');
      if (!link) return;
      let id;
      try { id = decodeURIComponent(link.hash.slice(1)); } catch (_) { return; }
      if (id && fy.api.gotoElement(id)) event.preventDefault();
    });
    send('ready');
  }

  if (fy.ready) prepare();
  else document.addEventListener('fuyan:ready', prepare, { once: true });
})();
