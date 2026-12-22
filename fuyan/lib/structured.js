'use strict';

// The host owns all markup. Course data can only name local anchors and assets.
const textKinds = new Set(('p h3 h4 b a span dd dt sub link score cell caption figcaption item lead intro hint ' +
  'exam-banner prereq-foot clue-box trap-box paper-band related checklist-title key').split(' '));
const callouts = new Set(['key', 'clue-box', 'trap-box', 'exam-banner']);
const chars = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = value => String(value).replace(/[&<>"']/g, ch => chars[ch]);
const lines = value => esc(value).replace(/\n/g, '<br>');
const number = n => String(n).padStart(2, '0');
function check(ok) { if (!ok) throw new Error('Invalid structured course'); }
function id(value) {
  check(typeof value === 'string' && /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,79}$/.test(value));
  return value;
}
function table(n) {
  const cols = n.columns;
  check(Array.isArray(cols) && cols.length >= 2 && cols.every(x => typeof x === 'string' && x.trim()));
  check(new Set(cols.map(x=>x.trim())).size === cols.length);
  check(Array.isArray(n.rows) && n.rows.length);
  const head = cols.map(c => '<th scope="col">' + esc(c) + '</th>').join('');
  const rows = n.rows.map(row => {
    check(Array.isArray(row) && row.length === cols.length && row.every(x => typeof x === 'string'));
    return '<tr><th scope="row">' + esc(row[0]) + '</th>' +
      row.slice(1).map((x, i) => '<td data-label="' + esc(cols[i+1]) + '">' + esc(x) + '</td>').join('') + '</tr>';
  }).join('');
  return '<div class="compare" tabindex="0"><table>' + (n.t ? '<caption>' + esc(n.t) + '</caption>' : '') +
    '<thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function render(manifest, data) {
  check(data.schema === 'fuyan/content@1' && (!manifest.contentSchema || manifest.contentSchema === data.schema));
  const { groups, blocks, panes } = data;
  const all = Object.keys(groups), entries = Object.keys(blocks);
  let nodeCount=0;
  const keys = new Set([...all, ...entries].map(id));
  check(all.length && entries.length && keys.size === all.length + entries.length);
  const targets = new Set(keys), refs = new Set(), visited = new Set();
  function reserve(key, linkable = false) {
    check(!keys.has(key)); keys.add(key);
    if (linkable) targets.add(id(key));
    return key;
  }
  function href(key) { refs.add(id(key)); return '#' + key; }
  function master(key) {
    check(typeof key === 'string' && key && !['constructor','prototype','__proto__'].includes(key));
    return '<button class="master-btn" data-act="module-mastered" data-key="' + esc(key) + '">标记已掌握</button>';
  }
  function body(nodes, depth = 0) {
    check(Array.isArray(nodes) && depth <= 24);
    nodeCount += nodes.length;
    check(nodeCount <= 50000);
    const children = items => body(items, depth + 1);
    return nodes.map(n => {
      const k = n.k;
      if (k === 'table') return table(n);
      if (k === 'row') return '<div class="row">' + children(n.c) + '</div>';
      if (k === 'image') {
        check(typeof n.file === 'string' && /^[A-Za-z0-9_./-]+$/.test(n.file) && !n.file.includes('..'));
        return '<img loading="lazy" src="assets/' + n.file + '" alt="' + esc(n.t || '') + '">';
      }
      if (k === 'switch') {
        const uid = 'mode-' + id(n.id);
        function choice(key, title, selected) {
          const name = reserve(uid + '-' + key);
          return '<input type="radio" class="q-' + key + '" id="' + name + '" name="' + uid + '"' +
            (selected ? ' checked' : '') + '><label for="' + name + '">' + title + '</label>';
        }
        return '<div class="dual">' + choice('t','带我搞懂',true) + choice('e','考场怎么写',false) +
          '<div class="teach">' + children(n.c) + '</div><div class="exam">' + children(n.exam) + '</div></div>' +
          (n.masterKey ? master(n.masterKey) : '');
      }
      let text = lines(n.t || '');
      if (n.runs?.length) {
        text = esc(n.prefix || '') + n.runs.map((run,i) => {
          check(Array.isArray(run) && typeof run[0] === 'string');
          const [value,bold,link] = run;
          let part = lines(value);
          if (!i && callouts.has(k) && n.runs[1]?.[0] === '\n') {
            part = '<strong class="' + (k === 'key' ? 'answer-label' : 'box-label') + '">' + part + '</strong>';
          } else if (bold) part = '<strong>' + part + '</strong>';
          return link ? '<a href="' + href(link) + '">' + part + '</a>' : part;
        }).join('');
      } else if (callouts.has(k) && /^[^\n]{1,26}\n/.test(n.t || '')) {
        const [title,...rest] = n.t.split('\n');
        text = '<strong class="' + (k === 'key' ? 'answer-label' : 'box-label') + '">' +
          esc(title) + '</strong><br>' + lines(rest.join('\n'));
      }
      if (k === 'jump') return '<p><a href="' + href(n.id) + '">' + text + ' ↗</a></p>';
      if (k === 'fold') {
        const attr = n.id ? ' id="' + reserve(n.id, true) + '"' : '';
        return '<details' + attr + '><summary>' + text + '</summary>' + children(n.c) + '</details>';
      }
      check(textKinds.has(k));
      if (k === 'score') text = '<b>' + esc(n.number) + '</b>　' + text;
      const tag = k === 'h3' || k === 'h4' ? 'h4' : 'p';
      return '<' + tag + ' class="' + k + '">' + text + '</' + tag + '>';
    }).join('');
  }
  const nav = (manifest.nav || []).filter(item => item.sectionId).map(item => item.sectionId);
  const order = nav.length ? nav : all;
  check(order.length === all.length && new Set(order).size === all.length && order.every(k => Object.hasOwn(groups,k)));
  // The first two numbered archives predate manifest.desktop.labels.
  const labels = manifest.desktop?.labels || (manifest.id === 'neurology' && ['2.1.1','2.1.2'].includes(manifest.version)
    ? { coach:'导读', 'case-demo':'示例' } : {});
  function link(key, badge, title) {
    return '<a href="#' + id(key) + '" aria-label="' + esc(badge) + ' ' + esc(title) + '" data-title="' +
      esc(title) + '"><b>' + esc(badge) + '</b></a>';
  }
  const grouped = manifest.nav?.some(x => x.group);
  const overview = panes && !grouped
    ? '<nav class="course-index" aria-label="课程导航">' + panes.map(pane =>
      '<div><strong>' + esc(pane.title) + '</strong>' + order.filter(k => groups[k].pane === pane.id)
        .map(k => '<a href="#' + k + '">' + esc(groups[k].title) + '</a>').join('') + '</div>').join('') + '</nav>'
    : '<nav class="book-index" aria-label="全书目录">' + order.map((k,i) => link(k,number(i+1),groups[k].title)).join('') + '</nav>';
  const sections = order.map((gid,i) => {
    const g = groups[gid];
    check(g.title && Array.isArray(g.ids) && g.ids.length);
    let index = 0;
    const items = g.ids.map(key => {
      check(Object.hasOwn(blocks,key) && !visited.has(key)); visited.add(key);
      const block = blocks[key];
      check(block.title && block.c?.length);
      const badge = Object.hasOwn(labels,key) ? labels[key] : number(++index);
      return { key, block, badge };
    });
    const menu = items.length > 1 ? '<nav class="entry-index" aria-label="' + esc(g.title) + '目录">' +
      items.map(({key,block,badge}) => link(key,badge,block.title)).join('') + '</nav>' : '';
    const intro = g.intro?.length ? '<div class="chapter-lead">' + body(g.intro) + '</div>' : '';
    const content = items.map(({key,block,badge}) => {
      const heading = '<h3><b class="entry-no">' + esc(badge) + '</b> ' + esc(block.title) + '</h3>';
      const count = Array.isArray(block.questions) ? block.questions.length : 0;
      const practice = count ? '<button class="practice" data-practice="' + key + '" aria-label="本条练习 · ' + count + ' 题"></button>' : '';
      return '<div id="' + key + '" class="study-entry">' + heading + body(block.c) +
        '<footer>' + master(block.masterKey || key) + practice + '<a class="back-index" href="#' + gid + '">↑ 本节目录</a></footer></div>';
    }).join('');
    return '<section id="' + gid + '"><header class="chapter-title" role="heading" aria-level="2"><b>' +
      number(i+1) + '</b>' + esc(g.title) + '</header>' + intro + menu + content + '</section>';
  }).join('');
  check(visited.size === entries.length && [...refs].every(key => targets.has(key)));
  return '<!doctype html><html lang="zh-CN" data-reader="structured"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/content/structured.css">' +
    '</head><body><main class="review-board"><h1>' + esc(manifest.title) + '</h1>' + overview + sections + '</main></body></html>';
}
module.exports = { render };
