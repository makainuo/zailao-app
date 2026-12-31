import { $,esc,state } from './core.js';
import { api } from './api.js';
import { App } from './app.js';
import { renderLibrarySide } from './library.js';
import { subjectArtSvg } from './subject-art.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const settle = 'cubic-bezier(.2,.82,.23,1)';
const link=(url,text,cls='')=>`<a class="${cls}" href="#/${url}">${esc(text)}</a>`;
const rate=(n,d)=>d?Math.round(100*n/d)+'%':'—';
const amount=(label,value)=>`<div><span>${label}</span><strong>${value}</strong></div>`;

function bindHeroMotion(hero) {
  if (!hero) return;
  const art = hero.querySelector('.course-artwork');
  const triggerDraw = () => {
    if (!art || reduced.matches) return;
    art.classList.remove('art-draw');
    void art.offsetWidth;
    art.classList.add('art-draw');
  };
  triggerDraw();
  let lastDraw = Date.now();
  hero.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    const now = Date.now();
    if (now - lastDraw > 950) {
      lastDraw = now;
      triggerDraw();
    }
  });
  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || reduced.matches) return;
    const r = hero.getBoundingClientRect();
    hero.style.setProperty('--mx', (e.clientX - r.left).toFixed(1) + 'px');
    hero.style.setProperty('--my', (e.clientY - r.top).toFixed(1) + 'px');
  }, { passive: true });
}

function bindDetailsMotion(area) {
  if (reduced.matches) return;
  area.querySelectorAll('details').forEach((details) => {
    const summary = details.querySelector(':scope > summary');
    const body = details.querySelector(':scope > .group-body');
    if (!summary || !body || !body.animate) return;
    let anim = null;
    summary.addEventListener('click', (e) => {
      e.preventDefault();
      if (anim) { anim.cancel(); anim = null; }
      const closing = details.open;
      if (closing) {
        const startH = body.scrollHeight;
        details.classList.add('is-closing');
        body.style.overflow = 'hidden';
        anim = body.animate(
          [{ height: startH + 'px', opacity: 1 }, { height: '0px', opacity: 0 }],
          { duration: 210, easing: settle }
        );
        anim.onfinish = () => {
          details.open = false;
          details.classList.remove('is-closing');
          body.style.overflow = '';
          anim = null;
        };
        anim.oncancel = () => {
          details.classList.remove('is-closing');
          body.style.overflow = '';
        };
      } else {
        details.open = true;
        const endH = body.scrollHeight;
        body.style.overflow = 'hidden';
        anim = body.animate(
          [{ height: '0px', opacity: 0 }, { height: endH + 'px', opacity: 1 }],
          { duration: 265, easing: settle }
        );
        anim.onfinish = () => {
          body.style.overflow = '';
          anim = null;
        };
        anim.oncancel = () => {
          body.style.overflow = '';
        };
      }
    });
  });
}

function practice(s) {
  const choices=[['undone','未做',s.total-s.done],['wrong','错题',s.wrong],['fav','收藏',s.fav],['hot','重点',s.main]];
  return `<div class="study-choices">${choices.map(([k,label,n])=>n?
    link('quiz/'+s.id+'?set='+k,label+' · '+n):'<span>'+label+' · 0</span>').join('')}</div>`;
}
function metrics(s){
  const duration=s.seconds<60?s.seconds+' 秒':Math.floor(s.seconds/60)+' 分钟';
  return `<div class="study-metrics">${amount('阅读时长',duration)}
    ${amount('已掌握',s.entries?s.mastered+' / '+s.entries:'—')}
    ${amount('已练习',s.done+' / '+s.total)}${amount('正确率',rate(s.correct,s.done))}
    ${amount('错题',s.wrong)}${amount('收藏',s.fav)}${amount('批注与标记',s.notes)}</div>`;
}
function directory(s) {
  const pref='fuyan.pane.'+s.id;
  const tabs=$('#course-tabs'),area=$('#course-groups');
  const index=s.panes.findIndex(p=>p.id===localStorage.getItem(pref));
  if(!s.groups.length){area.innerHTML=link('read/'+s.id,'打开正文','btn primary');return;}
  tabs.innerHTML='<i class="tab-pill" aria-hidden="true"></i>'+s.panes.map(p=>`<button type="button">${esc(p.title)}</button>`).join('');
  const pill=tabs.querySelector('.tab-pill');
  const btns=[...tabs.querySelectorAll('button')];
  let activeIdx=-1;

  function placePill(btn, instant=false) {
    if (!pill || !btn) return;
    if (instant) pill.style.transition = 'none';
    pill.style.width = btn.offsetWidth + 'px';
    pill.style.transform = `translateX(${btn.offsetLeft}px)`;
    if (instant) {
      void pill.offsetWidth;
      pill.style.transition = '';
    }
  }

  function activate(i, motion=true){
    const prev=activeIdx;
    activeIdx=i;
    const pane=s.panes[i];
    btns.forEach((b,idx)=>b.setAttribute('aria-pressed',String(idx===i)));
    const target=btns[i];
    target.scrollIntoView({inline:'nearest',block:'nearest'});
    placePill(target, prev<0 || !motion || reduced.matches);
    localStorage.setItem(pref,pane.id);
    const groups=s.groups.filter(g=>g.pane===pane.id);
    area.innerHTML=groups.map((g,j)=>{
      const route='read/'+s.id+'?s='+encodeURIComponent(g.id);
      const done=g.entries.filter(e=>e.done).length;
      const label=`<b>${String(j+1).padStart(2,'0')}</b><strong>${esc(g.title)}</strong>
        <small>${g.entries.length?done+' / '+g.entries.length+' 已掌握':esc(String(g.count||''))}</small>`;
      if(!g.entries.length)return `<a class="course-direct" href="#/${route}">${label}</a>`;
      return `<details ${groups.length===1||j===0?'open':''}><summary>${label}</summary><div class="group-body">${g.entries.map((e,k)=>
        `<a class="entry-row" href="#/${route}&amp;el=${encodeURIComponent(e.id)}"><span>${e.done?'✓':String(k+1).padStart(2,'0')}</span>
         <strong>${esc(e.title)}</strong><small>${e.drills?'练习 '+e.drills+' 题':''} ›</small></a>`).join('')}</div></details>`;
    }).join('');
    bindDetailsMotion(area);
    if (!reduced.matches && area.children.length) {
      const dir = prev < 0 ? 0 : (i > prev ? 1 : -1);
      [...area.children].forEach((card, k) => {
        if (!card.animate) return;
        const from = dir
          ? { opacity: 0, transform: `translateX(${dir * 16}px) translateY(4px)` }
          : { opacity: 0, transform: 'translateY(10px)' };
        card.animate([from, { opacity: 1, transform: 'none' }], {
          duration: 270,
          delay: Math.min(k, 6) * 26,
          easing: settle,
          fill: 'backwards',
        });
      });
    }
  }
  btns.forEach((b,i)=>b.onclick=()=>{if(i!==activeIdx)activate(i,true);});
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => {
      if (activeIdx >= 0 && btns[activeIdx]?.isConnected) placePill(btns[activeIdx], true);
      else ro.disconnect();
    });
    ro.observe(tabs);
  }
  activate(Math.max(0,index), false);
  requestAnimationFrame(() => {
    if (btns[activeIdx]?.isConnected) placePill(btns[activeIdx], true);
  });
}
let epoch=0;
export function destroy(){epoch++;}
export async function render({screen,id}) {
  const seq=++epoch, course=screen==='course', archive=state.archives.find(a=>a.id===id);
  if(course&&!archive)return App.go('#/');
  const title=course?archive.title:screen==='records'?'学习记录':screen==='annotations'?'我的批注':'专项练习';
  const root=document.createElement('div');
  root.className='study-wrap wrap';
  const main=$('#main');
  main.className='main scroll';
  root.classList.add('lib-wrap');
  main.replaceChildren(root);
  document.title=title+' · 再捞我一下';
  App.setCrumbs(link('','我的课程')+'<span class="sep">/</span><b>'+esc(title)+'</b>');
  renderLibrarySide(state.archives,id||state.archiveId,screen);
  for(const a of document.querySelectorAll('#side a'))a.setAttribute('aria-label',a.title||a.textContent.trim());
  if(course){
    const [s]=await Promise.all([api.study(id),App.loadArchive(id),App.loadUserData(id)]);
    if(seq!==epoch)return;
    localStorage.setItem('fuyan.lastArchive',id);
    root.innerHTML=`<div class="course-hero"><div><span>${s.entries?s.entries+' 个词条  ·  ':''}${s.total} 道练习</span>
      <h1 class="course-name">${esc(title)}</h1><p>${s.last?'上次读到 · '+esc(s.last):'选择下方目录，或从头开始阅读'}</p>
      <div class="course-links">${link('read/'+id,s.last?'继续阅读 →':'开始阅读 →','btn primary')}
      ${s.total?link('quiz/'+id,'刷题','btn'):''}${link('records/'+id,'学习记录','btn')}${link('notes/'+id,'批注','btn')}</div></div>
      <div class="course-artwork">${subjectArtSvg(id,title)}</div></div>
      <div id="course-tabs" aria-label="课程分类"></div><div id="course-groups"></div>`;
    bindHeroMotion(root.querySelector('.course-hero'));
    directory(s);
    return;
  }
  if(screen==='annotations'){
    root.innerHTML='<h1>我的批注</h1><input class="annotation-filter" type="search" placeholder="检索所有课程的批注和原文" aria-label="搜索批注"><div class="annotation-results"></div>';
    const rows=(await Promise.all(state.archives.map(async a=>{
      const {notes}=await api.getNotes(a.id);
      return notes.items.map(n=>({course:a,n}));
    }))).flat().sort((a,b)=>String(b.n.updatedAt).localeCompare(String(a.n.updatedAt)));
    if(seq!==epoch)return;
    const input=root.querySelector('input');
    function draw(){
      const term=input.value.trim().toLowerCase();
      root.querySelector('.annotation-results').innerHTML=rows.filter(({course,n})=>
        [course.title,n.quote,n.note,JSON.stringify(n.ai?.messages||[])].join(' ').toLowerCase().includes(term)
      ).map(({course,n})=>`<section class="study-card"><header>${link('notes/'+course.id,course.title)}
          ${link('read/'+course.id+'?note='+encodeURIComponent(n.id),'定位原文 →','btn')}</header>
          <p>${esc(n.section||'')} · ${n.kind==='ai'?'AI 问答':n.note?'批注':'高亮'}</p>
          <blockquote>${esc(n.quote||'')}</blockquote>
          <div>${esc(n.note||n.ai?.messages?.at(-1)?.content?.slice(0,160)||'')}</div></section>`).join('')||
          '<p>'+(term?'没有匹配的标记':'在正文中选中文字即可高亮、批注或提问。')+'</p>';
    }
    input.oninput=draw;draw();return;
  }
  const records=screen==='records';
  root.innerHTML=`<div class="study-head"><h1>${title}</h1>${id?link(screen,'全部课程','btn'):''}</div>
    <p>${records?'按每道题最近一次判题统计正确率，错题保留曾经答错的题目。':'专项练习会更新答题记录，保留原有刷题轮次。'}</p>`;
  const cards=await Promise.all(state.archives.filter(a=>!id||a.id===id).map(async a=>{
    try{
      const s=await api.study(a.id);
      return `<section class="study-card"><header>${link('course/'+a.id,a.title)}
       ${s.total?link('quiz/'+a.id,'进入题库 →','btn primary'):link('read/'+a.id,'阅读','btn')}</header>
       <progress value="${s.done}" max="${s.total||1}"></progress>
       <p>${s.total?'已练 '+s.done+' / '+s.total+' 题 · 正确 '+s.correct+' 题':'本课暂无题库'}</p>
       ${records?metrics(s):s.total?practice(s):''}
       <footer>${link('notes/'+a.id,'查看批注') }${link((records?'practice/':'records/')+a.id,records?'专项练习':'学习记录')}</footer></section>`;
    }catch{return '<p>'+esc(a.title)+' 暂时无法读取</p>';}
  }));
  if(epoch===seq)root.insertAdjacentHTML('beforeend',cards.join('')||'<p>导入课程后即可使用。</p>');
}
