package com.zailao.courses;
import android.content.*;
import android.graphics.*;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.util.function.IntConsumer;
import java.util.function.IntSupplier;

/** Keep native selection handles and follow their range without taking focus from the text. */
final class SelectionBar implements ViewTreeObserver.OnPreDrawListener {
    final MainActivity a;
    final TextView source;
    final ActionMode mode;
    final Glass panel;
    final int[] base=new int[2],pos=new int[2];
    final Rect visible=new Rect();
    static final int HIGHLIGHTED=1, HAS_NOTE=2;
    final TextView[] actions=new TextView[4];
    final IntSupplier state;
    int lastStart=-1,lastEnd=-1;
    SelectionBar(MainActivity a,TextView source,ActionMode mode,IntSupplier state,IntConsumer apply){
        this.state=state;
        if(a.selection!=null)a.selection.remove();
        a.selection=this;this.a=a;this.source=source;this.mode=mode;
        panel=new Glass(a,a.stage,true);panel.radius=25;panel.setElevation(a.dp(14));panel.setAlpha(0);
        LinearLayout row=a.layout(true);a.pad(row,5,4);
        String[] labels={"复制","高亮","批注","全选"};
        for(int i=0;i<4;i++){
            int key=i;
            TextView t=actions[i]=a.label(labels[i],14,a.ink,true);
            t.setGravity(Gravity.CENTER);t.setSingleLine();t.setMinHeight(a.dp(42));
            if(i==1||i==2)t.setAutoSizeTextTypeUniformWithConfiguration(11,14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            if(i>0)a.gap(row,3);
            a.press(t,()->{
                int x=source.getSelectionStart(),y=source.getSelectionEnd();
                if(x<0||y<0||a.selection!=this)return;
                if(key==3){Selection.selectAll((Spannable)source.getText());source.invalidate();return;}
                if(key==0){
                    android.content.ClipboardManager cb=(android.content.ClipboardManager)a.getSystemService(Context.CLIPBOARD_SERVICE);
                    cb.setPrimaryClip(ClipData.newPlainText("正文",source.getText().subSequence(Math.min(x,y),Math.max(x,y)).toString()));
                    mode.finish();if(android.os.Build.VERSION.SDK_INT<33)a.notice("已复制");return;
                }
                apply.accept(key==1?3101:3102);
            });
            LinearLayout.LayoutParams size=a.flex();
            if(i==1||i==2)size.weight=1.5f;
            row.addView(t,size);
        }
        panel.addView(row,-1,-2);a.root.addView(panel,Math.min(a.dp(284),a.root.getWidth()-a.left-a.right-a.dp(20)),-2);
        a.root.getViewTreeObserver().addOnPreDrawListener(this);
        panel.fromSelection=true;
        panel.reveal=MotionKit.enabled()?0:1;
        if(MotionKit.enabled())MotionKit.run(a,MotionKit.GLASS,f->{
            panel.reveal=f;panel.setAlpha(Math.min(1,f*4));
            row.setAlpha(MotionKit.clamp((f-.3f)/.7f));panel.invalidateOutline();panel.invalidate();
        });
        else panel.setAlpha(1);
    }
    public boolean onPreDraw(){
        if(!source.isAttachedToWindow()){remove();return true;}
        Layout layout=source.getLayout();int s=source.getSelectionStart(),e=source.getSelectionEnd();
        if(layout==null||s<0||e<0||panel.getWidth()==0)return true;
        int lo=Math.min(s,e),hi=Math.max(s,e);
        if(lo!=lastStart||hi!=lastEnd){
            lastStart=lo;lastEnd=hi;
            int flags=state.getAsInt();
            actions[1].setText((flags&HIGHLIGHTED)!=0?"取消高亮":"高亮");
            actions[2].setText((flags&HAS_NOTE)!=0?"编辑批注":"批注");
        }
        source.getLocationInWindow(pos);a.root.getLocationInWindow(base);
        int top=pos[1]-base[1]+source.getTotalPaddingTop()-source.getScrollY();
        int x=pos[0]-base[0]+source.getTotalPaddingLeft()-source.getScrollX();
        int start=top+layout.getLineTop(layout.getLineForOffset(lo));
        int end=top+layout.getLineBottom(layout.getLineForOffset(hi));
        int min=a.upper+a.dp(57),max=a.root.getHeight()-a.lower-a.dp(a.nav!=null?88:16);
        boolean onScreen=end>min&&start<max&&source.getGlobalVisibleRect(visible);
        panel.setVisibility(onScreen?View.VISIBLE:View.INVISIBLE);
        if(!onScreen)return true;
        int cx=x+Math.round((layout.getPrimaryHorizontal(lo)+layout.getPrimaryHorizontal(hi))*.5f);
        int py=start-panel.getHeight()-a.dp(9);
        if(py<min)py=end+a.dp(33);
        float px=Math.max(a.left+a.dp(8),Math.min(cx-panel.getWidth()/2,a.root.getWidth()-a.right-panel.getWidth()-a.dp(8)));
        py=Math.max(min,Math.min(max-panel.getHeight(),py));
        panel.selectionCenter=MotionKit.clamp((cx-px)/panel.getWidth());
        if(px!=panel.getX()||py!=panel.getY()){panel.setX(px);panel.setY(py);panel.invalidate();}
        return true;
    }
    void remove(){
        if(a.selection==this)a.selection=null;
        if(a.root.getViewTreeObserver().isAlive())a.root.getViewTreeObserver().removeOnPreDrawListener(this);
        panel.animate().cancel();a.root.removeView(panel);
    }
}
