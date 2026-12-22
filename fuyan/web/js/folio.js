// A single projected text tree keeps annotations and search valid in both layouts.
import { App } from './app.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const settle = 'cubic-bezier(.2,.82,.23,1)';
function animate(node,frames,duration=310,easing=settle) {
  if (!reduced.matches && node?.animate) return node.animate(frames,{duration,easing});
}
const icons = {
  previous:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7',
  check:'M5 12l4.5 4.5L19 7', list:'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  page:'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M8 8h8M8 12h5',
  flow:'M4 4h16v5H4zM4 15h16v5H4z',
  pencil:'M4 20l4.5-1L20 7.5 16.5 4 5 15.5zM14 6.5l3.5 3.5',
};
function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>';
}

export function mountFolio(w, fy, reader, id, selectSideHeading, onPosition) {
  const doc=w.document, html=doc.documentElement;
  const entries=[...doc.querySelectorAll('section > .study-entry')];
  if (html.dataset.reader!=='structured' || !entries.length) return;
  const root=reader.closest('.reader'), side=document.getElementById('side');
  const abort=new AbortController(), signal=abort.signal;
  const pref='fuyan.layout.'+id;
  const byHeading=new Map([...side.querySelectorAll('[data-el]')].map(b=>[b.dataset.el,b]));
  let active=null, current=-1, paged=false, ready=false, pageEffect, sideTimer;
  let opening, modeMotion;
  const controls=document.createElement('div');
  controls.className='folio-controls';
  controls.innerHTML='<div class="layout-choice lens" role="group" aria-label="阅读布局"><i></i>'+
    '<button data-layout="pages">'+icon('page')+'逐条</button><button data-layout="flow">'+icon('flow')+'连续</button></div>'+
    '<div class="answer-choice lens" role="group" aria-label="答案版本" hidden><i></i>'+
      '<button data-answer="t">带我搞懂</button><button data-answer="e">考场怎么写</button></div>'+
    '<div class="page-dock lens" hidden>'+
      '<button class="turn" data-step="-1" aria-label="上一条" title="上一条（←）">'+icon('previous')+'</button>'+
      '<button class="browse" aria-expanded="false" aria-controls="entry-picker" title="选择词条">'+icon('list')+
      '<span class="group-name"></span><span class="ordinal" aria-live="polite"></span><span class="local-track"><i></i></span></button>'+
      '<button class="turn" data-step="1" aria-label="下一条" title="下一条（→）">'+icon('next')+'</button>'+
      '<div class="separator"></div><button class="learned">'+icon('check')+'<span>标记掌握</span></button>'+
      '<button class="drill">'+icon('pencil')+'<span></span></button></div>'+
    '<div class="entry-picker lens" id="entry-picker" aria-label="词条目录" hidden><header><strong>课程目录</strong><span></span></header><div class="picker-list"></div></div>';
  root.append(controls);
  root.classList.add('has-folio');
  const get=s=>controls.querySelector(s);
  const dock=get('.page-dock'), picker=get('.entry-picker'), list=get('.picker-list');
  const mode=get('.layout-choice'), browse=get('.browse'), mark=get('.learned'), drill=get('.drill');
  const answer=get('.answer-choice');
  const duals=[...doc.querySelectorAll('.study-entry .dual')];
  for(const pair of duals){
    const parent=pair.parentElement;
    if(parent.matches('.study-entry') && parent.querySelectorAll(':scope > .dual').length===1)
      pair.classList.add('pinned-answer');
  }
  let currentDual=null, answerFrame;
  function syncAnswer() {
    const direct=paged && active?.querySelector(':scope > .pinned-answer');
    // A case may have several independent switches. Pin only the question being read.
    const threshold=reader.clientWidth<632?95:60;
    const paired=direct || duals.find(pair=>{
      if(paged && !active?.contains(pair))return false;
      const rect=pair.getBoundingClientRect();
      return rect.height>0 && rect.top<threshold && rect.bottom>threshold;
    }) || null;
    if(currentDual!==paired){
      currentDual?.classList.remove('toolbar-active');
      paired?.classList.add('toolbar-active');
      currentDual=paired;
    }
    answer.hidden=!paired;
    if(!paired) return;
    const exam=paired.querySelector(':scope > .q-e').checked;
    answer.dataset.mode=exam?'e':'t';
    for(const b of answer.querySelectorAll('button')){
      b.setAttribute('aria-pressed',String(b.dataset.answer===answer.dataset.mode));
    }
  }
  function scheduleAnswer(){
    cancelAnimationFrame(answerFrame);
    answerFrame=requestAnimationFrame(syncAnswer);
  }
  answer.onclick=e=>{
    const button=e.target.closest('[data-answer]');
    if(!button || !currentDual) return;
    const dual=currentDual;
    const radio=dual.querySelector(':scope > .q-'+button.dataset.answer);
    if(radio.checked) return;
    radio.click();
    if(paged && dual.parentElement===active)w.scrollTo(0,0);
    else {
      const top=dual.getBoundingClientRect().top;
      w.scrollBy(0,top-(reader.clientWidth<632?53:17));
    }
    syncAnswer();
    onPosition();
  };
  w.addEventListener('scroll',scheduleAnswer,{passive:true,signal});
  w.addEventListener('resize',scheduleAnswer,{signal});
  for(const name of ['toggle','change','click'])doc.addEventListener(name,scheduleAnswer,{capture:true,signal});
  const groups=new Map();
  entries.forEach((entry,i)=>{
    const section=entry.parentElement;
    if (!groups.has(section)) {
      const title=section.querySelector('.chapter-title')?.lastChild?.textContent || section.id;
      groups.set(section,{title,items:[]});
      const head=document.createElement('h4');
      head.textContent=title;list.append(head);
    }
    groups.get(section).items.push(entry);
    const item=document.createElement('button');
    item.dataset.page=i;
    const num=document.createElement('b'), title=document.createElement('span');
    num.textContent=entry.querySelector('.entry-no').textContent;
    title.textContent=entry.querySelector('h3').lastChild.textContent.trim();
    item.append(num,title);list.append(item);
  });
  get('header span').textContent=entries.length+' 条';
  const links=[...list.querySelectorAll('button')];
  function pop(open) {
    opening?.cancel();
    if (!open && picker.hidden) return;
    browse.setAttribute('aria-expanded',String(open));
    if (open) {
      picker.hidden=false;
      const row=links[current];
      list.scrollTop=row.offsetTop-list.offsetTop-list.clientHeight*.4;
      picker.style.transformOrigin=(browse.getBoundingClientRect().left+browse.offsetWidth/2-picker.getBoundingClientRect().left)+'px 100%';
      opening=animate(picker,[{opacity:0,transform:'translateY(14px) scale(.73,.52)'},{opacity:1,transform:'scale(1.014,1.022)',offset:.73},{transform:'none'}],360);
    } else {
      opening=animate(picker,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(10px) scale(.95,.88)'}],140);
      if(opening) opening.onfinish=()=>{picker.hidden=true;};
      else picker.hidden=true;
    }
  }
  function syncMark() {
    const button=active.querySelector('footer .master-btn');
    mark.hidden=!button;
    const done=button?.classList.contains('is-done');
    mark.setAttribute('aria-pressed',String(!!done));
    mark.querySelector('span').textContent=done?'已掌握':'标记掌握';
    mark.title=done?'取消掌握':'标记已掌握';
  }
  function display(entry, motion=true) {
    if (!entry || !paged || !entries.includes(entry)) return;
    const prev=current;
    if(active!==entry && !picker.hidden) pop(false);
    if (active === entry && entry.classList.contains('page-live')) return;
    if (active) {
      active.classList.remove('page-live');
      active.parentElement.classList.remove('chapter-live');
      links[current].removeAttribute('aria-current');
    }
    active=entry; current=entries.indexOf(entry);
    const section=entry.parentElement, {items,title}=groups.get(section);
    const index=items.indexOf(entry);
    entry.classList.add('page-live');
    section.classList.add('chapter-live');
    links[current].setAttribute('aria-current','page');
    get('.group-name').textContent=title;
    get('.ordinal').textContent=(index+1)+' / '+items.length;
    get('.local-track i').style.transform='scaleX('+((index+1)/items.length)+')';
    for(const button of dock.querySelectorAll('[data-step]')){
      const next=entries[current+Number(button.dataset.step)];
      button.disabled=!next;
      button.title=next?button.getAttribute('aria-label')+' · '+next.querySelector('h3').innerText:'已到边界';
    }
    const practice=entry.querySelector('footer .practice');
    drill.hidden=!practice;
    if (practice) drill.querySelector('span').textContent=practice.getAttribute('aria-label').replace('本条练习 · ','练习 ');
    syncMark();
    const heading=byHeading.get(entry.querySelector('h3').id);
    App.markSideActive(section.id,{expand:true});
    selectSideHeading(heading);
    clearTimeout(sideTimer);
    sideTimer=setTimeout(()=>{
      if (!paged || !heading?.isConnected || heading.closest('[inert]')) return;
      const box=heading.getBoundingClientRect(), bounds=side.getBoundingClientRect();
      if(box.top<bounds.top+20 || box.bottom>bounds.bottom-40)
        heading.scrollIntoView({block:'nearest',behavior:reduced.matches?'instant':'smooth'});
    },250);
    w.getSelection()?.removeAllRanges();
    w.scrollTo(0,0);
    syncAnswer();
    pageEffect?.cancel();
    if (motion && prev>=0 && prev!==current) {
      const dir=current>prev?1:-1;
      pageEffect=animate(entry,[{opacity:.15,transform:'translateX('+dir*28+'px) scale(.994)'},{opacity:1,transform:'none'}],300);
      animate(get('.ordinal'),[{opacity:.2,transform:'translateY('+dir*6+'px)'},{opacity:1,transform:'none'}],230);
    }
    fy.host.onSectionChange(section.id);
    if(ready) onPosition();
    progress();
  }
  function progress() {
    if(!paged) return;
    const full=fy.api.scrollMax();
    const pct=full ? Math.min(1,Math.max(0,w.scrollY/full)) : 1;
    root.querySelector('#read-bar').style.transform='scaleX('+((current+pct)/entries.length)+')';
  }
  function entryFor(node) {
    return node?.closest('.study-entry') || node?.closest('section')?.querySelector('.study-entry');
  }
  function atY(y) {
    const line=y+72;
    return entries.find(e=>e.offsetTop+e.offsetHeight>line) || entries.at(-1);
  }
  function setMode(value) {
    paged=value;
    html.classList.toggle('paged',paged);
    root.classList.toggle('paged-reader',paged);
    mode.dataset.mode=paged?'pages':'flow';
    mode.querySelectorAll('button').forEach(el=>el.setAttribute('aria-pressed',String((el.dataset.layout==='pages')===paged)));
    dock.hidden=!paged;
    if (!paged) {
      active?.classList.remove('page-live');
      active?.parentElement.classList.remove('chapter-live');
      pop(false);
    }
  }
  function change(value) {
    if(value===paged) return;
    const entry=paged?active:atY(w.scrollY);
    const atStart=paged && current===0 && w.scrollY===0;
    const point=fy.api.readingPoint();
    const top=entry.offsetTop-w.scrollY;
    pageEffect?.cancel();
    setMode(value);
    if (value) display(entry,false);
    w.scrollTo(0,fy.api.anchorY(point) ?? (atStart || (top>0 && value) ? 0 : Math.max(0,entry.offsetTop-Math.min(65,top))));
    if(!value) fy.host.onScrollProgress(w.scrollY/Math.max(1,fy.api.scrollMax()));
    modeMotion?.cancel();
    modeMotion=animate(entry,[{opacity:.45},{opacity:1}],215);
    if (value) animate(dock,[{opacity:0,transform:'translateY(12px) scale(.91)'},{opacity:1,transform:'none'}]);
    localStorage.setItem(pref,mode.dataset.mode);
    syncAnswer();
    onPosition();
  }
  mode.onclick=e=>{const b=e.target.closest('button');if(b)change(b.dataset.layout==='pages');};
  browse.onclick=()=>pop(browse.getAttribute('aria-expanded')!=='true');
  list.onclick=e=>{const b=e.target.closest('button');if(b){if(current===+b.dataset.page)pop(false);else display(entries[+b.dataset.page]);browse.focus();}};
  dock.querySelectorAll('[data-step]').forEach(button=>button.onclick=()=>{display(entries[current+Number(button.dataset.step)]);});
  mark.onclick=()=>{
    active.querySelector('footer .master-btn')?.click();syncMark();
    animate(mark.querySelector('svg'),[{transform:'scale(.73)'},{transform:'scale(1.24)',offset:.58},{transform:'none'}]);
  };
  drill.title='开始本条关联练习';
  drill.setAttribute('aria-label','开始本条关联练习');
  drill.onclick=()=>active.querySelector('footer .practice')?.click();
  function keydown(e) {
    if (!e.isComposing && e.target.ownerDocument===doc && (e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='k') {
      e.preventDefault();
      document.getElementById('btn-search').click();
      return;
    }
    if (e.isComposing || document.querySelector(':popover-open,dialog[open],#side.show') || !paged || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if(e.key==='Escape' && !picker.hidden) {pop(false);browse.focus();return;}
    if(!picker.hidden || !['ArrowRight','ArrowLeft'].includes(e.key) ||
       e.target.closest?.('input,textarea,select,[contenteditable=true],[role=slider]') ||
       document.querySelector('#modal-root > *,#cmdk:not([hidden]),#drawer:not([hidden])') ||
       !w.getSelection()?.isCollapsed) return;
    e.preventDefault();
    display(entries[current+(e.key==='ArrowRight'?1:-1)]);
  }
  for (const scope of [document,doc]) {
    scope.addEventListener('keydown',keydown,{signal});
    scope.addEventListener('pointerdown',e=>{if(!picker.hidden&&!picker.contains(e.target)&&!browse.contains(e.target))pop(false);},{signal});
  }
  let reflow=null, settleTimer;
  function capture(){
    if(!reflow)reflow=fy.api.readingPoint();
  }
  function realign(){
    if(!reflow)return;
    const y=fy.api.anchorY(reflow);
    if(y!=null)w.scrollTo(0,y);
    clearTimeout(settleTimer);
    settleTimer=setTimeout(()=>{reflow=null;onPosition();},390);
  }
  for(const name of ['btn-sidebar','side-resizer']){
    const el=document.getElementById(name);
    for(const ev of ['click','pointerdown','keydown'])el?.addEventListener(ev,()=>{capture();realign();},{signal,capture:true});
  }
  document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='\\'){capture();realign();}},{signal,capture:true});
  w.addEventListener('resize',realign,{signal});
  for(const ev of ['wheel','pointerdown'])doc.addEventListener(ev,()=>{reflow=null;},{signal,passive:true});
  fy.host.onEntry=node=>{if(paged)display(entryFor(node));scheduleAnswer();};
  const originalScroll=fy.host.onScrollProgress;
  fy.host.onScrollProgress=pct=>paged?progress():originalScroll(pct);
  return {
    start(read,target,explicit) {
      scheduleAnswer();
      if (localStorage.getItem(pref)==='flow') {setMode(false);ready=true;return target;}
      const saved=explicit?null:read.desktop;
      const restored=saved?.entry && doc.getElementById(saved.entry);
      const section=!explicit && target<=40 && read.anchor && doc.getElementById(read.anchor);
      const entry=restored?.matches('.study-entry')?restored:
        (section && entryFor(section)) || atY(target);
      const offset=entry.offsetTop-target>=60 ? null : target-entry.offsetTop;
      setMode(true);display(entry,false);ready=true;
      return explicit ? 0 : fy.api.anchorY(saved) ?? (offset===null ? 0 :Math.min(fy.api.scrollMax(),Math.max(0,entry.offsetTop+offset)));
    },
    pct(){return paged?(current+w.scrollY/Math.max(1,fy.api.scrollMax()))/entries.length:null;},
    oldBookmark(y) {
      if(!paged) return y;
      setMode(false);const dest=atY(y),offset=y-dest.offsetTop;
      setMode(true);display(dest,false);return Math.max(0,dest.offsetTop+offset);
    },
    dispose(){clearTimeout(settleTimer);cancelAnimationFrame(answerFrame);clearTimeout(sideTimer);abort.abort();opening?.cancel();pageEffect?.cancel();},
  };
}
