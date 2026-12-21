package com.zailao.courses;

import android.content.*;

import android.graphics.*;
import android.text.*;
import android.text.style.*;
import android.widget.*;
import android.view.*;
import org.json.*;
import java.util.*;
import java.time.Instant;
import java.io.*;

final class Learning {
    final MainActivity a;
    final SharedPreferences db;
    final Map<String,JSONObject> books=new LinkedHashMap<>();
    final Map<String,String> master=new HashMap<>();
    final Map<String,String> parents=new HashMap<>();
    final Map<JSONObject,NoteMatch> matches=new IdentityHashMap<>();
    final Map<JSONObject,String> favorites=new IdentityHashMap<>();
    JSONObject layouts;
    String focus;
    static String now(){return Instant.now().toString();}
    static long time(String iso){try{return Instant.parse(iso).toEpochMilli();}catch(Exception e){return 0;}}
    static JSONObject put(JSONObject o,String key,Object v){try{return o.put(key,v);}catch(JSONException e){throw new IllegalArgumentException(e);}}
    static JSONObject obj(Object... fields){JSONObject o=new JSONObject();for(int i=0;i<fields.length;i+=2)put(o,(String)fields[i],fields[i+1]);return o;}
    static JSONObject get(JSONObject o,String key){
        JSONObject v=o.optJSONObject(key);if(v==null){v=new JSONObject();put(o,key,v);}return v;
    }
    static JSONArray arr(JSONObject o,String key){
        JSONArray v=o.optJSONArray(key);if(v==null){v=new JSONArray();put(o,key,v);}return v;
    }
    static List<String> keys(JSONObject o){List<String> ids=new ArrayList<>();for(Iterator<String> it=o.keys();it.hasNext();)ids.add(it.next());return ids;}
    static JSONObject blank(String id){
        return obj("progress",obj("schema","fuyan/progress@1","archiveId",id),
            "annotations",obj("schema","fuyan/notes@1","archiveId",id,"items",new JSONArray()));
    }
    static String course(String key){return key.split("/",2)[0].substring(7);}
    static String part(String key){return key.substring(key.indexOf('/')+1);}
    JSONObject book(String id){return books.computeIfAbsent(id,Learning::blank);}
    JSONObject progress(String id){return get(book(id),"progress");}
    JSONObject quiz(String id){return get(progress(id),"quiz");}
    JSONArray notes(String id){return arr(get(book(id),"annotations"),"items");}
    JSONArray bookmarks(String id){return arr(get(progress(id),"read"),"bookmarks");}
    void save(String id){
        put(progress(id),"updatedAt",now());
        db.edit().putString("course:"+id,book(id).toString()).apply();
    }
    Learning(MainActivity a){
        this.a=a;db=a.getSharedPreferences("portable_records",0);
        for(String key:db.getAll().keySet())if(key.startsWith("course:")){
            try{books.put(key.substring(7),new JSONObject(db.getString(key,"")));}catch(Exception e){a.notice("记录读取失败，已保留原文件。");}
        }
        for(String key:keys(a.blocks)){
            JSONObject b=a.blocks.optJSONObject(key);
            master.put(key,b.optString("masterKey",b.optString("raw",part(key))));
            collect(b.optJSONArray("c"),key);
        }
    }
    void collect(JSONArray nodes,String key){
        if(nodes==null)return;
        for(int i=0;i<nodes.length();i++){
            JSONObject n=nodes.optJSONObject(i);
            if(n.has("masterKey"))master.put(n.optString("id"),n.optString("masterKey"));
            if(n.optString("k").equals("fold")&&n.has("id"))parents.put(n.optString("id"),key);
            collect(n.optJSONArray("c"),key);collect(n.optJSONArray("exam"),key);
        }
    }
    void initialize(Runnable ready){
        Runnable finish=()->{positions();ready.run();};
        if(db.getBoolean("migrated",false)){finish.run();return;}
        if(a.services.bridge()){
            migratePreview();finish.run();
        }else if(new File(a.getApplicationInfo().dataDir,"app_webview").exists()){
            LegacyReader.read(a,this,finish);
        }else{db.edit().putBoolean("migrated",true).apply();finish.run();}
    }
    void migratePreview(){
        Map<String,?> old=a.getSharedPreferences("private_neuro",0).getAll();
        String previous=(String)old.get("last");
        JSONObject incoming=new JSONObject();
        for(String key:old.keySet()){
            int split=key.indexOf(':');if(split<0)continue;
            String kind=key.substring(0,split),path=key.substring(split+1);
            if(!kind.matches("fav|done|result|y"))continue;
            String id=path.startsWith("course:")?course(path):"neurology";
            String local=path.startsWith("course:")?part(path):path;
            if(!incoming.has(id))put(incoming,id,blank(id));
            JSONObject p=get(get(incoming,id),"progress");put(p,"updatedAt",now());
            if(kind.equals("result")){
                boolean ok=(Integer)old.get(key)>0;
                put(get(get(p,"quiz"),"records"),local,obj("ok",ok,"at",now()));
                if(!ok)put(get(get(p,"quiz"),"wrong"),local,true);
            }
            if(kind.equals("done")&&Boolean.TRUE.equals(old.get(key)))put(get(get(p,"modules"),"mastered"),id.equals("neurology")?"neuro-"+local:local,true);
            if(kind.equals("fav")&&Boolean.TRUE.equals(old.get(key)))arr(get(p,"read"),"bookmarks").put(obj("id","preview-"+local,"sectionId",local,"block",local,"y",0,"at",now()));
            if(kind.equals("y")&&path.equals(previous)){put(get(p,"read"),"anchor",local);put(get(p,"native"),"block",local);put(get(p,"native"),"offset",old.get(key));}
        }
        if(previous!=null){
            String id=previous.startsWith("course:")?course(previous):"neurology";
            if(!incoming.has(id))put(incoming,id,blank(id));
            JSONObject state=get(get(incoming,id),"progress");
            put(state,"updatedAt",now());put(get(state,"native"),"block",previous.startsWith("course:")?part(previous):previous);
        }
        restore(incoming,false);db.edit().putBoolean("migrated",true).apply();
    }
    void positions(){
        long latest=-1;SharedPreferences.Editor edit=a.pref.edit();edit.remove("last");
        for(String cid:keys(a.courses)){
            String id=course(cid);edit.remove("last:"+cid);
            JSONObject p=progress(id),n=get(p,"native"),read=get(p,"read"),position=get(get(p,"zailaoAndroid"),"position");
            String anchor=read.optString("anchor",position.optString("section"));
            String target=resolve(id,n.optString("block",position.optString("anchor")),anchor,position.optInt("offset",read.optInt("offset")));
            if(target!=null){
                edit.putString("last:"+cid,target).putInt("y:"+target,part(target).equals(n.optString("block"))?Math.max(0,n.optInt("offset")):0);
                long at=time(n.optString("at",p.optString("updatedAt")));
                if(at>latest){edit.putString("last",target);latest=at;}
            }
        }
        edit.apply();
    }
    // 0.4.x stored CSS pixels relative to the section. They are not native scroll offsets.
    String legacyBlock(String id,String section,int offset){
        if(offset<=0||section.isEmpty())return "";
        if(layouts==null){
            layouts=new JSONObject();
            try(InputStream in=a.getAssets().open("legacy-offsets.json");
                Scanner data=new Scanner(in,"UTF-8").useDelimiter("\\A")){
                if(data.hasNext())layouts=new JSONObject(data.next());
            }catch(Exception ignored){return "";}
        }
        JSONObject course=layouts.optJSONObject(id);
        if(course==null)return "";
        JSONObject widths=course.optJSONObject("widths");
        int width=a.getResources().getConfiguration().screenWidthDp,dist=Integer.MAX_VALUE;
        JSONArray rows=null;
        for(String w:keys(widths)){
            int delta=Math.abs(width-Integer.parseInt(w));
            if(delta<dist){dist=delta;rows=widths.optJSONObject(w).optJSONArray(section);}
        }
        if(rows==null)return "";
        String block="";
        for(int i=0;i<rows.length();i++){
            JSONArray pair=rows.optJSONArray(i);
            if(pair.optInt(1)>offset+90)break;
            block=pair.optString(0);
        }
        return block;
    }
    String resolve(String id,String local,String section,int offset){
        String pre="course:"+id+"/";
        if(a.blocks.has(pre+local))return pre+local;
        if(parents.containsKey(pre+local))return parents.get(pre+local);
        if(local.startsWith("section/"))local=local.substring(local.lastIndexOf('/')+1);
        String candidate=null,approx=legacyBlock(id,section,offset);
        for(String k:keys(a.blocks)){
            if(!k.startsWith(pre))continue;
            JSONObject b=a.blocks.optJSONObject(k);
            String raw=b.optString("raw");
            if(!local.isEmpty()&&local.equals(raw))return k;
            if(!section.isEmpty()&&section.equals(raw)&&candidate==null)candidate=k;
            if(!section.isEmpty()&&section.equals(a.groups.optJSONObject(b.optString("group")).optString("raw"))){
                if(!approx.isEmpty()&&approx.equals(raw))candidate=k;
                if(candidate==null)candidate=k;
            }
        }
        return candidate;
    }
    MainActivity.Page continueReading(String key){
        MainActivity.Page page=new MainActivity.Page(key);
        page.offset=a.pref.getInt("y:"+key,0);
        JSONObject state=get(progress(course(key)),"native");
        if(part(key).equals(state.optString("block"))){
            for(String field:new String[]{"opened","exam"}){
                JSONArray items=state.optJSONArray(field);if(items==null)continue;
                for(int i=0;i<items.length();i++)(field.equals("opened")?page.opened:page.exam).add(items.optString(i));
            }
        }
        return page;
    }
    void position(String key,int y){
        String id=course(key),raw=part(key);
        JSONObject p=progress(id),read=get(p,"read"),nativePos=get(p,"native");
        String sec=a.groups.optJSONObject(a.blocks.optJSONObject(key).optString("group")).optString("raw");
        put(nativePos,"opened",new JSONArray(a.cur.opened));put(nativePos,"exam",new JSONArray(a.cur.exam));
        put(nativePos,"block",raw);put(nativePos,"offset",y);put(nativePos,"at",now());
        put(read,"anchor",sec);put(read,"scrollY",y);put(read,"offset",0);
        JSONObject mobile=get(p,"zailaoAndroid");put(mobile,"mode","read");put(mobile,"position",obj("section",sec,"anchor",raw,"y",y,"offset",0));save(id);
    }
    int result(String key){
        JSONObject record=get(quiz(course(key)),"records").optJSONObject(part(key));
        return record==null?0:record.optBoolean("ok")?1:-1;
    }
    void answer(String key,boolean ok){
        String id=course(key);JSONObject q=quiz(id);
        put(get(q,"records"),part(key),obj("ok",ok,"at",now()));
        if(!ok)put(get(q,"wrong"),part(key),true);else get(q,"wrong").remove(part(key));
        save(id);
    }
    boolean flag(String path,Boolean change){
        int sep=path.indexOf(':');String name=path.substring(0,sep),key=path.substring(sep+1);
        String id=course(key),local=part(key);
        if(name.equals("fav")){
            JSONArray list=bookmarks(id);boolean found=false;
            for(int i=list.length()-1;i>=0;i--){
                JSONObject m=list.optJSONObject(i);if(m==null)continue;
                if(!favorites.containsKey(m))favorites.put(m,resolve(id,m.optString("block"),m.optString("sectionId"),m.optInt("offset")));
                if(key.equals(favorites.get(m))){
                    found=true;if(Boolean.FALSE.equals(change))list.remove(i);
                }
            }
            if(Boolean.TRUE.equals(change)&&!found){
                String section=a.blocks.optJSONObject(key).optString("group");
                list.put(obj("id","bm_"+UUID.randomUUID(),"block",local,"y",a.scroll.getScrollY(),"offset",0,
                    "section",a.groupName(section),"sectionId",a.groups.optJSONObject(section).optString("raw"),"at",now()));
            }
            if(change!=null)save(id);return found;
        }
        JSONObject flags=name.equals("done")?get(get(progress(id),"modules"),"mastered"):get(quiz(id),name.equals("favQ")?"fav":name);
        String field=name.equals("done")?master.getOrDefault(key,local):local;
        if(change!=null){if(change)put(flags,field,true);else flags.remove(field);save(id);}
        return flags.optBoolean(field);
    }
    void session(MainActivity.Page page){
        if(page.quiz.isEmpty())return;
        JSONObject current=a.question(page.quiz.get(page.index));
        String id=course(current.optString("_course"));JSONObject mobile=get(progress(id),"zailaoAndroid");
        JSONArray ids=new JSONArray();for(int index:page.quiz)ids.put("q:"+a.question(index).optString("raw"));
        String key="q:"+current.optString("raw");
        put(mobile,"lastQuestion",key);put(mobile,"mode","quiz");
        JSONObject prev=mobile.optJSONObject("session");
        put(mobile,"session",obj("ids",ids,"current",key,"selected",new JSONArray(page.choices),"revealed",page.answered,
              "settings",prev==null?obj():get(prev,"settings"),"status",page.answered?(result(current.optString("id"))>0?"right":"wrong"):""));
        save(id);
    }
    MainActivity.Page resume(String course){
        JSONObject mobile=get(progress(course(course)),"zailaoAndroid"),sess=get(mobile,"session");
        String current=sess.optString("current",mobile.optString("lastQuestion"));
        if(current.isEmpty())return null;
        Map<String,Integer> map=new LinkedHashMap<>();
        for(int i=0;i<a.questions.length();i++)if(a.question(i).optString("_course").equals(course))map.put("q:"+a.question(i).optString("raw"),i);
        if(!map.containsKey(current))return null;
        MainActivity.Page p=new MainActivity.Page("test");
        JSONArray ids=arr(sess,"ids");
        for(int i=0;i<ids.length();i++)if(map.containsKey(ids.optString(i)))p.quiz.add(map.get(ids.optString(i)));
        if(!p.quiz.contains(map.get(current))){p.quiz.clear();p.quiz.addAll(map.values());}
        p.index=p.quiz.indexOf(map.get(current));p.answered=sess.optBoolean("revealed");
        JSONArray selected=arr(sess,"selected");for(int i=0;i<selected.length();i++)p.choices.add(selected.optInt(i));
        return p;
    }
    JSONObject snapshot()throws JSONException{
        if(books.isEmpty())throw new JSONException("目前没有学习记录");
        JSONObject data=new JSONObject();
        for(String id:books.keySet())data.put(id,new JSONObject(books.get(id).toString()));
        return obj("meta",obj("schema","fuyan/backup@1","kind","all","reason","android","at",now()),"courses",data);
    }
    static void union(JSONObject to,JSONObject from){for(String k:keys(from))if(from.optBoolean(k))put(to,k,true);}
    static JSONArray combine(JSONArray left,JSONArray right,String date){
        Map<String,JSONObject> merged=new LinkedHashMap<>();
        for(JSONArray src:new JSONArray[]{left,right})for(int i=0;i<src.length();i++){
            JSONObject v=src.optJSONObject(i);if(v==null)continue;String key=v.optString("id");if(key.isEmpty())continue;
            JSONObject old=merged.get(key);if(old==null||time(v.optString(date))>=time(old.optString(date)))merged.put(key,v);
        }
        return new JSONArray(merged.values());
    }
    void restore(JSONObject incoming,boolean replace){
        SharedPreferences.Editor edit=db.edit();Map<String,JSONObject> next=new LinkedHashMap<>();
        for(String id:keys(incoming)){
            if(!CourseStore.validId(id))throw new IllegalArgumentException("无效课程编号");
            JSONObject existing;
            try{existing=new JSONObject(book(id).toString());}catch(Exception e){throw new IllegalArgumentException(e);}
            JSONObject src=incoming.optJSONObject(id);
            if(src.has("progress")){
                JSONObject p=get(src,"progress"),old=get(existing,"progress");
                if(!replace){
                    boolean newer=time(p.optString("updatedAt"))>=time(old.optString("updatedAt"));
                    JSONObject primary=newer?p:old,other=newer?old:p;
                    JSONObject q=get(primary,"quiz"),oq=get(other,"quiz");
                    JSONObject records=get(q,"records"),extra=get(oq,"records");
                    for(String k:keys(extra)){
                        JSONObject e=extra.optJSONObject(k),prev=records.optJSONObject(k);
                        if(e!=null&&(prev==null||time(e.optString("at"))>time(prev.optString("at"))))put(records,k,e);
                    }
                    for(String k:new String[]{"wrong","fav"})union(get(q,k),get(oq,k));
                    for(String k:keys(records)){
                        JSONObject rec=records.optJSONObject(k);
                        if(rec!=null&&rec.optBoolean("ok"))get(q,"wrong").remove(k);
                    }
                    JSONObject mobile=get(primary,"zailaoAndroid"),alternate=get(other,"zailaoAndroid");
                    if(!mobile.has("session")&&alternate.has("session"))put(mobile,"session",alternate.opt("session"));
                    if(!primary.has("native")&&!get(primary,"read").has("anchor")&&other.has("native"))put(primary,"native",other.opt("native"));
                    for(String k:new String[]{"modules","naming"})union(get(get(primary,k),"mastered"),get(get(other,k),"mastered"));
                    put(get(primary,"read"),"bookmarks",combine(arr(get(other,"read"),"bookmarks"),arr(get(primary,"read"),"bookmarks"),"at"));
                    for(String k:keys(other))if(!primary.has(k)&&!k.equals("native"))put(primary,k,other.opt(k));
                    p=primary;
                }
                put(existing,"progress",p);
            }
            if(src.has("annotations")){
                JSONObject n=get(src,"annotations");if(!replace)put(n,"items",combine(notes(id),arr(n,"items"),"updatedAt"));put(existing,"annotations",n);
            }
            edit.putString("course:"+id,existing.toString());next.put(id,existing);
        }
        if(!edit.commit())throw new IllegalStateException("存储空间不足");books.putAll(next);
    }

    String text(JSONObject n){
        if(!n.has("runs"))return n.optString("t");
        StringBuilder b=new StringBuilder(n.optString("prefix"));JSONArray r=n.optJSONArray("runs");
        for(int i=0;i<r.length();i++)b.append(r.optJSONArray(i).optString(0));return b.toString();
    }
    boolean locate(MainActivity.Page page,JSONArray nodes,String id,Object target){
        if(nodes==null)return false;
        for(int i=0;i<nodes.length();i++){
            JSONObject n=nodes.optJSONObject(i);String kind=n.optString("k"),key=n.optString("id");
            if(target==n)return true;
            if(target!=null&&kind.equals("table")){
                JSONArray rows=n.optJSONArray("rows");
                if(target==n.optJSONArray("columns"))return true;
                for(int j=0;j<rows.length();j++)if(target==rows.optJSONArray(j))return true;
            }
            if((target==null&&kind.equals("fold")&&key.equals(id))||locate(page,n.optJSONArray("c"),id,target)){
                if(kind.equals("fold"))page.opened.add(key.isEmpty()?n.optString("t"):key);return true;
            }
            if(locate(page,n.optJSONArray("exam"),id,target)){page.exam.add(key);return true;}
        }
        return false;
    }
    // Compare both sides of every occurrence. A tie is safer left in the notes list.
    final class NoteMatch {
        final String quote,left,right;
        String block;
        Object node;
        int cell,start,score=-1;
        boolean tie;
        NoteMatch(JSONObject anchor){
            quote=anchor.optString("quote");left=clean(anchor.optString("prefix"));right=clean(anchor.optString("suffix"));
        }
        String clean(String s){return s.replaceAll("[\\s\\p{Z}]+","");}
        void check(String key,Object source,int col,String value){
            for(int pos=value.indexOf(quote);pos>=0;pos=value.indexOf(quote,pos+1)){
                int end=pos+quote.length();
                String before=clean(value.substring(Math.max(0,pos-64),pos));
                String after=clean(value.substring(end,Math.min(value.length(),end+64)));
                int l=0,r=0;
                while(l<left.length()&&l<before.length()&&left.charAt(left.length()-1-l)==before.charAt(before.length()-1-l))l++;
                while(r<right.length()&&r<after.length()&&right.charAt(r)==after.charAt(r))r++;
                int rank=l+r;
                if(rank==score)tie=true;
                if(rank>score){score=rank;block=key;node=source;cell=col;start=pos;tie=false;}
            }
        }
        void scan(String key,JSONArray nodes){
            if(nodes==null)return;
            for(int i=0;i<nodes.length();i++){
                JSONObject n=nodes.optJSONObject(i);String k=n.optString("k");
                if(k.equals("table")){
                    JSONArray rows=n.optJSONArray("rows");
                    for(int j=-1;j<rows.length();j++){
                        JSONArray row=j<0?n.optJSONArray("columns"):rows.optJSONArray(j);
                        for(int col=0;col<row.length();col++)check(key,row,col,row.optString(col));
                    }
                }else if(!k.matches("fold|switch|row|score|image|jump")){
                    String s=text(n);
                    if(k.matches("key|clue-box|trap-box|exam-banner")){
                        int br=s.indexOf('\n');if(br>0&&br<=26)s=s.substring(br+1);
                    }
                    check(key,n,-1,s);
                }
                scan(key,n.optJSONArray("c"));scan(key,n.optJSONArray("exam"));
            }
        }
    }
    NoteMatch match(String id,JSONObject item){
        if(matches.containsKey(item))return matches.get(item);
        NoteMatch m=new NoteMatch(get(item,"anchor"));
        String local=item.optString("block");
        if(local.startsWith("section/"))local=local.substring(local.lastIndexOf('/')+1);
        if(!m.quote.isEmpty())for(String key:keys(a.blocks)){
            if(!course(key).equals(id))continue;
            JSONObject b=a.blocks.optJSONObject(key);
            if(!local.isEmpty()&&!local.equals(part(key))&&!local.equals(b.optString("raw")))continue;
            m.scan(key,b.optJSONArray("c"));
        }
        if(m.tie||m.block==null||(m.score==0&&(!m.left.isEmpty()||!m.right.isEmpty())&&m.quote.length()<4))m=null;
        matches.put(item,m);return m;
    }
    void openNote(String cid,JSONObject note){
        NoteMatch m=match(cid,note);
        if(m==null){a.notice("无法唯一定位原文，仍可查看和编辑这条批注。");return;}
        MainActivity.Page dest=new MainActivity.Page(m.block);focus=note.optString("id");
        locate(dest,a.blocks.optJSONObject(m.block).optJSONArray("c"),"",m.node);
        a.go(dest);
    }
    void list(LinearLayout box,String scope){
        int count=0;
        for(String cid:new ArrayList<>(books.keySet())){
            if(scope!=null&&!scope.equals("course:"+cid))continue;
            JSONArray list=notes(cid);
            for(int j=list.length()-1;j>=0;j--){
                JSONObject note=list.optJSONObject(j);if(note==null)continue;
                String quote=get(note,"anchor").optString("quote"),memo=note.optString("note");
                if(quote.isEmpty())continue;
                count++;String display=(memo.isEmpty()?"高亮":memo)+"\n「"+quote+"」";
                a.row(box,display.length()>95?display.substring(0,94)+"…":display,"",()->{
                    Runnable task=()->edit(cid,note,true);
                    if(a.overlay!=null)a.dismiss(task);else task.run();
                });
            }
        }
        if(count==0)a.line(box,"长按正文选中文字，可高亮或写批注。",14,a.secondary,false,12);
    }
    void edit(String cid,JSONObject note,boolean existing){
        EditText input=new EditText(a);input.setHint(note.optBoolean("highlight",true)?"写批注，留空仅保留高亮":"写批注");input.setText(note.optString("note"));
        input.setMinLines(2);input.setMaxLines(6);input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(20000)});
        GlassPrompt.Builder d=new GlassPrompt.Builder(a).setTitle("批注").setMessage(get(note,"anchor").optString("quote"))
            .setView(input).setPositiveButton("保存",(dialog,which)->{
                String memo=input.getText().toString();
                if(memo.trim().isEmpty()&&!note.optBoolean("highlight",true)){
                    if(existing)a.notice("批注未修改，可在更多中删除");
                    return;
                }
                put(note,"note",memo);if(!existing)notes(cid).put(note);changed(cid,note);
            }).setNegativeButton("取消",null);
        if(existing)d.setNeutralButton("更多",(dialog,which)->new GlassPrompt.Builder(a).setTitle("这条批注")
            .setItems(new String[]{"回到原文","删除批注"},(x,index)->{
                if(index==0){openNote(cid,note);return;}
                new GlassPrompt.Builder(a).setMessage("确定删除这条批注和高亮？").setNegativeButton("取消",null)
                .setPositiveButton("删除",(z,w)->{
                    JSONArray list=notes(cid);for(int i=0;i<list.length();i++)if(list.opt(i)==note){list.remove(i);break;}
                    changed(cid,note);
                }).show();
            }).show());
        d.show();
    }
    void changed(String cid,JSONObject note){
        put(note,"updatedAt",now());put(get(book(cid),"annotations"),"updatedAt",now());save(cid);
        a.remember();a.display(0);
    }
    // Only consider marks already resolved to this view, including the current table cell.
    static final class MarkRange {
        final int start,end;
        final ArrayList<JSONObject> items=new ArrayList<>();
        MarkRange(int start,int end){this.start=start;this.end=end;}
        boolean highlighted(){
            for(JSONObject item:items)if(item.optBoolean("highlight",true))return true;
            return false;
        }
        JSONObject primary(){
            for(JSONObject item:items)if(!item.optString("note").isEmpty())return item;
            return items.get(0);
        }
    }
    void toggle(String cid,MarkRange range){
        JSONArray list=notes(cid);
        JSONObject primary=range.primary();
        if(range.highlighted()){
            // Older versions could save multiple copies of one highlight.
            for(int i=list.length()-1;i>=0;i--){
                JSONObject item=list.optJSONObject(i);
                if(!range.items.contains(item)||!item.optBoolean("highlight",true))continue;
                if(item.optString("note").isEmpty())list.remove(i);
                else {put(item,"highlight",false);put(item,"updatedAt",now());}
            }
        }else put(primary,"highlight",true);
        changed(cid,primary);
    }
    void attach(TextView view,SpannableStringBuilder text,Object node,int cell){
        String block=a.cur.id;if(!a.blocks.has(block))return;
        String cid=course(block),plain=text.toString();
        ArrayList<MarkRange> ranges=new ArrayList<>();
        JSONArray list=notes(cid);
        for(int i=0;i<list.length();i++){
            JSONObject note=list.optJSONObject(i);if(note==null)continue;
            JSONObject anchor=get(note,"anchor");String quote=anchor.optString("quote");
            if(quote.isEmpty()||!plain.contains(quote))continue;
            NoteMatch m=match(cid,note);
            if(m==null||node!=m.node||cell!=m.cell||!block.equals(m.block)||!plain.startsWith(quote,m.start))continue;
            int limit=m.start+quote.length();
            MarkRange range=null;
            for(MarkRange r:ranges)if(r.start==m.start&&r.end==limit){range=r;break;}
            if(range==null){range=new MarkRange(m.start,limit);ranges.add(range);}
            range.items.add(note);
            Object style=note.optBoolean("highlight",true)
                ?new BackgroundColorSpan(a.dark?0xff775824:0xffffe599):new UnderlineSpan();
            text.setSpan(style,m.start,limit,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            if(note.optString("id").equals(focus)){
                focus=null;
                ScrollView reader=a.scroll;
                view.post(()->reader.postOnAnimation(()->{
                    if(reader!=a.scroll||!view.isAttachedToWindow()||view.getLayout()==null)return;
                    Rect r=new Rect();view.getDrawingRect(r);reader.offsetDescendantRectToMyCoords(view,r);
                    int line=view.getLayout().getLineForOffset(m.start);
                    reader.scrollTo(0,Math.max(0,r.top+view.getLayout().getLineTop(line)-a.upper-a.dp(92)));
                }));
            }
        }
        view.setText(text,TextView.BufferType.SPANNABLE);
        view.setTextClassifier(android.view.textclassifier.TextClassifier.NO_OP);
        view.setHighlightColor((a.blue&0xffffff)|0x44000000);
        view.setCustomSelectionActionModeCallback(new ActionMode.Callback(){
            public boolean onCreateActionMode(ActionMode mode,Menu menu){
                menu.clear();
                new SelectionBar(a,view,mode,this::state,type->execute(mode,type));
                return true;
            }
            public boolean onPrepareActionMode(ActionMode m,Menu v){v.clear();return true;}
            public void onDestroyActionMode(ActionMode mode){if(a.selection!=null&&a.selection.mode==mode)a.selection.remove();}
            public boolean onActionItemClicked(ActionMode mode,MenuItem item){return false;}
            MarkRange selected(){
                int x=view.getSelectionStart(),y=view.getSelectionEnd();
                int lo=Math.min(x,y),hi=Math.max(x,y);
                if(lo<0||lo==hi)return null;
                MarkRange best=null;
                for(MarkRange r:ranges){
                    if(r.start==lo&&r.end==hi)return r;
                    // A long press often selects only one word of a longer highlight.
                    if(r.start<=lo&&r.end>=hi&&(best==null||r.end-r.start<best.end-best.start))best=r;
                }
                return best;
            }
            int state(){
                MarkRange r=selected();if(r==null)return 0;
                return (r.highlighted()?SelectionBar.HIGHLIGHTED:0)
                    |(r.primary().optString("note").isEmpty()?0:SelectionBar.HAS_NOTE);
            }
            boolean execute(ActionMode mode,int type){
                int x=view.getSelectionStart(),y=view.getSelectionEnd(),start=Math.min(x,y),end=Math.max(x,y);
                if(start<0||end<=start||end-start>4000){a.notice("请选择 1 至 4000 个字");return true;}
                MarkRange r=selected();
                if(r!=null){
                    mode.finish();
                    if(type==3101)toggle(cid,r);else edit(cid,r.primary(),true);
                    return true;
                }
                String q=plain.substring(start,end);
                JSONObject anchor=obj("quote",q,"start",start,"end",end,"prefix",plain.substring(Math.max(0,start-24),start),"suffix",plain.substring(end,Math.min(end+24,plain.length())));
                JSONObject note=obj("id","a_"+UUID.randomUUID(),"quote",q,"anchor",anchor,"note","","kind","note","section",a.groupName(a.blocks.optJSONObject(block).optString("group")),"block",part(block),"createdAt",now());
                mode.finish();
                if(type==3101){list.put(note);changed(cid,note);}
                else {put(note,"highlight",false);edit(cid,note,false);}
                return true;
            }
        });
    }
}
