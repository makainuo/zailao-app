'use strict';
const path = require('path');
const store = require('./store');
const {render} = require('./structured');

function indexFor(manifest,book,ids,mastered) {
  const nav=(manifest.nav||[]).filter(n=>n.sectionId);
  const fallback = () => ({panes:[{id:'all',title:'课程目录'}],groups:nav.map(n=>({
    id:n.sectionId,title:n.title,pane:'all',entries:[],count:n.count||0
  }))});
  if(book?.schema!=='fuyan/content@1')return fallback();
  try {
    // Validate with the same renderer as the reader before offering deep links.
    render(manifest,book);
    const order=nav.length?nav.map(n=>n.sectionId):Object.keys(book.groups);
    const groups=order.map(id=>{
      const g=book.groups[id];
      return {id,title:g.title,pane:g.pane||'all',direct:!!g.direct,count:g.ids.length,
        entries:g.ids.map(key=>{
          const b=book.blocks[key];
          return {id:key,title:b.title,done:!!mastered[b.masterKey||key],
            drills:[...new Set(b.questions||[])].filter(q=>ids.has(q)).length};
        })};
    });
    const labels=new Map([['types','按题型'],['lessons','按课次'],['quick','速查'],['all','课程目录']]);
    const panes=new Map(book.panes?.length?book.panes.map(p=>[p.id,p.title]):labels);
    for(const g of groups)if(!panes.has(g.pane))panes.set(g.pane,labels.get(g.pane)||g.pane);
    return {groups,panes:[...panes].filter(([id])=>groups.some(g=>g.pane===id)).map(([id,title])=>({id,title}))};
  } catch { return fallback(); }
}

async function summary(id) {
  const [{manifest,questions,dir},progress,notes]=await Promise.all([
    store.getArchive(id),store.getProgress(id),store.getNotes(id)
  ]);
  const ids=new Set(questions.map(q=>q.id));
  const book=await store.readJSON(path.join(dir,'content.json'),null);
  const {panes,groups}=indexFor(manifest,book,ids,progress.modules?.mastered||{});
  const entries=groups.flatMap(g=>g.entries);
  const {records={},fav={},wrong={}}=progress.quiz||{};
  const valid=[...ids].filter(q=>typeof records[q]?.ok==='boolean');
  const read=progress.read||{};
  const last=entries.find(e=>e.id===read.desktop?.entry)?.title ||
    groups.find(g=>g.id===read.anchor)?.title;
  return {id,title:manifest.title,panes,groups,last,version:manifest.version,
    mastered:entries.filter(e=>e.done).length,entries:entries.length,
    total:ids.size,done:valid.length,correct:valid.filter(q=>records[q].ok).length,
    wrong:[...ids].filter(q=>wrong[q]).length,fav:[...ids].filter(q=>fav[q]).length,
    main:questions.filter(q=>q.hot==='main').length,
    seconds:Math.max(0,+progress.stats?.seconds||0),notes:notes.items?.length||0};
}
module.exports={summary};
