package com.zailao.courses;

import android.animation.ValueAnimator;
import android.graphics.*;
import android.graphics.drawable.Drawable;
import android.widget.TextView;

/** Stable option text and touch target, with independent grading and selection states. */
final class QuizChoice extends Drawable {
    final MainActivity a;
    final TextView label;
    final boolean multi;
    final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    final RectF box=new RectF();
    final Path mark=new Path();
    final String words;
    int fill,edge,mode;
    float amount;
    ValueAnimator anim;
    QuizChoice(MainActivity a,String words,boolean multi){
        this.a=a;this.words=words;this.multi=multi;
        label=a.label(words,a.bodySize,a.ink,false);
        label.setPadding(a.dp(47),a.dp(15),a.dp(14),a.dp(15));label.setMinHeight(a.dp(56));
        label.setBackground(this);fill=a.surface;edge=a.secondary;
        paint.setStrokeCap(Paint.Cap.ROUND);paint.setStrokeJoin(Paint.Join.ROUND);
    }
    // 0 idle, 1 selected, 2 correct, 3 incorrect, 4 missed.
    void update(boolean chosen,boolean judged,boolean correct,boolean animate){
        int next=judged?(correct?(chosen?2:4):chosen?3:0):chosen?1:0;
        if(anim!=null)anim.cancel();
        int color=next==1?a.blue:next==2||next==4?a.green:next==3?a.red:a.secondary;
        int base=next==0?a.surface:next==1?a.pale:MotionKit.blend(a.bg,color,a.dark?.055f:.085f);
        int ink=next==0?(judged?a.secondary:a.ink):color;
        int old=fill,prior=edge,oldInk=label.getCurrentTextColor();
        float start=mode==next||next==0?amount:0;
        if(next!=0||!animate)mode=next;
        label.setSelected(chosen);
        String status=next==3?"，错选":next==4?"，漏选":next==2?"，正确":next==1?"，已选":"";
        label.setContentDescription(words+status);
        if(!animate||!MotionKit.enabled()){
            fill=base;edge=color;amount=next==0?0:1;label.setTextColor(ink);invalidateSelf();return;
        }
        anim=MotionKit.run(a,MotionKit.SELECT,f->{
            fill=MotionKit.blend(old,base,f);edge=MotionKit.blend(prior,color,f);
            label.setTextColor(MotionKit.blend(oldInk,ink,f));
            amount=start+((next==0?0:1)-start)*f;
            if(f>=1)mode=next;
            invalidateSelf();
        });
    }
    @Override public void draw(Canvas c){
        float w=getBounds().width(),h=getBounds().height(),r=a.dp(15);
        paint.setStyle(Paint.Style.FILL);paint.setColor(fill);c.drawRoundRect(1,1,w-1,h-1,r,r,paint);
        paint.setColor(edge);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(a.dp(1));
        paint.setAlpha((int)(amount*110));c.drawRoundRect(2,2,w-2,h-2,r,r,paint);
        float x=a.dp(24),y=h*.5f,s=a.dp(10),corner=multi?a.dp(6):s;
        box.set(x-s,y-s,x+s,y+s);paint.setAlpha((int)(115+140*amount));
        paint.setStrokeWidth(a.dp(1.35f));c.drawRoundRect(box,corner,corner,paint);
        if(amount<=0)return;
        paint.setStyle(Paint.Style.FILL);paint.setAlpha((int)(amount*255));
        if(mode!=4)c.drawRoundRect(box,corner,corner,paint);
        if(mode!=4)paint.setColor(a.dark?a.bg:Color.WHITE);
        paint.setAlpha((int)(amount*255));
        if(mode==1&&!multi){c.drawCircle(x,y,s*.41f*amount,paint);return;}
        paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(a.dp(2));
        if(mode==3){
            float d=s*.4f*amount;c.drawLine(x-d,y-d,x+d,y+d,paint);c.drawLine(x-d,y+d,x+d,y-d,paint);
        }else{
            float first=Math.min(1,amount*3),last=Math.max(0,(amount-.333f)*1.5f);
            mark.reset();mark.moveTo(x-s*.53f,y);
            mark.lineTo(x+s*(-.53f+.37f*first),y+s*.36f*first);
            if(last>0)mark.lineTo(x+s*(-.16f+.72f*last),y+s*(.36f-.78f*last));
            c.drawPath(mark,paint);
        }
    }
    @Override public void setAlpha(int alpha){}
    @Override public void setColorFilter(ColorFilter f){}
    @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
}
