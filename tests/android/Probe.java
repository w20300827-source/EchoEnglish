package com.echolearn.probe;

import android.app.*;
import android.content.Intent;
import android.graphics.Bitmap;
import android.os.*;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import java.io.*;
import java.util.concurrent.*;
import org.json.*;

// Signed separately from the app. Run only on a disposable, offline test emulator.
public final class Probe extends Instrumentation {
    private WebView web;
    private Activity activity;
    private String suite;
    private long start;
    private byte[] asset(String file)throws Exception{
        try(InputStream in=getContext().getAssets().open(file)){
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] b=new byte[16384];int n;
            while((n=in.read(b))!=-1)out.write(b,0,n);
            return out.toByteArray();
        }
    }
    private void status(String value){
        Bundle b=new Bundle();
        b.putString("stream","\n+"+((SystemClock.elapsedRealtime()-start)/1000)+"s "+value+"\n");
        sendStatus(0,b);
    }
    private WebView find(View v){
        if(v instanceof WebView)return (WebView)v;
        if(v instanceof ViewGroup){
            ViewGroup g=(ViewGroup)v;
            for(int i=0;i<g.getChildCount();i++){
                WebView result=find(g.getChildAt(i));
                if(result!=null)return result;
            }
        }
        return null;
    }
    private String js(String source)throws Exception{
        CountDownLatch done=new CountDownLatch(1);
        String[] text={null};
        runOnMainSync(()->web.evaluateJavascript(source,value->{text[0]=value;done.countDown();}));
        if(!done.await(45,TimeUnit.SECONDS))throw new Exception("WebView timeout");
        return (new JSONArray("["+text[0]+"]")).optString(0,"");
    }
    private void save(String name)throws Exception{
        if(!name.matches("[a-z0-9-]+"))throw new IOException("Invalid capture");
        SystemClock.sleep(900);
        Bitmap shot=getUiAutomation().takeScreenshot();
        File file=new File(getTargetContext().getExternalFilesDir(null),name+".png");
        try(FileOutputStream stream=new FileOutputStream(file)){
            shot.compress(Bitmap.CompressFormat.PNG,100,stream);
        }finally{shot.recycle();}
    }
    private void audio(String name)throws Exception{
        if(!name.matches("[a-z0-9-]+"))throw new IOException("Invalid capture");
        String wav=js("window.__wave");
        byte[] bytes=Base64.decode(wav,Base64.DEFAULT);
        if(bytes.length<20000||!new String(bytes,0,4,"US-ASCII").equals("RIFF"))throw new IOException("Invalid wave");
        File file=new File(getTargetContext().getExternalFilesDir(null),name+".wav");
        try(FileOutputStream stream=new FileOutputStream(file)){stream.write(bytes);}
        status(name+" "+bytes.length+" bytes");
    }
    @Override public void onCreate(Bundle config){
        super.onCreate(config);
        suite=config==null?"all":config.getString("suite","all");
        start();
    }
    @Override public void onStart(){
        start=SystemClock.elapsedRealtime();
        Bundle output=new Bundle();
        try{
            activity=startActivitySync(new Intent(Intent.ACTION_MAIN).setClassName("com.echolearn.local","com.echolearn.local.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            while(SystemClock.elapsedRealtime()-start<150000){
                runOnMainSync(()->web=find(activity.getWindow().getDecorView()));
                if(web!=null&&"true".equals(js("typeof bridge!=='undefined'&&typeof page!=='undefined'&&page==='chat'&&!!document.getElementById('chatSend').onclick")))break;
                SystemClock.sleep(500);
            }
            if(web==null)throw new Exception("Chat view missing");
            status("App ready: "+js("document.title+' · '+document.getElementById('chatStatus').textContent"));
            if("spoken".equals(suite)){
                js("window.__speech={}");
                for(int id:new int[]{0,1,4}){
                    String clip=Base64.encodeToString(asset("sample-"+id+".wav"),Base64.NO_WRAP);
                    js("window.__speech["+id+"]='"+clip+"';void 0;");
                }
            }
            String code="window.__suite="+JSONObject.quote(suite)+";window.__clip='"+Base64.encodeToString(asset("clip.wav"),Base64.NO_WRAP)+"';\n"+new String(asset("smoke.js"),"UTF-8");
            js(code);
            String previous="";
            int reported=0;
            while(SystemClock.elapsedRealtime()-start<3900000){
                SystemClock.sleep(750);
                String current=js("window.__phase||'loading'");
                JSONArray list=new JSONArray(js("JSON.stringify(window.__log||[])"));
                while(reported<list.length())status(list.getString(reported++));
                if(current.equals("OK")){
                    output.putString("stream","\nPASS "+suite+"\n");finish(Activity.RESULT_OK,output);return;
                }
                if(current.startsWith("FAIL"))throw new Exception(current);
                if(!current.equals(previous)){status(current);previous=current;}
                if(current.startsWith("shot:")||current.startsWith("wave:")){
                    if(current.startsWith("shot:"))save(current.substring(5));
                    else audio(current.substring(5));
                    js("window.__phase='resume'");
                }
            }
            throw new Exception("Probe timeout");
        }catch(Throwable t){
            output.putString("stream","\nFAIL "+android.util.Log.getStackTraceString(t)+"\n");
            finish(Activity.RESULT_CANCELED,output);
        }
    }
}

