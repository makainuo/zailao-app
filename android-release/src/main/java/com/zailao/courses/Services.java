package com.zailao.courses;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;

final class Services {
    final MainActivity a;
    static AppUpdate updates;
    static final ExecutorService io=Executors.newSingleThreadExecutor();
    static final int EXPORT=101,IMPORT=102,ALLOW=103;
    final Handler handler=new Handler(Looper.getMainLooper());
    boolean notified,stopped;
    Services(MainActivity a){this.a=a;}
    void start(){if(updates==null)updates=new AppUpdate(a.getApplicationContext());}
    boolean bridge(){return a.getPackageName().endsWith(".nativepreview");}
    void stop(){stopped=true;handler.removeCallbacksAndMessages(null);}
    interface Work {void run()throws Exception;}
    void ui(Runnable r){a.runOnUiThread(()->{if(!stopped&&!a.isDestroyed())r.run();});}
    void work(Work action){
        io.execute(()->{try{action.run();}catch(Exception e){ui(()->a.notice("操作失败，"+(e.getMessage()==null?"请重试":e.getMessage())));}});
    }
    void resume(){
        if(bridge())return;
        checkCourses();
        updates.checkOnForeground();handler.removeCallbacks(check);handler.postDelayed(check,1200);
    }
    final Runnable check=new Runnable(){public void run(){
        try{
            String phase=updates.status().optString("phase");
            if(phase.equals("checking"))handler.postDelayed(this,900);
            if(!notified&&(phase.equals("available")||phase.equals("ready"))){
                notified=true;a.notice("有新版可用，在更多中查看应用更新");
            }
        }catch(Exception ignored){}
    }};
    void update(){
        if(bridge()){a.notice("迁移版请先导出备份，再到正式版合并恢复。");return;}
        if(!updates.ready())updates.check();
        GlassPrompt box=new GlassPrompt.Builder(a).setTitle("应用更新").setMessage("正在检查更新…")
             .setPositiveButton("检查",null).setNegativeButton("关闭",null).show();
        Runnable refresh=new Runnable(){
            public void run(){
                if(!box.isShowing()||stopped)return;
                try{
                    JSONObject data=updates.status();String phase=data.getString("phase"),version=data.optString("version");
                    TextView action=box.getButton(-1);
                    boolean busy=phase.equals("downloading")||phase.equals("checking");
                    action.setEnabled(!busy);action.setText(phase.equals("ready")?"安装更新":phase.equals("available")?"下载更新":"重新检查");
                    String state=phase.equals("ready")?"已校验安装包，可安装 "+version:
                        phase.equals("current")?"已是最新版本":phase.equals("available")?"发现新版 "+version:
                        phase.equals("error")?data.optString("error"):phase.equals("downloading")?"正在下载 "+(data.optLong("received")*100/Math.max(1,data.optLong("size")))+"%":"正在检查…";
                    box.setMessage("当前版本   "+BuildConfig.VERSION_NAME+"\n\n"+state);
                    action.setOnClickListener(v->{try{
                        if(updates.ready()){box.dismiss();install();return;}
                        if(phase.equals("available"))updates.download();else updates.check();
                        run();
                    }catch(Exception e){a.notice("更新未完成，请重试。");}});
                    if(busy)handler.postDelayed(this,400);
                }catch(JSONException e){a.notice("无法读取版本信息");}
            }
        };refresh.run();
    }
    void install(){
        if(!updates.ready()||bridge())return;
        try{
            if(!a.getPackageManager().canRequestPackageInstalls()){
                a.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+a.getPackageName())),ALLOW);return;
            }
            Uri uri=UpdateApkProvider.uri(a);
            Intent i=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,AppUpdate.APK_TYPE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newRawUri("再捞我一下更新包",uri));a.startActivity(i);
        }catch(Exception e){a.notice("无法打开安装程序，请检查系统权限。");}
    }
    static int compare(String x,String y){
        String[] l=x.split("[-.]"),r=y.split("[-.]");
        for(int i=0;i<3;i++){
            int m=i<l.length?num(l[i]):0,n=i<r.length?num(r[i]):0;
            if(m!=n)return Integer.compare(m,n);
        }
        return 0;
    }
    static int num(String s){try{return Integer.parseInt(s);}catch(Exception e){return 0;}}
    final Map<String,JSONObject> offers=new HashMap<>();
    final Map<String,TextView> badges=new HashMap<>();
    final List<java.util.function.Consumer<JSONArray>> awaiting=new ArrayList<>();
    TextView onlineLabel;
    long lastCheck=-1;
    boolean checkingCourses;
    String downloading;

    void clearShelf(){badges.clear();onlineLabel=null;}
    void bindOnline(TextView label){onlineLabel=label;refreshBadges();}
    void addUpdateBadge(LinearLayout row,String cid){
        TextView badge=a.label("",13,a.blue,true);badge.setGravity(Gravity.CENTER);
        badge.setBackground(a.round(a.pale,18));a.pad(badge,10,7);badge.setMinimumHeight(a.dp(36));
        LinearLayout.LayoutParams p=a.lp(MainActivity.W,MainActivity.W);p.leftMargin=a.dp(7);
        row.addView(badge,p);badges.put(cid,badge);
        a.press(badge,()->{
            JSONObject item=offers.get(cid);
            if(item!=null)confirmCourse(item,null);
        });
        showBadge(cid,badge);
    }
    void showBadge(String cid,TextView badge){
        JSONObject item=offers.get(cid);
        badge.setVisibility(item==null?View.GONE:View.VISIBLE);
        if(item==null)return;
        boolean busy=cid.equals(downloading);
        badge.setText(busy?"更新中…":"更新 "+item.optString("version"));
        badge.setContentDescription(item.optString("title")+(busy?"更新中":"，更新至 "+item.optString("version")));
    }
    void refreshBadges(){
        if(onlineLabel!=null)onlineLabel.setText(offers.isEmpty()?"在线课程":"在线课程 · "+offers.size()+" 项更新");
        for(Map.Entry<String,TextView> e:badges.entrySet())showBadge(e.getKey(),e.getValue());
    }
    void checkCourses(){
        if(bridge()||a.courses==null||a.courses.length()==0||downloading!=null)return;
        if(lastCheck<0||SystemClock.elapsedRealtime()-lastCheck>=15*60_000L)fetchCourses(null);
    }
    // Share an in-flight foreground check with the online sheet. Background failures stay silent.
    void fetchCourses(java.util.function.Consumer<JSONArray> callback){
        if(callback!=null)awaiting.add(callback);
        if(checkingCourses)return;
        checkingCourses=true;
        io.execute(()->{
            try{
                JSONArray list=a.store.onlineCatalog().getJSONArray("archives");
                ui(()->catalogReady(list));
            }catch(Exception e){ui(()->catalogReady(null));}
        });
    }
    void catalogReady(JSONArray list){
        checkingCourses=false;
        if(list!=null){
            lastCheck=SystemClock.elapsedRealtime();
            offers.clear();
            for(int i=0;i<list.length();i++){
                JSONObject item=list.optJSONObject(i);if(item==null)continue;
                String cid="course:"+item.optString("id");
                JSONObject local=a.courses.optJSONObject(cid);
                if(local!=null&&compare(item.optString("version"),local.optString("version"))>0)offers.put(cid,item);
            }
            refreshBadges();
        }
        List<java.util.function.Consumer<JSONArray>> callbacks=new ArrayList<>(awaiting);
        awaiting.clear();
        for(java.util.function.Consumer<JSONArray> callback:callbacks)callback.accept(list);
    }
    void online(){
        if(a.overlay!=null||a.prompt!=null)return;
        View anchor=a.tablet!=null&&a.tablet.online!=null?a.tablet.online:a.top.getChildAt(0);
        ScrollView scroller=a.sheet(anchor,"在线课程");
        LinearLayout box=(LinearLayout)scroller.getChildAt(0);a.pad(box,9,0);
        TextView status=a.line(box,"正在读取课程库…",14,a.secondary,false,12);
        a.present();
        fetchCourses(data->{
            if(!scroller.isAttachedToWindow()||a.closing)return;
            if(data==null){
                status.setText("无法连接课程库。已下载课程仍可离线使用。");
                a.place(box,a.button("重试",false,()->a.dismiss(this::online)),20);return;
            }
            status.setText(data.length()+" 门课程  ·  "+(offers.isEmpty()?"选择课程下载到本机":offers.size()+" 门可更新"));
            for(int i=0;i<data.length();i++){
                JSONObject item=data.optJSONObject(i);if(item==null)continue;
                String cid="course:"+item.optString("id"),version=item.optString("version");
                JSONObject local=a.courses.optJSONObject(cid);
                String installed=local==null?"":local.optString("version");
                boolean enable=local==null||compare(version,installed)>0;
                String label=local==null?"下载":enable?"更新":compare(installed,version)>0?"本机 "+installed:"已安装";
                a.row(box,item.optString("title")+"   "+version+"    "+label,"",()->{
                    if(a.closing||a.prompt!=null)return;
                    if(!enable){a.dismiss(()->a.go(cid));return;}
                    confirmCourse(item,status);
                });
            }
        });
    }
    void confirmCourse(JSONObject item,TextView status){
        if(downloading!=null){a.notice("正在下载课程，请稍候");return;}
        if(a.prompt!=null)return;
        String id=item.optString("id"),cid="course:"+id,version=item.optString("version");
        JSONObject local=a.courses.optJSONObject(cid);
        String installed=local==null?"":local.optString("version");
        String label=local==null?"下载":"更新";
        String detail=local==null?"下载后可离线阅读。":"v"+installed+" → v"+version+"，保留学习记录。";
        new GlassPrompt.Builder(a).setTitle(label+item.optString("title"))
            .setMessage(item.optString("notes",item.optString("subtitle"))+"\n\n"+detail)
            .setNegativeButton("取消",null).setPositiveButton(label,(dialog,which)->{
                if(downloading!=null)return;
                downloading=cid;refreshBadges();
                if(status!=null)status.setText("正在下载并校验…");
                io.execute(()->{
                    try{
                        a.store.download(id,version,installed);
                        ui(()->a.reload("课程已保存"));
                    }catch(Exception e){
                        ui(()->{
                            downloading=null;refreshBadges();
                            String reason="下载失败，请重试。"+(e.getMessage()==null?"":e.getMessage());
                            if(status!=null&&status.isAttachedToWindow())status.setText(reason);else a.notice(reason);
                        });
                    }
                });
            }).show();
    }
    void backup(){
        new GlassPrompt.Builder(a).setTitle("学习记录备份").setMessage("保存阅读位置、书签、掌握标记、批注、错题与做题进度。备份不含课程正文。")
          .setPositiveButton("导出 ZIP",(d,i)->choose(EXPORT)).setNeutralButton("导入 ZIP",(d,i)->choose(IMPORT)).setNegativeButton("取消",null).show();
    }
    void choose(int mode){
        Intent intent=new Intent(mode==EXPORT?Intent.ACTION_CREATE_DOCUMENT:Intent.ACTION_OPEN_DOCUMENT)
            .setType(mode==EXPORT?"application/zip":"*/*").addCategory(Intent.CATEGORY_OPENABLE);
        if(mode==EXPORT)intent.putExtra(Intent.EXTRA_TITLE,"再捞我一下-学习记录.zip");
        a.startActivityForResult(intent,mode);
    }
    boolean result(int request,int code,Intent data){
        if(request==ALLOW){if(a.getPackageManager().canRequestPackageInstalls())install();return true;}
        if(request!=EXPORT&&request!=IMPORT)return false;
        if(code!=Activity.RESULT_OK||data==null||data.getData()==null)return true;
        Uri uri=data.getData();
        if(request==EXPORT){
            try{
                JSONObject snap=a.learning.snapshot();
                work(()->{
                    ByteArrayOutputStream buf=new ByteArrayOutputStream();
                    LearningBackup.write(buf,snap);byte[] zip=buf.toByteArray();
                    LearningBackup.read(new ByteArrayInputStream(zip));
                    try(OutputStream out=a.getContentResolver().openOutputStream(uri,"wt")){out.write(zip);}
                    ui(()->a.notice("已导出学习记录"));
                });
            }catch(Exception e){a.notice("备份失败，"+e.getMessage());}
        }else work(()->{
            JSONObject snap=LearningBackup.read(a.getContentResolver().openInputStream(uri));
            JSONObject courses=snap.getJSONObject("courses");
            ui(()->new GlassPrompt.Builder(a).setTitle("恢复 "+courses.length()+" 门课的学习记录")
                .setMessage("合并保留双方记录，答题冲突以较新的时间为准。未安装课程的记录将在导入课程后显示。")
                .setPositiveButton("合并恢复",(d,i)->restore(courses,false))
                .setNeutralButton("替换同课程",(d,i)->new GlassPrompt.Builder(a).setMessage("会替换备份所含课程的本地记录，确定继续？")
                    .setNegativeButton("取消",null).setPositiveButton("确认替换",(x,y)->restore(courses,true)).show())
                .setNegativeButton("取消",null).show());
        });
        return true;
    }
    void restore(JSONObject courses,boolean replace){
        try{a.learning.restore(courses,replace);a.reload("学习记录已恢复");}
        catch(Exception e){a.notice("恢复失败，"+e.getMessage());}
    }
}
