const key='fuyan.typography';
const defaults={size:18,leading:1.85,width:1040,font:'sans'};
const fonts={sans:'"Segoe UI","Microsoft YaHei UI",system-ui,sans-serif',serif:'"Noto Serif SC","Source Han Serif SC","Songti SC","SimSun",serif'};
const pref={...defaults};
try{Object.assign(pref,JSON.parse(localStorage.getItem(key)||'{}'));}catch{}
export function paint(doc=document){
  const root=doc.documentElement;
  root.style.setProperty('--reading-size',Math.min(24,Math.max(14,+pref.size||18))+'px');
  root.style.setProperty('--reading-leading',Math.min(2.4,Math.max(1.4,+pref.leading||1.85)));
  root.style.setProperty('--reading-width',Math.min(1440,Math.max(660,+pref.width||1040))+'px');
  root.style.setProperty('--reading-face',fonts[pref.font]||fonts.sans);
}
paint();
export function preferences(panel,fy=null,w=null){
  panel.classList.add('type-panel');
  function draw(){
    panel.innerHTML=`<header><strong>阅读排版</strong><button type="button" data-default>恢复默认</button></header>
      <label>字号 <input type="range" min="14" max="24" value="${pref.size}" data-pref="size"><output>${pref.size}</output></label>
      <label>行距 <input type="range" min="1.4" max="2.4" step=".05" value="${pref.leading}" data-pref="leading"><output>${pref.leading}</output></label>
      <label>字体<select data-pref="font"><option value="sans">系统黑体</option><option value="serif">宋体</option></select></label>
      <label>版心<select data-pref="width"><option value="800">窄幅</option><option value="1040">标准</option><option value="1360">宽幅</option></select></label>`;
    panel.querySelectorAll('select').forEach(s=>s.value=pref[s.dataset.pref]);
    panel.querySelector('[data-default]').onclick=()=>{update(defaults);draw();};
  }
  function update(patch){
    const point=fy?.api.readingPoint();
    Object.assign(pref,patch);
    localStorage.setItem(key,JSON.stringify(pref));paint();
    if(w){
      paint(w.document);
      const y=fy.api.anchorY(point);
      if(y!=null)w.scrollTo(0,y);
      fy.host.onScroll?.({y:w.scrollY});
    }
  }
  panel.oninput=e=>{
    const el=e.target;
    if(!el.dataset.pref)return;
    update({[el.dataset.pref]:el.value});
    if(el.nextElementSibling)el.nextElementSibling.value=el.value;
  };
  draw();
}

export function enableFigures(doc) {
  const pictures=doc.querySelectorAll('.study-entry img');
  if(!pictures.length)return;
  const viewer=document.createElement('dialog');
  viewer.className='figure-viewer';
  viewer.innerHTML='<img alt=""><div><button data-z="-">−</button><button data-z="reset">适应窗口</button><button data-z="+">＋</button><button data-z="close">关闭 ×</button></div>';
  document.body.append(viewer);
  const image=viewer.querySelector('img');
  let x=0,y=0,z=1,drag,origin,closing=false;
  function draw(){
    const maxX=Math.max(0,(image.offsetWidth*z-innerWidth*.75)/2);
    const maxY=Math.max(0,(image.offsetHeight*z-innerHeight*.65)/2);
    x=Math.max(-maxX,Math.min(maxX,x));y=Math.max(-maxY,Math.min(maxY,y));
    image.style.transform=`translate(${x}px,${y}px) scale(${z})`;
  }
  function zoom(value,cx=innerWidth/2,cy=innerHeight/2){
    const next=Math.min(8,Math.max(1,value));
    x+=(cx-innerWidth/2-x)*(1-next/z);
    y+=(cy-innerHeight/2-y)*(1-next/z);
    z=next;
    if(z===1)x=y=0;
    draw();
  }
  function open(pic){
    const start=pic.getBoundingClientRect(),frame=doc.defaultView.frameElement.getBoundingClientRect();
    origin=null; closing=false;
    image.src=pic.src; image.alt=pic.alt;
    viewer.showModal();zoom(1);
    image.decode().then(()=>{
      if(!viewer.open||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      const r=image.getBoundingClientRect();
      origin=`translate(${start.left+frame.left+start.width/2-r.left-r.width/2}px,${start.top+frame.top+start.height/2-r.top-r.height/2}px) scale(${start.width/r.width})`;
      image.animate([{transform:origin},{transform:'none'}],{duration:290,easing:'cubic-bezier(.2,.82,.22,1)'});
    }).catch(()=>{});
  }
  for(const pic of pictures){
    pic.tabIndex=0;pic.role='button';pic.title='点击放大';
    pic.onclick=()=>open(pic);
    pic.onkeydown=e=>{if(e.key==='Enter')open(pic);};
  }
  image.ondragstart=()=>false;
  image.onpointerdown=e=>{image.setPointerCapture(e.pointerId);drag=[e.clientX-x,e.clientY-y];};
  image.onpointermove=e=>{if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];draw();}};
  image.onlostpointercapture=()=>{drag=null;};
  image.ondblclick=()=>zoom(1);
  viewer.onwheel=e=>{e.preventDefault();zoom(z*Math.exp(-e.deltaY*.002),e.clientX,e.clientY);};
  function close(){
    if(closing)return;
    if(!origin||matchMedia('(prefers-reduced-motion: reduce)').matches)return viewer.close();
    closing=true;
    image.animate([{transform:getComputedStyle(image).transform},{transform:origin}],
      {duration:185,easing:'ease-in-out',fill:'forwards'}).onfinish=e=>{
        viewer.close(); e.target.cancel();
      };
  }
  viewer.oncancel=e=>{e.preventDefault();close();};
  viewer.onclick=e=>{
    const op=e.target.dataset.z;
    if(op==='close'||e.target===viewer)close();
    else if(op)zoom(op==='reset'?1:z*(op==='+'?1.35:1/1.35));
  };
  return ()=>viewer.remove();
}
