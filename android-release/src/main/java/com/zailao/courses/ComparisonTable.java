package com.zailao.courses;

import android.text.SpannableStringBuilder;
import android.widget.*;
import org.json.*;
import static android.view.ViewGroup.LayoutParams.*;

/** Each row has one label and the same number of values as the header. */
final class ComparisonTable {
    static void add(MainActivity a,LinearLayout parent,JSONObject node){
        JSONArray headers=node.optJSONArray("columns"), rows=node.optJSONArray("rows");
        String caption=node.optString("t");
        if(!caption.isEmpty())a.line(parent,caption,a.bodySize,a.blue,true,19);
        if(a.wideReader()||a.wideIndex) grid(a,parent,headers,rows);
        else cards(a,parent,headers,rows);
    }

    private static TextView cell(MainActivity a,JSONArray row,int col,int color,boolean bold){
        String text=row.optString(col);
        TextView view=a.label(text,Math.max(14,a.bodySize-1),color,bold);
        view.setTextIsSelectable(true);
        a.learning.attach(view,new SpannableStringBuilder(text),row,col);
        return view;
    }

    private static void cards(MainActivity a,LinearLayout parent,JSONArray headers,JSONArray rows){
        for(int i=0;i<rows.length();i++){
            JSONArray row=rows.optJSONArray(i);
            LinearLayout card=a.layout(false);
            card.setBackground(a.round(a.surface,16));a.pad(card,15,13);
            a.place(parent,card,12);
            TextView title=cell(a,row,0,a.blue,true);
            title.setContentDescription(headers.optString(0)+"　"+row.optString(0));
            a.place(card,title,0);
            for(int j=1;j<headers.length();j++){
                LinearLayout pair=a.layout(true);
                a.place(card,pair,10);
                TextView key=a.label(headers.optString(j),Math.max(13,a.bodySize-2),a.secondary,false);
                key.setPadding(0,0,a.dp(10),0);
                pair.addView(key,new LinearLayout.LayoutParams(0,WRAP_CONTENT,0.38f));
                pair.addView(cell(a,row,j,a.ink,false),new LinearLayout.LayoutParams(0,WRAP_CONTENT,0.62f));
            }
        }
    }

    private static void grid(MainActivity a,LinearLayout parent,JSONArray headers,JSONArray rows){
        HorizontalScrollView scroller=new HorizontalScrollView(a);
        scroller.setFillViewport(true);scroller.setBackground(a.round(a.surface,16));
        scroller.setClipToOutline(true);
        LinearLayout grid=a.layout(false);
        grid.setMinimumWidth(headers.length()*a.dp(132));
        scroller.addView(grid,WRAP_CONTENT,WRAP_CONTENT);a.place(parent,scroller,12);
        for(int i=-1;i<rows.length();i++){
            JSONArray data=i<0?headers:rows.optJSONArray(i);
            LinearLayout row=a.layout(true);
            if(i<0)row.setBackgroundColor(a.pale);
            else a.div(grid);
            a.place(grid,row,0);
            for(int j=0;j<data.length();j++){
                boolean head=i<0||j==0;
                TextView value=cell(a,data,j,head?a.blue:a.ink,head);
                a.pad(value,11,12);row.addView(value,a.flex());
            }
        }
    }
}
