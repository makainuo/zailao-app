package com.zailao.courses;

import android.animation.*;
import android.graphics.*;
import android.graphics.drawable.Drawable;
import android.view.*;
import android.view.animation.*;
import android.view.animation.Interpolator;
import android.widget.*;
import java.util.function.Consumer;

/** Shared interaction timing in milliseconds. Android applies the user's animator scale once. */
final class MotionKit {
    static final int PRESS=90, SELECT=175, REVEAL=245, GLASS=345, PAGE=405;
    static final Interpolator EASE=new PathInterpolator(.21f,.78f,.2f,1);
    static final Interpolator SETTLE=new OvershootInterpolator(1.02f);
    static boolean enabled(){return ValueAnimator.areAnimatorsEnabled();}
    static int time(MainActivity a,int ms){
        return !enabled()?0:a.paper?Math.round(ms*.78f):ms;
    }
    static float clamp(float f){return Math.max(0,Math.min(1,f));}
    private static final ArgbEvaluator COLORS=new ArgbEvaluator();
    static int blend(int from,int to,float f){return (int)COLORS.evaluate(clamp(f),from,to);}
    static ValueAnimator run(MainActivity a,int ms,Consumer<Float> frame){
        ValueAnimator v=ValueAnimator.ofFloat(0f,1f);
        v.setDuration(time(a,ms));v.setInterpolator(EASE);
        v.addUpdateListener(anim->frame.accept((float)anim.getAnimatedValue()));v.start();return v;
    }
    static void bump(MainActivity a,View view){
        if(!enabled())return;
        view.animate().cancel();view.setAlpha(1);
        view.setScaleX(a.paper?.96f:.89f);view.setScaleY(a.paper?.96f:.89f);
        view.animate().scaleX(1).scaleY(1).setDuration(time(a,REVEAL))
            .setInterpolator(a.paper?EASE:SETTLE).start();
    }
    // Stroke follows the perimeter once. It never loops over reading content.
    static void glint(MainActivity a,View view){
        if(!enabled()||view.getWidth()<1||a.paper)return;
        Drawable light=new Drawable(){
            final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
            final RectF box=new RectF(2,2,view.getWidth()-2,view.getHeight()-2);
            @Override public void draw(Canvas canvas){
                float x=(getLevel()/10000f*1.6f-.3f)*box.width();
                paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(a.dp(1.6f));
                paint.setShader(new RadialGradient(x,0,box.width()*.36f,0xf4ffffff,0x00ffffff,Shader.TileMode.CLAMP));
                canvas.drawRoundRect(box,box.height()/2,box.height()/2,paint);
            }
            @Override public void setAlpha(int alpha){}
            @Override public void setColorFilter(ColorFilter filter){}
            @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
            @Override protected boolean onLevelChange(int level){invalidateSelf();return true;}
        };
        light.setBounds(0,0,view.getWidth(),view.getHeight());view.getOverlay().add(light);
        ValueAnimator v=ValueAnimator.ofInt(0,10000);v.setDuration(GLASS);
        v.addUpdateListener(t->light.setLevel((int)t.getAnimatedValue()));
        v.addListener(new AnimatorListenerAdapter(){
            @Override public void onAnimationEnd(Animator t){view.getOverlay().remove(light);}
        });v.start();
    }
    static void mastered(MainActivity a,TextView label,boolean done){
        bump(a,label);
        if(!done||!enabled())return;
        glint(a,label);
        android.text.SpannableString s=new android.text.SpannableString(label.getText());
        if(s.length()==0||s.charAt(0)!='✓')return;
        final float[] progress={0};
        s.setSpan(new android.text.style.ReplacementSpan(){
            final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
            final Path path=new Path();
            public int getSize(Paint paint,CharSequence t,int from,int to,Paint.FontMetricsInt fm){
                return Math.round(paint.getTextSize());
            }
            public void draw(Canvas c,CharSequence t,int from,int to,float x,int top,int y,int bottom,Paint paint){
                float size=paint.getTextSize(),f=progress[0],u=Math.min(1,f*3);
                p.setColor(paint.getColor());p.setStyle(Paint.Style.STROKE);
                p.setStrokeWidth(size*.13f);p.setStrokeCap(Paint.Cap.ROUND);p.setStrokeJoin(Paint.Join.ROUND);
                path.reset();path.moveTo(x+.1f*size,y-.38f*size);
                path.lineTo(x+(.1f+.26f*u)*size,y-(.38f-.26f*u)*size);
                if(f>1f/3){float v=(3*f-1)/2;path.lineTo(x+(.36f+.5f*v)*size,y-(.12f+.56f*v)*size);}
                c.drawPath(path,p);
            }
        },0,1,0);
        label.setText(s);run(a,REVEAL,f->{progress[0]=f;label.invalidate();});
    }
    static void progress(MainActivity a,LinearLayout box,int total,int count,int correct){
        if(total==0)return;
        LinearLayout row=a.layout(true);a.place(box,row,14);
        TextView left=a.label("",14,a.secondary,false),right=a.label("",14,a.blue,true);
        row.addView(left,a.flex());row.addView(right);
        View fill=new View(a);fill.setBackground(a.round(a.blue,4));fill.setPivotX(0);
        FrameLayout bar=new FrameLayout(a);bar.setBackground(a.round(a.rule,4));
        bar.addView(fill,-1,-1);a.place(box,bar,9);bar.getLayoutParams().height=a.dp(4);
        float ratio=count/(float)total;
        int percent=count==0?0:Math.round(100f*correct/count);
        left.setText("已练习 "+count+" / "+total+" 题");
        right.setText("正确率  "+(count==0?"—":percent+"%"));
        fill.setScaleX(ratio);
        if(count>0&&enabled()&&!a.paper){
            fill.setScaleX(0);
            run(a,GLASS,f->{
                fill.setScaleX(f*ratio);right.setText("正确率  "+Math.round(f*percent)+"%");
            });
        }
    }
    /** Grow just this panel. Reversals start at the current measured height. */
    static final class Panel extends LinearLayout {
        final MainActivity a;
        ValueAnimator resize;
        Panel(MainActivity a){super(a);this.a=a;setOrientation(VERTICAL);}
        @Override protected void onMeasure(int width,int height){
            // Animate the clipping boundary. Keep the natural layout of nested switches and text.
            if(getLayoutParams().height>=0 && MeasureSpec.getMode(height)==MeasureSpec.EXACTLY){
                super.onMeasure(width,MeasureSpec.makeMeasureSpec(0,MeasureSpec.UNSPECIFIED));
                setMeasuredDimension(getMeasuredWidthAndState(),MeasureSpec.getSize(height));
            }else super.onMeasure(width,height);
        }
        void change(boolean show,Runnable populate){
            if(resize!=null){resize.removeAllListeners();resize.cancel();resize=null;}
            int from=getVisibility()==GONE?0:getHeight();
            populate.run();setVisibility(VISIBLE);
            View parent=(View)getParent();
            int width=parent.getWidth()-parent.getPaddingLeft()-parent.getPaddingRight();
            if(width<=0||!parent.isLaidOut()||!enabled()){
                getLayoutParams().height=-2;setVisibility(show?VISIBLE:GONE);setAlpha(1);requestLayout();return;
            }
            measure(MeasureSpec.makeMeasureSpec(width,MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(0,MeasureSpec.UNSPECIFIED));
            int end=show?getMeasuredHeight():0;
            getLayoutParams().height=from;requestLayout();
            resize=ValueAnimator.ofInt(from,end);resize.setDuration(time(a,REVEAL));resize.setInterpolator(EASE);
            resize.addUpdateListener(t->{
                float f=t.getAnimatedFraction();getLayoutParams().height=(int)t.getAnimatedValue();
                setAlpha(show?.22f+.78f*f:1-f);requestLayout();
            });
            resize.addListener(new AnimatorListenerAdapter(){
                @Override public void onAnimationEnd(Animator t){
                    setVisibility(show?VISIBLE:GONE);setAlpha(1);getLayoutParams().height=-2;requestLayout();resize=null;
                }
            });resize.start();
        }
    }
}
