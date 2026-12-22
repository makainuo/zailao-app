'use strict';
// Run with the desktop Node runtime. No access to a user's library is needed.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const test = require('node:test');
const assert = require('node:assert/strict');
const { render } = require('../../lib/structured');
const fixture = name => JSON.parse(fs.readFileSync(path.join(__dirname,name+'.json'),'utf8'));

test('renders custom navigation, table headings and escaped cells', () => {
  const { manifest,content } = fixture('panes-example');
  const grid = content.blocks['entry-tests'].c[1];
  grid.rows[0][1] = 'A < B & B > C';
  const html = render(manifest, content);
  assert.match(html,/data-reader="structured"/);
  assert.match(html,/A &lt; B &amp; B &gt; C/);
  assert.match(html,/scope="col"/);
  assert.match(html,/scope="row"/);
  assert.equal((html.match(/class="study-entry"/g)||[]).length,Object.keys(content.blocks).length);
});

test('manifest controls order and optional labels independently of phone groups', () => {
  const {manifest, content} = fixture('panes-example');
  const order = Object.keys(content.groups).reverse();
  manifest.nav = order.map(sectionId => ({sectionId}));
  manifest.desktop = {labels:{'entry-tests':'示例'}};
  const html = render(manifest,content);
  assert.deepEqual([...html.matchAll(/<section id="(.*?)">/g)].map(m=>m[1]),order);
  assert.match(html,/>示例<\/b>/);
  manifest.nav.pop();
  assert.throws(()=>render(manifest,content));
});

test('unsupported or incomplete blocks cannot silently disappear', () => {
  for (const node of [{k:'unknown'}, {k:'jump',id:'missing'}, {k:'image',file:'../x'},
    {k:'image',file:'x" onerror="y'}, {k:'table',columns:['A','B'],rows:[['A']]}]) {
    const {manifest,content} = fixture('example');
    Object.values(content.blocks)[0].c.push(node);
    assert.throws(()=>render(manifest,content));
  }
});

test('current versioned content takes priority, old or unreadable documents use sanitized fallback', async t => {
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'zailao-book-test-'));
  process.env.FUYAN_DATA=temp;
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const store=require('../../lib/store');
  const {buildContentDoc}=require('../../lib/archive');
  const {manifest,content}=fixture('example');
  const folder=store.archivePath(manifest.id);
  fs.mkdirSync(folder,{recursive:true});
  const write=(file,value)=>fs.writeFileSync(path.join(folder,file),value);
  write('manifest.json',JSON.stringify(manifest));
  write('content.html','<body>legacy_only<script>alert("test")</script></body>');
  const read=async()=> (await buildContentDoc(manifest.id,'testnonce')).html;
  for(const value of [null,'{','{"schema":"future"}','{"schema":"fuyan/content@1"}']){
    if(value) write('content.json',value);
    const html=await read();
    assert.match(html,/legacy_only/);
    assert.doesNotMatch(html,/alert\(/);
    assert.equal((html.match(/<script /g)||[]).length,1);
  }
  const entry=Object.values(content.blocks)[0];
  entry.title='JSON_ONLY <script>alert(1)</script>';
  write('content.json',JSON.stringify(content));
  const html=await read();
  assert.match(html,/JSON_ONLY &lt;script&gt;/);
  assert.match(html,/nonce="testnonce"/);
  assert.doesNotMatch(html,/legacy_only/);
  assert.equal((html.match(/<script /g)||[]).length,1);
});
