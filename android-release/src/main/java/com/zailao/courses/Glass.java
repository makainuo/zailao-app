package com.zailao.courses;

import android.graphics.*;
import android.view.*;
import android.widget.*;

/** Sample only the strip beneath each floating control. Reuse a downsampled buffer. */
class Glass extends FrameLayout {
    final MainActivity a;
    final View under;
    final boolean floating;
    final Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG|Paint.ANTI_ALIAS_FLAG);
    final RectF rect=new RectF();
    final Path clip=new Path();
    Bitmap buffer;
    int[] px,tmp;
    float[] verts;
    float level;
    int[] loc=new int[2],base=new int[2];
    float radius=30;
    // The backdrop always stays in screen coordinates. Only the aperture moves.
    final RectF aperture=new RectF();
    final int[] anchorXY=new int[2];
    View anchor;
    float reveal=1,corner;
    boolean captured,fromSelection;
    float selectionCenter=.5f,lightX=.5f,lightY=.5f,energy;
    android.animation.ValueAnimator fadeLight;
    @Override public boolean dispatchTouchEvent(MotionEvent event){
        if(floating&&MotionKit.enabled()){
            int action=event.getActionMasked();
            if(action==MotionEvent.ACTION_DOWN||action==MotionEvent.ACTION_MOVE){
                if(fadeLight!=null)fadeLight.cancel();
                lightX=event.getX()/Math.max(1,getWidth());lightY=event.getY()/Math.max(1,getHeight());
                energy=1;invalidate();
            }else if(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL){
                float start=energy;
                fadeLight=MotionKit.run(a,MotionKit.GLASS,f->{energy=start*(1-f);invalidate();});
            }
        }
        return super.dispatchTouchEvent(event);
    }
    int captureX,captureY;
    void revealFrom(View button,float value){
        anchor=button;reveal=value;
        // Move the opening to the actual control, including a search icon in a tablet sidebar.
        if(button!=null&&getWidth()>0&&getHeight()>0){
            button.getLocationInWindow(anchorXY);getLocationInWindow(loc);
            float x=anchorXY[0]-loc[0]+getTranslationX()+button.getWidth()*.5f;
            float y=anchorXY[1]-loc[1]+getTranslationY()+button.getHeight()*.5f;
            float r=Math.min(a.dp(22),Math.min(getHeight(),getWidth())*.5f-1);
            float k=(1-value)*(1-value);
            setTranslationX((x-Math.max(r+1,Math.min(getWidth()-r-1,x)))*k);
            setTranslationY((y-Math.max(r+1,Math.min(getHeight()-r-1,y)))*k);
        }
        invalidateOutline();invalidate();
    }
    void bounds(){
        int w=getWidth(),h=getHeight();
        corner=floating?a.dp(radius):0;
        aperture.set(1,1,w-1,h-1);
        if(fromSelection){
            float radius=(h-2)*.5f;
            float x=Math.max(radius+1,Math.min(w-radius-1,w*selectionCenter));
            float half=radius+(w*.5f-1-radius)*reveal;
            float mid=x+(w*.5f-x)*reveal;
            aperture.set(mid-half,1,mid+half,h-1);corner=radius;return;
        }
        if(anchor==null||w==0||h==0)return;
        anchor.getLocationInWindow(anchorXY);getLocationInWindow(loc);
        float x=anchorXY[0]-loc[0]+anchor.getWidth()/2f;
        float y=anchorXY[1]-loc[1]+anchor.getHeight()/2f;
        float r=a.dp(22);
        float f=Math.min(1,Math.max(0,reveal));
        float left=Math.max(1,Math.min(w-2*r-1,x-r));
        float top=Math.max(1,Math.min(h-2*r-1,y-r));
        aperture.set(left+(1-left)*f,top+(1-top)*f,
                     left+2*r+(w-1-left-2*r)*f,top+2*r+(h-1-top-2*r)*f);
        corner=r+(corner-r)*f;
    }
    Glass(MainActivity a,View under,boolean floating){
        super(a);this.a=a;this.under=under;this.floating=floating;level=floating?1:0;
        setWillNotDraw(false);
        if(floating){setElevation(a.dp(7));setOutlineProvider(new ViewOutlineProvider(){
            public void getOutline(View v,Outline o){bounds();o.setRoundRect((int)aperture.left,(int)aperture.top,(int)aperture.right,(int)aperture.bottom,corner);o.setAlpha(.22f);}
        });}
    }
    void setAlphaLevel(float f){level=MotionKit.clamp(f);invalidate();}
    int mix(int i,int j,int k){
        return Color.rgb((Color.red(i)+2*Color.red(j)+Color.red(k))/4,(Color.green(i)+2*Color.green(j)+Color.green(k))/4,(Color.blue(i)+2*Color.blue(j)+Color.blue(k))/4);
    }
    void sample(Canvas c,int w,int h){
        int x=Math.max(5,w/a.dp(4)),y=Math.max(5,h/a.dp(4));
        if(buffer==null||buffer.getWidth()!=x||buffer.getHeight()!=y){
            captured=false;buffer=Bitmap.createBitmap(x,y,Bitmap.Config.ARGB_8888);px=new int[x*y];tmp=new int[x*y];
            verts=new float[2*17*13];
        }
        getLocationInWindow(loc);under.getLocationInWindow(base);
        if(anchor!=null&&captured&&captureX==loc[0]-base[0]&&captureY==loc[1]-base[1]){
            drawSample(c,w,h);return;
        }
        buffer.eraseColor(a.bg);
        captureX=loc[0]-base[0];captureY=loc[1]-base[1];captured=true;
        Canvas capture=new Canvas(buffer);capture.scale(x/(float)w,y/(float)h);
        capture.translate(base[0]-loc[0],base[1]-loc[1]);under.draw(capture);
        buffer.getPixels(px,0,x,0,0,x,y);
        for(int pass=0;pass<3;pass++){
            for(int k=0;k<px.length;k++)tmp[k]=mix(k%x==0?px[k]:px[k-1],px[k],k%x==x-1?px[k]:px[k+1]);
            for(int k=0;k<px.length;k++)px[k]=mix(tmp[Math.max(k-x,k%x)],tmp[k],tmp[k+x<tmp.length?k+x:k]);
        }
        buffer.setPixels(px,0,x,0,0,x,y);
        drawSample(c,w,h);
    }
    void drawSample(Canvas c,int w,int h){
        paint.setStyle(Paint.Style.FILL);paint.setAlpha((int)(255*level));
        if(!floating||a.paper){
            c.drawBitmap(buffer,null,new Rect(0,0,w,h),paint);return;
        }
        // Only bend the perimeter. Interior samples stay registered to the underlying text.
        float band=Math.min(a.dp(18),Math.min(rect.width(),rect.height())*.35f);
        float power=.17f+.06f*energy+.08f*(1-reveal);
        int p=0;
        for(int j=0;j<=12;j++)for(int i=0;i<=16;i++){
            float x=i*w/16f,y=j*h/12f;
            float dx=x-rect.centerX(),dy=y-rect.centerY();
            float edgeX=MotionKit.clamp(1-Math.abs(Math.abs(dx)-rect.width()*.5f)/Math.max(1,band));
            float edgeY=MotionKit.clamp(1-Math.abs(Math.abs(dy)-rect.height()*.5f)/Math.max(1,band));
            verts[p++]=x+Math.signum(dx)*edgeX*edgeX*band*power;
            verts[p++]=y+Math.signum(dy)*edgeY*edgeY*band*power;
        }
        c.drawBitmapMesh(buffer,16,12,verts,0,null,0,paint);
    }
    @Override protected void dispatchDraw(Canvas c){
        if(anchor==null&&!fromSelection){super.dispatchDraw(c);return;}
        c.save();c.clipPath(clip);
        // Fit only the foreground into the opening. The sampled image never scales.
        if(!fromSelection&&reveal<1f&&getWidth()>0&&getHeight()>0){
            float s=Math.min(aperture.width()/(getWidth()-2f),aperture.height()/(getHeight()-2f));
            c.translate(aperture.centerX(),aperture.centerY());
            c.scale(s,s);c.translate(-getWidth()/2f,-getHeight()/2f);
        }
        super.dispatchDraw(c);c.restore();
    }
    @Override protected void onDraw(Canvas c){
        int w=getWidth(),h=getHeight();if(w<1||h<1||level==0)return;
        bounds();float r=corner;
        rect.set(aperture);clip.reset();clip.addRoundRect(rect,r,r,Path.Direction.CW);
        c.save();c.clipPath(clip);
        sample(c,w,h);
        paint.setColor(a.bg);paint.setAlpha((int)((floating?185:210)*level));c.drawRect(rect,paint);
        if(floating){
            paint.setShader(new LinearGradient(0,0,w*.13f,h,new int[]{a.dark?0x43ffffff:0xdfffffff,0x00ffffff,0x127498ff},null,Shader.TileMode.CLAMP));
            paint.setAlpha(255);c.drawRect(rect,paint);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(a.dp(1.4f));paint.setShader(null);
            paint.setColor(a.dark?0x40ffffff:0xf8ffffff);c.drawRoundRect(rect,r,r,paint);
            float sweep=(float)Math.sin(Math.PI*reveal);
            float strength=Math.max(sweep,energy);
            if(strength>.01f&&!a.paper){
                float x=sweep>energy?rect.left+reveal*rect.width():lightX*w;
                float y=sweep>energy?rect.top:lightY*h;
                paint.setShader(new RadialGradient(x,y,a.dp(84),0xffffffff,0x00ffffff,Shader.TileMode.CLAMP));
                paint.setAlpha((int)(strength*230));paint.setStrokeWidth(a.dp(3));
                c.drawRoundRect(rect,r,r,paint);paint.setShader(null);paint.setAlpha(255);
            }
        }
        c.restore();
    }
}
