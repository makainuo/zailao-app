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
css="""
*{box-sizing:border-box}body{margin:0;background:var(--paper,#fff);color:var(--text,#172037);font-family:system-ui,"Microsoft YaHei",sans-serif;font-size:17px;line-height:1.82}
html[data-theme=dark]{--paper:#171a21;--text:#edeefa;--accent:#99baff;--soft:#242c3c}
main{max-width:1060px;margin:0 auto;padding:24px 5vw 96px}h1{font-size:36px}h2{margin:2em 0 .75em;border-bottom:1px solid #849aba45;padding-bottom:.45em}
h3{font-size:1.25em;margin:0 0 .8em}p{margin:.67em 0;overflow-wrap:anywhere}section,article,details{scroll-margin:32px}
a,.dt,.link{color:var(--accent,#305bc9);text-decoration:none}a:hover{text-decoration:underline}
article{padding:26px 0;border-bottom:1px solid #8596b542}details,.key,.lead,.clue-box,.trap-box,.exam-banner{background:var(--soft,#f1f6fe);border-radius:14px;padding:12px 18px;margin:1em 0}
summary,label,button{cursor:pointer}summary,.dt,.checklist-title{font-weight:650}.row{display:grid;grid-template-columns:minmax(140px,24%) 1fr;align-items:baseline;border-bottom:1px solid #8ea5cd55;padding:.5em}
.row>*{grid-column:2;margin:.22em 0}.row>:first-child{grid-column:1;grid-row:1 / span 12}
img{display:block;max-width:100%;height:auto;margin:auto;border-radius:10px}.caption,.figcaption,.sub,.prereq-foot{font-size:.87em;opacity:.8}
.dual>input{position:absolute;opacity:0}.dual>label,button{font:inherit;font-size:.9em;background:var(--soft,#f1f6fe);color:var(--accent,#305bc9);border-radius:18px;padding:.4em 1em;display:inline-block;border:0;margin:4px}
.dual>input:checked+label,button.on{background:#355dd8;color:white}.dual>.exam,.dual>.teach{display:none}
.dual>.q-e:checked~.exam,.dual>.q-t:checked~.teach{display:block}.dual>input:focus-visible+label{outline:2px solid}
.course-index,.compare{border:1px solid #849aba55;border-radius:16px;margin:1.2em 0;overflow:auto}
.course-index div{display:flex;flex-wrap:wrap;gap:6px 18px;padding:12px 18px}.course-index strong{min-width:6em}
.course-index div:nth-child(odd),.compare thead,.compare tbody tr:nth-child(even){background:var(--soft,#f1f6fe)}
.compare table{border-collapse:collapse;width:100%;font-size:.94em;line-height:1.6}
.compare th,.compare td,.compare caption{padding:12px 16px;text-align:left;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}
.compare th,.compare td{min-width:8em;border-top:1px solid #849aba45}
.compare caption,.compare tbody th{font-weight:650;color:var(--accent,#305bc9)}
@media(max-width:640px){
.compare table,.compare tbody,.compare tr,.compare caption,.compare tbody th{display:block}
.compare thead{position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden}
.compare td{display:grid;grid-template-columns:34% 1fr;gap:12px;border:0;padding-top:3px}
.compare td:before{content:attr(data-label);opacity:.76}}
@media(max-width:640px){.row{display:block}main{padding:16px}body{font-size:16px}}
"""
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

def compile_book(source,dest):
 src=Path(source);root=src.parent
 payload=json.loads(src.read_text(encoding='utf8'));m=payload['manifest'].copy();data=payload['content']
 cid=name(m['id']);check(m['title'] and m['version'] and data['schema']=='fuyan/content@1','manifest/schema')
 groups=data['groups'];blocks=data['blocks'];ids=set(groups)|set(blocks)
 check(len(ids)==len(groups)+len(blocks) and groups and blocks,'duplicate group/block')
 allBlocks=[i for g in groups.values() for i in g['ids']]
 check(len(allBlocks)==len(set(allBlocks)) and set(allBlocks)==set(blocks),'unreachable or repeated block')
 known=set(ids);assets={};links=set();switches=set();parts=[]
 def master(key):return f'<button class="master-btn" data-act="module-mastered" data-key="{esc(key)}">标记已掌握</button>'
 def render(nodes):
  result=[]
  for n in nodes:
   kind=n['k'];check(kind in 'p h3 h4 b a span dd dt sub link jump key score switch fold image table row cell caption figcaption item lead intro hint exam-banner prereq-foot clue-box trap-box paper-band related checklist-title'.split(),kind)
   text=esc(n.get('t','')).replace('\n','<br>')
   if n.get('runs'):
    text=esc(n.get('prefix',''))
    for t,b,link in n['runs']:
     v=esc(t).replace('\n','<br>')
     if b:v='<strong>'+v+'</strong>'
     if link:links.add(name(link));v=f'<a href="#{link}">{v}</a>'
     text+=v
   ident=n.get('id')
   if kind=='image':
    fn=n['file'];check(re.fullmatch(r'[a-zA-Z0-9_./-]+',fn) and '..' not in fn and not fn.startswith('/'),fn)
    assets['assets/'+fn]=(root/'assets'/fn).read_bytes()
    result.append(f'<img loading="lazy" src="assets/{fn}" alt="{text}">')
   elif kind=='table':result.append(comparison(n))
   elif kind=='row':result.append('<div class="row">'+render(n['c'])+'</div>')
   elif kind=='jump':
    links.add(name(ident));result.append(f'<p><a href="#{ident}">{text} ↗</a></p>')
   elif kind=='fold':
    attr=''
    if ident:
     check(ident not in known,ident);known.add(name(ident));attr=f' id="{ident}"'
    result.append(f'<details{attr}><summary>{text}</summary>{render(n["c"])}</details>')
   elif kind=='switch':
    name(ident);check(ident not in switches,ident);switches.add(ident)
    uid=f"mode-{ident}"
    result.append(f'<div class="dual"><input type="radio" class="q-t" id="{uid}-t" name="{uid}" checked><label for="{uid}-t">带我搞懂</label><input type="radio" class="q-e" id="{uid}-e" name="{uid}"><label for="{uid}-e">考场怎么写</label><div class="teach">{render(n["c"])}</div><div class="exam">{render(n["exam"])}</div></div>')
    if n.get('masterKey'):result.append(master(n['masterKey']))
   else:
    tag='h4' if kind in ['h3','h4'] else 'p'
    if kind=='score':text='<b>'+esc(n['number'])+'</b>　'+text
    result.append(f'<{tag} class="{kind}">{text}</{tag}>')
  return ''.join(result)
 nav=[]
 order,menu=navigation(data,groups)
 if menu:parts.append(menu)
 for gid in order:
  g=groups[gid]
  name(gid);check(g['ids'] and g['title'],'group '+gid)
  nav.append(dict(sectionId=gid,anchor=gid,title=g['title'],count=len(g['ids'])))
  parts.append(f'<section id="{gid}"><h2>{esc(g["title"])}</h2>'+render(g.get('intro',[])))
  for bid in g['ids']:
   name(bid);b=blocks[bid];check(b['title'] and b['c'],bid)
   parts.append(f'<article id="{bid}"><h3>{esc(b["title"])}</h3>'+render(b['c'])+master(b.get('masterKey',bid))+'</article>')
  parts.append('</section>')
 check(links<=known,'dangling links '+str(links-known))
 qs=payload.get('questions',[]);qids={q['id'] for q in qs};check(len(qids)==len(qs),'duplicate question')
 for q in qs:
  check((q.get('stem') or q.get('stemEn')) and q['id'] and q.get('type'),'question')
  if q['type'] in ('single','multi'):
   check(all(isinstance(o,dict) and (o.get('zh') or o.get('en')) for o in q['options']),q['id'])
   check(q['type']!='single' or len(q['answer'])==1,q['id'])
  if q['type']=='truefalse':check(q.get('answerText') in (['true'],['false']),q['id'])
  if q['type'] in ('single','multi'):check(q['answer'] and all(0<=x<len(q['options']) for x in q['answer']),q['id'])
 for b in blocks.values():check(set(b.get('questions',[]))<=qids,'bad practice link')
 m.update(schema='fuyan/archive@1',nav=nav,contentSchema=data['schema'],builtAt=datetime.datetime.now().astimezone().isoformat(timespec='seconds'))
 m['quiz']=dict(total=len(qs),topics=sorted(set(q.get('topic','') for q in qs)),tags=sorted({t for q in qs for t in q.get('tags',[])}),types=sorted({q['type'] for q in qs}))
 doc='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main class="review-board"><h1>'+esc(m['title'])+'</h1>'+''.join(parts)+'</main></body></html>'
 files={'manifest.json':encode(m),'content.json':encode(data),'content.html':doc.encode(),'questions.json':encode(dict(schema='fuyan/questions@1',count=len(qs),questions=qs)),**assets}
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
