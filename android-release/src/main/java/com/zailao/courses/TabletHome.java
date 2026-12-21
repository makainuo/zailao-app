package com.zailao.courses;

import android.graphics.*;
import android.graphics.drawable.*;
import android.view.*;
import android.view.animation.*;
import android.widget.*;
import android.text.TextUtils;
import org.json.*;
import java.util.*;
import static com.zailao.courses.MainActivity.F;
import static com.zailao.courses.MainActivity.W;

/** Shared, persistent navigation for the three library destinations. */
final class TabletHome {
    final MainActivity a;
    final String[] ids={"home","practice","marks"};
    final String[] names={"我的课程","刷题","学习记录"};
    final int[] icons={R.drawable.ic_book,R.drawable.ic_pen,R.drawable.ic_save};
    final LinearLayout[] rows=new LinearLayout[3];
    View highlight,search,online;
    int side,columns,lastWidth,manual;
    boolean compact;
    TabletHome(MainActivity owner){a=owner;manual=a.pref.getInt("tabletSidebar",-1);}
    int d(float x){return a.dp(x);}
    int width(){return a.root.getWidth()-a.left-a.right;}
    static int expandedWidth(MainActivity a,int width){
        return Math.min(a.dp(252),Math.max(a.dp(208),Math.round(width*.202f)));
    }
    static FrameLayout.LayoutParams sidebarBounds(MainActivity a,int width){
        FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(width,F);
        p.leftMargin=a.left+a.dp(16);p.topMargin=a.upper+a.dp(14);p.bottomMargin=a.lower+a.dp(16);
        return p;
    }
    static int accent(String id){
        switch(id){
            case "course:cardiovascular":return 0xffe14c5d;
            case "course:hematology":return 0xffcd397d;
            case "course:digestive":return 0xffdb8227;
            case "course:urogenital":return 0xff337fcf;
            case "course:infectious":return 0xff119978;
            case "course:neurology":return 0xff6656dc;
            default:return new int[]{0xff367bbc,0xff188b83,0xff9861c1,0xffc45646}[Math.floorMod(id.hashCode(),4)];
        }
    }
    static int mix(int c,int other,float ratio){
        float k=1-ratio;
        return Color.rgb(Math.round(Color.red(c)*k+Color.red(other)*ratio),
                Math.round(Color.green(c)*k+Color.green(other)*ratio),Math.round(Color.blue(c)*k+Color.blue(other)*ratio));
    }
    GradientDrawable wash(int first,int second,int radius){
        GradientDrawable bg=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{first,second});
        bg.setCornerRadius(d(radius));return bg;
    }
    void mount(){
        a.nav=new Glass(a,a.stage,true);a.nav.radius=30;
        a.root.addView(a.nav,new FrameLayout.LayoutParams(W,F));
        ImageView style=a.tool(R.drawable.ic_font,"阅读外观",a::settings);
        style.setBackground(a.lens());a.top.addView(style);a.gap(a.top,9);
        ImageView more=a.tool(R.drawable.ic_more,"更多",a::menu);
        more.setBackground(a.lens());a.top.addView(more);a.gap(a.top,1);
        a.tools.setLayoutParams(new FrameLayout.LayoutParams(W,W,Gravity.TOP|Gravity.RIGHT));
        layout();
    }
    void layout(){
        int w=width();
        if(w<=0)return;
        boolean narrow=w<d(790)||manual==1||manual==-1&&w<d(930);
        boolean rebuild=highlight==null||compact!=narrow;
        compact=narrow;side=compact?d(76):expandedWidth(a,w);
        int available=w-side-d(65);
        int count=available>=d(770)?3:2;
        a.nav.setLayoutParams(sidebarBounds(a,side));
        FrameLayout.LayoutParams more=(FrameLayout.LayoutParams)a.tools.getLayoutParams();
        more.topMargin=a.upper+d(28);more.rightMargin=a.right+d(36);a.tools.setLayoutParams(more);
        FrameLayout.LayoutParams sp=(FrameLayout.LayoutParams)a.scroll.getLayoutParams();
        sp.leftMargin=a.left+side+d(38);sp.rightMargin=a.right+d(23);a.scroll.setLayoutParams(sp);
        a.body.setPadding(d(2),a.upper+d(14),d(2),a.lower+d(24));
        if(rebuild)navigation();
        boolean redraw=count!=columns||lastWidth!=available;
        columns=count;lastWidth=available;
        if(redraw)content();
    }
    void navigation(){
        a.nav.removeAllViews();ScrollView viewport=new ScrollView(a);
        viewport.setVerticalScrollBarEnabled(false);viewport.setFillViewport(true);
        LinearLayout list=a.layout(false);a.pad(list,compact?10:13,15);
        viewport.addView(list,F,W);a.nav.addView(viewport,F,F);
        LinearLayout head=a.layout(true);head.setGravity(Gravity.CENTER);
        if(!compact){
            ImageView logo=new ImageView(a);logo.setImageResource(R.drawable.brand);
            a.gap(head,5);head.addView(logo,d(34),d(34));a.gap(head,8);
            TextView brand=a.label("再捞我一下",16,a.ink,true);brand.setSingleLine();head.addView(brand,a.flex());
        }
        ImageView toggle=a.tool(R.drawable.ic_sidebar,compact?"展开侧栏":"收起侧栏",()->{
            if(width()<d(790)){a.notice("加宽窗口即可展开侧栏");return;}
            manual=compact?0:1;a.pref.edit().putInt("tabletSidebar",manual).apply();
            android.transition.TransitionManager.beginDelayedTransition(a.root,new android.transition.ChangeBounds()
                .setDuration(MotionKit.time(a,MotionKit.GLASS)).setInterpolator(new PathInterpolator(.18f,.84f,.24f,1)));
            layout();
        });
        if(width()>=d(790))head.addView(toggle);
        else{ImageView logo=new ImageView(a);logo.setImageResource(R.drawable.brand);head.addView(logo,d(38),d(38));}
        a.place(list,head,1);
        search=entry(R.drawable.ic_search,"搜索",a::search);
        search.setBackground(a.round(a.dark?0x46212634:0x81ffffff,23));a.place(list,search,22);
        FrameLayout frame=new FrameLayout(a);a.place(list,frame,21);
        highlight=new View(a);GradientDrawable lens=wash(a.dark?0xff375176:0xfffefeff,a.dark?0xff293956:a.paper?0xffe6f1e8:0xffe6efff,24);
        lens.setStroke(1,a.dark?0x5595c4ff:0xffffffff);
        highlight.setBackground(lens);
        frame.addView(highlight,F,d(48));LinearLayout choices=a.layout(false);
        frame.addView(choices,F,W);
        for(int i=0;i<3;i++){
            String target=ids[i];rows[i]=entry(icons[i],names[i],()->a.switchTab(target));
            a.place(choices,rows[i],i==0?0:6);
        }
        list.addView(new View(a),new LinearLayout.LayoutParams(F,d(24),1));
        a.div(list);
        a.place(list,entry(R.drawable.ic_backup,"备份与恢复",a.services::backup),10);
        a.place(list,entry(R.drawable.ic_cloud,"应用更新",a.services::update),2);
        select(false);
    }
    LinearLayout entry(int icon,String caption,Runnable op){
        LinearLayout row=a.layout(true);row.setContentDescription(caption);row.setTooltipText(caption);
        row.setGravity(compact?Gravity.CENTER:Gravity.CENTER_VERTICAL);
        a.pad(row,compact?0:14,0);row.setMinimumHeight(d(48));
        row.addView(a.glyph(icon,a.ink,22));
        if(!compact){a.gap(row,13);row.addView(a.label(caption,16,a.ink,false),a.flex());}
        a.press(row,op);return row;
    }
    void select(boolean animated){
        for(int i=0;i<3;i++){
            boolean active=ids[i].equals(a.cur.id);int color=active?a.blue:a.ink;
            LinearLayout row=rows[i];row.setSelected(active);
            ((ImageView)row.getChildAt(0)).setColorFilter(color);
            if(!compact){TextView t=(TextView)row.getChildAt(2);t.setTextColor(color);t.setTypeface(active?Typeface.DEFAULT_BOLD:Typeface.DEFAULT);}
            if(active){
                float y=i*(d(48)+d(6));
                if(animated){
                    highlight.animate().cancel();highlight.setScaleY(1.22f);highlight.setScaleX(.96f);
                    highlight.animate().translationY(y).scaleY(1).scaleX(1).setDuration(MotionKit.time(a,MotionKit.GLASS)).setInterpolator(new OvershootInterpolator(1.02f)).start();
                }else highlight.setTranslationY(y);
            }
        }
    }
    void move(){
        select(true);content();ScrollView current=a.scroll;
        current.setAlpha(.52f);current.setTranslationY(d(9));
        current.animate().alpha(1).translationY(0).setDuration(MotionKit.time(a,MotionKit.REVEAL)).setInterpolator(new DecelerateInterpolator()).start();
        current.post(()->{if(current==a.scroll)current.scrollTo(0,a.cur.offset);});
    }
    void content(){
        a.services.clearShelf();
        a.body.removeAllViews();
        if(a.cur.id.equals("marks")){
            a.body.setPadding(d(2),a.upper+d(14),d(2),a.lower+d(24));
            a.records();return;
        }
        boolean practice=a.cur.id.equals("practice");
        LinearLayout intro=a.layout(false);a.place(a.body,intro,11);
        a.line(intro,practice?"刷题":"我的课程",32,a.ink,true,0);
        int done=0;
        Map<String,Integer> counts=new HashMap<>();
        for(int i=0;i<a.questions.length();i++){
            JSONObject q=a.question(i);String cid=q.optString("_course");
            if(a.learning.result(q.optString("id"))!=0){counts.put(cid,counts.getOrDefault(cid,0)+1);done++;}
        }
        a.line(intro,practice?"已练 "+done+" / "+a.questions.length()+" 题":a.courses.length()+" 门课程   ·   "+a.questions.length()+" 道练习题",15,a.secondary,false,7);
        if(!practice)a.place(intro,new HomeSurface.Resume(a,a.homeSurface,true),25);
        LinearLayout heading=a.layout(true);a.place(a.body,heading,24);
        heading.addView(a.label(practice?"选择题库":"课程库",22,a.ink,true),a.flex());
        if(!practice){
            online=action(R.drawable.ic_cloud,"在线课程",a.services::online);
            heading.addView(online);a.services.bindOnline((TextView)((LinearLayout)online).getChildAt(2));a.gap(heading,10);
            heading.addView(action(R.drawable.ic_plus,"导入课程",a::pick));
        }
        int n=0;LinearLayout row=null;
        for(Iterator<String> it=a.courses.keys();it.hasNext();){
            String id=it.next();JSONObject course=a.courses.optJSONObject(id);
            if(practice&&course.optInt("total")==0)continue;
            if(n%columns==0){row=a.layout(true);a.place(a.body,row,15);}
            else a.gap(row,16);
            row.addView(card(id,course,counts.getOrDefault(id,0),practice),new LinearLayout.LayoutParams(0,W,1));
            n++;
        }
        if(n==0)a.line(a.body,practice?"导入带题库的课程后，即可开始练习。":"可以从在线课程库下载，也可以导入本机的课程 ZIP。",16,a.secondary,false,24);
        while(n%columns!=0){a.gap(row,16);row.addView(new View(a),a.flex());n++;}
    }
    LinearLayout action(int icon,String title,Runnable run){
        LinearLayout button=a.layout(true);a.pad(button,15,10);button.setMinimumHeight(d(44));
        button.setBackground(a.lens());button.addView(a.glyph(icon,a.blue,20));a.gap(button,7);
        button.addView(a.label(title,15,a.blue,true));a.press(button,run);return button;
    }
    static ImageView symbol(MainActivity a,String id,int size){
        int color=accent(id);
        if(a.paper)color=mix(color,a.ink,.2f);
        int tint=a.dark?mix(color,Color.WHITE,.34f):mix(color,a.ink,.12f);
        ImageView symbol=a.glyph(a.iconOf(id),tint,size);a.pad(symbol,6,6);
        symbol.setBackground(a.round((color&0xffffff)|(a.dark?0x37000000:0x1c000000),15));
        return symbol;
    }
    View card(String id,JSONObject data,int count,boolean practice){
        int color=accent(id),total=data.optInt("total");
        int percent=total==0?0:Math.round(count*100f/total);
        int base=a.dark?0xff21242b:a.paper?0xfffcf8ef:0xffffffff;
        LinearLayout panel=a.layout(false);a.pad(panel,20,19);
        GradientDrawable glass=a.round(base,22);
        glass.setStroke(1,a.dark?0x25ffffff:a.paper?0x57cfbfa4:0x2497aaca);
        panel.setBackground(glass);panel.setElevation(d(1.5f));
        if(android.os.Build.VERSION.SDK_INT>=28){panel.setOutlineSpotShadowColor(0xff476194);panel.setOutlineAmbientShadowColor(0xff7387b6);}
        LinearLayout head=a.layout(true);a.place(panel,head,0);
        ImageView icon=symbol(a,id,48);head.addView(icon);
        head.addView(new View(a),a.flex());if(!practice)a.services.addUpdateBadge(head,id);head.addView(a.glyph(R.drawable.ic_next,a.secondary,18));
        TextView name=a.line(panel,data.optString("title"),19,a.ink,true,13);
        name.setMaxLines(2);name.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout status=a.layout(true);a.place(panel,status,8);
        status.addView(a.label(total>0?"已练 "+count+" / "+total+" 题":"阅读课程",14,a.secondary,false),a.flex());
        if(total>0)status.addView(a.label(percent+"%",14,a.secondary,true));
        if(total>0){
            FrameLayout track=new FrameLayout(a);track.setBackground(a.round(mix(base,a.secondary,.14f),4));
            View line=new View(a);line.setBackground(a.round(color,4));
            if(count>0)track.addView(line,new FrameLayout.LayoutParams(1,F));
            track.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
                if(count>0&&r>l){ViewGroup.LayoutParams p=line.getLayoutParams();int px=Math.max(d(5),Math.round((r-l)*count/(float)total));
                    if(p.width!=px){p.width=px;line.setLayoutParams(p);}}
            });
            a.place(panel,track,12);track.getLayoutParams().height=d(5);
        }
        panel.setTooltipText(data.optString("title")+"  v"+data.optString("version"));
        if(!practice)a.cards.put(id,new CourseMorph.Header(panel,icon,name));
        a.press(panel,()->{if(practice)a.go("practice/"+id);else a.openCourse(id);});return panel;
    }
}
