package com.zailao.courses;

import android.graphics.*;
import android.text.*;
import android.text.style.ReplacementSpan;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.*;

/** Inline review questions in structured archives. Fall back to ordinary reading for other formats. */
final class SelfTest {
    final MainActivity a;
    final MainActivity.Page page;
    final List<QuizChoice> choices=new ArrayList<>();
    final Set<Integer> answers;
    final MotionKit.Panel explanation;
    final TextView summary,action;
    final String key;
    final JSONArray details;

    static boolean render(MainActivity a,LinearLayout body,JSONArray nodes){
        if(nodes==null||nodes.length()<3||nodes.length()>27)return false;
        int count=nodes.length()-1;
        JSONObject fold=nodes.optJSONObject(count);
        if(fold==null||!"fold".equals(fold.optString("k"))||!"核对答案与解析".equals(fold.optString("t")))return false;
        JSONArray details=fold.optJSONArray("c");
        JSONObject first=details==null?null:details.optJSONObject(0);
        JSONArray runs=first==null?null:first.optJSONArray("runs");
        if(runs==null||runs.optJSONArray(0)==null)return false;
        String answer=runs.optJSONArray(0).optString(0);
        if(!answer.matches("正确答案[：:][A-Z](、[A-Z])+"))return false;
        Set<Integer> correct=new HashSet<>();
        for(String entry:answer.substring("正确答案：".length()).split("、")){
            int index=entry.charAt(0)-'A';
            if(index>=count||!correct.add(index))return false;
        }
        for(int i=0;i<count;i++){
            JSONObject node=nodes.optJSONObject(i);
            if(node==null||!"item".equals(node.optString("k"))||!node.optString("prefix").matches("[•·]? *"))return false;
            JSONArray parts=node.optJSONArray("runs");
            if(parts==null||parts.length()!=2)return false;
            JSONArray letter=parts.optJSONArray(0),text=parts.optJSONArray(1);
            if(letter==null||text==null||!Character.toString((char)('A'+i)).equals(letter.optString(0))
                ||!letter.optString(2).isEmpty()||!text.optString(2).isEmpty()
                ||text.optBoolean(1)||text.optString(0).trim().isEmpty())return false;
        }
        new SelfTest(a,body,nodes,fold,correct);
        return true;
    }
    // Hide the original bullet and letter visually, preserving every selection and note offset.
    static final class Prefix extends ReplacementSpan {
        public int getSize(Paint p,CharSequence s,int start,int end,Paint.FontMetricsInt fm){return 0;}
        public void draw(Canvas c,CharSequence s,int start,int end,float x,int top,int y,int bottom,Paint p){}
    }
    SelfTest(MainActivity a,LinearLayout body,JSONArray nodes,JSONObject fold,Set<Integer> correct){
        this.a=a;page=a.cur;answers=correct;details=fold.optJSONArray("c");
        key=fold.optString("id").isEmpty()?fold.optString("t"):fold.optString("id");
        for(int i=0;i<nodes.length()-1;i++){
            int at=i;
            JSONObject node=nodes.optJSONObject(i);
            String text=node.optJSONArray("runs").optJSONArray(1).optString(0);
            QuizChoice choice=new QuizChoice(a,i,text,true);
            choices.add(choice);
            TextView label=choice.label;
            SpannableStringBuilder raw=new SpannableStringBuilder(a.learning.text(node));
            raw.setSpan(new Prefix(),0,raw.length()-text.length(),Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            label.setTextIsSelectable(true);
            a.learning.attach(label,raw,node,-1);
            label.setOnClickListener(v->{
                if(page!=a.cur||page.opened.contains(key)||a.selection!=null||label.hasSelection())return;
                if(!page.choices.remove(at))page.choices.add(at);
                choice.update(page.choices.contains(at),false,false,true);
                caption();
            });
            // Selectable TextView consumes the first tap for focus. Route only a short,
            // stationary tap to performClick, leaving drags and long presses to Android.
            label.setOnTouchListener(new View.OnTouchListener(){
                final int slop=ViewConfiguration.get(a).getScaledTouchSlop();
                float x,y;boolean tap;
                public boolean onTouch(View view,MotionEvent e){
                    int event=e.getActionMasked();
                    if(event==MotionEvent.ACTION_DOWN){
                        x=e.getX();y=e.getY();
                        tap=a.selection==null&&!page.opened.contains(key);
                    }
                    if(event==MotionEvent.ACTION_CANCEL||e.getPointerCount()!=1||
                        Math.abs(e.getX()-x)>slop||Math.abs(e.getY()-y)>slop)tap=false;
                    if(event!=MotionEvent.ACTION_UP||!tap||a.selection!=null||
                        e.getEventTime()-e.getDownTime()>=ViewConfiguration.getLongPressTimeout())return false;
                    MotionEvent cancel=MotionEvent.obtain(e);
                    cancel.setAction(MotionEvent.ACTION_CANCEL);view.onTouchEvent(cancel);cancel.recycle();
                    view.performClick();
                    return true;
                }
            });
            a.place(body,label,10);
        }
        LinearLayout controls=a.layout(true);
        summary=a.label("",15,a.secondary,true);controls.addView(summary,a.flex());
        action=a.button("",true,this::toggle);controls.addView(action,a.flex());
        a.place(body,controls,17);
        explanation=new MotionKit.Panel(a);a.place(body,explanation,0);
        sync(false);
    }
    void toggle(){
        if(page!=a.cur)return;
        if(page.opened.remove(key))page.choices.clear();
        else page.opened.add(key);
        sync(true);
    }
    void sync(boolean animate){
        boolean open=page.opened.contains(key);
        for(int i=0;i<choices.size();i++){
            boolean correct=answers.contains(i);
            choices.get(i).update(page.choices.contains(i),open,correct,animate,open&&page.choices.isEmpty());
        }
        caption();
        Runnable fill=()->{
            if(open&&explanation.getChildCount()==0)a.render(explanation,details);
        };
        if(animate)explanation.change(open,fill);
        else{fill.run();explanation.setVisibility(open?View.VISIBLE:View.GONE);}
    }
    void caption(){
        boolean open=page.opened.contains(key),empty=page.choices.isEmpty();
        boolean right=page.choices.equals(answers);
        summary.setText(open?(empty?"答案与解析":right?"全部选对":"对照解析"):"多选  ·  已选 "+page.choices.size()+" 项");
        summary.setTextColor(open&&right?a.green:a.secondary);
        action.setText(open?"再试一次":empty?"查看解析":"核对答案");
    }
}
