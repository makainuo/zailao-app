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
    const { headings } = ZailaoContent.index(document, data.sections);
    fy.api.setSections(data.sections);
    fy.api.setProgress(data.mastery);
    fy.api.setMeta({ quizTotal: data.total, counts: data.counts });
    fy.api.setHomeProgress(data.summary);
    appearance(data.appearance);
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
    send('outline', headings);
  }

  function appearance(settings) {
    if (!settings) return;
    fy.api.setTheme(settings.theme === 'dark' ? 'dark' : 'light');
    document.documentElement.dataset.mobileTheme = settings.theme;
    document.documentElement.dataset.mobileSize = settings.size;
    document.documentElement.dataset.mobileSpacing = settings.spacing;
  }

  function goTo(target) {
    const anchor = document.getElementById(target.id);
    if (!anchor) {
      if (target.section) fy.api.goto(target.section);
      return;
    }
    ZailaoContent.reveal(anchor);
    if (!target.exact && target.id === target.section) fy.api.goto(target.id);
    else fy.api.gotoElement(target.id);
    const y = window.scrollY;
    const section = target.section || fy.api.currentSection();
    send('position', { y, section, offset: y - sectionTop(section), anchor: target.id });
  }

  window.addEventListener('message', event => {
    if (event.source !== parent || event.origin !== appOrigin) return;
    const { type, value } = event.data || {};
    if (type === 'setup' && !configured) setup(value);
    if (type === 'goto' && configured && typeof value?.id === 'string') goTo(value);
    if (type === 'appearance' && configured) appearance(value);
  });

  function prepare() {
    document.querySelectorAll('table').forEach(table => {
      const parent = table.parentElement;
      if (parent.matches('.table-wrap, .table-scroll, .mobile-table-scroll')) return;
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
