package com.zailao.courses;

import android.animation.ValueAnimator;
import android.graphics.*;
import android.view.*;
import android.view.animation.*;
import android.widget.*;

/** One persistent moving lens for sibling tabs, momentary highlights for tools. */
final class LiquidBar extends LinearLayout {
    final MainActivity a;
    final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
    final RectF rect=new RectF();
    int selected=-1,hover=-1;
    float tail;
    float center=-1,shine,stretch,downX,spot,spotY,pressure;
    boolean gesture,drag;
    ValueAnimator glide,flash;
    LiquidBar(MainActivity a){
        super(a);this.a=a;setGravity(Gravity.CENTER_VERTICAL);
        setOrientation(HORIZONTAL);setWillNotDraw(false);
        setClipChildren(false);setClipToPadding(false);
        a.pad(this,6,6);
    }
    float middle(int index){View b=getChildAt(index);return (b.getLeft()+b.getRight())*.5f;}
    @Override protected void onLayout(boolean changed,int l,int t,int r,int b){
        super.onLayout(changed,l,t,r,b);
        if(selected>=0&&(changed||center<0)&&!gesture){
            if(glide!=null)glide.cancel();
            center=middle(selected);stretch=shine=0;
        }
    }
    void tint(int index){
        for(int i=0;i<3;i++){
            LinearLayout tab=(LinearLayout)getChildAt(i);
            int color=i==index?a.blue:a.ink;
            ((ImageView)tab.getChildAt(0)).setColorFilter(color);
            ((TextView)tab.getChildAt(1)).setTextColor(color);
            tab.setSelected(i==selected);
        }
    }
    void select(int index){
        selected=index;tint(index);
        if(getWidth()==0){center=-1;return;}
        settle(index);
    }
    void settle(int index){
        if(glide!=null)glide.cancel();
        if(!MotionKit.enabled()){
            center=middle(index);tail=stretch=shine=0;invalidate();return;
        }
        float start=center,delta=middle(index)-center,prior=stretch;
        glide=ValueAnimator.ofFloat(0f,1f);glide.setDuration(MotionKit.time(a,MotionKit.GLASS));
        glide.setInterpolator(new LinearInterpolator());
        OvershootInterpolator spring=new OvershootInterpolator(1.06f);
        glide.addUpdateListener(anim->{
            float f=(float)anim.getAnimatedValue();
            center=start+delta*(a.paper?MotionKit.EASE:spring).getInterpolation(f);
            float wave=(float)Math.sin(Math.PI*Math.pow(f,.67));
            stretch=prior*(1-f)+wave*Math.min(a.dp(11),Math.abs(delta)*.09f+a.dp(2));
            tail=a.paper?0:Math.signum(delta)*wave*Math.min(a.dp(17),Math.abs(delta)*.16f);
            shine=1-f;invalidate();
        });
        glide.start();
    }
    int hit(float x){
        for(int i=0;i<getChildCount();i++){
            View v=getChildAt(i);
            if(x>=v.getLeft()&&x<v.getRight()&&v.isEnabled()&&v.isClickable())return i;
        }
        return -1;
    }
    void lift(int i){
        if(hover==i)return;
        if(!MotionKit.enabled()){hover=i;return;}
        if(hover>=0)getChildAt(hover).animate().scaleX(1).scaleY(1).translationY(0).setDuration(MotionKit.time(a,MotionKit.REVEAL)).setInterpolator(new OvershootInterpolator(1.6f));
        hover=i;
        if(i>=0)getChildAt(i).animate().scaleX(1.085f).scaleY(1.085f).translationY(-a.dp(1.5f)).setDuration(MotionKit.time(a,MotionKit.SELECT)).setInterpolator(new DecelerateInterpolator());
    }
    @Override public boolean dispatchTouchEvent(MotionEvent e){
        int action=e.getActionMasked();float x=e.getX();
        if(action==MotionEvent.ACTION_DOWN||action==MotionEvent.ACTION_MOVE){
            spot=x;spotY=e.getY();invalidate();
        }
        if(action==MotionEvent.ACTION_DOWN){
            int h=hit(x);gesture=selected>=0&&h>=0&&h<3;drag=false;downX=x;
            if(gesture){
                if(glide!=null)glide.cancel();tail=0;stretch=a.dp(2);shine=1;lift(h);tint(h);invalidate();
            }else if(h>=0){
                if(flash!=null)flash.cancel();
                pressure=1;
            }
        }
        if(!gesture){
            if((action==1||action==3)&&pressure>0){
                flash=ValueAnimator.ofFloat(pressure,0f);flash.setDuration(MotionKit.time(a,MotionKit.GLASS));
                flash.addUpdateListener(v->{pressure=(float)v.getAnimatedValue();invalidate();});flash.start();
            }
            return super.dispatchTouchEvent(e);
        }
        if(action==MotionEvent.ACTION_MOVE){
            if(Math.abs(x-downX)>a.dp(6))drag=true;
            if(drag){
                center=Math.min(middle(2),Math.max(middle(0),x));
                int target=x<middle(0)+getChildAt(0).getWidth()/2f?0:x>middle(2)-getChildAt(2).getWidth()/2f?2:1;
                if(target!=hover){performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);lift(target);tint(target);}
                stretch=a.dp(4);invalidate();
            }
        }
        if(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL){
            int target=hover;
            gesture=false;lift(-1);
            boolean commit=action==1&&e.getY()>-a.dp(30)&&e.getY()<getHeight()+a.dp(30)&&x>=0&&x<=getChildAt(2).getRight()+a.dp(10);
            if(commit&&target!=selected)getChildAt(target).performClick();
            else{if(commit)getChildAt(selected).performClick();tint(selected);settle(selected);}
        }
        return true;
    }
    @Override protected void onDraw(Canvas canvas){
        super.onDraw(canvas);
        if(selected<0||center<0)return;
        float half=getChildAt(0).getWidth()*.5f+stretch;
        float height=getHeight(),inset=a.dp(5)-shine*a.dp(1.6f);
        rect.set(Math.max(a.dp(2),center-half-Math.max(0,tail)),inset,Math.min(getWidth()-a.dp(2),center+half-Math.min(0,tail)),height-inset);
        float radius=rect.height()/2;
        p.setStyle(Paint.Style.FILL);
        p.setShader(new LinearGradient(0,inset,0,height,a.paper?new int[]{0xffe6eee2,0xffd1e3da,0xffe5e9d6}:new int[]{a.dark?0xff384c72:0xffebf6ff,a.dark?0xff233350:0xffd5e6ff,a.dark?0xff2c4470:0xffe5eaff},null,Shader.TileMode.CLAMP));
        canvas.drawRoundRect(rect,radius,radius,p);
        p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(a.dp(1));
        p.setShader(new LinearGradient(0,0,0,height,a.dark?0x88d3f7ff:0xffffffff,a.dark?0x5578adff:0x5082aaff,Shader.TileMode.CLAMP));
        canvas.drawRoundRect(rect,radius,radius,p);
        p.setStyle(Paint.Style.FILL);p.setShader(null);
        if(shine>0&&!a.paper){
            p.setShader(new RadialGradient(spot,spotY,half,0xc0ffffff,0x00ffffff,Shader.TileMode.CLAMP));
            p.setAlpha((int)(shine*220));canvas.drawRoundRect(rect,radius,radius,p);p.setAlpha(255);p.setShader(null);
        }
    }
    @Override protected void dispatchDraw(Canvas c){
        super.dispatchDraw(c);
        if(pressure<=0||a.paper)return;
        p.setShader(new RadialGradient(spot,spotY,a.dp(47),new int[]{0xc0ffffff,0x458ac6ff,0x0090ceff},null,Shader.TileMode.CLAMP));
        p.setAlpha((int)(pressure*216));c.drawRoundRect(0,0,getWidth(),getHeight(),getHeight()/2f,getHeight()/2f,p);
        p.setAlpha(255);p.setShader(null);
    }
    @Override protected void onDetachedFromWindow(){
        if(glide!=null)glide.cancel();if(flash!=null)flash.cancel();super.onDetachedFromWindow();
    }
}
