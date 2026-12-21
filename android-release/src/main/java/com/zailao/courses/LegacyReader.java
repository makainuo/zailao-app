package com.zailao.courses;

import android.annotation.SuppressLint;
import android.webkit.*;
import org.json.*;
import java.util.*;
import static com.zailao.courses.Learning.*;

/** One-time read-only bridge for the 0.4.x origin. No network, courses or UI. */
final class LegacyReader {
    static final String ORIGIN="https://app.zailao.local/";
    static JSONObject convert(JSONObject old)throws JSONException{
        JSONObject results=obj();
        for(String id:keys(old)){
            if(!CourseStore.validId(id))continue;
            JSONObject src=new JSONObject(old.getString(id)),out=blank(id);
            JSONObject p=get(out,"progress"),q=get(p,"quiz"),position=get(src,"position");
            String at=src.optString("updatedAt",now());put(p,"updatedAt",at);
            put(p,"read",obj("anchor",position.optString("section"),"scrollY",position.optInt("y"),"offset",position.optInt("offset"),"bookmarks",arr(src,"bookmarks")));
            for(String type:new String[]{"naming","modules"})put(p,type,get(get(src,"mastery"),type));
            JSONObject mobile=get(p,"zailaoAndroid");
            for(String key:new String[]{"mode","position","lastQuestion","session"})if(src.has(key))put(mobile,key,src.opt(key));
            JSONObject answers=get(src,"answers");
            for(String key:keys(answers))if(key.startsWith("q:")){
                boolean ok=answers.optString(key).equals("right");
                put(get(q,"records"),key.substring(2),obj("ok",ok,"at",get(src,"answerTimes").optString(key,at)));
                if(!ok&&!src.has("wrong"))put(get(q,"wrong"),key.substring(2),true);
            }
            for(String flag:new String[]{"wrong","starred"}){
                JSONObject values=get(src,flag);for(String key:keys(values))if(key.startsWith("q:")&&values.optBoolean(key))
                    put(get(q,flag.equals("starred")?"fav":"wrong"),key.substring(2),true);
            }
            put(get(out,"annotations"),"items",arr(src,"notes"));put(get(out,"annotations"),"updatedAt",at);put(results,id,out);
        }
        return results;
    }
    @SuppressLint("SetJavaScriptEnabled")
    static void read(MainActivity a,Learning l,Runnable ready){
        try{
            WebView w=new WebView(a);WebSettings settings=w.getSettings();
            settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setBlockNetworkLoads(true);
            settings.setDomStorageEnabled(true);settings.setJavaScriptEnabled(true);
            final boolean[] done={false};
            Runnable failed=()->{if(done[0])return;done[0]=true;w.destroy();a.notice("旧记录读取未完成，下次启动会重试。也可恢复 ZIP 备份。");ready.run();};
            a.root.postDelayed(failed,9000);
            w.setWebViewClient(new WebViewClient(){
                @Override public void onPageFinished(WebView v,String url){
                    if(done[0]||!ORIGIN.equals(url))return;
                    w.evaluateJavascript("(()=>{const o=Object.create(null);for(const k of Object.keys(localStorage))if(k.startsWith('progress:'))o[k.slice(9)]=localStorage.getItem(k);return o})()",raw->{
                        if(done[0])return;
                        try{
                            JSONObject data=convert(new JSONObject(raw));l.restore(data,false);
                            l.db.edit().putBoolean("migrated",true).apply();
                            done[0]=true;a.root.removeCallbacks(failed);w.destroy();
                            if(data.length()>0)a.notice("已迁移 "+data.length()+" 门课程的学习记录");
                            ready.run();
                        }catch(Exception e){failed.run();}
                    });
                }
            });
            w.loadDataWithBaseURL(ORIGIN,"<!doctype html><title>Migration</title>","text/html","UTF-8",ORIGIN);
        }catch(RuntimeException e){a.notice("旧学习记录可从 ZIP 恢复");ready.run();}
    }
}
