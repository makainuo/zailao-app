package com.zailao.courses;

import org.json.*;
import org.jsoup.Jsoup;
import org.jsoup.nodes.*;
import java.util.*;
import java.io.IOException;

/** Offline adapter for standard archive@1 chapters. Only structural content is read. */
final class NativeImport {
    static boolean empty(JSONObject o,String key){return o.isNull(key)||o.optString(key).trim().isEmpty();}
    static void validate(JSONObject m,String source,JSONArray questions,JSONObject data,java.io.File base) throws IOException,JSONException {
        if(data==null&&m.has("contentSchema"))throw new IOException("缺少结构化课程正文。");
        Set<String> questionIds=new HashSet<>();

        for(int i=0;i<questions.length();i++){
            JSONObject q=questions.getJSONObject(i);
            if(!questionIds.add(q.getString("id"))||(empty(q,"stem")&&empty(q,"stemEn")))throw new IOException("课程题目编号重复或缺少题干。");
            if(Arrays.asList("single","multi").contains(q.getString("type"))){
                JSONArray opts=q.getJSONArray("options");
                for(int j=0;j<opts.length();j++){
                    JSONObject opt=opts.getJSONObject(j);
                    if(empty(opt,"zh")&&empty(opt,"en"))throw new IOException("空选项");
                }
                JSONArray answers=q.getJSONArray("answer");
                if(answers.length()==0)throw new IOException("缺少答案");
                for(int j=0;j<answers.length();j++)if(answers.getInt(j)<0||answers.getInt(j)>=opts.length())throw new IOException("答案超出选项范围");
            }
        }
        new NativeImport().parse(m,source,questions,data,base);
    }
    JSONObject groups=new JSONObject(),blocks=new JSONObject(),info=new JSONObject();
    JSONArray groupKeys=new JSONArray(),quiz=new JSONArray();
    String course;
    JSONObject item(String k,String t)throws JSONException{return new JSONObject().put("k",k).put("t",t);}
    // Older review boards carry the two versions in sibling HTML containers.
    JSONObject legacyAnswer(Element el,int depth)throws JSONException{
        Element owner=el.parent();
        if(owner==null||!owner.is("details")||owner.id().isEmpty()||depth>5)return null;
        Element teach=null,exam=null;
        for(Element child:el.children()){
            if(child.hasClass("ver-teach"))teach=child;
            if(child.hasClass("ver-exam"))exam=child;
        }
        if(teach==null||exam==null)return null;
        Element text=teach.clone();text.select(".mode-nudge").remove();
        JSONArray explanation=rows(text,depth+1),answer=new JSONArray();
        for(Element child:exam.children()){
            if(child.hasClass("mode-nudge"))continue;
            if(child.hasClass("table-scroll")&&child.selectFirst("table")!=null){
                JSONArray table=rows(child,depth+1);
                for(int j=0;j<table.length();j++)answer.put(table.opt(j));
            }else if(child.hasClass("exam-banner")){
                answer.put(item("exam-banner",child.text().replaceFirst("^考场标准作答","考场标准作答\n")));
            }else if(child.hasClass("spec-grid")&&!child.select("dt").isEmpty()){
                for(Element part:child.select("dt,dd"))answer.put(item(part.tagName(),part.text()));
            }else if(!child.text().isEmpty())answer.put(item("p",child.text()));
        }
        if(explanation.length()==0||answer.length()==0)return null;
        return item("switch","").put("id",course+"/"+owner.id()).put("c",explanation).put("exam",answer);
    }
    JSONArray rows(Element root,int depth)throws JSONException{
        JSONArray list=new JSONArray();
        for(Element el:root.children()){
            String tag=el.tagName();
            if(el.is("summary,button,label,input,script,style,svg,template,noscript"))continue;
            if(el.hasClass("dual")){
                JSONObject pair=legacyAnswer(el,depth);
                if(pair!=null){list.put(pair);continue;}
            }
            if(el.is("img")){
                String file=el.attr("src");
                if(file.startsWith("assets/"))list.put(item("image",el.attr("alt")).put("file",file.substring(7)).put("course",course));
            }else if(el.is("details")&&depth<7){
                Element title=el.selectFirst("summary");
                JSONObject fold=item("fold",title==null?"查看详情":title.text()).put("c",rows(el,depth+1));
                if(!el.id().isEmpty()&&el.selectFirst(".dual .ver-exam")!=null)fold.put("id",course+"/"+el.id());
                list.put(fold);
            }else if(el.is("table")){
                for(Element row:el.select("tr")){
                    JSONArray cells=new JSONArray();
                    for(Element cell:row.children())cells.put(item(cells.length()==0?"dt":"cell",cell.text()));
                    list.put(item("row","").put("c",cells));
                }
            }else if(depth<7 && el.ownText().isEmpty() && el.selectFirst("p,div,ul,li,ol,details,img,table,h2,h3,h4,section,article")!=null && el.childrenSize()>0){
                JSONArray children=rows(el,depth+1);
                for(int j=0;j<children.length();j++)list.put(children.get(j));
            }else if(!el.text().isEmpty()){
                list.put(item(tag.matches("h[1-5]")?"h4":"p",(tag.equals("li")?"•  ":"")+el.text()));
            }
        }
        return list;
    }
    String ref(String id)throws IOException{
        if(!CourseStore.validId(id))throw new IOException("无效的内容编号");
        return course+"/"+id;
    }
    final Set<String> targets=new HashSet<>(),anchors=new HashSet<>();
    final Map<String,String> links=new HashMap<>();
    int count;
    void prepare(JSONArray nodes,java.io.File base,StringBuilder text,int depth)throws IOException,JSONException{
        if(depth>24)throw new IOException("正文嵌套过深");
        for(int i=0;i<nodes.length();i++){
            if(++count>50000)throw new IOException("内容条目过多");
            JSONObject n=nodes.getJSONObject(i);String kind=n.getString("k");
            if(!kind.matches("p|h3|h4|b|a|span|dd|dt|sub|link|jump|key|score|switch|fold|image|table|row|cell|caption|figcaption|item|lead|intro|hint|exam-banner|prereq-foot|clue-box|trap-box|paper-band|related|checklist-title"))throw new IOException("暂不支持的正文组件 "+kind);
            if(kind.equals("table")){
                JSONArray cols=n.getJSONArray("columns"),rows=n.getJSONArray("rows");
                Set<String> labels=new HashSet<>();
                if(cols.length()<2||rows.length()==0||(n.has("t")&&!(n.opt("t") instanceof String)))
                    throw new IOException("对照表缺少列、数据或标题格式有误");
                for(int j=0;j<cols.length();j++){
                    if(!(cols.get(j) instanceof String)||cols.getString(j).trim().isEmpty()||!labels.add(cols.getString(j).trim()))
                        throw new IOException("对照表列名为空或重复");
                    text.append(cols.getString(j)).append(' ');
                }
                for(int j=0;j<rows.length();j++){
                    JSONArray row=rows.getJSONArray(j);
                    if(row.length()!=cols.length()||row.getString(0).trim().isEmpty())throw new IOException("对照表行标题为空或列数不一致");
                    for(int k=0;k<row.length();k++){
                        if(!(row.get(k) instanceof String))throw new IOException("表格内容应为文本");
                        text.append(row.getString(k)).append(' ');
                    }
                }
            }
            if(kind.equals("image")){
                String file=n.getString("file");
                if(base!=null&&!CourseStore.inside(new java.io.File(base,"assets"),file).isFile())throw new IOException("课程图片缺失");
                n.put("course",course);
            }
            if(n.has("id")&&!n.optString("id").isEmpty()){
                String id=ref(n.getString("id"));n.put("id",id);
                if(kind.equals("jump"))targets.add(id);
                if(kind.equals("fold")&&!anchors.add(id))throw new IOException("重复的折叠编号");
            }
            if(kind.equals("switch")&&!n.has("id"))throw new IOException("缺少切换编号");
            text.append(n.optString("t")).append(' ');
            if(n.has("runs")){
                JSONArray runs=n.getJSONArray("runs");
                for(int j=0;j<runs.length();j++){
                    JSONArray run=runs.getJSONArray(j);text.append(run.getString(0));
                    if(!run.optString(2).isEmpty()){String key=ref(run.getString(2));targets.add(key);run.put(2,key);}
                }
            }
            if(kind.matches("row|fold|switch"))prepare(n.getJSONArray("c"),base,text,depth+1);
            if(kind.equals("switch"))prepare(n.getJSONArray("exam"),base,text,depth+1);
        }
    }
    void structured(JSONObject data,java.io.File folder,JSONArray questions)throws JSONException,IOException{
        if(!"fuyan/content@1".equals(data.optString("schema")))throw new IOException("不支持这份存档的正文版本");
        JSONObject source=data.getJSONObject("blocks"),sections=data.getJSONObject("groups");
        Set<String> paneIds=new HashSet<>(),used=new HashSet<>();
        if(data.has("panes")){
            JSONArray panes=data.getJSONArray("panes");
            for(int i=0;i<panes.length();i++){
                JSONObject pane=panes.getJSONObject(i);
                String pid=pane.getString("id");
                if(!(pane.get("id") instanceof String)||!CourseStore.validId(pid)||!paneIds.add(pid)
                        ||!(pane.get("title") instanceof String)||pane.getString("title").trim().isEmpty())
                    throw new IOException("导航编号重复或标题无效");
            }
            info.put("panes",panes);
        }else Collections.addAll(paneIds,"types","lessons","quick");
        Set<String> quizKeys=new HashSet<>();
        for(int i=0;i<questions.length();i++)quizKeys.add(questions.getJSONObject(i).getString("id"));
        for(Iterator<String> it=sections.keys();it.hasNext();){
            String raw=it.next(),group=ref(raw);JSONObject g=sections.getJSONObject(raw);
            if(!anchors.add(group)||!paneIds.contains(g.getString("pane"))||g.getString("title").isEmpty())throw new IOException("章节信息无效");
            used.add(g.getString("pane"));
            JSONArray keys=g.getJSONArray("ids");if(keys.length()==0)throw new IOException("空章节");
            if(!g.has("intro"))g.put("intro",new JSONArray());
            prepare(g.getJSONArray("intro"),folder,new StringBuilder(),0);
            groups.put(group,g.put("course",course).put("raw",raw));groupKeys.put(group);
            for(int j=0;j<keys.length();j++){
                String bid=keys.getString(j),id=ref(bid);
                if(!anchors.add(id))throw new IOException("重复条目 "+bid);
                JSONObject item=source.getJSONObject(bid);
                StringBuilder text=new StringBuilder(item.getString("title"));
                if(item.getJSONArray("c").length()==0)throw new IOException("空条目");
                prepare(item.getJSONArray("c"),folder,text,0);
                JSONArray practice=item.optJSONArray("questions");
                if(practice!=null)for(int k=0;k<practice.length();k++){
                    String qid=practice.getString(k);if(!quizKeys.contains(qid))throw new IOException("未找到关联题目");
                    links.put(qid,id);
                }
                blocks.put(id,item.put("id",id).put("raw",bid).put("course",course).put("group",group).put("search",text.toString()));
                keys.put(j,id);
            }
        }
        if(!anchors.containsAll(targets)||blocks.length()!=source.length())throw new IOException("课程有未关联的内容或无效链接");
        if(data.has("panes")&&!used.equals(paneIds))throw new IOException("存在空导航");
        info.put("structured",true);
    }
    void parse(JSONObject m,String html,JSONArray questions,JSONObject data,java.io.File folder)throws JSONException,IOException{
        course="course:"+m.getString("id");
        if(data!=null)structured(data,folder,questions);else{
        Element body=Jsoup.parse(html).body();
        for(Element marker:body.select("[data-act=module-mastered][data-key]")){
            Element unit=marker.closest("article,details,.case-entry,.mono-entry,section");
            if(unit!=null&&!unit.hasAttr("data-native-key"))unit.attr("data-native-key",marker.attr("data-key"));
        }
        body.select("script,style,template,button,input,label").remove();
        ArrayList<Element> sections=new ArrayList<>();
        for(Element sec:body.select("section"))if(sec.parents().stream().noneMatch(t->t.tagName().equals("section")))sections.add(sec);
        if(sections.isEmpty())sections.add(body);
        // Pre-content@1 archives often use the same section IDs as the structured reader.
        boolean byType=body.selectFirst("section#sec-single,section#sec-terms,section#sec-case,section#sec-short")!=null;
        JSONArray nav=m.optJSONArray("nav");
        Map<String,JSONObject> labels=new HashMap<>();
        if(nav!=null)for(int j=0;j<nav.length();j++){
            JSONObject entry=nav.optJSONObject(j);
            if(entry!=null&&entry.has("sectionId"))labels.put(entry.optString("sectionId"),entry);
        }
        boolean lessons=body.selectFirst("section.lesson[id^=les-]")!=null;
        int ix=0;
        for(Element sec:sections){
            ix++;String group=course+"/section/"+ix;
            Element h=sec.selectFirst("h2,h1");
            String caption=h==null?"章节 "+ix:h.text();
            JSONObject label=labels.get(sec.id());
            if(label!=null&&sec.id().equals("sec-map"))caption=label.optString("title",caption);
            JSONArray keys=new JSONArray();
            List<Element> units=new ArrayList<>();
            for(Element el:sec.children())if(el.is("article,details,.case-entry,.mono-entry,section"))units.add(el);
            if(units.isEmpty())units.add(sec);
            else{
                Element intro=sec.clone();
                for(Element el:intro.children())if(el.is("article,details,.case-entry,.mono-entry,section"))el.remove();
                if(intro.text().length()>caption.length()+4)units.add(0,intro);
            }
            for(Element unit:units){
                JSONArray content=rows(unit,0);
                if(content.length()==0&&unit.text().length()>0)content.put(item("p",unit.text()));
                if(content.length()==0)continue;
                String id=group+"/"+(unit.id().isEmpty()?"n"+keys.length():unit.id());
                if(blocks.has(id))id+="-"+keys.length();
                Element heading=unit.selectFirst("h3,summary,h4");
                String title=unit==sec?caption:heading!=null?heading.text():"章节导读";
                blocks.put(id,new JSONObject().put("raw",unit.id().isEmpty()?id.substring(course.length()+1):unit.id()).put("title",title).put("course",course).put("group",group).put("search",unit.text()).put("c",content));
                if(unit.hasAttr("data-native-key"))blocks.getJSONObject(id).put("masterKey",unit.attr("data-native-key"));
                keys.put(id);
            }
            if(keys.length()>0){
                groups.put(group,new JSONObject().put("raw",sec.id()).put("title",caption).put("ids",keys).put("intro",new JSONArray()).put("course",course));
                if(byType){
                    JSONObject legacy=groups.getJSONObject(group);
                    String raw=sec.id();
                    boolean lesson=raw.startsWith("les-");
                    boolean quick=raw.matches("sec-(quick|bound|about|lex|cram)");
                    String pane=lesson||raw.equals("sec-notes")?"lessons":quick?"quick":"types";
                    legacy.put("pane",pane).put("direct",keys.length()==1)
                        .put("icon",lesson?"shelf":quick?"clock":raw.equals("sec-case")?"pen":raw.equals("sec-single")?"check":"book");
                    if(!lesson&&label!=null&&label.optInt("count")>0)
                        legacy.put("countLabel",label.optInt("count")+(raw.equals("sec-case")?" 个病例":" 项"));
                    if(lesson)legacy.put("lessonNumber",raw.substring(4)).put("lessonCount",1);
                    if(lessons&&raw.equals("sec-notes"))legacy.put("lessonCount",0).put("lessonNumber","");
                    if(lesson&&raw.equals("les-01"))legacy.put("heading","按课次复习");
                }
                groupKeys.put(group);
            }
        }
        }
        if(groupKeys.length()==0)throw new IOException("没有读到课程正文。");
        info.put("title",m.getString("title")).put("version",m.optString("version")).put("groups",groupKeys).put("total",questions.length());
        for(int i=0;i<questions.length();i++){
            JSONObject q=questions.getJSONObject(i);
            String qid=q.getString("id");
            if(empty(q,"stem")&&!empty(q,"stemEn"))q.put("stem",q.getString("stemEn"));
            if("truefalse".equals(q.optString("type"))&&q.optJSONArray("answerText")!=null){
                String correct=q.optJSONArray("answerText").optString(0);
                if("true".equalsIgnoreCase(correct)||"false".equalsIgnoreCase(correct)){
                    q.put("options",new JSONArray().put(new JSONObject().put("zh","正确")).put(new JSONObject().put("zh","错误")));
                    q.put("answer",new JSONArray().put(Boolean.parseBoolean(correct)?0:1));
                }
            }
            q.put("raw",qid).put("id",course+"/"+qid).put("_course",course).put("target",links.get(qid));
            if(q.optJSONArray("answer")==null)q.put("answer",new JSONArray());
            if(q.optJSONArray("options")==null)q.put("options",new JSONArray());
            if(q.optJSONArray("answerText")==null)q.put("answerText",new JSONArray().put(q.optString("answerText","")));
            quiz.put(q);
        }
    }
    static void extend(JSONObject lib,CourseStore store)throws JSONException{
        JSONArray list=store.library();
        for(int i=0;i<list.length();i++){
            try{
                JSONObject m=list.getJSONObject(i);String id=m.getString("id");
                NativeImport load=new NativeImport();load.parse(m,store.content(id),store.course(id).getJSONArray("questions"),store.structured(id),null);
                lib.getJSONObject("courses").put(load.course,load.info);
                for(String k:new String[]{"groups","blocks"}){
                    JSONObject source=k.equals("groups")?load.groups:load.blocks;
                    for(Iterator<String> it=source.keys();it.hasNext();){String key=it.next();lib.getJSONObject(k).put(key,source.get(key));}
                }
                for(int j=0;j<load.quiz.length();j++)lib.getJSONArray("questions").put(load.quiz.get(j));
            }catch(Exception e){android.util.Log.e("NativeCourse","Unable to load course",e);lib.getJSONArray("errors").put(list.optJSONObject(i).optString("title"));}
        }
    }
}
