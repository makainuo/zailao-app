package com.zailao.courses;

import android.app.*;
import android.os.*;
import android.content.*;
import android.content.res.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.text.*;
import android.text.style.*;
import android.text.method.LinkMovementMethod;
import android.view.*;
import android.view.animation.*;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import org.json.*;
import java.util.*;
import java.io.*;

public class MainActivity extends Activity {
    static final int F=-1,W=-2;
    SharedPreferences pref;
    CourseStore store;
    void pick(){
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(intent,78);
    }
    @Override protected void onActivityResult(int request,int code,Intent data){
        super.onActivityResult(request,code,data);
        if(services!=null&&services.result(request,code,data))return;
        if(request!=78||code!=RESULT_OK||data==null||data.getData()==null)return;
        new Thread(()->{
            try(InputStream in=getContentResolver().openInputStream(data.getData())){
                JSONObject m=store.importZip(in);
                runOnUiThread(()->{if(!isDestroyed()){reload(m.optString("title")+" 已导入");}});
            }catch(Exception e){
                runOnUiThread(()->notice(e instanceof IOException?e.getMessage():"无法读取这份课程存档"));
            }
        }).start();
    }
    JSONObject groups,blocks,courses;
    JSONArray questions;
    FrameLayout root,stage;
    LinearLayout body,top;
    ScrollView scroll;
    Glass nav,tools;
    ImageView water;
    HomeSurface homeSurface;
    int upper,lower,left,right,ink,secondary,blue,bg,surface,pale,rule,green,red,bodySize;
    boolean dark,paper,home,wideLeading;
    float density;
    static class Page {
        String id,query=""; boolean restoreSearch;int resultsY;
        int offset,index,pane;
        boolean answered,fromCard;
        List<Integer> quiz=new ArrayList<>();
        Set<Integer> choices=new HashSet<>();
        Set<String> opened=new HashSet<>(), exam=new HashSet<>();
        Page(String id){this.id=id;}
    }
    Page cur=new Page("home");
    ArrayDeque<Page> history=new ArrayDeque<>();
    int dp(float x){return Math.round(density*x);}
    String title(String id){return blocks.optJSONObject(id).optString("title");}
    String groupName(String id){return groups.optJSONObject(id).optString("title");}
    boolean marked(String id){return id.contains(":course:")?learning.flag(id,null):pref.getBoolean(id,false);}
    void mark(String id,boolean on){if(id.contains(":course:"))learning.flag(id,on);else pref.edit().putBoolean(id,on).apply();}
    String last(){return pref.getString("last","");}
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        density=getResources().getDisplayMetrics().density;
        pref=getSharedPreferences("reader_options",0);
        Window w=getWindow();
        w.setNavigationBarColor(0);w.setStatusBarColor(0);
        if(Build.VERSION.SDK_INT>=29){w.setNavigationBarContrastEnforced(false);w.setStatusBarContrastEnforced(false);}
        if(Build.VERSION.SDK_INT>=28){
            WindowManager.LayoutParams p=w.getAttributes();
            p.layoutInDisplayCutoutMode=WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(p);
        }
        if(Build.VERSION.SDK_INT>=30)w.setDecorFitsSystemWindows(false);
        colors();
        root=new FrameLayout(this);
        root.setBackgroundColor(paper?bg:dark?0xff1c2036:0xffdbe9ff);
        ImageView splash=new ImageView(this);splash.setImageResource(R.drawable.brand);
        root.addView(splash,new FrameLayout.LayoutParams(dp(76),dp(76),Gravity.CENTER));
        root.setOnApplyWindowInsetsListener((v,in)->{
            int a=in.getSystemWindowInsetTop(),b=in.getSystemWindowInsetBottom(),l=in.getSystemWindowInsetLeft(),r=in.getSystemWindowInsetRight();
            if(Build.VERSION.SDK_INT>=28 && in.getDisplayCutout()!=null){
                DisplayCutout cut=in.getDisplayCutout();
                a=Math.max(a,cut.getSafeInsetTop());l=Math.max(l,cut.getSafeInsetLeft());r=Math.max(r,cut.getSafeInsetRight());
            }
            if(Build.VERSION.SDK_INT>=30)b=Math.max(b,in.getInsets(WindowInsets.Type.ime()).bottom);upper=a;lower=b;left=l;right=r;
            if(stage!=null)insets();overlayInsets();if(prompt!=null)prompt.insets();
            return in;
        });
        root.addOnLayoutChangeListener((view,l,t,r,b,ol,ot,or,ob)->{
            if((r-l!=or-ol||b-t!=ob-ot)&&stage!=null){
                insets();overlayInsets();if(prompt!=null)prompt.insets();
            }
        });
        setContentView(root);
        services=new Services(this);services.start();
        new Thread(()->{
            try{
                JSONObject d=new JSONObject("{\"groups\":{},\"blocks\":{},\"courses\":{},\"errors\":[],\"questions\":[]}");
                store=new CourseStore(getFilesDir());
                NativeImport.extend(d,store);
                runOnUiThread(()->{
                    if(isDestroyed())return;
                    courses=d.optJSONObject("courses");groups=d.optJSONObject("groups");blocks=d.optJSONObject("blocks");questions=d.optJSONArray("questions");
                    learning=new Learning(this);
                    learning.initialize(()->{
                        if(isDestroyed())return;
                        display(0);
                        services.checkCourses();
                        String pending=pref.getString("afterReload",null);
                        if(pending!=null){pref.edit().remove("afterReload").apply();notice(pending);}
                        if(d.optJSONArray("errors").length()>0)notice("未能读取 "+d.optJSONArray("errors")+"，原文件已保留");
                    });
                });
            }catch(Exception e){runOnUiThread(()->notice("课程读取失败，请重试"));}
        }).start();
    }
    Services services;
    Learning learning;
    GlassPrompt prompt;
    Glass toast;
    SelectionBar selection;
    void reload(String msg){pref.edit().putString("afterReload",msg).apply();recreate();}
    void notice(String msg){root.post(()->GlassPrompt.notice(this,msg==null?"操作未完成":msg));}
    @Override protected void onResume(){super.onResume();if(services!=null)services.resume();}
    @Override protected void onDestroy(){if(services!=null)services.stop();super.onDestroy();}
    void colors(){
        String theme=pref.getString("theme","day");dark=theme.equals("night");paper=theme.equals("paper");wideLeading=marked("wide");bodySize=pref.getInt("size",16);
        ink=dark?0xffedf2ff:0xff141e34;secondary=dark?0xffacb8cd:0xff5a6881;
        blue=dark?0xff99bcff:0xff2657d9;bg=dark?0xff15161a:0xffffffff;
        surface=dark?0xff232630:0xfff3f6fb;pale=dark?0xff222e4a:0xffebf1ff;
        rule=dark?0xff353b48:0xffe4e9f2;green=dark?0xff69e4c4:0xff007660;red=dark?0xffffaeb4:0xffc23749;
        if(paper){
            bg=0xfff6f0e3;ink=0xff302b25;secondary=0xff706455;
            surface=0xffeee6d6;pale=0xffe0e9e1;blue=0xff27685e;rule=0xffdcd2bf;
            red=0xff9a432b;green=0xff256449;
        }
        getWindow().getDecorView().setSystemUiVisibility(0x700|(dark?0:View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR));
    }
    LinearLayout layout(boolean row){
        LinearLayout b=new LinearLayout(this);b.setOrientation(row?0:1);
        if(row)b.setGravity(Gravity.CENTER_VERTICAL);
        return b;
    }
    LinearLayout.LayoutParams lp(int w,int h){return new LinearLayout.LayoutParams(w,h);}
    LinearLayout.LayoutParams flex(){return new LinearLayout.LayoutParams(0,W,1);}
    void pad(View v,int x,int y){v.setPadding(dp(x),dp(y),dp(x),dp(y));}
    void place(LinearLayout parent,View child,int before){
        LinearLayout.LayoutParams p=lp(F,W);p.topMargin=dp(before);parent.addView(child,p);
    }
    GradientDrawable round(int color,int radius){
        GradientDrawable r=new GradientDrawable();r.setColor(color);r.setCornerRadius(dp(radius));return r;
    }
    TextView label(CharSequence s,float size,int color,boolean bold){
        TextView t=new TextView(this);t.setTextColor(color);t.setTextSize(size);
        t.setText(s);t.setIncludeFontPadding(false);t.setGravity(Gravity.CENTER_VERTICAL);
        t.setLineSpacing(dp(2),1.06f);t.setBreakStrategy(Layout.BREAK_STRATEGY_SIMPLE);
        if(bold)t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }
    TextView line(LinearLayout box,String s,int size,int color,boolean bold,int gap){
        TextView t=label(s,size,color,bold);place(box,t,gap);return t;
    }
    void section(String name){line(body,name,19,ink,true,24);}
    void div(LinearLayout box){View v=new View(this);v.setBackgroundColor(rule);box.addView(v,lp(F,1));}
    ImageView glyph(int res,int tint,int size){
        ImageView i=new ImageView(this);i.setImageResource(res);i.setColorFilter(tint);
        i.setLayoutParams(lp(dp(size),dp(size)));return i;
    }
    void press(View v,Runnable action){
        v.setOnClickListener(t->action.run());
        v.setOnTouchListener((t,e)->{
            int a=e.getActionMasked();
            if(a==0||a==1||a==3){
                boolean down=a==0;float scale=down&&MotionKit.enabled()?(paper?.989f:t.getWidth()>dp(170)?.981f:.95f):1f;
                t.animate().scaleX(scale).scaleY(scale).alpha(down?.85f:1f).setDuration(MotionKit.time(this,down?MotionKit.PRESS:MotionKit.REVEAL))
                 .setInterpolator(down||paper?MotionKit.EASE:MotionKit.SETTLE).start();
            }
            return false;
        });
    }
    ImageView tool(int icon,String desc,Runnable action){
        ImageView i=glyph(icon,ink,46);i.setContentDescription(desc);pad(i,11,11);press(i,action);return i;
    }
    TextView button(String name,boolean active,Runnable action){
        TextView t=label(name,15,active?0xffffffff:blue,true);t.setGravity(Gravity.CENTER);
        t.setMinHeight(dp(46));pad(t,10,9);t.setBackground(round(active?(paper?blue:0xff315fea):pale,24));press(t,action);return t;
    }
    void gap(LinearLayout row,int n){row.addView(new View(this),lp(dp(n),1));}
    LinearLayout row(LinearLayout box,String name,String tag,Runnable action){
        LinearLayout b=layout(true);b.setMinimumHeight(dp(58));pad(b,2,13);
        if(!tag.isEmpty()){TextView no=label(tag,14,blue,true);no.setMinimumWidth(dp(36));b.addView(no);}
        b.addView(label(name,16,ink,false),flex());gap(b,10);b.addView(glyph(R.drawable.ic_next,secondary,17));
        press(b,action);place(box,b,0);div(box);return b;
    }
    void remember(){
        cur.offset=scroll.getScrollY();
        if(blocks.has(cur.id)){pref.edit().putInt("y:"+cur.id,cur.offset).apply();learning.position(cur.id,cur.offset);}
        if(cur.id.equals("test"))learning.session(cur);
    }
    @Override protected void onPause(){super.onPause();if(scroll!=null)remember();}
    void go(String id){go(new Page(id));}
    void go(Page dest){
        if(!dest.id.equals("test")&&dest.id.equals(cur.id)){scroll.smoothScrollTo(0,0);return;}
        remember();history.push(cur);cur=dest;display(1);
    }
    @Override public void onBackPressed(){
        if(prompt!=null){prompt.dismiss();return;}
        if(selection!=null){selection.mode.finish();return;}
        if(overlay!=null){dismiss(null);return;} if(history.isEmpty()){super.onBackPressed();return;}
        remember();cur=history.pop();display(-1);
    }
    void hideKeys(){((InputMethodManager)getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(root.getWindowToken(),0);}
    ScrollView rail;
    ImageView tocButton;
    boolean railHidden;
    android.animation.ValueAnimator railMotion;
    float railOpen=1f;
    void stopRailMotion(){
        if(railMotion!=null){railMotion.cancel();railMotion=null;}
        railOpen=railHidden?0f:1f;
    }
    // Keep the first visible line in place, even in nested answer cards and table rows.
    static final class ReadingLine implements ViewTreeObserver.OnPreDrawListener {
        final ScrollView reader;
        final android.animation.ValueAnimator motion;
        TextView text;
        int offset,screenY;
        ReadingLine(ScrollView reader,android.animation.ValueAnimator motion,int inset){
            this.reader=reader;this.motion=motion;
            if(reader.getScrollY()>0&&find(reader.getChildAt(0),reader.getScrollY()+inset))
                reader.getViewTreeObserver().addOnPreDrawListener(this);
        }
        boolean find(View v,int y){
            if(v.getVisibility()!=View.VISIBLE||v.getBottom()<=y)return false;
            y-=v.getTop();
            if(v instanceof TextView){
                TextView t=(TextView)v;
                Layout lines=t.getLayout();
                if(lines==null||lines.getLineCount()==0)return false;
                text=t;
                offset=lines.getLineStart(lines.getLineForVertical(Math.max(0,y-t.getTotalPaddingTop())));
                screenY=position()-reader.getScrollY();
                return true;
            }
            if(v instanceof ViewGroup){
                ViewGroup children=(ViewGroup)v;
                for(int i=0;i<children.getChildCount();i++)if(find(children.getChildAt(i),y))return true;
            }
            return false;
        }
        int position(){
            Layout lines=text.getLayout();
            int top=text.getTotalPaddingTop()+lines.getLineTop(lines.getLineForOffset(offset));
            for(View v=text;v!=reader;v=(View)v.getParent())top+=v.getTop();
            return top;
        }
        void remove(){
            if(reader.getViewTreeObserver().isAlive())reader.getViewTreeObserver().removeOnPreDrawListener(this);
        }
        @Override public boolean onPreDraw(){
            if(reader.isAttachedToWindow()&&text.isAttachedToWindow()&&text.getLayout()!=null)
                reader.scrollTo(0,position()-screenY);
            if(!motion.isRunning()||!reader.isAttachedToWindow())remove();
            return true;
        }
    }
    void toggleRail(){
        if(selection!=null)selection.mode.finish();
        float from=railOpen;
        railHidden=!railHidden;
        stopRailMotion();
        float to=railOpen;
        if(from==to){insets();return;}
        android.animation.ValueAnimator motion=android.animation.ValueAnimator.ofFloat(from,to);
        railMotion=motion;
        motion.setDuration(MotionKit.time(this,MotionKit.GLASS));
        motion.setInterpolator(MotionKit.EASE);
        ReadingLine line=new ReadingLine(scroll,motion,upper+dp(70));
        motion.addUpdateListener(anim->{
            railOpen=(float)anim.getAnimatedValue();
            insets();
        });
        motion.addListener(new android.animation.AnimatorListenerAdapter(){
            @Override public void onAnimationCancel(android.animation.Animator anim){line.remove();}
            @Override public void onAnimationEnd(android.animation.Animator anim){
                if(railMotion==anim)railMotion=null;
            }
        });
        motion.start();
    }
    int gutter(){return Math.max(0,(root.getWidth()-left-right-dp(690))/2);}
    void createRail(){
        JSONObject block=blocks.optJSONObject(cur.id);
        String group=block.optString("group");JSONArray ids=groups.optJSONObject(group).optJSONArray("ids");
        rail=new ScrollView(this);rail.setVerticalScrollBarEnabled(false);
        rail.setBackground(round((surface&0xffffff)|0xb5000000,30));rail.setClipToOutline(true);
        LinearLayout list=layout(false);pad(list,13,15);rail.addView(list,F,W);
        TextView title=line(list,groupName(group),19,ink,true,0);pad(title,12,9);
        TextView sub=line(list,courseName(block.optString("course"))+"  ·  "+ids.length()+" 项",13,secondary,false,0);
        sub.setPadding(dp(12),0,dp(12),dp(12));
        for(int i=0;i<ids.length();i++){
            String key=ids.optString(i);boolean here=cur.id.equals(key);
            LinearLayout row=layout(true);pad(row,10,10);row.setMinimumHeight(dp(48));
            row.addView(label(String.format(Locale.US,"%02d",i+1),13,here?blue:secondary,true),lp(dp(30),W));
            TextView text=label(title(key),15,here?blue:ink,here);text.setMaxLines(3);text.setEllipsize(TextUtils.TruncateAt.END);
            row.addView(text,flex());place(list,row,6);
            if(here){
                row.setBackground(round(pale,16));row.setSelected(true);
                ScrollView active=rail;row.post(()->{if(active==rail)active.scrollTo(0,Math.max(0,row.getTop()-active.getHeight()/3));});
                press(row,()->scroll.smoothScrollTo(0,0));
            }else press(row,()->replaceBlock(key));
        }
        stage.addView(rail,TabletHome.sidebarBounds(this,TabletHome.expandedWidth(this,root.getWidth()-left-right)));
    }
    TabletHome tablet;
    boolean wantsTablet(){
        return !services.bridge()&&isTab(cur.id)&&root.getWidth()-left-right>=dp(700);
    }
    boolean wideIndex;
    boolean wantsIndex(){
        return (courses.has(cur.id)||groups.has(cur.id))&&root.getWidth()-left-right>=dp(780);
    }
    boolean wideReader(){return blocks.has(cur.id)&&root.getWidth()-left-right>=dp(780);}
    void insets(){
        int usable=root.getWidth()-left-right;
        if(usable>0&&((tablet!=null)!=wantsTablet()||wideIndex!=wantsIndex())&&overlay==null&&prompt==null){
            root.removeCallbacks(adaptWindow);root.post(adaptWindow);return;
        }
        if(tablet!=null){tablet.layout();return;}
        boolean wide=wideReader();
        if(!wide&&railMotion!=null)stopRailMotion();
        boolean split=wide&&!railHidden;
        int side=TabletHome.expandedWidth(this,usable);
        int span=side+dp(23);
        int unit=wide?Math.round(span*railOpen):0;
        int extra=blocks.has(cur.id)||wideIndex?Math.min(dp(16),Math.max(0,(usable-dp(760))/38)):Math.max(0,(usable-dp(690))/2);
        int start=left+extra,end=right+extra,contentStart=start+unit;
        if(wide)contentStart-=Math.round(extra*railOpen);
        if(split&&rail==null)createRail();
        if(rail!=null){
            rail.setVisibility(wide&&railOpen>0?View.VISIBLE:View.GONE);
            if(wide){
                FrameLayout.LayoutParams p=TabletHome.sidebarBounds(this,side);
                FrameLayout.LayoutParams old=(FrameLayout.LayoutParams)rail.getLayoutParams();
                if(old.width!=p.width||old.leftMargin!=p.leftMargin||old.topMargin!=p.topMargin||old.bottomMargin!=p.bottomMargin)
                    rail.setLayoutParams(p);
                rail.setTranslationX(unit-span);
                rail.setAlpha(Math.min(1f,railOpen*1.7f));
            }
        }
        FrameLayout.LayoutParams head=(FrameLayout.LayoutParams)tools.getLayoutParams();
        if(head.leftMargin!=unit){head.leftMargin=unit;tools.setLayoutParams(head);}
        if(tocButton!=null){
            tocButton.setContentDescription(wideReader()?(split?"收起目录":"展开目录"):"本节目录");
            tocButton.setColorFilter(split?blue:ink);
        }
        body.setPadding(contentStart+dp(17),upper+dp(home||courses.has(cur.id)?72:62),end+dp(17),lower+dp(nav!=null?104:42));
        top.setPadding(start+dp(10),upper+dp(3),end+dp(10),dp(3));
        if(water!=null){
            FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)water.getLayoutParams();
            p.leftMargin=start;p.rightMargin=end;p.height=dp(207)+upper;water.setLayoutParams(p);
            if(!home&&!cur.id.equals("course:neurology"))water.setPadding((int)(Math.min(usable,dp(690))*.69f),upper+dp(56),dp(32),dp(60));
        }
        if(nav!=null && !(searching && overlay!=null)){
            FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)nav.getLayoutParams();
            int dockInset=wideIndex?Math.max(dp(17),gutter()):dp(17);
            p.bottomMargin=lower+dp(10);p.leftMargin=contentStart+dockInset;p.rightMargin=end+dockInset;nav.setLayoutParams(p);
        }
    }
    final Runnable adaptWindow=()->{
        if(!isDestroyed()&&stage!=null&&this.overlay==null&&prompt==null&&((tablet!=null)!=wantsTablet()||wideIndex!=wantsIndex())){
            remember();display(0);
        }
    };
    @Override public void onConfigurationChanged(Configuration c){
        super.onConfigurationChanged(c);root.post(()->{if(stage!=null)insets();overlayInsets();if(prompt!=null)prompt.insets();});
    }
    // A single lightweight snapshot supports a reversible edge drag without keeping old views alive.
    Bitmap backPreview;
    Page previewFor;
    ImageView underlay;
    boolean tracking,dragging;
    float touchX,touchY;
    long touchTime;
    Bitmap freeze(){
        int w=root.getWidth(),h=root.getHeight();
        if(w<2||h<2)return null;
        float ratio=Math.min(1f,860f/w);
        Bitmap b=Bitmap.createBitmap((int)(w*ratio),(int)(h*ratio),Bitmap.Config.ARGB_8888);
        Canvas c=new Canvas(b);c.scale(ratio,ratio);root.draw(c);return b;
    }
    @Override public boolean dispatchTouchEvent(MotionEvent event){
        int action=event.getActionMasked();
        if(action==0&&morph!=null)morph.stop();
        if(action==0){
            touchX=event.getX();touchY=event.getY();touchTime=event.getEventTime();
            tracking=prompt==null&&selection==null&&overlay==null&&!isTab(cur.id)&&(nav==null||touchY<nav.getTop())&&!history.isEmpty()&&touchX<left+dp(31)&&stage!=null&&stage.getTranslationX()==0;
        }
        float dx=event.getX()-touchX,dy=event.getY()-touchY;
        if(tracking&&action==2){
            if(Math.abs(dy)>dp(12)&&Math.abs(dy)>dx)tracking=false;
            else if(dx>dp(9)&&dx>Math.abs(dy)*1.45f){
                MotionEvent cancel=MotionEvent.obtain(event);cancel.setAction(MotionEvent.ACTION_CANCEL);super.dispatchTouchEvent(cancel);cancel.recycle();
                dragging=true;tracking=false;underlay=new ImageView(this);underlay.setScaleType(ImageView.ScaleType.FIT_XY);
                if(previewFor==history.peek())underlay.setImageBitmap(backPreview);
                underlay.setBackgroundColor(surface);root.addView(underlay,0,new FrameLayout.LayoutParams(F,F));
                stage.setBackgroundColor(bg);stage.setElevation(dp(6));tools.setTranslationZ(dp(9));if(nav!=null)nav.setTranslationZ(dp(9));
            }
        }
        if(dragging){
            float width=root.getWidth();float offset=Math.min(width,Math.max(0,dx));
            for(View item:new View[]{stage,tools,nav})if(item!=null)item.setTranslationX(offset);
            underlay.setTranslationX((offset-width)*.24f);underlay.setAlpha(.68f+.32f*offset/width);
            if(action==1||action==3){
                dragging=false;
                boolean finish=action==1&&(dx>width*.36f||dx>dp(52)&&dx/Math.max(1,event.getEventTime()-touchTime)>density*.56f);
                for(View item:new View[]{stage,tools,nav})if(item!=null)
                    item.animate().translationX(finish?width:0).setDuration(MotionKit.time(this,MotionKit.SELECT)).setInterpolator(new DecelerateInterpolator());
                ImageView prev=underlay;Page page=cur;
                prev.animate().translationX(finish?0:-width*.24f).alpha(finish?1:.68f).setDuration(MotionKit.time(this,MotionKit.SELECT)).withEndAction(()->{
                    root.removeView(prev);if(page!=cur)return;
                    if(finish&&!history.isEmpty()){remember();cur=history.pop();display(0);}
                    else{stage.setElevation(0);tools.setTranslationZ(0);if(nav!=null)nav.setTranslationZ(0);}
                });
            }
            return true;
        }
        return super.dispatchTouchEvent(event);
    }
    final Map<String,CourseMorph.Header> cards=new HashMap<>();
    CourseMorph.Header courseHead;
    CourseMorph morph;
    void openCourse(String id){
        Page dest=new Page(id);dest.fromCard=true;go(dest);
    }
    String mounted="";
    boolean keepDock;
    final Map<String,Page> tabPages=new HashMap<>();
    boolean isTab(String id){return id.equals("home")||id.equals("practice")||id.equals("marks");}
    boolean sameChapter(String first,String second){
        return blocks.has(first)&&blocks.has(second)&&blocks.optJSONObject(first).optString("group").equals(blocks.optJSONObject(second).optString("group"));
    }
    void display(int direction){
        stopRailMotion();
        if(morph!=null)morph.stop();
        services.clearShelf();
        if(!MotionKit.enabled())direction=0;
        if(selection!=null)selection.mode.finish();
        if(tablet!=null&&wantsTablet()&&direction!=0){
            home=cur.id.equals("home");mounted=cur.id;tabPages.put(cur.id,cur);
            homeSurface.refreshDisplay();tablet.move();return;
        }
        boolean sibling=direction!=0&&tablet==null&&!wantsTablet()&&nav!=null&&isTab(mounted)&&isTab(cur.id);
        tablet=null;
        boolean reading=direction!=0&&nav!=null&&sameChapter(mounted,cur.id);
        keepDock=sibling||reading;
        boolean enter=direction>0&&cur.fromCard&&mounted.equals("home")&&cards.containsKey(cur.id);
        boolean leave=direction<0&&cur.id.equals("home")&&courseHead!=null&&courses.has(mounted)&&scroll.getScrollY()<dp(68);
        if(enter||leave)morph=new CourseMorph(this,enter?cards.get(cur.id):courseHead,enter?cur.id:mounted,leave);
        cards.clear();courseHead=null;
        Bitmap outgoing=direction==0||keepDock?null:freeze();
        hideKeys();colors();home=cur.id.equals("home");
        mounted=cur.id;
        if(isTab(cur.id))tabPages.put(cur.id,cur);
        root.setBackgroundColor(bg);
        if(keepDock){
            // Reuse the dock and its running animation. Only content and title change.
            stage.animate().cancel();tools.animate().cancel();nav.animate().cancel();
            stage.setTranslationX(0);tools.setTranslationX(0);nav.setTranslationX(0);
            stage.removeAllViews();top.removeAllViews();tools.setAlphaLevel(0);
            for(int i=root.getChildCount()-1;i>=0;i--){
                View item=root.getChildAt(i);
                if(item!=nav&&item!=stage&&item!=tools)root.removeViewAt(i);
            }
        }else{
            root.removeAllViews();
            stage=new FrameLayout(this);root.addView(stage,F,F);nav=null;
            tools=new Glass(this,stage,false);top=layout(true);tools.addView(top,F,W);
            root.addView(tools,new FrameLayout.LayoutParams(F,W));
        }
        water=null;rail=null;tocButton=null;
        homeSurface=null;wideIndex=wantsIndex();
        if(wideIndex||isTab(cur.id)&&(home||wantsTablet())){
            homeSurface=new HomeSurface(this);stage.addView(homeSurface,F,F);
        }
        if(wantsTablet())tablet=new TabletHome(this);
        else if(!wideIndex&&!home&&courses.has(cur.id)&&!cur.id.equals("course:neurology")){
            water=new ImageView(this);
            GradientDrawable glow=new GradientDrawable(GradientDrawable.Orientation.TR_BL,new int[]{pale,bg});
            glow.setGradientType(GradientDrawable.RADIAL_GRADIENT);glow.setGradientCenter(.82f,.52f);glow.setGradientRadius(dp(210));
            water.setBackground(glow);water.setImageResource(iconOf(cur.id));water.setColorFilter((blue&0xffffff)|0xb3000000);
            water.setPadding((int)(getResources().getDisplayMetrics().widthPixels*.69f),upper+dp(56),dp(32),dp(60));
            stage.addView(water,new FrameLayout.LayoutParams(F,dp(207)+upper));
        }else if(!wideIndex&&courses.has(cur.id)){
            water=new ImageView(this){
                final Paint edge=new Paint();
                @Override protected void onDraw(Canvas canvas){
                    super.onDraw(canvas);
                    if(gutter()<=0)return;
                    int w=getWidth(),h=getHeight(),fade=dp(67);
                    edge.setShader(new LinearGradient(0,0,fade,0,bg,bg&0xffffff,Shader.TileMode.CLAMP));
                    canvas.drawRect(0,0,fade,h,edge);
                    edge.setShader(new LinearGradient(w-fade,0,w,0,bg&0xffffff,bg,Shader.TileMode.CLAMP));
                    canvas.drawRect(w-fade,0,w,h,edge);
                }
            };water.setScaleType(ImageView.ScaleType.FIT_XY);
            water.setImageResource(dark?R.drawable.brain_dark:R.drawable.brain_light);
            if(paper)water.setColorFilter(new ColorMatrixColorFilter(new ColorMatrix(new float[]{
                .46f,.39f,.10f,0,4, .22f,.58f,.12f,0,5, .20f,.35f,.33f,0,2, 0,0,0,1,0})));
            stage.addView(water,new FrameLayout.LayoutParams(F,dp(207)+upper));
        }
        scroll=new ScrollView(this);scroll.setVerticalScrollBarEnabled(false);
        // Edge stretch moves text independently of the glass toolbar's sampled backdrop.
        if(blocks.has(cur.id))scroll.setOverScrollMode(View.OVER_SCROLL_NEVER);
        body=layout(false);scroll.addView(body,F,W);stage.addView(scroll,F,F);
        if(cur.restoreSearch)root.post(()->{if(cur.restoreSearch&&overlay==null)search();});
        if(tablet!=null)tablet.mount();
        else if(home)landing();
        else{
            if(isTab(cur.id))gap(top,46);else top.addView(tool(R.drawable.ic_back,"返回",this::onBackPressed));
            TextView name=label("",16,ink,true);name.setGravity(Gravity.CENTER);name.setSingleLine();name.setEllipsize(TextUtils.TruncateAt.END);
            top.addView(name,flex());
            top.addView(tool(R.drawable.ic_font,"阅读外观",this::settings));
            String id=cur.id;
            if(id.equals("practice")||id.equals("marks"))mainTabs();
            if(courses.has(id)){name.setText("我的课程");course(id);}
            else if(groups.has(id)){name.setText(courseName(groups.optJSONObject(id).optString("course")));catalog(id);}
            else if(id.startsWith("practice/")){name.setText(courseName(id.substring(9)));practice();}
            else if(blocks.has(id))read(id,name);
            else if(id.equals("practice")){name.setText("题库");line(body,"选择练习课程",25,ink,true,15);shelf(true);}
            else if(id.equals("test")){quiz(name);}

            else if(id.equals("marks")){name.setText("学习记录");records();}
        }
        insets();
        ScrollView active=scroll;
        active.setOnScrollChangeListener((v,x,y,ox,oy)->{
            if(active!=scroll)return;
            if(homeSurface!=null&&homeSurface.wave!=null)homeSurface.invalidate();
            if(water!=null)water.setTranslationY(-Math.min(y,water.getHeight()));
            if(tablet==null){tools.setAlphaLevel(Math.min(1,y/(float)dp(44)));if(nav!=null)nav.invalidate();}
            else tools.setAlphaLevel(Math.min(1,y/(float)dp(50)));
        });
        active.post(()->{if(active==scroll){insets();active.scrollTo(0,cur.offset);}});
        if(keepDock){
            scroll.setAlpha(.52f);
            if(reading)scroll.setTranslationX(dp(direction*19));
            scroll.animate().translationX(0).alpha(1).setDuration(MotionKit.time(this,MotionKit.SELECT)).setInterpolator(new DecelerateInterpolator());
            if(water!=null){water.setAlpha(.32f);water.animate().alpha(1).setDuration(MotionKit.time(this,MotionKit.SELECT));}
            nav.invalidate();
        }else if(direction!=0){
            int w=root.getWidth();
            boolean reverse=direction<0;
            if(!reverse&&!history.isEmpty()&&previewFor!=history.peek()){
                previewFor=history.peek();backPreview=outgoing;
            }
            if(morph!=null){morph.play(outgoing);return;}
            ImageView old=new ImageView(this);old.setImageBitmap(outgoing);old.setScaleType(ImageView.ScaleType.FIT_XY);
            root.addView(old,reverse?root.getChildCount():0,new FrameLayout.LayoutParams(F,F));
            stage.setBackgroundColor(bg);
            android.view.animation.Interpolator ease=new android.view.animation.PathInterpolator(.2f,.77f,.19f,1);
            old.animate().translationX(reverse?w:-w*.23f).alpha(reverse?.93f:.65f).setDuration(MotionKit.time(this,MotionKit.GLASS)).setInterpolator(ease)
                .withEndAction(()->root.removeView(old));
            for(View item:new View[]{stage,tools,nav})if(item!=null){
                item.setTranslationX(reverse?-w*.23f:w);
                item.animate().translationX(0).setDuration(MotionKit.time(this,MotionKit.GLASS)).setInterpolator(ease);
            }
        }
    }
    LiquidBar dock(){
        if(keepDock){
            LiquidBar bar=(LiquidBar)nav.getChildAt(0);
            if(!isTab(cur.id))bar.removeAllViews();
            return bar;
        }
        nav=new Glass(this,stage,true);
        LiquidBar bar=new LiquidBar(this);nav.addView(bar,F,W);
        root.addView(nav,new FrameLayout.LayoutParams(F,W,Gravity.BOTTOM));return bar;
    }
    void landing(){
        ImageView brand=new ImageView(this);brand.setImageResource(R.drawable.brand);pad(brand,6,6);
        top.addView(brand,lp(dp(46),dp(46)));gap(top,5);
        top.addView(label("再捞我一下",16,ink,true),flex());
        ImageView more=tool(R.drawable.ic_more,"更多",()->menu());
        more.setBackground(lens());top.addView(more);gap(top,6);
        if(services.bridge()){
            line(body,"迁移预览版记录",27,ink,true,16);
            LinearLayout guide=layout(false);guide.setBackground(lens());pad(guide,17,18);place(body,guide,75);
            boolean available=!learning.books.isEmpty();
            line(guide,available?"预览版记录已转换":"没有找到预览版记录",18,ink,true,0);
            line(guide,available?"先导出学习记录，再打开「再捞我一下」，从右上角的「备份与恢复」导入这个 ZIP，选择「合并恢复」。":"如果以前只用过正式版，可直接打开正式版。",15,secondary,false,12);
            if(available)place(guide,button("导出学习记录",true,()->services.choose(Services.EXPORT)),18);
            line(guide,"请先在正式版导入对应课程并核对记录，再卸载迁移工具。",14,secondary,false,15);
            return;
        }
        line(body,"我的课程",32,ink,true,12);
        line(body,courses.length()+" 门课程  ·  "+questions.length()+" 道练习题",14,secondary,false,6);
        place(body,new HomeSurface.Resume(this,homeSurface,false),homeSurface.wave!=null?43:22);
        LinearLayout choices=layout(true);place(body,choices,18);
        TextView library=label("课程库",20,ink,true);choices.addView(library,flex());
        TextView online=button("在线课程",false,services::online);choices.addView(online);services.bindOnline(online);
        shelf(false);
        LinearLayout add=layout(true);pad(add,2,16);add.addView(glyph(R.drawable.ic_plus,blue,23));gap(add,10);add.addView(label("导入课程",16,blue,false));
        press(add,this::pick);place(body,add,3);mainTabs();
    }
    String courseName(String id){return courses.optJSONObject(id).optString("title");}
    int iconOf(String id){return id.equals("course:neurology")?R.drawable.neurology:id.equals("course:cardiovascular")?R.drawable.cardiovascular:id.equals("course:hematology")?R.drawable.hematology:
            subjectIcon(id);}
    int subjectIcon(String id){
        String key=id.substring(id.indexOf(':')+1);
        int res=getResources().getIdentifier("subject_"+key,"drawable",getPackageName());
        return res==0?R.drawable.ic_book:res;
    }
    void shelf(boolean practice){
        for(Iterator<String> it=courses.keys();it.hasNext();){
            String id=it.next();JSONObject data=courses.optJSONObject(id);
            int number=data.optInt("total"),finished=0;
            for(int i=0;i<questions.length();i++){
                JSONObject q=question(i);if(q.optString("_course").equals(id)&&learning.result(q.optString("id"))!=0)finished++;
            }
            if(practice&&number==0)continue;
            LinearLayout r=layout(true);pad(r,1,17);place(body,r,0);
            ImageView sign=TabletHome.symbol(this,id,48);r.addView(sign);gap(r,14);
            LinearLayout t=layout(false);TextView title=line(t,data.optString("title"),18,ink,true,0);
            line(t,practice?"已练 "+finished+" / "+number+" 题":number+" 道练习题  ·  v"+data.optString("version"),13,secondary,false,5);
            r.addView(t,flex());
            if(!practice){
                if(number>0)r.addView(label(Math.round(finished*100f/number)+"%",13,secondary,false));
                services.addUpdateBadge(r,id);
            }
            gap(r,10);r.addView(glyph(R.drawable.ic_next,secondary,18));div(body);
            if(!practice)cards.put(id,new CourseMorph.Header(r,sign,title));
            press(r,()->{if(practice)go("practice/"+id);else openCourse(id);});
        }
    }
    void course(String id){
        top.getChildAt(0).setBackground(lens());top.getChildAt(2).setBackground(lens());
        TextView up=(TextView)top.getChildAt(1);up.setText("我的课程");up.setTextColor(blue);
        up.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);pad(up,10,0);
        up.setContentDescription("返回我的课程");press(up,()->{
            while(!history.isEmpty()&&!history.peek().id.equals("home"))history.pop();
            cur=history.isEmpty()?new Page("home"):history.pop();display(-1);
        });
        JSONObject course=courses.optJSONObject(id);
        int total=course.optInt("total");
        LinearLayout heading=layout(true);place(body,heading,0);
        ImageView symbol=TabletHome.symbol(this,id,40);heading.addView(symbol);gap(heading,10);
        TextView head=label(courseName(id),27,ink,true);heading.addView(head,flex());
        if(cur.fromCard)courseHead=new CourseMorph.Header(heading,symbol,head);
        if(!wideIndex&&!id.equals("course:neurology"))heading.setPadding(0,0,dp(60),0);
        JSONArray groupList=course.optJSONArray("groups");
        List<String> panes=new ArrayList<>();int lessons=0;
        Map<String,String> titles=new LinkedHashMap<>();
        JSONArray defined=course.optJSONArray("panes");
        if(defined==null){
            titles.put("types","按题型");titles.put("lessons","按课次");titles.put("quick","速查");
        }else for(int i=0;i<defined.length();i++){
            JSONObject pane=defined.optJSONObject(i);
            titles.put(pane.optString("id"),pane.optString("title"));
        }
        for(String pane:titles.keySet())for(int i=0;i<groupList.length();i++){
            JSONObject group=groups.optJSONObject(groupList.optString(i));if(!pane.equals(group.optString("pane")))continue;
            if(!panes.contains(pane))panes.add(pane);
            if(defined==null&&pane.equals("lessons"))lessons+=group.optInt("lessonCount",group.optJSONArray("ids").length());
        }
        line(body,(lessons>0?lessons+" 课":groupList.length()+" 个章节")+(total==0?"":"  ·  "+total+" 道练习题"),14,secondary,false,6);
        String previous=pref.getString("last:"+id,"");
        if(blocks.has(previous)){
            TextView resume=label("继续  ·  "+title(previous),14,blue,false);resume.setSingleLine();resume.setEllipsize(TextUtils.TruncateAt.END);
            resume.setMaxWidth(wideIndex?root.getWidth()-left-right-dp(80):dp(211));resume.setMinHeight(dp(35));press(resume,()->{go(learning.continueReading(previous));});
            place(body,resume,1);resume.getLayoutParams().width=W;
        }
        int space=blocks.has(previous)?10:35;
        LinearLayout actions=dock();
        if(total>0){
            LinearLayout quiz=layout(true);quiz.setGravity(Gravity.CENTER);pad(quiz,5,12);
            quiz.setBackground(round(pale,27));quiz.addView(glyph(R.drawable.ic_pen,blue,21));gap(quiz,7);quiz.addView(label("开始刷题",16,blue,true),lp(W,W));
            press(quiz,()->coursePanel(quiz,id,true));actions.addView(quiz,flex());gap(actions,9);
        }
        ImageView saved=tool(R.drawable.ic_save,"本课学习记录",()->{});
        press(saved,()->coursePanel(saved,id,false));actions.addView(saved);gap(actions,8);
        actions.addView(tool(R.drawable.ic_search,"搜索",this::search));gap(actions,3);
        if(panes.isEmpty()){
            section("按章节复习");JSONArray ids=course.optJSONArray("groups");
            LinearLayout chapters=layout(false);place(body,chapters,0);
            for(int i=0;i<ids.length();i++){String key=ids.optString(i);row(chapters,groupName(key),String.format(Locale.US,"%02d",i+1),()->go(key));}
            arrangeIndex(chapters);
            return;
        }
        FrameLayout track=new FrameLayout(this){
            @Override protected void onMeasure(int width,int height){
                // The scroll container first measures its child with unbounded width.
                // Weighted tabs need an exact track width, including on that first pass.
                int size=MeasureSpec.getMode(width)==MeasureSpec.UNSPECIFIED?0:MeasureSpec.getSize(width);
                super.onMeasure(MeasureSpec.makeMeasureSpec(Math.max(getMinimumWidth(),size),MeasureSpec.EXACTLY),height);
            }
        };track.setBackground(round(paper?surface:dark?0xff273043:0xffe9eff9,24));pad(track,4,4);
        // Keep selection shapes flat. Elevation casts an asymmetric shadow at screen edges.
        View thumb=new View(this);
        GradientDrawable selectedTab=round(paper?0xfffcf8ee:dark?0xff1a1f2c:bg,22);
        selectedTab.setStroke(1,dark?0x4095c4ff:0xc0ffffff);
        thumb.setBackground(selectedTab);
        track.addView(thumb,new FrameLayout.LayoutParams(dp(92),F));
        HorizontalScrollView strip=new HorizontalScrollView(this);
        strip.setFillViewport(true);strip.setHorizontalScrollBarEnabled(false);
        strip.addView(track,W,W);place(body,strip,space);
        LinearLayout tabs=layout(true);track.addView(tabs,F,W);
        LinearLayout content=layout(false);place(body,content,10);
        int count=panes.size(),minWidth=dp(74);
        cur.pane=Math.min(cur.pane,count-1);
        for(int i=0;i<count;i++){
            TextView tab=label(titles.get(panes.get(i)),15,ink,true);
            // setSingleLine resets TextView's pixel minimum to one line. Set the touch height last.
            tab.setSingleLine();
            tab.setLineSpacing(0,1f);
            tab.setGravity(Gravity.CENTER);
            tab.setMinHeight(dp(39));
            minWidth=Math.max(minWidth,(int)Math.ceil(tab.getPaint().measureText(tab.getText().toString()))+dp(24));
            tabs.addView(tab,flex());
        }
        track.setMinimumWidth(count*minWidth+dp(8));
        Runnable sync=()->{
            for(int i=0;i<count;i++){
                TextView tab=(TextView)tabs.getChildAt(i);tab.setTextColor(i==cur.pane?blue:secondary);tab.setSelected(i==cur.pane);
            }
            content.removeAllViews();
            for(int j=0;j<groupList.length();j++){
                String gid=groupList.optString(j);JSONObject g=groups.optJSONObject(gid);
                if(!panes.get(cur.pane).equals(g.optString("pane")))continue;
                JSONArray ids=g.optJSONArray("ids");
                if(g.has("heading"))line(content,g.optString("heading"),17,ink,true,20);
                if(!g.optBoolean("direct"))courseRow(content,gid,groupName(gid),g.optString("countLabel",ids.length()+" 项"),glyphId(g.optString("icon")));
                else for(int i=0;i<ids.length();i++){
                    String key=ids.optString(i);
                    if("lessons".equals(g.optString("pane"))){
                        String number=g.optString("lessonNumber",String.format(Locale.US,"%02d",i+1));
                        row(content,title(key),number,()->go(key));
                    }
                    else courseRow(content,key,title(key),"",glyphId(g.optString("icon")));
                }
            }
            arrangeIndex(content);
        };
        sync.run();
        tabs.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            if(r-l==or-ol)return;
            int active=cur.pane;
            strip.post(()->strip.scrollTo((int)((active+.5f)*tabs.getWidth()/count)-strip.getWidth()/2,0));
            thumb.getLayoutParams().width=(r-l)/count;thumb.requestLayout();thumb.setTranslationX(cur.pane*((r-l)/(float)count));
        });
        for(int i=0;i<count;i++){
            int which=i;press(tabs.getChildAt(i),()->{
                if(cur.pane==which)return;
                int dir=which-cur.pane;
                cur.pane=which;sync.run();
                strip.smoothScrollTo((int)((which+.5f)*tabs.getWidth()/count)-strip.getWidth()/2,0);
                thumb.animate().translationX(which*tabs.getWidth()/(float)count).setDuration(MotionKit.time(this,MotionKit.GLASS)).setInterpolator(new OvershootInterpolator(1.12f));
                content.setTranslationX(dp(dir>0?23:-23));content.setAlpha(.2f);
                content.animate().translationX(0).alpha(1).setDuration(MotionKit.time(this,MotionKit.REVEAL)).setInterpolator(new DecelerateInterpolator());
            });
        }
    }
    int glyphId(String icon){
        int value=getResources().getIdentifier("ic_"+icon,"drawable",getPackageName());
        return value==0?R.drawable.ic_book:value;
    }
    void courseRow(LinearLayout parent,String key,String name,String note,int icon){
        LinearLayout b=layout(true);pad(b,2,13);
        ImageView sign=glyph(icon,blue,36);
        GradientDrawable enamel=new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            paper?new int[]{0xffefe9d8,0xffd4e3db}:dark?new int[]{0xff263959,0xff253451}:new int[]{0xffecf8ff,0xffdfebff});
        enamel.setCornerRadius(dp(13));enamel.setStroke(1,dark?0x446997ab:0x554bb4ff);sign.setBackground(enamel);pad(sign,8,8);
        b.addView(sign);gap(b,13);b.addView(label(name,17,ink,false),flex());
        b.addView(label(note,14,secondary,false));gap(b,9);b.addView(glyph(R.drawable.ic_next,secondary,17));
        press(b,()->go(key));place(parent,b,0);div(parent);
    }
    void mainTabs(){
        LiquidBar bar=dock();
        int index=home?0:cur.id.equals("practice")?1:2;
        if(keepDock){bar.select(index);return;}
        tab(bar,R.drawable.ic_book,"课程","home");tab(bar,R.drawable.ic_pen,"刷题","practice");tab(bar,R.drawable.ic_save,"记录","marks");
        gap(bar,8);ImageView find=tool(R.drawable.ic_search,"搜索",this::search);
        find.setBackground(round(pale,24));bar.addView(find);bar.select(index);
    }
    GradientDrawable lens(){
        GradientDrawable d=round(paper?0xdafbf6e9:dark?0xb9273554:0xbfffffff,23);
        d.setStroke(dp(1),dark?0x66deefff:0xf0ffffff);return d;
    }
    void shortcut(String id,String name,int icon){
        LinearLayout r=row(body,name,"",()->go(id));r.addView(glyph(icon,blue,21),0);r.addView(new View(this),1,lp(dp(12),1));
    }
    void tab(LinearLayout bar,int icon,String name,String id){
        LinearLayout b=layout(false);b.setGravity(Gravity.CENTER);pad(b,0,4);
        b.addView(glyph(icon,ink,22));b.addView(label(name,11,ink,true),lp(W,W));
        b.setContentDescription(name);
        b.setOnClickListener(v->switchTab(id));
        bar.addView(b,flex());
    }
    void switchTab(String id){
            if(cur.id.equals(id)){scroll.smoothScrollTo(0,0);return;}
            remember();
            if(home)history.push(cur);
            if(id.equals("home")){
                while(!history.isEmpty()&&!history.peek().id.equals("home"))history.pop();
                cur=history.isEmpty()?tabPages.getOrDefault("home",new Page("home")):history.pop();
            }else cur=tabPages.getOrDefault(id,new Page(id));
            display(1);
    }
    String idAt(String group,int i){return groups.optJSONObject(group).optJSONArray("ids").optString(i);}
    void arrangeIndex(LinearLayout list){
        if(!wideIndex)return;
        List<View> entries=new ArrayList<>();
        for(int i=0;i<list.getChildCount();i++){
            View child=list.getChildAt(i);
            if(child instanceof LinearLayout||child instanceof TextView)entries.add(child);
        }
        list.removeAllViews();LinearLayout pair=null;
        for(View v:entries){
            if(v instanceof TextView){list.addView(v);pair=null;continue;}
            if(pair==null){
                pair=layout(true);place(list,pair,12);
                pair.addOnLayoutChangeListener((view,l,t,r,b,ol,ot,or,ob)->{
                    LinearLayout items=(LinearLayout)view;
                    for(int i=0;i<items.getChildCount();i++){
                        View child=items.getChildAt(i);
                        if(child instanceof LinearLayout&&child.getHeight()<b-t)child.setMinimumHeight(b-t);
                    }
                });
                pair.addView(new View(this),flex());gap(pair,14);pair.addView(new View(this),flex());
            }
            int index=pair.getChildAt(0) instanceof LinearLayout?2:0;
            pair.removeViewAt(index);
            v.setBackground(round(paper?0xfffcf8ef:dark?0xff21242b:0xffffffff,19));
            v.setMinimumHeight(dp(66));pad(v,17,16);pair.addView(v,index,flex());
            if(index==2)pair=null;
        }
    }
    void catalog(String id){
        JSONObject g=groups.optJSONObject(id);
        line(body,groupName(id),27,ink,true,12);
        if(g.optJSONArray("intro").length()>0)fold(body,"复习提示",g.optJSONArray("intro"),"intro");
        JSONArray ids=g.optJSONArray("ids");
        LinearLayout entries=layout(false);place(body,entries,0);
        for(int i=0;i<ids.length();i++){
            String key=ids.optString(i);
            String no=String.format(Locale.US,"%02d",i+1);
            if(key.startsWith("C"))no=key.substring(1);
            if(key.equals("coach")||key.equals("case-demo"))no="导读";
            row(entries,title(key),marked("done:"+key)?"✓":no,()->go(key));
        }
        arrangeIndex(entries);
    }
    void records(){
        line(body,"我的收藏",25,ink,true,15);int n=0;
        for(Iterator<String> it=blocks.keys();it.hasNext();){
            String id=it.next();if(marked("fav:"+id)){row(body,title(id),"",()->go(id));n++;}
        }
        if(n==0)line(body,"阅读时轻点书签图标，即可在这里找到原文。",15,secondary,false,16);
        section("已掌握");
        for(Iterator<String> it=blocks.keys();it.hasNext();){
            String id=it.next();if(marked("done:"+id))row(body,title(id),"✓",()->go(id));
        }
        section("批注与高亮");learning.list(body,null);section("练习记录");shelf(true);
    }
    void read(String id,TextView name){
        JSONObject item=blocks.optJSONObject(id);
        String group=item.optString("group");
        JSONArray a=groups.optJSONObject(group).optJSONArray("ids");
        int pos=0;while(!a.optString(pos).equals(id))pos++;
        int at=pos;
        name.setText(groupName(group)+"  ·  "+(at+1)+" / "+a.length());
        name.setTextColor(blue);press(name,()->directory(name,group,at));
        String key="fav:"+id;
        ImageView save=tool(R.drawable.ic_save,"收藏",()->{});
        Runnable update=()->{save.setColorFilter(marked(key)?blue:ink);save.setBackground(round(marked(key)?pale:0,23));save.setContentDescription(marked(key)?"取消收藏":"收藏");};
        update.run();press(save,()->{mark(key,!marked(key));update.run();MotionKit.bump(this,save);});top.addView(save,2);
        learning.position(id,cur.offset);
        pref.edit().putString("last",id).putString("last:"+item.optString("course"),id).apply();
        line(body,item.optString("title"),bodySize+5,ink,true,12).setLineSpacing(dp(3),1.12f);
        JSONArray nodes=item.optJSONArray("c");
        if(!SelfTest.render(this,body,nodes))render(body,nodes);
        JSONArray related=item.optJSONArray("questions");
        if(related!=null&&related.length()>0)place(body,button("练一练  ·  "+related.length()+" 题",false,()->{
            Page quiz=new Page("test");Set<String> keys=new HashSet<>();
            for(int i=0;i<related.length();i++)keys.add(item.optString("course")+"/"+related.optString(i));
            for(int i=0;i<questions.length();i++)if(keys.contains(question(i).optString("id")))quiz.quiz.add(i);
            if(!quiz.quiz.isEmpty())go(quiz);
        }),22);
        LinearLayout bar=dock();
        ImageView prev=tool(R.drawable.ic_back,"上一条",()->replaceBlock(idAt(group,at-1)));
        prev.setEnabled(at>0);if(at==0)prev.setAlpha(.25f);bar.addView(prev);
        ImageView toc=tool(R.drawable.ic_list,"本节目录",()->{});
        tocButton=toc;press(toc,()->{
            if(wideReader())toggleRail();
            else directory(toc,group,at);
        });bar.addView(toc);
        gap(bar,6);
        TextView done=button("",false,()->{});
        String marker="done:"+id;
        Runnable sync=()->{done.setText(marked(marker)?"✓ 已掌握":"标记掌握");done.setTextColor(marked(marker)?green:blue);};
        sync.run();press(done,()->{mark(marker,!marked(marker));sync.run();MotionKit.mastered(this,done,marked(marker));});bar.addView(done,flex());gap(bar,6);
        boolean end=at+1==a.length();
        bar.addView(button(end?"完成":"下一条",true,()->{if(end)catalogFromReader(group);else replaceBlock(idAt(group,at+1));}),flex());
    }
    void replaceBlock(String id){
        String group=blocks.optJSONObject(id).optString("group");
        JSONArray ids=groups.optJSONObject(group).optJSONArray("ids");
        int dir=1;
        for(int i=0;i<ids.length();i++){
            if(ids.optString(i).equals(cur.id))break;
            if(ids.optString(i).equals(id)){dir=-1;break;}
        }
        remember();cur=new Page(id);display(dir);
    }
    void catalogFromReader(String id){
        if(!history.isEmpty()&&history.peek().id.equals(id))onBackPressed();
        else{remember();cur=new Page(id);display(-1);}
    }
    void navigate(String id){
        if(blocks.has(id)||groups.has(id)){go(id);return;}
        for(Iterator<String> it=blocks.keys();it.hasNext();){
            String key=it.next();Page dest=new Page(key);
            if(learning.locate(dest,blocks.optJSONObject(key).optJSONArray("c"),id,null)){go(dest);return;}
        }
    }
    void fold(LinearLayout box,String title,JSONArray children,String key){
        MotionKit.Panel inner=new MotionKit.Panel(this);LinearLayout h=layout(true);pad(h,13,12);
        h.setMinimumHeight(dp(47));h.setBackground(round(surface,15));
        boolean subquestion=false;
        for(int i=0;i<children.length();i++)if(children.optJSONObject(i).optString("k").equals("switch"))subquestion=true;
        boolean question=subquestion;String clean=title;
        TextView badge=label("",14,Color.WHITE,true);
        if(question){
            String number=title.matches("^[0-9]{2}.*")?title.substring(0,2):"问";
            if(number.length()==2)clean=title.substring(2).trim();
            badge.setText(number);badge.setGravity(Gravity.CENTER);h.addView(badge,lp(dp(32),dp(32)));gap(h,12);
        }else if(title.startsWith("补基础")){
            h.addView(glyph(R.drawable.ic_plus,secondary,17));gap(h,8);
        }
        TextView caption=label(clean,question?bodySize:Math.max(14,bodySize-2),question?ink:secondary,question);
        h.addView(caption,flex());gap(h,8);
        ImageView arrow=glyph(R.drawable.ic_down,secondary,18);h.addView(arrow);
        place(box,h,question?20:9);place(box,inner,0);
        Runnable sync=()->{
            boolean open=cur.opened.contains(key);
            if(question){
                badge.setBackground(round(open?(dark?0xff345d99:blue):surface,11));
                badge.setTextColor(open?Color.WHITE:blue);
                caption.setTextColor(open?blue:ink);
                GradientDrawable bgd=round(open?pale:bg,18);bgd.setStroke(dp(1),open?blue:rule);h.setBackground(bgd);
            }
            if(open&&inner.getChildCount()==0)render(inner,children);
            if(!h.isLaidOut()){
                inner.setVisibility(open?View.VISIBLE:View.GONE);arrow.setRotation(open?180:0);
            }else arrow.animate().rotation(open?180:0).setDuration(MotionKit.time(this,MotionKit.REVEAL)).setInterpolator(MotionKit.EASE);
            h.setContentDescription(title+(open?"，收起":"，展开"));
        };
        sync.run();press(h,()->{
            if(!cur.opened.remove(key))cur.opened.add(key);
            inner.change(cur.opened.contains(key),sync);
        });
    }
    void dual(LinearLayout box,JSONObject n){
        String id=n.optString("id");
        MotionKit.Panel panel=new MotionKit.Panel(this);
        boolean compact="简洁版".equals(n.optString("t"));
        AnswerSwitch selector=new AnswerSwitch(this,panel,compact);
        place(box,selector,14);place(box,panel,0);
        Runnable sync=()->{
            boolean fast=cur.exam.contains(id);
            selector.select(fast);
            panel.removeAllViews();
            render(panel,n.optJSONArray(fast?"exam":"c"),fast&&!compact);
            if(n.has("masterKey")){
                String k="done:"+id;
                TextView mark=button(marked(k)?"✓ 本问已掌握":"标记本问掌握",false,()->{});
                press(mark,()->{mark(k,!marked(k));mark.setText(marked(k)?"✓ 本问已掌握":"标记本问掌握");MotionKit.mastered(this,mark,marked(k));});
                place(panel,mark,12);
            }
        };
        selector.bind(0,()->{if(cur.exam.remove(id))panel.change(true,sync);});
        selector.bind(1,()->{if(cur.exam.add(id))panel.change(true,sync);});
        sync.run();
    }
    void render(LinearLayout box,JSONArray nodes){render(box,nodes,false);}
    void render(LinearLayout box,JSONArray nodes,boolean memorizing){
        boolean explained=false,caseHint=false;
        for(int i=0;i<nodes.length();i++){
            JSONObject n=nodes.optJSONObject(i);
            if(i>0&&"key".equals(nodes.optJSONObject(i-1).optString("k"))&&!explained){
                explained=true;ReadingStyle.heading(this,box,"考点讲解",R.drawable.ic_book,secondary,23);
            }
            if("dt".equals(n.optString("k"))&&i+1<nodes.length()&&"dd".equals(nodes.optJSONObject(i+1).optString("k"))){
                LinearLayout part=layout(false);part.setBackground(ReadingStyle.answerCard(this,memorizing));part.setPadding(dp(14),0,dp(14),dp(13));place(box,part,11);
                paragraph(part,n,memorizing);paragraph(part,nodes.optJSONObject(++i),memorizing);continue;
            }
            String k=n.optString("k"),s=n.optString("t"),id=n.optString("id");
            switch(k){
                case "fold":{
                    JSONArray children=n.optJSONArray("c");
                    if(!caseHint)for(int j=0;j<children.length();j++){
                        JSONObject child=children.optJSONObject(j);
                        if("switch".equals(child.optString("k"))&&!"简洁版".equals(child.optString("t"))){
                            line(box,"展开小问，可切换「帮我理解」和「考场背诵」",13,secondary,false,21);
                            caseHint=true;break;
                        }
                    }
                    fold(box,s,children,id.isEmpty()?s:id);break;
                }
                case "switch":dual(box,n);break;
                case "image":picture(box,n);break;
                case "jump":row(box,s,"",()->navigate(id));break;
                case "table":ComparisonTable.add(this,box,n);break;
                case "row":{
                    LinearLayout cell=layout(false);cell.setBackground(ReadingStyle.answerCard(this,memorizing));cell.setPadding(dp(14),dp(1),dp(14),dp(14));
                    place(box,cell,12);render(cell,n.optJSONArray("c"),memorizing);break;
                }
                case "score":{
                    LinearLayout r=layout(true);r.addView(label(n.optString("number"),17,blue,true),lp(dp(31),W));
                    r.addView(label(s,bodySize,ink,false),flex());place(box,r,13);break;
                }
                default:paragraph(box,n,memorizing);
            }
        }
    }
    void paragraph(LinearLayout box,JSONObject n,boolean memorizing){
        String kind=n.optString("k");
        boolean head=kind.matches("h3|h4|dt|checklist-title|b");
        boolean note=kind.matches("caption|sub|hint|prereq-foot|figcaption|paper-band");
        boolean tint=kind.matches("clue-box|trap-box|key|exam-banner|lead");
        int size=note?Math.max(13,bodySize-2):head?bodySize+1:bodySize;
        SpannableStringBuilder text=new SpannableStringBuilder(n.optString("prefix"));
        JSONArray runs=n.optJSONArray("runs");boolean links=false;
        if(runs==null)text.append(n.optString("t"));
        else for(int j=0;j<runs.length();j++){
            JSONArray a=runs.optJSONArray(j);int start=text.length();text.append(a.optString(0));
            if(start==text.length())continue;
            if(a.optBoolean(1))text.setSpan(new StyleSpan(Typeface.BOLD),start,text.length(),33);
            String dest=a.optString(2);
            if(!dest.isEmpty()){
                links=true;text.setSpan(new ClickableSpan(){
                    public void onClick(View v){navigate(dest);}
                    public void updateDrawState(TextPaint p){p.setColor(blue);p.setUnderlineText(false);}
                },start,text.length(),33);
            }
        }
        if(kind.equals("intro")){
            text=new SpannableStringBuilder(TextUtils.replace(text,new String[]{"「带我搞懂」","「考场怎么写」"},new CharSequence[]{"「帮我理解」","「考场背诵」"}));
        }
        int accent=memorizing?ReadingStyle.examColor(this):blue;
        TextView t=label(text,size,note?secondary:kind.equals("dt")?accent:ink,head);
        t.setLineSpacing(dp(wideLeading?6:2.5f),1f);
        ReadingStyle.paragraph(this,box,n,kind,t,text,tint,links);
    }
    void picture(LinearLayout box,JSONObject n){
        try(InputStream data=n.has("course")?store.asset(n.optString("course").substring(7),n.optString("file")):getAssets().open(n.optString("file"))){
            Bitmap b=BitmapFactory.decodeStream(data);if(b==null)return;
            ImageView image=new ImageView(this);image.setImageBitmap(b);image.setAdjustViewBounds(true);
            image.setContentDescription(n.optString("t"));place(box,image,16);
            press(image,()->{
                Dialog d=new Dialog(this,android.R.style.Theme_Material_NoActionBar_Fullscreen);
                HorizontalScrollView outer=new HorizontalScrollView(this);ScrollView col=new ScrollView(this);
                ImageView full=new ImageView(this);full.setAdjustViewBounds(true);full.setImageBitmap(b);
                col.addView(full,Math.max(root.getWidth(),b.getWidth()),W);outer.addView(col,W,F);
                full.setOnClickListener(v->d.dismiss());d.setContentView(outer);d.show();
            });
        }catch(IOException ignored){}
    }
    JSONObject question(int i){return questions.optJSONObject(i);}
    void practice(){
        line(body,"刷题",28,ink,true,12);
        practiceRows(body,cur.id.substring(9));
    }
    void practiceRows(LinearLayout box,String scope){
        int tried=0,passed=0,wrong=0,starred=0,total=courses.optJSONObject(scope).optInt("total");
        String[] labels={"单选题","多选题","名词解释","简答题","病例分析","填空题","判断题"};
        String[] types={"single","multi","explain","short","case","fill","truefalse"};
        Map<String,Integer> counts=new HashMap<>();
        for(int i=0;i<questions.length();i++){
            JSONObject q=question(i);
            if(!q.optString("_course").equals(scope))continue;
            String key=q.optString("id");int v=learning.result(key);
            if(v!=0)tried++;if(v>0)passed++;if(marked("wrong:"+key))wrong++;if(marked("favQ:"+key))starred++;
            String kind=q.optString("type");counts.put(kind,counts.getOrDefault(kind,0)+1);
        }
        MotionKit.progress(this,box,total,tried,passed);
        Page resumed=learning.resume(scope);
        if(resumed!=null)row(box,"继续上次练习  ·  "+(resumed.index+1)+" / "+resumed.quiz.size(),"",()->{
            if(overlay==null)go(resumed);else dismiss(()->go(resumed));
        });
        practiceOption(box,"全部练习","all");
        if(starred>0)practiceOption(box,"收藏题目   "+starred,"starred");
        if(wrong>0)practiceOption(box,"错题重练   "+wrong,"wrong");
        if(tried<total)practiceOption(box,"只练未做   "+(total-tried),"new");
        line(box,"按题型练习",17,ink,true,18);
        for(int i=0;i<types.length;i++)if(counts.containsKey(types[i]))
            practiceOption(box,labels[i]+"   "+counts.get(types[i]),types[i]);
    }
    void practiceOption(LinearLayout box,String caption,String type){
        row(box,caption,"",()->{
            if(overlay!=null)dismiss(()->startQuiz(type));else startQuiz(type);
        });
    }
    void startQuiz(String type){
        Page p=new Page("test");
        for(int i=0;i<questions.length();i++){
            JSONObject q=question(i);String id=q.optString("id");
            String scope=cur.id.startsWith("practice/")?cur.id.substring(9):cur.id;
            if(courses.has(scope)&&!scope.equals(q.optString("_course")))continue;
            int status=learning.result(id);
            if(type.equals("all")||type.equals(q.optString("type"))||type.equals("starred")&&marked("favQ:"+id)
             ||(type.equals("wrong")&&marked("wrong:"+id))||(type.equals("new")&&status==0))p.quiz.add(i);
        }
        if(!p.quiz.isEmpty())go(p);
    }
    void quiz(TextView name){
        JSONObject q=question(cur.quiz.get(cur.index));
        String id=q.optString("id"),kind=q.optString("type");
        Page attempt=cur;int turn=cur.index;
        name.setText("练习   "+(cur.index+1)+" / "+cur.quiz.size());
        ImageView star=tool(R.drawable.ic_save,"收藏题目",()->{});Runnable color=()->star.setColorFilter(marked("favQ:"+id)?blue:secondary);color.run();press(star,()->{mark("favQ:"+id,!marked("favQ:"+id));color.run();MotionKit.bump(this,star);});top.addView(star,2);
        boolean multi=kind.equals("multi"),judge=kind.equals("truefalse")&&q.optJSONArray("options").length()==2,objective=multi||kind.equals("single")||judge;
        line(body,judge?"判断题":multi?"多选题":objective?"单选题":"主观题",14,blue,true,14);
        if(!q.isNull("caseText"))line(body,q.optString("caseText"),bodySize,ink,false,14).setLineSpacing(dp(6),1);
        line(body,q.optString("stem"),bodySize+1,ink,true,15).setLineSpacing(dp(6),1);
        if(!NativeImport.empty(q,"stemEn")&&!q.optString("stem").equals(q.optString("stemEn")))line(body,q.optString("stemEn"),bodySize-1,secondary,false,8);
        JSONArray a=q.optJSONArray("answer"),options=q.optJSONArray("options");
        Set<Integer> correct=new HashSet<>();StringBuilder letters=new StringBuilder();
        for(int i=0;i<a.length();i++){correct.add(a.optInt(i));letters.append((char)(65+a.optInt(i)));}
        List<QuizChoice> choices=new ArrayList<>();
        for(int i=0;i<options.length();i++){
            int pos=i;
            JSONObject option=options.optJSONObject(i);
            String zh=NativeImport.empty(option,"zh")?"":option.optString("zh");
            String en=NativeImport.empty(option,"en")?"":option.optString("en");
            String words=zh.isEmpty()?en:en.isEmpty()||zh.equals(en)?zh:zh+"\n"+en;
            QuizChoice choice=new QuizChoice(this,i,words,multi);
            choices.add(choice);place(body,choice.label,11);
            choice.update(cur.choices.contains(i),cur.answered,correct.contains(i),false);
            if(!cur.answered)press(choice.label,()->{
                if(cur!=attempt||turn!=cur.index||cur.answered)return;
                Set<Integer> previous=new HashSet<>(cur.choices);
                if(!multi)cur.choices.clear();
                if(!cur.choices.remove(pos))cur.choices.add(pos);
                for(int j=0;j<choices.size();j++){
                    boolean selected=cur.choices.contains(j);
                    if(selected!=previous.contains(j))choices.get(j).update(selected,false,false,true);
                }
            });
        }
        LiquidBar bar=dock();
        LinearLayout notes=layout(false);place(body,notes,0);
        Runnable reveal=()->{
            for(int i=0;i<choices.size();i++){
                QuizChoice choice=choices.get(i);
                choice.label.setOnTouchListener(null);choice.label.setOnClickListener(null);choice.label.setClickable(false);
                choice.update(cur.choices.contains(i),true,correct.contains(i),bar.getChildCount()>0);
            }
            if(objective){
                boolean pass=cur.choices.equals(correct);
                TextView verdict=line(notes,(pass?"答对了":"再看一下")+"   ·   正确答案 "+letters,18,pass?green:red,true,20);
                verdict.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            }else{
                line(notes,"参考答案",19,ink,true,20);
                JSONArray refs=q.optJSONArray("answerText");
                for(int i=0;i<refs.length();i++)line(notes,refs.optString(i),bodySize,ink,false,14).setLineSpacing(dp(6),1);
            }
            line(notes,"解析",19,ink,true,20);
            line(notes,q.optString("explain"),bodySize,ink,false,12).setLineSpacing(dp(6),1);
            String anchor=q.optString("target");
            if(blocks.has(anchor))row(notes,"回看考点","",()->go(anchor));
            bar.removeAllViews();
            if(!objective){
                bar.addView(button("还要复习",false,()->{learning.answer(id,false);advance();}),flex());gap(bar,8);
            }else{
                bar.addView(button("看解析",false,()->{
                    int y=Math.max(0,notes.getTop()-upper-dp(62));
                    if(MotionKit.enabled())scroll.smoothScrollTo(0,y);else scroll.scrollTo(0,y);
                }),flex());gap(bar,8);
            }
            bar.addView(button(!objective?"已掌握":cur.index+1<cur.quiz.size()?"下一题":"完成",true,()->{
                if(cur!=attempt||turn!=cur.index)return;
                if(!objective)learning.answer(id,true);advance();
            }),flex());
            nav.invalidate();
        };
        if(cur.answered)reveal.run();
        else bar.addView(button(objective?"提交答案":"查看参考答案",true,()->{
            if(cur!=attempt||turn!=cur.index||cur.answered)return;
            if(objective&&cur.choices.isEmpty()){notice("请先选择答案");return;}
            cur.answered=true;cur.offset=scroll.getScrollY();
            if(objective)learning.answer(id,cur.choices.equals(correct));
            learning.session(cur);reveal.run();
            if(MotionKit.enabled()){
                notes.setAlpha(0);notes.setTranslationY(dp(paper?3:10));
                notes.animate().alpha(1).translationY(0).setDuration(MotionKit.time(this,MotionKit.REVEAL))
                    .setInterpolator(MotionKit.EASE).start();
            }
            if(objective)notes.post(()->{
                if(cur==attempt&&turn==cur.index&&nav!=null&&notes.isAttachedToWindow()
                    &&notes.getTop()-scroll.getScrollY()+dp(48)>nav.getTop())
                    notice((cur.choices.equals(correct)?"答对了":"再看一下")+"  ·  正确答案 "+letters);
            });
        }),flex());
    }
    void advance(){
        if(cur.index+1==cur.quiz.size()){cur.answered=true;onBackPressed();return;}cur.index++;
        cur.answered=false;cur.choices.clear();cur.offset=0;display(1);
    }
    FrameLayout overlay;
    Glass pop;
    View veil,origin;
    LinearLayout results;
    ScrollView resultScroll;
    EditText field;
    android.animation.ValueAnimator motion;
    float opened;
    boolean searching,closing;
    void menu(){
        beginOverlay(top.getChildAt(top.getChildCount()-2),false);
        LinearLayout panel=layout(false);pad(panel,10,9);pop.addView(panel,F,W);
        option(panel,R.drawable.ic_folder,"导入新课程",this::pick);div(panel);option(panel,R.drawable.ic_font,"阅读外观",this::settings);div(panel);
        option(panel,R.drawable.ic_save,"我的收藏",()->switchTab("marks"));div(panel);
        option(panel,R.drawable.ic_backup,"备份与恢复",services::backup);div(panel);
        option(panel,R.drawable.ic_cloud,"检查应用更新",services::update);
        present();
    }
    void option(LinearLayout p,int icon,String title,Runnable r){
        LinearLayout b=layout(true);pad(b,10,15);
        b.addView(glyph(icon,blue,21));gap(b,13);b.addView(label(title,16,ink,false),flex());
        press(b,()->dismiss(r));p.addView(b,F,W);
    }
    void settings(){
        View from=tablet!=null?top.getChildAt(0):top.getChildAt(top.getChildCount()-(home?2:1));
        beginOverlay(from,false);
        LinearLayout panel=layout(false);pad(panel,14,12);pop.addView(panel,F,W);
        line(panel,"阅读外观",17,ink,true,5);
        LinearLayout sizes=layout(true);place(panel,sizes,15);
        for(int n:new int[]{15,16,18}){
            if(n!=15)gap(sizes,4);
            sizes.addView(button(n==15?"紧凑":n==16?"标准":"大字",n==bodySize,()->dismiss(()->{
                pref.edit().putInt("size",n).apply();remember();display(0);
            })),flex());
        }
        option(panel,R.drawable.ic_list,wideLeading?"恢复标准行距":"增大行距",()->{mark("wide",!wideLeading);remember();display(0);});div(panel);
        line(panel,"主题",14,secondary,true,11);
        LinearLayout themes=layout(true);place(panel,themes,9);
        for(String id:new String[]{"day","paper","night"}){
            if(themes.getChildCount()!=0)gap(themes,5);
            String caption=id.equals("day")?"日间":id.equals("night")?"夜间":"类纸";
            TextView swatch=button(caption,false,()->dismiss(()->{remember();pref.edit().putString("theme",id).apply();display(0);}));
            GradientDrawable fill=round(id.equals("night")?0xff202533:id.equals("paper")?0xfff6f0e3:0xffffffff,15);
            fill.setStroke(dp(pref.getString("theme","day").equals(id)?2:1),pref.getString("theme","day").equals(id)?blue:rule);
            swatch.setTextColor(id.equals("night")?Color.WHITE:id.equals("paper")?0xff5c4935:0xff203254);
            swatch.setBackground(fill);themes.addView(swatch,flex());
        }
        present();
    }
    boolean browsing;
    void coursePanel(View anchor,String course,boolean quiz){
        if(overlay!=null)return;
        ScrollView scroller=sheet(anchor,quiz?"开始刷题":"本课学习记录");
        LinearLayout box=(LinearLayout)scroller.getChildAt(0);pad(box,9,0);
        if(quiz)practiceRows(box,course);
        else{
            for(String prefix:new String[]{"fav:","done:"}){
                line(box,prefix.startsWith("fav")?"我的收藏":"已掌握",16,blue,true,15);
                int count=0;
                for(Iterator<String> it=blocks.keys();it.hasNext();){
                    String key=it.next();
                    if(!blocks.optJSONObject(key).optString("course").equals(course)||!marked(prefix+key))continue;
                    row(box,title(key),"",()->dismiss(()->go(key)));count++;
                }
                if(count==0)line(box,prefix.startsWith("fav")?"轻点阅读页的书签即可收藏。":"还没有标记掌握的条目。",15,secondary,false,10);
            }
            line(box,"批注与高亮",16,blue,true,16);learning.list(box,course);gapVertical(box);
        }
        present();
    }
    void gapVertical(LinearLayout box){box.addView(new View(this),lp(1,dp(12)));}
    ScrollView sheet(View anchor,String caption){
        beginOverlay(anchor,false);browsing=true;
        LinearLayout panel=layout(false);panel.setPadding(dp(12),dp(9),dp(12),dp(13));
        pop.addView(panel,F,W);
        View handle=new View(this);handle.setBackground(round(dark?0xff78869e:0xffbbc5d6,3));
        LinearLayout.LayoutParams hp=lp(dp(40),dp(4));hp.gravity=Gravity.CENTER_HORIZONTAL;panel.addView(handle,hp);
        LinearLayout header=layout(true);pad(header,5,3);panel.addView(header,F,W);
        header.addView(label(caption,17,ink,true),flex());
        header.addView(tool(R.drawable.ic_close,"收起面板",()->dismiss(null)));
        ScrollView scroller=new ScrollView(this);scroller.setVerticalFadingEdgeEnabled(true);
        scroller.setFadingEdgeLength(dp(8));LinearLayout list=layout(false);
        scroller.addView(list,F,W);panel.addView(scroller,F,W);
        sheetDrag(panel,header);
        return scroller;
    }
    void directory(View anchor,String group,int index){
        if(overlay!=null)return;
        JSONArray ids=groups.optJSONObject(group).optJSONArray("ids");
        ScrollView scroller=sheet(anchor,groupName(group)+"   "+(index+1)+" / "+ids.length());
        LinearLayout list=(LinearLayout)scroller.getChildAt(0);
        for(int i=0;i<ids.length();i++){
            String key=ids.optString(i);boolean current=i==index;
            LinearLayout line=layout(true);pad(line,11,14);line.setMinimumHeight(dp(54));
            TextView number=label(String.format(Locale.US,"%02d",i+1),14,current?blue:secondary,true);
            line.addView(number,lp(dp(34),W));
            line.addView(label(title(key),15,current?blue:ink,current),flex());gap(line,7);
            if(current){
                line.setBackground(round(pale,17));
                line.addView(glyph(R.drawable.ic_book,blue,19));line.setSelected(true);
                scroller.post(()->scroller.scrollTo(0,Math.max(0,line.getTop()-(scroller.getHeight()-line.getHeight())/2)));
            }else if(marked("done:"+key))line.addView(glyph(R.drawable.ic_check,green,18));
            press(line,()->dismiss(current?null:()->replaceBlock(key)));list.addView(line,F,W);
        }
        present();
    }
    void sheetDrag(LinearLayout panel,LinearLayout header){
        View.OnTouchListener drag=new View.OnTouchListener(){
            float start;
            public boolean onTouch(View v,MotionEvent e){
                if(closing)return true;
                if(e.getActionMasked()==0){start=e.getRawY();if(motion!=null)motion.cancel();}
                float distance=Math.max(0,e.getRawY()-start);
                if(e.getActionMasked()==2)applyReveal(Math.max(.08f,1-distance/Math.max(1,pop.getHeight())));
                if(e.getActionMasked()==1||e.getActionMasked()==3){
                    if(distance>dp(65)&&e.getActionMasked()==1)dismiss(null);
                    else animateOverlay(true,null);
                }
                return true;
            }
        };
        header.setOnTouchListener(drag);panel.setOnTouchListener(drag);
    }
    void beginOverlay(View anchor,boolean find){
        browsing=false;
        searching=find;origin=anchor;opened=0;closing=false;
        // Transparent elevated docks still receive taps. Keep the entire modal layer
        // above the dock (7 dp) and below confirmation dialogs (19 dp), even in motion.
        overlay=new FrameLayout(this);overlay.setTranslationZ(dp(16));overlay.setClickable(true);
        root.addView(overlay,F,F);veil=new View(this);
        veil.setBackgroundColor(find?bg:0x32213663);veil.setOnClickListener(v->dismiss(null));overlay.addView(veil,F,F);
        pop=new Glass(this,stage,true);pop.radius=find?29:25;pop.setClickable(true);
        overlay.setAlpha(0);
    }
    void present(){
        FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(searching?F:Math.min(dp(270),root.getWidth()-left-right-dp(28)),W,
            searching?Gravity.BOTTOM:Gravity.RIGHT|Gravity.TOP);
        p.rightMargin=right+dp(15);p.leftMargin=left+dp(15);
        p.topMargin=upper+dp(4);p.bottomMargin=lower+dp(11);
        if(browsing){
            p.width=F;p.gravity=Gravity.BOTTOM;
            p.topMargin=upper+Math.max(dp(20),(root.getHeight()-upper-lower)/3);
        }
        overlay.addView(pop,p);overlayInsets();
        overlay.post(()->{
            if(overlay==null||closing)return;
            applyReveal(0);overlay.setAlpha(1);animateOverlay(true,null);
            if(searching&&!cur.restoreSearch){field.requestFocus();field.post(()->{if(overlay!=null&&!closing&&field!=null)
                ((InputMethodManager)getSystemService(INPUT_METHOD_SERVICE)).showSoftInput(field,InputMethodManager.SHOW_IMPLICIT);});}
        });
    }
    void overlayInsets(){
        if(overlay==null||pop==null||pop.getParent()==null)return;
        FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)pop.getLayoutParams();
        int gap=((tablet!=null||wideIndex||wideReader())&&!browsing&&!searching?dp(12):gutter())+dp(15);
        p.leftMargin=left+gap;p.rightMargin=right+gap;
        if(!searching&&!browsing)p.topMargin=upper+dp(tablet!=null?25:4);
        if(!searching&&!browsing)p.width=Math.min(dp(270),root.getWidth()-left-right-2*gap);
        p.bottomMargin=lower+dp(11);if(browsing)p.topMargin=upper+Math.max(dp(20),(root.getHeight()-upper-lower)/3);pop.setLayoutParams(p);
        if(searching){resultScroll.setPadding(left+gutter()+dp(19),upper+dp(14),right+gutter()+dp(19),lower+dp(88));}
    }
    void applyReveal(float f){
        float k=Math.min(1,Math.max(0,f));opened=f;
        pop.revealFrom(origin,k);
        View contents=pop.getChildAt(0);
        contents.setAlpha(MotionKit.clamp((k-.33f)/.67f));
        if(!paper)contents.setTranslationY((searching?1:-1)*dp(5)*(1-k));
        pop.setAlpha(Math.min(1,5*k));origin.setAlpha(1-Math.min(1,3*k));veil.setAlpha(k);
        if(browsing)nav.setAlpha(1-k);
        if(searching){resultScroll.setAlpha(k);resultScroll.setTranslationY(dp(20)*(1-f));nav.setAlpha(1-k);}
    }
    void animateOverlay(boolean opening,Runnable after){
        if(motion!=null){motion.removeAllListeners();motion.cancel();}
        motion=android.animation.ValueAnimator.ofFloat(opened,opening?1:0);
        motion.setDuration(MotionKit.time(this,opening?MotionKit.GLASS:MotionKit.REVEAL));
        motion.setInterpolator(opening?new android.view.animation.PathInterpolator(.18f,.76f,.22f,1):new android.view.animation.PathInterpolator(.28f,0,.23f,1));
        motion.addUpdateListener(a->applyReveal((Float)a.getAnimatedValue()));
        motion.addListener(new android.animation.AnimatorListenerAdapter(){
            @Override public void onAnimationEnd(android.animation.Animator a){
                if(opening)return;
                origin.setAlpha(1);origin=null;if(nav!=null)nav.setAlpha(1);
                root.removeView(overlay);overlay=null;pop=null;field=null;results=null;resultScroll=null;
                if(after!=null)after.run();root.post(adaptWindow);
            }
        });motion.start();
    }
    void dismiss(Runnable after){
        if(overlay==null||closing)return;closing=true;if(searching){cur.restoreSearch=after!=null;cur.resultsY=resultScroll.getScrollY();cur.query=field.getText().toString();}hideKeys();animateOverlay(false,after);
    }
    void search(){
        if(tablet!=null)beginOverlay(tablet.search,true);
        else{
            LinearLayout b=(LinearLayout)nav.getChildAt(0);
            beginOverlay(b.getChildAt(b.getChildCount()-(courses.has(cur.id)?2:1)),true);
        }
        resultScroll=new ScrollView(this);results=layout(false);resultScroll.addView(results,F,W);
        resultScroll.setPadding(left+gutter()+dp(19),upper+dp(14),right+gutter()+dp(19),lower+dp(88));
        overlay.addView(resultScroll,F,F);
        LinearLayout entry=layout(true);pad(entry,7,5);
        ImageView icon=glyph(R.drawable.ic_search,secondary,22);gap(entry,7);entry.addView(icon);
        field=new EditText(this);field.setSingleLine();field.setTextColor(ink);field.setHintTextColor(secondary);
        field.setTextSize(16);field.setHint("搜索考点、课次或题目");field.setBackground(null);pad(field,9,9);
        field.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        field.setOnEditorActionListener((t,action,e)->{hideKeys();return true;});
        entry.addView(field,flex());
        ImageView clear=tool(R.drawable.ic_reset,"清空",()->field.setText(""));clear.setVisibility(View.GONE);entry.addView(clear);
        entry.addView(tool(R.drawable.ic_close,"取消搜索",()->dismiss(null)));
        pop.addView(entry,F,W);
        field.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int i,int c,int n){}
            public void onTextChanged(CharSequence s,int i,int b,int n){}
            public void afterTextChanged(Editable s){
                clear.setVisibility(s.length()==0?View.GONE:View.VISIBLE);
                results.removeCallbacks(filter);results.postDelayed(filter,90);
            }
        });
        present();
        if(cur.restoreSearch){
            field.setText(cur.query);field.setSelection(cur.query.length());results.removeCallbacks(filter);
            filter.run();resultScroll.post(()->{if(resultScroll!=null)resultScroll.scrollTo(0,cur.resultsY);});
        }else filter.run();
    }
    final Runnable filter=()->{
        if(field==null||closing||results==null)return;
        String query=field.getText().toString().trim().toLowerCase(Locale.ROOT);
        results.removeAllViews();resultScroll.scrollTo(0,0);
        line(results,query.isEmpty()?"搜索全部课程":"搜索结果",25,ink,true,6);
        if(query.isEmpty()){
            line(results,"快速查找",14,secondary,true,25);
            for(Iterator<String> it=courses.keys();it.hasNext();){String id=it.next();row(results,courseName(id),"",()->dismiss(()->go(id)));}
            if(blocks.has(last())){line(results,"上次阅读",14,secondary,true,22);row(results,title(last()),"",()->dismiss(()->go(last())));}
            return;
        }
        ArrayList<String> matches=new ArrayList<>();
        for(Iterator<String> it=blocks.keys();it.hasNext();){
            String id=it.next();JSONObject n=blocks.optJSONObject(id);
            if((id+" "+title(id)).toLowerCase(Locale.ROOT).contains(query))matches.add(0,id);
            else if(n.optString("search").toLowerCase(Locale.ROOT).contains(query))matches.add(id);
        }
        for(Iterator<String> it=courses.keys();it.hasNext();){String cid=it.next();if(courseName(cid).contains(query))row(results,courseName(cid),"",()->dismiss(()->go(cid)));
            boolean found=false;for(String id:matches)if(blocks.optJSONObject(id).optString("course").equals(cid)){
                if(!found)line(results,courseName(cid),14,blue,true,19);found=true;
                row(results,title(id),"",()->dismiss(()->go(id)));
            }
        }
        int count=0;
        for(int i=0;i<questions.length();i++){
            JSONObject q=question(i);int pos=i;
            if(!(q.optString("stem")+" "+q.optString("stemEn")+" "+q.optString("caseText")).toLowerCase(Locale.ROOT).contains(query))continue;
            if(count++==0)line(results,"相关练习",17,blue,true,21);
            row(results,courseName(q.optString("_course"))+"  ·  "+q.optString("stem"),"",()->dismiss(()->{Page p=new Page("test");p.quiz.add(pos);go(p);}));
        }
        if(results.getChildCount()==1)line(results,"没有找到相关内容，试试更短的关键词。",16,secondary,false,20);
    };
}
