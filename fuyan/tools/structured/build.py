"""One source -> archive@1 ZIP (desktop HTML + content@1 native reader). Python 3.10+."""
import html,json,re,zipfile,sys,datetime,os,tempfile
from pathlib import Path
def check(ok,msg):
 if not ok:raise ValueError(msg)
def name(s):
 check(isinstance(s,str) and re.fullmatch(r'[A-Za-z0-9_-][A-Za-z0-9_.-]{0,79}',s),f'Invalid id {s}')
 return s
def esc(s):return html.escape(str(s),quote=True)
def encode(v):return json.dumps(v,ensure_ascii=False,separators=(',',':')).encode()
# Snapshot the app stylesheet into the fallback for older desktop clients.
css=(Path(__file__).resolve().parents[2]/'web/content/structured.css').read_text(encoding='utf8')
def navigation(data,groups):
 panes=data.get('panes')
 if 'panes' not in data:
  for key,g in groups.items():
   check(g.get('pane') in ('types','lessons','quick'),'unknown pane in '+key)
  return list(groups),''
 check(isinstance(panes,list) and panes,'panes must be a nonempty list')
 labels={}
 for pane in panes:
  pid=name(pane['id']);title=pane.get('title')
  check(pid not in labels and isinstance(title,str) and title.strip(),'invalid pane '+pid)
  labels[pid]=title
 check(set(labels)=={g.get('pane') for g in groups.values()},'undefined or empty pane')
 order=[];menu=[]
 for pid,title in labels.items():
  entries=[]
  for key,g in groups.items():
   if g['pane']!=pid:continue
   order.append(key)
   entries.append(f'<a href="#{name(key)}">{esc(g["title"])}</a>')
  menu.append(f'<div><strong>{esc(title)}</strong>{"".join(entries)}</div>')
 return order,'<nav class="course-index" aria-label="课程导航">'+''.join(menu)+'</nav>'

def comparison(n):
 cols=n.get('columns');rows=n.get('rows')
 check(isinstance(cols,list) and len(cols)>=2 and all(isinstance(x,str) and x.strip() for x in cols),'table headers')
 check(len(set(x.strip() for x in cols))==len(cols),'duplicate table header')
 check(isinstance(rows,list) and rows,'empty table')
 check(isinstance(n.get('t',''),str),'invalid table title')
 out=['<div class="compare" tabindex="0"><table>']
 if n.get('t'):out.append('<caption>'+esc(n['t'])+'</caption>')
 out.append('<thead><tr>'+''.join('<th scope="col">'+esc(x)+'</th>' for x in cols)+'</tr></thead><tbody>')
 for i,row in enumerate(rows,1):
  check(isinstance(row,list) and len(row)==len(cols) and all(isinstance(x,str) for x in row) and row[0].strip(),f'invalid table row {i}')
  out.append('<tr><th scope="row">'+esc(row[0])+'</th>')
  for label,value in zip(cols[1:],row[1:]):
   out.append(f'<td data-label="{esc(label)}">{esc(value)}</td>')
  out.append('</tr>')
 return ''.join(out)+'</tbody></table></div>'

def desktop_nav(meta,order,groups,blocks):
 # A reader@0.4.x heading belongs to its nearest section[id] or article[id].
 # Keep block anchors on divs so h3 entries populate their parent chapter.
 sections=meta.get('sections',[])
 if sections:
  ids=[gid for part in sections for gid in part['ids']]
  check(len(ids)==len(order) and set(ids)==set(order),'desktop chapter order')
  order=ids
 labels=meta.get('labels',{});counts=meta.get('counts',{})
 check(set(labels)<=set(blocks) and set(counts)<=set(groups),'desktop labels or counts')
 check(all(isinstance(x,str) and x.strip() for x in labels.values()),'invalid desktop label')
 check(all(isinstance(x,int) and x>=0 for x in counts.values()),'invalid desktop count')
 starts={part['ids'][0]:part['title'] for part in sections}
 nav=[];numbers={};rows=[]
 for i,gid in enumerate(order,1):
  g=groups[gid];badge=f'{i:02d}';title=g['title']
  if gid in starts:nav.append(dict(group=starts[gid]))
  nav.append(dict(sectionId=gid,anchor=gid,title=title,count=counts.get(gid,len(g['ids'])),badge=badge))
  # Avoid duplicate copies of the titles in the legacy annotation text projection.
  rows.append(f'<a href="#{name(gid)}" aria-label="{badge} {esc(title)}" data-title="{esc(title)}"><b>{badge}</b></a>')
  j=0
  for bid in g['ids']:
   if bid in labels:numbers[bid]=labels[bid]
   else:
    j+=1;numbers[bid]=f'{j:02d}'
 menu='<nav class="book-index" aria-label="全书目录">'+''.join(rows)+'</nav>' if sections else ''
 return order,nav,numbers,menu

def compile_book(source,dest):
 src=Path(source);root=src.parent
 payload=json.loads(src.read_text(encoding='utf8'));m=payload['manifest'].copy();data=payload['content']
 cid=name(m['id']);check(m['title'] and m['version'] and data['schema']=='fuyan/content@1','manifest/schema')
 groups=data['groups'];blocks=data['blocks'];ids=set(groups)|set(blocks)
 check(len(ids)==len(groups)+len(blocks) and groups and blocks,'duplicate group/block')
 allBlocks=[i for g in groups.values() for i in g['ids']]
 check(len(allBlocks)==len(set(allBlocks)) and set(allBlocks)==set(blocks),'unreachable or repeated block')
 reserved=set();known=set(ids);assets={};links=set();switches=set();parts=[]
 masters=set();total=0
 def master(key):
  check(isinstance(key,str) and key.strip() and key not in masters and key not in ('__proto__','prototype','constructor'),'invalid or duplicate mastery key '+str(key))
  masters.add(key)
  return f'<button class="master-btn" data-act="module-mastered" data-key="{esc(key)}">标记已掌握</button>'
 def render(nodes,depth=0):
  nonlocal total
  check(isinstance(nodes,list) and depth<=24,'invalid or deeply nested nodes')
  total+=len(nodes);check(total<=50000,'too many content nodes')
  result=[]
  for n in nodes:
   kind=n['k'];check(kind in 'p h3 h4 b a span dd dt sub link jump key score switch fold image table row cell caption figcaption item lead intro hint exam-banner prereq-foot clue-box trap-box paper-band related checklist-title'.split(),kind)
   text=esc(n.get('t','')).replace('\n','<br>')
   if n.get('runs'):
    text=esc(n.get('prefix',''))
    for idx,(t,b,link) in enumerate(n['runs']):
     v=esc(t).replace('\n','<br>')
     if idx==0 and kind=='key' and len(n['runs'])>1 and n['runs'][1][0]=='\n':
      v='<strong class="answer-label">'+v+'</strong>'
     elif b:v='<strong>'+v+'</strong>'
     if link:links.add(name(link));v=f'<a href="#{link}">{v}</a>'
     text+=v
   ident=n.get('id')
   if kind=='image':
    fn=n['file'];check(re.fullmatch(r'[a-zA-Z0-9_./-]+',fn) and '..' not in fn and not fn.startswith('/'),fn)
    file=(root/'assets'/fn).resolve()
    check(not fn.startswith('/') and file.is_relative_to((root/'assets').resolve()) and file.is_file(),'missing image '+fn)
    assets['assets/'+fn]=file.read_bytes()
    result.append(f'<img loading="lazy" src="assets/{fn}" alt="{text}">')
   elif kind=='table':result.append(comparison(n))
   elif kind=='row':result.append('<div class="row">'+render(n['c'],depth+1)+'</div>')
   elif kind=='jump':
    links.add(name(ident));result.append(f'<p><a href="#{ident}">{text} ↗</a></p>')
   elif kind=='fold':
    attr=''
    if ident:
     check(ident not in known|reserved,ident);known.add(name(ident));attr=f' id="{ident}"'
    result.append(f'<details{attr}><summary>{text}</summary>{render(n["c"],depth+1)}</details>')
   elif kind=='switch':
    name(ident);check(ident not in switches,ident);switches.add(ident)
    uid=f"mode-{ident}"
    for key in (uid+'-t',uid+'-e'):
     check(key not in known|reserved,'reserved control id '+key);reserved.add(key)
    result.append(f'<div class="dual"><input type="radio" class="q-t" id="{uid}-t" name="{uid}" checked><label for="{uid}-t">带我搞懂</label><input type="radio" class="q-e" id="{uid}-e" name="{uid}"><label for="{uid}-e">考场怎么写</label><div class="teach">{render(n["c"],depth+1)}</div><div class="exam">{render(n["exam"],depth+1)}</div></div>')
    if n.get('masterKey'):result.append(master(n['masterKey']))
   else:
    tag='h4' if kind in ['h3','h4'] else 'p'
    if kind=='score':text='<b>'+esc(n['number'])+'</b>　'+text
    result.append(f'<{tag} class="{kind}">{text}</{tag}>')
  return ''.join(result)
 order,menu=navigation(data,groups)
 order,nav,numbers,overview=desktop_nav(payload.get('desktop',{}),order,groups,blocks)
 if menu or overview:parts.append(overview or menu)
 for i,gid in enumerate(order,1):
  g=groups[gid]
  name(gid);check(g['ids'] and g['title'],'group '+gid)
  # Use the existing heading index without adding a second copy of the chapter name.
  parts.append(f'<section id="{gid}"><header class="chapter-title" role="heading" aria-level="2"><b>{i:02d}</b>{esc(g["title"])}</header>')
  parts.append(render(g.get('intro',[])))
  if len(g['ids'])>1:
   parts.append(f'<nav class="entry-index" aria-label="{esc(g["title"])}目录">')
   for bid in g['ids']:
    title=esc(blocks[bid]["title"]);label=esc(numbers[bid])
    parts.append(f'<a href="#{name(bid)}" aria-label="{label} {title}" data-title="{title}"><b>{label}</b></a>')
   parts.append('</nav>')
  for bid in g['ids']:
   name(bid);b=blocks[bid];check(b['title'] and b['c'],bid)
   heading=f'<h3><b class="entry-no">{esc(numbers[bid])}</b> {esc(b["title"])}</h3>'
   back=f'<a class="back-index" href="#{gid}">↑ 本节目录</a>'
   parts.append(f'<div id="{bid}" class="study-entry">'+heading+render(b['c'])+'<footer>'+master(b.get('masterKey',bid))+back+'</footer></div>')
  parts.append('</section>')
 check(links<=known,'dangling links '+str(links-known))
 qs=payload.get('questions',[]);qids={q['id'] for q in qs};check(len(qids)==len(qs),'duplicate question')
 for q in qs:
  check((q.get('stem') or q.get('stemEn')) and q['id'] and q.get('type'),'question')
  if q['type'] in ('single','multi'):
   check(all(isinstance(o,dict) and (o.get('zh') or o.get('en')) for o in q['options']),q['id'])
   check(q['type']!='single' or len(q['answer'])==1,q['id'])
  if q['type']=='truefalse':check(q.get('answerText') in (['true'],['false']),q['id'])
  if q['type'] in ('single','multi'):
   answer=q['answer']
   check(isinstance(answer,list) and answer and all(type(x) is int and 0<=x<len(q['options']) for x in answer),q['id'])
   check(len(set(answer))==len(answer),'duplicate answer '+q['id'])
 for b in blocks.values():
  links=b.get('questions',[])
  check(isinstance(links,list) and len(set(links))==len(links) and set(links)<=qids,'bad practice link')
 m.update(schema='fuyan/archive@1',nav=nav,contentSchema=data['schema'],builtAt=datetime.datetime.now().astimezone().isoformat(timespec='seconds'))
 m.pop('desktop',None)
 if payload.get('desktop',{}).get('labels'):
  m['desktop']={'labels':payload['desktop']['labels']}
 m['quiz']=dict(total=len(qs),topics=sorted(set(q.get('topic','') for q in qs)),tags=sorted({t for q in qs for t in q.get('tags',[])}),types=sorted({q['type'] for q in qs}))
 doc='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main class="review-board"><h1>'+esc(m['title'])+'</h1>'+''.join(parts)+'</main></body></html>'
 files={'manifest.json':encode(m),'content.json':encode(data),'content.html':doc.encode(),'questions.json':encode(dict(schema='fuyan/questions@1',count=len(qs),questions=qs)),**assets}
 check(len(files)<=2048 and sum(map(len,files.values()))<=128*1024**2,'archive exceeds Android unpacking limits')
 check(all(len(buf)<=16*1024**2 for fn,buf in files.items() if not fn.startswith('assets/')),'document exceeds Android limit')
 dest=Path(dest);dest.parent.mkdir(parents=True,exist_ok=True)
 with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False) as f:tmp=Path(f.name)
 try:
  with zipfile.ZipFile(tmp,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
   for fn,raw in files.items():z.writestr(cid+'/'+fn,raw)
  with zipfile.ZipFile(tmp) as z:check(not z.testzip(),'zip validation')
  os.replace(tmp,dest)
 finally:tmp.unlink(missing_ok=True)
 print(cid,len(groups),len(blocks),len(qs),len(assets),dest)
if __name__=='__main__':compile_book(*sys.argv[1:])
