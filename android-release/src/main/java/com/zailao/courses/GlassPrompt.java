package com.zailao.courses;

import android.view.*;
import android.view.animation.*;
import android.widget.*;
import android.graphics.drawable.GradientDrawable;
import android.graphics.Typeface;
import java.util.*;
import static android.view.ViewGroup.LayoutParams.*;

/** In-window alerts reuse the same backdrop, palette and inset handling as the reading tools. */
final class GlassPrompt {
    interface Click {void run(GlassPrompt prompt,int which);}
    static final class Builder {
        final MainActivity a;
        String title="",message="";
        EditText input;
        final Map<Integer,String> labels=new LinkedHashMap<>();
        final Map<Integer,Click> events=new HashMap<>();
        Builder(MainActivity a){this.a=a;}
        Builder setTitle(String s){title=s;return this;}
        Builder setMessage(String s){message=s;return this;}
        Builder setView(EditText v){input=v;return this;}
        Builder add(int key,String label,Click event){labels.put(key,label);events.put(key,event);return this;}
        Builder setPositiveButton(String s,Click c){return add(-1,s,c);}
        Builder setNegativeButton(String s,Click c){return add(-2,s,c);}
        Builder setNeutralButton(String s,Click c){return add(-3,s,c);}
        Builder setItems(String[] items,Click c){for(int i=0;i<items.length;i++)add(i,items[i],c);return add(-2,"取消",null);}
        GlassPrompt show(){return new GlassPrompt(this);}
    }
    final MainActivity a;
    final FrameLayout layer;
    final Glass card;
    final TextView detail;
    final Map<Integer,TextView> buttons=new HashMap<>();
    boolean closing;
    final int previousAccess;
    GlassPrompt(Builder spec){
        a=spec.a;
        if(a.prompt!=null)a.prompt.dismiss();
        a.prompt=this;
        previousAccess=a.stage.getImportantForAccessibility();
        a.stage.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        layer=new FrameLayout(a);layer.setElevation(a.dp(19));
        layer.setBackgroundColor(a.dark?0x78000000:a.paper?0x43433827:0x45203152);
        layer.setOnClickListener(v->dismiss());a.root.addView(layer,MATCH_PARENT,MATCH_PARENT);
        card=new Glass(a,a.overlay==null?a.stage:a.overlay,true);card.radius=32;
        card.setClickable(true);card.setClipToOutline(true);
        ScrollView scroll=new ScrollView(a);scroll.setVerticalScrollBarEnabled(false);
        LinearLayout contents=a.layout(false);a.pad(contents,21,20);
        scroll.addView(contents,MATCH_PARENT,WRAP_CONTENT);
        card.addView(scroll,MATCH_PARENT,WRAP_CONTENT);
        boolean warning=spec.message.contains("确定")||spec.title.contains("删除");
        int icon=warning?R.drawable.ic_warning:spec.title.contains("批注")?R.drawable.ic_pen:
            spec.title.contains("备份")||spec.title.contains("恢复")?R.drawable.ic_backup:R.drawable.ic_cloud;
        LinearLayout head=a.layout(true);
        ImageView badge=a.glyph(icon,warning?a.red:a.blue,36);badge.setBackground(a.round(warning?(a.dark?0xff4c2631:0xfff9e4dd):a.pale,18));a.pad(badge,8,8);
        head.addView(badge);a.gap(head,10);
        String heading=spec.title.isEmpty()?(spec.message.contains("删除")?"删除批注":"替换学习记录"):spec.title;
        head.addView(a.label(heading,19,a.ink,true),a.flex());a.place(contents,head,0);
        detail=a.line(contents,spec.message,15,a.ink,false,14);detail.setLineSpacing(a.dp(4),1.07f);
        if(spec.message.isEmpty())detail.setVisibility(View.GONE);
        if(spec.input!=null){
            detail.setMaxLines(4);detail.setEllipsize(android.text.TextUtils.TruncateAt.END);detail.setTextColor(a.secondary);
            EditText t=spec.input;t.setTextColor(a.ink);t.setTextSize(16);t.setHintTextColor(a.secondary);
            t.setGravity(Gravity.TOP);t.setHighlightColor((a.blue&0xffffff)|0x40000000);
            GradientDrawable fill=a.round(a.surface,18);fill.setStroke(1,a.rule);t.setBackground(fill);
            a.pad(t,14,12);a.place(contents,t,14);
        }
        LinearLayout actions=a.layout(false);a.place(contents,actions,18);
        boolean compact=spec.labels.size()==2&&spec.labels.containsKey(-2);
        LinearLayout strip=compact?a.layout(true):actions;
        if(compact)a.place(actions,strip,0);
        for(int key:compact?Arrays.asList(-2,-1):spec.labels.keySet()){
            String label=spec.labels.get(key);boolean dangerous=label.contains("删除")||label.contains("替换");
            TextView btn=a.button(label,(key==-1||key==0)&&!dangerous,()->{
                if(closing)return;
                Click cb=spec.events.get(key);dismiss();if(cb!=null)cb.run(this,key);
            });
            btn.setFocusable(true);buttons.put(key,btn);
            if(key==-2&&!compact){btn.setBackground(null);btn.setTextColor(a.secondary);}
            if(dangerous){btn.setBackground(a.round(a.dark?0xff452a30:0xfffbe7e2,24));btn.setTextColor(a.red);}
            if(compact){if(key==-1)a.gap(strip,10);strip.addView(btn,a.flex());}
            else a.place(strip,btn,strip.getChildCount()==0?0:8);
        }
        layer.addView(card,new FrameLayout.LayoutParams(MATCH_PARENT,WRAP_CONTENT,Gravity.CENTER));
        insets();layer.setAlpha(0);card.setTranslationY(a.dp(18));
        layer.animate().alpha(1).setDuration(MotionKit.time(a,MotionKit.SELECT)).start();
        card.animate().translationY(0).setDuration(MotionKit.time(a,MotionKit.GLASS)).setInterpolator(new OvershootInterpolator(1.35f)).setUpdateListener(v->card.invalidate()).start();
        if(android.os.Build.VERSION.SDK_INT>=28)layer.setAccessibilityPaneTitle(heading);
    }
    void insets(){
        int side=a.dp(23),available=(a.root.getWidth()-a.left-a.right-a.dp(372))/2;
        int pad=Math.max(side,available);
        layer.setPadding(a.left+pad,a.upper+a.dp(10),a.right+pad,a.lower+a.dp(10));
    }
    boolean isShowing(){return !closing&&a.prompt==this;}
    void setMessage(String text){detail.setText(text);}
    TextView getButton(int id){return buttons.get(id);}
    void dismiss(){
        if(closing)return;closing=true;a.hideKeys();a.prompt=null;a.root.post(a.adaptWindow);
        a.stage.setImportantForAccessibility(previousAccess);
        card.animate().translationY(a.dp(12)).setDuration(MotionKit.time(a,MotionKit.SELECT)).start();
        layer.animate().alpha(0).setDuration(MotionKit.time(a,MotionKit.SELECT)).withEndAction(()->a.root.removeView(layer)).start();
    }
    static void notice(MainActivity a,String msg){
        if(a.isDestroyed()||a.isFinishing())return;
        if(a.toast!=null)a.root.removeView(a.toast);
        Glass bubble=new Glass(a,a.stage,true);a.toast=bubble;bubble.radius=23;
        TextView label=a.label(msg,14,a.ink,true);a.pad(label,20,13);label.setMaxWidth(a.dp(370));label.setGravity(Gravity.CENTER);
        bubble.addView(label,WRAP_CONTENT,WRAP_CONTENT);bubble.setElevation(a.dp(25));
        FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(WRAP_CONTENT,WRAP_CONTENT,Gravity.CENTER_HORIZONTAL|Gravity.BOTTOM);
        p.bottomMargin=a.lower+a.dp(90);p.leftMargin=a.left+a.dp(18);p.rightMargin=a.right+a.dp(18);
        a.root.addView(bubble,p);bubble.setAlpha(0);bubble.setTranslationY(a.dp(14));
        bubble.animate().alpha(1).translationY(0).setDuration(MotionKit.time(a,MotionKit.REVEAL)).setInterpolator(new OvershootInterpolator(1.05f)).start();
        bubble.announceForAccessibility(msg);
        bubble.postDelayed(()->bubble.animate().alpha(0).translationY(a.dp(9)).setDuration(MotionKit.time(a,MotionKit.SELECT)).withEndAction(()->{
            a.root.removeView(bubble);if(a.toast==bubble)a.toast=null;
        }).start(),msg.length()>22?4200:2200);
    }
}
