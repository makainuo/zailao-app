package com.zailao.courses;
import android.widget.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.text.*;
import android.text.style.*;
import android.text.method.LinkMovementMethod;
import org.json.*;

/** Color, symbol and section title convey the same role in all three palettes. */
final class ReadingStyle {
    static int examColor(MainActivity a){
        return a.dark?0xffc6b2ff:a.paper?0xff754728:0xff6941bd;
    }
    static GradientDrawable answerCard(MainActivity a,boolean memorizing){
        if(!memorizing)return a.round(a.surface,17);
        GradientDrawable card=a.round(a.dark?0xff262331:a.paper?0xfffff8eb:0xfff8f6ff,17);
        card.setStroke(1,(examColor(a)&0xffffff)|0x36000000);
        return card;
    }
    static void heading(MainActivity a,LinearLayout parent,String title,int icon,int color,int margin){
        LinearLayout row=a.layout(true);row.addView(a.glyph(icon,color,18));a.gap(row,7);
        row.addView(a.label(title,15,color,true),a.flex());a.place(parent,row,margin);
    }
    static void paragraph(MainActivity a,LinearLayout box,JSONObject node,String kind,TextView t,
                          SpannableStringBuilder text,boolean tint,boolean links){
        int gap=kind.equals("cell")||kind.equals("dd")?6:13;
        boolean key=kind.equals("key"),hint=kind.equals("clue-box"),warn=kind.equals("trap-box"),exam=kind.equals("exam-banner");
        if(key||hint||warn||exam){
            int accent=key?a.blue:warn?(a.dark?0xffffb783:a.paper?0xff954521:0xffa74b14):hint?a.green:examColor(a);
            int fill=key?a.pale:warn?(a.dark?0xff38271e:a.paper?0xfff3dfc8:0xfffff1e5):
                     hint?(a.dark?0xff163730:a.paper?0xffe4e9d4:0xffe6f7ef):(a.dark?0xff2d2644:a.paper?0xfff0dfc8:0xffefe9ff);
            int icon=key?R.drawable.ic_check:hint?R.drawable.ic_bolt:warn?R.drawable.ic_warning:R.drawable.ic_pen;
            int br=text.toString().indexOf('\n');
            String name=key?"核心答案":hint?"考场秒杀":warn?"容易掉坑":"考场标准作答";
            if(br>0&&br<=26){name=text.subSequence(0,br).toString();text.delete(0,br+1);}
            LinearLayout panel=a.layout(false);a.pad(panel,15,14);
            GradientDrawable shell=a.round(fill,18);shell.setStroke(1,(accent&0xffffff)|0x32000000);panel.setBackground(shell);
            a.place(box,panel,key?15:20);
            LinearLayout header=a.layout(true);
            ImageView sign=a.glyph(icon,Color.WHITE,23);sign.setBackground(a.round(a.dark?(warn?0xff97491d:hint?0xff16604a:0xff374e85):accent,8));
            a.pad(sign,4,4);header.addView(sign);a.gap(header,8);
            header.addView(a.label(name,15,accent,true),a.flex());a.place(panel,header,0);
            gap=9;box=panel;
            if(exam){t.setTextSize(Math.max(14,a.bodySize-1));t.setTextColor(a.secondary);}
        }else if(tint){t.setBackground(a.round(a.surface,16));a.pad(t,13,12);}
        if(kind.equals("p")||kind.equals("item")){
            String s=text.toString();int at=s.indexOf('\n');
            if(at>0&&at<44&&text.getSpans(0,1,StyleSpan.class).length>0){
                text.setSpan(new ForegroundColorSpan(a.blue),0,at,33);
                text.setSpan(new RelativeSizeSpan(1.07f),0,at,33);gap=21;
            }else if(kind.equals("item")&&node.optJSONArray("runs")!=null){
                JSONArray first=node.optJSONArray("runs").optJSONArray(0);
                if(first!=null&&first.optBoolean(1)){
                    int end=Math.min(text.length(),node.optString("prefix").length()+first.optString(0).length());
                    if(end>0)text.setSpan(new ForegroundColorSpan(a.blue),0,end,33);
                }
            }
        }
        t.setTextIsSelectable(true);a.learning.attach(t,text,node,-1);
        if(links)t.setMovementMethod(LinkMovementMethod.getInstance());
        a.place(box,t,gap);
    }
}
