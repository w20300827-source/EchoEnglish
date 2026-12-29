package com.echolearn.local;

import android.util.Base64;
import android.webkit.JavascriptInterface;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

final class Engine {
    private final MainActivity activity;
    private final byte[] root;
    private final Voice voice;
    private final Guide tutor;
    private final ConcurrentHashMap<Integer,Job> pending=new ConcurrentHashMap<>();
    private final ExecutorService text=Executors.newSingleThreadExecutor();
    private final ExecutorService ear=Executors.newSingleThreadExecutor();
    private final ExecutorService audio=Executors.newSingleThreadExecutor();
    private final AtomicBoolean starting=new AtomicBoolean();
    private volatile boolean closed,sleeping,ready;
    static byte[] utf8(String s){return s.getBytes(StandardCharsets.UTF_8);}
    static String decode(byte[] b){return new String(b,StandardCharsets.UTF_8);}
    static JSONObject obj(Object... parts){
        JSONObject json=new JSONObject();
        try{for(int i=0;i<parts.length;i+=2)json.put((String)parts[i],parts[i+1]);}
        catch(JSONException e){throw new IllegalArgumentException(e);}
        return json;
    }
    Engine(MainActivity owner,File models)throws Exception{
        activity=owner;root=utf8(models.getAbsolutePath());
        voice=new Voice(root);
        try(InputStream in=owner.getAssets().open("lessons.json")){
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] b=new byte[8192];int n;
            while((n=in.read(b))!=-1)out.write(b,0,n);
            tutor=new Guide(new JSONArray(out.toString("UTF-8")));
        }
    }
    final class Job {
        final int id;
        volatile boolean cancelled;
        Job(int id){this.id=id;}
        void check()throws InterruptedException{
            if(cancelled||closed||Thread.currentThread().isInterrupted())throw new InterruptedException();
        }
        void part(JSONObject part){
            if(!cancelled&&!closed)activity.post(obj("id",id,"part",part));
        }
        void finish(Object value){
            if(pending.remove(id,this)&&!cancelled&&!closed)activity.post(obj("id",id,"value",value));
        }
        void fail(String message){
            if(pending.remove(id,this)&&!cancelled&&!closed)activity.post(obj("id",id,"error",message));
        }
        void cancel(){
            cancelled=true;pending.remove(id,this);
            try{Native.cancel(id);}catch(LinkageError ignored){}
        }
        String complete(String prompt,String grammar,int limit,boolean chat,Native.Listener progress)throws InterruptedException{
            check();
            String value=decode(Native.generate(root,id,utf8(prompt),utf8(grammar),limit,chat,progress));
            check();return value;
        }
    }
    private void status(String state){
        if(!closed)activity.post(obj("type","status","state",state));
    }
    private void start(){
        if(closed)return;
        if(ready){status("ready");return;}
        if(!starting.compareAndSet(false,true))return;
        status("loading");
        text.execute(()->{
            try{Native.prepare(root);ready=true;status("ready");}
            catch(LinkageError|RuntimeException|OutOfMemoryError e){status("offline");}
            finally{starting.set(false);}
        });
    }
    @JavascriptInterface public void postMessage(String data){
        if(data==null||data.length()>3000000||closed)return;
        JSONObject request;
        try{request=new JSONObject(data);}catch(JSONException e){return;}
        String method=request.optString("method");
        if(method.equals("hello")){start();return;}
        int id=request.optInt("id");
        if(id<1)return;
        if(method.equals("cancel")){
            Job active=pending.get(id);
            if(active!=null)active.cancel();
            return;
        }
        if(pending.size()>=12){
            activity.post(obj("id",id,"error","有其他练习正在处理，请稍等。"));return;
        }
        Job job=new Job(id);
        if(pending.putIfAbsent(id,job)!=null)return;
        ExecutorService pool=method.equals("recognize")?ear:method.equals("chat")||method.equals("coach")?text:audio;
        try{pool.execute(()->handle(request,method,job));}
        catch(RejectedExecutionException e){job.fail("请重新打开应用。");}
    }
    private void handle(JSONObject r,String method,Job j){
        try{
            j.check();
            int speaker=r.optInt("speaker",2);
            float speed=(float)r.optDouble("speed",.96);
            switch(method){
                case "recognize":
                    byte[] pcm=Base64.decode(r.getString("pcm"),Base64.DEFAULT);
                    if(pcm.length>1920000||pcm.length<6400)throw new IllegalArgumentException();
                    String original=decode(Native.recognize(root,pcm)).trim();
                    original=original.replaceAll("(?i)\\bwebcoding\\b","web coding")
                        .replaceAll("(?i)\\bvibecoding\\b","vibe coding")
                        .replaceAll("\\s+([，。！？,.?!])","$1");
                    if(!original.matches("(?s).*[\\p{L}\\d].*")){j.fail("没听清这句话，请再说一遍。");return;}
                    j.finish(original);break;
                case "speak":
                    byte[] wave=voice.speak(r.getString("text"),speaker,speed,j);
                    j.check();j.finish(Base64.encodeToString(wave,Base64.NO_WRAP));break;
                case "export":
                    JSONArray lines=new JSONArray(r.getString("lines"));
                    byte[] lesson=voice.export(lines,speaker,speed,j);
                    j.check();activity.export(j,lesson);break;
                case "coach":
                case "chat":
                    j.finish(tutor.answer(r,j,method.equals("chat")));break;
                default:j.fail("暂时无法执行此操作。");
            }
        }catch(InterruptedException ex){j.cancel();}
        catch(Guide.Problem ex){j.fail(ex.getMessage());}
        catch(OutOfMemoryError|LinkageError ex){j.fail("本机离线组件未能运行，请关闭其他应用后重试。");}
        catch(Exception ex){
            if(j.cancelled)return;
            if(method.equals("recognize"))j.fail("没听清，请靠近麦克风重说一次，或先输入文字。");
            else if(method.equals("speak")||method.equals("export"))j.fail("这段语音未能生成，请重试或把句子分开。");
            else if("length".equals(ex.getMessage()))j.fail("内容太长了，试试把这句话分开说。");
            else j.fail("这次没有生成完整的回复，试试说短一点。");
        }
    }
    void sleep(){
        if(closed||!pending.isEmpty()||starting.get())return;
        ready=false;sleeping=true;voice.clear();
        text.execute(()->{try{Native.unload();}catch(LinkageError ignored){}});
    }
    void wake(){if(sleeping){sleeping=false;start();}}
    void close(){
        closed=true;
        for(Job j:pending.values())j.cancel();
        text.shutdownNow();audio.shutdownNow();ear.shutdownNow();voice.clear();
        Thread cleanup=new Thread(()->{try{Native.unload();}catch(LinkageError ignored){}});
        cleanup.start();
    }
}

