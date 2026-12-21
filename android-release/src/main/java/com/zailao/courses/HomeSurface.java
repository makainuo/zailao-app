package com.zailao.courses;

import android.animation.ValueAnimator;
import android.view.*;
import android.view.animation.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.Drawable;
import android.widget.*;
import android.text.TextUtils;

/** Paper and tablet home screens share the quiet background, even in split screen. */
final class HomeSurface extends View {
    final MainActivity a;
    final Paint fade=new Paint(Paint.ANTI_ALIAS_FLAG);
    Drawable wave;
    int waveHeight;
    HomeSurface(MainActivity a){
        super(a);this.a=a;
        refreshDisplay();
    }
    private boolean phoneDisplay(){
        int shortest;
        if(android.os.Build.VERSION.SDK_INT>=30){
            Rect bounds=a.getWindowManager().getMaximumWindowMetrics().getBounds();
            shortest=Math.min(bounds.width(),bounds.height());
        }else{
            Point size=new Point();
            a.getWindowManager().getDefaultDisplay().getRealSize(size);
            shortest=Math.min(size.x,size.y);
        }
        return shortest<a.dp(600);
    }
    void refreshDisplay(){
        if(a.home&&!a.paper&&!a.services.bridge()&&phoneDisplay()){
            if(wave==null){
                wave=a.getDrawable(a.dark?R.drawable.wave_dark:R.drawable.wave_light).mutate();
            }
            setBackgroundColor(a.bg);
        }else{
            wave=null;
            setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,a.paper?
                 new int[]{0xfff3eee2,0xfff8f4e9,0xfff3ecde}:a.dark?
                 new int[]{0xff1c212b,0xff13161c,0xff181a20}:new int[]{0xffe5edfa,0xfff5f7fb,0xffedf1f8}));
        }
        invalidate();
    }
    @Override protected void onConfigurationChanged(android.content.res.Configuration c){
        super.onConfigurationChanged(c);refreshDisplay();
    }
    @Override protected void onDraw(Canvas canvas){
        if(wave==null)return;
        int y=a.scroll==null?0:a.scroll.getScrollY();
        int h=a.upper+a.dp(292);
        if(y>=h)return;
        int w=getWidth(),start=Math.max(0,w-a.dp(465));
        canvas.save();canvas.translate(0,-y);
        wave.setBounds(start,0,w,h);wave.draw(canvas);
        if(start>0){
            fade.setShader(new LinearGradient(start,0,start+a.dp(140),0,a.bg,a.bg&0xffffff,Shader.TileMode.CLAMP));
            canvas.drawRect(start,0,start+a.dp(140),h,fade);
        }
        if(h!=waveHeight){
            waveHeight=h;
            bottom=new LinearGradient(0,h-a.dp(30),0,h,a.bg&0xffffff,a.bg,Shader.TileMode.CLAMP);
        }
        fade.setShader(bottom);canvas.drawRect(0,h-a.dp(30),w,h,fade);canvas.restore();
    }
    Shader bottom;
    static final class Resume extends Glass {
        final Paint light=new Paint(Paint.ANTI_ALIAS_FLAG);
        float tx,ty,force;
        ValueAnimator pulse;
        Resume(MainActivity a,View under,boolean wide){
            super(a,under,true);radius=wide?24:22;
            setElevation(a.dp(4));
            if(android.os.Build.VERSION.SDK_INT>=28){
                setOutlineSpotShadowColor(0xff577399);setOutlineAmbientShadowColor(0xff8191ac);
            }
            String last=a.last();boolean known=a.blocks.has(last),empty=a.courses.length()==0;
            LinearLayout row=a.layout(true);a.pad(row,wide?21:16,wide?17:14);addView(row,-1,-2);
            ImageView mark=a.glyph(known?R.drawable.ic_book:empty?R.drawable.ic_plus:R.drawable.ic_search,a.blue,wide?28:23);
            row.addView(mark);a.gap(row,wide?17:13);
            LinearLayout words=a.layout(false);
            String caption="快速开始";
            if(known){
                org.json.JSONObject block=a.blocks.optJSONObject(last);
                String course=a.courseName(block.optString("course"));
                caption=wide?course+"  ·  "+a.groupName(block.optString("group")):"继续阅读  ·  "+course;
            }
            TextView sub=a.line(words,caption,wide?14:13,a.blue,true,0);
            TextView title=a.line(words,known?a.title(last):empty?"导入第一门课程":"查找课程或考点",wide?19:16,a.ink,true,5);
            for(TextView text:new TextView[]{sub,title}){text.setSingleLine();text.setEllipsize(TextUtils.TruncateAt.END);}
            row.addView(words,a.flex());a.gap(row,10);
            if(wide&&known){row.addView(a.label("继续阅读",15,a.blue,true));a.gap(row,6);}
            row.addView(a.glyph(R.drawable.ic_next,a.blue,18));
            setOnClickListener(v->{
                if(known)a.go(a.learning.continueReading(last));else if(empty)a.pick();else a.search();
            });
        }
        void pulse(boolean down){
            if(!MotionKit.enabled())return;
            if(pulse!=null)pulse.cancel();
            pulse=ValueAnimator.ofFloat(force,down?1:0);pulse.setDuration(MotionKit.time(a,down?MotionKit.PRESS:MotionKit.GLASS));
            pulse.setInterpolator(new DecelerateInterpolator());
            pulse.addUpdateListener(v->{force=(float)v.getAnimatedValue();invalidate();});pulse.start();
            animate().scaleX(down?.986f:1).scaleY(down?.966f:1)
                .translationX(down?(tx-getWidth()/2f)*.008f:0).translationY(down?(ty-getHeight()/2f)*.046f:0)
                .setDuration(MotionKit.time(a,down?MotionKit.PRESS:MotionKit.GLASS)).setInterpolator(down?new DecelerateInterpolator():new OvershootInterpolator(1.7f)).start();
        }
        @Override public boolean onTouchEvent(MotionEvent e){
            int event=e.getActionMasked();
            if(event==0||event==2){tx=e.getX();ty=e.getY();invalidate();}
            if(event==0)pulse(true);else if(event==1||event==3)pulse(false);
            return super.onTouchEvent(e);
        }
        @Override protected void onDraw(Canvas c){
            super.onDraw(c);
            if(rect.isEmpty())return;
            int color=(a.blue&0xffffff)|(a.dark?0x20000000:0x10000000);
            light.setShader(new LinearGradient(0,0,getWidth(),getHeight(),color,0,Shader.TileMode.CLAMP));
            light.setStyle(Paint.Style.FILL);light.setAlpha(255);c.drawRoundRect(rect,corner,corner,light);
            if(force<.01f||a.paper)return;
            light.setShader(new RadialGradient(tx,ty,a.dp(132),a.dark?0x599bbcff:0x4f99c6ff,0,Shader.TileMode.CLAMP));
            light.setAlpha((int)(255*force));c.drawRoundRect(rect,corner,corner,light);
            light.setStyle(Paint.Style.STROKE);light.setStrokeWidth(a.dp(2));
            light.setShader(new LinearGradient(tx-a.dp(95),0,tx+a.dp(95),0,new int[]{0,Color.WHITE,0},null,Shader.TileMode.CLAMP));
            c.drawRoundRect(rect,corner,corner,light);
        }
    }
}
