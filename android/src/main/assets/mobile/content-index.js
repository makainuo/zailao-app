'use strict';

// Run the same address assignment in the offline index and the displayed document.
window.ZailaoContent = (() => {
  const headingPattern = /^H([1-6])$/;
  const ignored = 'script, style, template, noscript, svg, button, input, select';
  const block = 'h1,h2,h3,h4,h5,h6,p,li,dt,dd,td,th,summary,div,figcaption,caption,blockquote,pre';

  function text(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function key(value) {
    return text(value).normalize('NFKC').toLocaleLowerCase();
  }

  function index(doc, sections) {
    const scope = doc.querySelector('main') || doc.body;
    const titles = new Map(sections.map(section => [section.id, section.title]));
    const walker = doc.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    const blocks = new Map();
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || parent.closest(ignored)) continue;
      const target = parent.closest(block) || parent;
      blocks.set(target, (blocks.get(target) || '') + node.nodeValue);
    }

    const headings = [];
    const passages = [];
    const nearbyHeading = new Map();
    let sequence = 0;
    for (const [target, value] of blocks) {
      const body = text(value);
      if (!body) continue;
      if (!target.id) {
        let id;
        do { id = 'zl-text-' + (++sequence); } while (doc.getElementById(id));
        target.id = id;
      }
      let region = target;
      while (region && !titles.has(region.id)) region = region.parentElement;
      const section = region?.id || '';
      const heading = headingPattern.exec(target.tagName);
      if (heading && body !== titles.get(section)) nearbyHeading.set(section, body);
      const title = nearbyHeading.get(section) || titles.get(section) || '正文';
      if (heading && target !== region && section) {
        const level = Number(heading[1]);
        if (level > 2) headings.push({ id: target.id, section, title: body, level });
      }
      passages.push({ id: target.id, section, title, body, normalized: key(body), heading: Boolean(heading) });
    }
    return { headings, passages };
  }

  function reveal(target) {
    const version = target.closest('.ver-concise, .ver-detail, .ver-detailed');
    if (version) {
      const simple = version.classList.contains('ver-concise');
      const input = version.closest('.mono-entry')?.querySelector(simple ? '.q-c' : '.q-d');
      if (input) input.checked = true;
    }
    for (let parent = target.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS') parent.open = true;
    }
  }

  return { index, key, text, reveal };
})();
