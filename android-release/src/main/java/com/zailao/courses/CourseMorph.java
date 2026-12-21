package com.zailao.courses;

import android.animation.*;
import android.graphics.*;
import android.view.*;
import android.widget.*;

/** A live destination with a rounded aperture. The old page is never stretched into a card. */
final class CourseMorph extends View {
    static final class Header {
        final View host,icon;
        final TextView title;
        Header(View host,View icon,TextView title){this.host=host;this.icon=icon;this.title=title;}
        void show(boolean show){icon.setAlpha(show?1:0);title.setAlpha(show?1:0);}
    }
    static final class Pose {
        final RectF frame;
        final float iconX,iconY,size,x,y,font;
        Pose(MainActivity a,Header h){
            int[] base=new int[2],p=new int[2];a.root.getLocationInWindow(base);
            h.host.getLocationInWindow(p);
            frame=new RectF(p[0]-base[0],p[1]-base[1],p[0]-base[0]+h.host.getWidth(),p[1]-base[1]+h.host.getHeight());
            h.icon.getLocationInWindow(p);size=h.icon.getWidth();
            iconX=p[0]-base[0];iconY=p[1]-base[1];
            h.title.getLocationInWindow(p);x=p[0]-base[0];y=p[1]-base[1];font=h.title.getTextSize();
        }
    }
    final MainActivity a;
    final boolean returning;
    final String key;
    final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    final Path path=new Path();
    final RectF box=new RectF(),full=new RectF();
    final Pose start;
    Bitmap old;
    Header target;
    Pose card,head;
    ValueAnimator motion;
    float f;
    CourseMorph(MainActivity a,Header source,String key,boolean returning){
        super(a);this.a=a;this.key=key;this.returning=returning;
        source.host.animate().cancel();source.host.setScaleX(1);source.host.setScaleY(1);source.host.setAlpha(1);
        start=new Pose(a,source);
        if(returning)source.show(false);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
    }
    void play(Bitmap bitmap){
        old=bitmap;
        target=returning?a.cards.get(key):a.courseHead;
        if(target==null){finish();return;}
        a.root.addView(this,-1,-1);
        getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener(){
            @Override public boolean onPreDraw(){
                getViewTreeObserver().removeOnPreDrawListener(this);
                if(getParent()==null)return true;
                a.scroll.scrollTo(0,a.cur.offset);
                Pose end=new Pose(a,target);
                head=returning?start:end;card=returning?end:start;
                full.set(0,0,getWidth(),getHeight());
                if(old==null||end.size<1||!full.intersects(card.frame.left,card.frame.top,card.frame.right,card.frame.bottom)){
                    finish();return true;
                }
                if(!returning)target.show(false);
                f=returning?1:0;
                motion=ValueAnimator.ofFloat(f,1-f);
                motion.setDuration(MotionKit.time(a,returning?MotionKit.GLASS:MotionKit.PAGE));
                motion.setInterpolator(new android.view.animation.PathInterpolator(.25f,.72f,.21f,1));
                motion.addUpdateListener(t->{f=(float)t.getAnimatedValue();invalidate();});
                motion.addListener(new AnimatorListenerAdapter(){
                    @Override public void onAnimationEnd(Animator t){finish();}
                });motion.start();return true;
            }
        });
    }
    void finish(){
        if(target!=null)target.show(true);
        if(a.morph==this)a.morph=null;
        a.root.removeView(this);old=null;
    }
    void stop(){if(motion!=null)motion.end();else finish();}
    float mix(float x,float y){return x+(y-x)*f;}
    @Override protected void onDraw(Canvas c){
        if(old==null||card==null)return;
        RectF r=card.frame;
        box.set(mix(r.left,0),mix(r.top,0),mix(r.right,getWidth()),mix(r.bottom,getHeight()));
        float radius=a.dp(24)*(1-f*f);
        path.reset();path.addRoundRect(box,radius,radius,Path.Direction.CW);
        paint.setColor(Color.WHITE);
        c.save();
        if(returning)c.clipPath(path);else c.clipOutPath(path);
        c.drawBitmap(old,null,full,paint);c.restore();
        c.save();c.clipPath(path);
        // Reveal detail from below the traveling title. Keep glyphs clear of the list.
        float bottom=mix(card.iconY,head.iconY)+mix(card.size,head.size);
        float reveal=MotionKit.clamp((f-.28f)*1.65f);
        int veil=(a.bg&0x00ffffff)|((int)(255*(1-reveal))<<24);
        int solid=(a.bg&0x00ffffff)|((int)(255*MotionKit.clamp((1-f)*10))<<24);
        paint.setColor(Color.WHITE);
        paint.setShader(new LinearGradient(0,bottom,0,bottom+a.dp(70),solid,veil,Shader.TileMode.CLAMP));
        c.drawRoundRect(box,radius,radius,paint);
        paint.setShader(null);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(a.dp(1));
        paint.setColor(a.rule);paint.setAlpha((int)(160*(1-f)));c.drawRoundRect(box,radius,radius,paint);
        paint.setStyle(Paint.Style.FILL);
        float scale=mix(card.size,head.size)/target.icon.getWidth();
        c.save();c.translate(mix(card.iconX,head.iconX),mix(card.iconY,head.iconY));c.scale(scale,scale);target.icon.draw(c);c.restore();
        scale=mix(card.font,head.font)/target.title.getTextSize();
        c.translate(mix(card.x,head.x),mix(card.y,head.y));c.scale(scale,scale);target.title.draw(c);
        c.restore();
    }
}
