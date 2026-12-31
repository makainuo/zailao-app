package com.zailao.courses;

import android.graphics.Color;
import android.view.*;
import android.widget.*;
import static com.zailao.courses.MainActivity.*;

/** A selector stays alongside its own answer, including inside an expanded case question. */
final class AnswerSwitch extends FrameLayout implements ViewTreeObserver.OnPreDrawListener {
    final MainActivity a;
    final View answer;
    final LinearLayout choices;
    final View lens;
    final TextView[] labels=new TextView[2];
    final ImageView[] icons=new ImageView[2];
    final boolean compact;
    int selected;
    AnswerSwitch(MainActivity a,View answer,boolean compact){
        super(a);this.a=a;this.answer=answer;this.compact=compact;
        setBackgroundColor(a.bg);setOutlineProvider(null);setTranslationZ(a.dp(4));
        setPadding(0,0,0,a.dp(4));
        FrameLayout track=new FrameLayout(a);
        track.setBackground(a.round(a.surface,24));a.pad(track,4,4);
        addView(track,F,W);
        lens=new View(a);track.addView(lens,new FrameLayout.LayoutParams(1,1));
        choices=a.layout(true);track.addView(choices,F,W);
        for(int i=0;i<2;i++){
            String title=compact?(i==0?"简洁版":"详细版"):(i==0?"帮我理解":"考场背诵");
            LinearLayout item=a.layout(true);item.setGravity(Gravity.CENTER);
            item.setMinimumHeight(a.dp(42));a.pad(item,4,6);
            icons[i]=a.glyph(i==0?R.drawable.ic_book:R.drawable.ic_pen,a.ink,18);
            item.addView(icons[i]);a.gap(item,6);
            TextView label=labels[i]=a.label(title,15,a.ink,true);
            label.setGravity(Gravity.CENTER);label.setLineSpacing(0,1);
            label.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);item.addView(label);
            item.setContentDescription(title);choices.addView(item,new LinearLayout.LayoutParams(0,F,1));
        }
        choices.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            if(r-l!=or-ol||b-t!=ob-ot)align(false);
        });
    }
    @Override protected void onMeasure(int width,int height){
        int available=MeasureSpec.getSize(width)/2-a.dp(12);
        boolean show=true;
        for(TextView t:labels)if(t.getPaint().measureText(t.getText().toString())+a.dp(25)>available)show=false;
        for(int i=0;i<2;i++){
            icons[i].setVisibility(show?VISIBLE:GONE);
            ((LinearLayout)choices.getChildAt(i)).getChildAt(1).setVisibility(show?VISIBLE:GONE);
        }
        super.onMeasure(width,height);
    }
    void select(boolean exam){
        selected=exam?1:0;
        int accent=exam&&!compact?ReadingStyle.examColor(a):a.blue;
        lens.setBackground(a.round(accent,21));
        for(int i=0;i<2;i++){
            int color=selected==i?(a.dark?a.bg:Color.WHITE):a.secondary;
            choices.getChildAt(i).setSelected(i==selected);
            labels[i].setTextColor(color);icons[i].setColorFilter(color);
        }
        if(choices.isLaidOut())align(true);
    }
    void align(boolean animate){
        View target=choices.getChildAt(selected);
        lens.animate().cancel();
        // The moving fill follows the tab itself, never an expanding ancestor.
        if(lens.getLayoutParams().width!=target.getWidth()||lens.getLayoutParams().height!=target.getHeight()){
            lens.getLayoutParams().height=target.getHeight();
            lens.getLayoutParams().width=target.getWidth();lens.requestLayout();
        }
        if(!animate){lens.setTranslationX(target.getLeft());return;}
        lens.animate().translationX(target.getLeft()).setDuration(MotionKit.time(a,MotionKit.GLASS))
            .setInterpolator(a.paper?MotionKit.EASE:MotionKit.SETTLE).start();
        MotionKit.glint(a,lens);
    }
    void bind(int index,Runnable action){
        a.press(choices.getChildAt(index),()->{
            if(index==selected)return;
            // A reader switching midway should see the beginning of the other answer.
            if(getTranslationY()>0)a.scroll.scrollTo(0,Math.max(0,contentTop()-a.tools.getHeight()));
            action.run();
        });
    }
    int contentTop(){
        int y=getTop();
        for(ViewParent p=getParent();p instanceof View&&p!=a.scroll;p=p.getParent())y+=((View)p).getTop();
        return y;
    }
    @Override protected void onAttachedToWindow(){
        super.onAttachedToWindow();getViewTreeObserver().addOnPreDrawListener(this);
    }
    @Override protected void onDetachedFromWindow(){
        getViewTreeObserver().removeOnPreDrawListener(this);super.onDetachedFromWindow();
    }
    @Override public boolean onPreDraw(){
        if(isShown()){
            int delta=a.scroll.getScrollY()+a.tools.getHeight()-contentTop();
            setTranslationY(Math.max(0,Math.min(delta,answer.getHeight())));
        }
        return true;
    }
}
