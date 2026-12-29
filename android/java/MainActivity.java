package com.echolearn.local;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST="practice.echo-english.invalid";
    private static final String ROOT="https://"+HOST+"/";
    private static final int REQUEST_MIC=15, OPEN_AUDIO=16, CREATE_AUDIO=17;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final ExecutorService disk=Executors.newSingleThreadExecutor();
    private WebView web;
    private FrameLayout container;
    private TextView caption;
    private ProgressBar bar;
    private Engine engine;
    private PermissionRequest permission;
    private ValueCallback<Uri[]> selection;
    private Engine.Job saving;
    private byte[] sound;
    private boolean dead;
    private boolean leaving;
    private int px(int v){return Math.round(v*getResources().getDisplayMetrics().density);}
    private TextView text(LinearLayout box,String value,int size,int color,boolean bold){
        TextView t=new TextView(this);
        t.setText(value);t.setTextSize(size);t.setTextColor(color);
        if(bold)t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setGravity(Gravity.CENTER);box.addView(t);
        return t;
    }
    @Override protected void onCreate(Bundle saved){
        super.onCreate(saved);
        container=new FrameLayout(this);
        container.setBackgroundColor(0xfff3faf6);
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            container.setOnApplyWindowInsetsListener((v,insets)->{
                Insets edges=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(edges.left,edges.top,edges.right,edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(container);
        install();
    }
    private void install(){
        container.removeAllViews();
        LinearLayout box=new LinearLayout(this);
        box.setBackgroundColor(0xfff3faf6);
        box.setClickable(true);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);box.setPadding(px(30),px(12),px(30),px(12));
        container.addView(box,new FrameLayout.LayoutParams(-1,-1));
        ImageView logo=new ImageView(this);logo.setImageResource(R.drawable.echo);
        box.addView(logo,new LinearLayout.LayoutParams(px(104),px(104)));
        text(box,"Echo 英语",26,0xff153a38,true);
        caption=text(box,"正在打开本地语伴…",15,0xff35706c,false);
        caption.setPadding(0,px(20),0,px(15));
        bar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);bar.setIndeterminate(true);
        box.addView(bar,new LinearLayout.LayoutParams(px(245),px(12)));
        TextView detail=text(box,"语音和对话都在手机上处理",13,0xff587c76,false);
        detail.setPadding(0,px(14),0,px(16));
        disk.execute(()->{
            try{
                File models=Models.install(getApplicationContext(),p->ui.post(()->{
                    if(dead)return;
                    caption.setText("首次准备离线语伴  "+p+"%");
                    detail.setText("正在解开安装包，完成后就能离线聊天");
                    bar.setIndeterminate(false);bar.setProgress(p);
                }));
                ui.post(()->{if(!dead)openChat(models);});
            }catch(Exception ex){
                ui.post(()->{
                    if(dead)return;
                    caption.setText("space".equals(ex.getMessage())?"请先腾出约 2 GB 手机空间。":"离线文件没有准备完整。");
                    bar.setVisibility(View.GONE);
                    detail.setText("请保留完整安装包，检查手机可用空间后重试。");
                    Button b=new Button(this);b.setText("重新准备");box.addView(b);b.setOnClickListener(v->install());
                });
            }
        });
    }
    static boolean trusted(Uri url){
        return url!=null&&"https".equals(url.getScheme())&&HOST.equals(url.getHost())&&url.getPort()==-1;
    }
    private WebResourceResponse offline(Uri uri){
        String name=uri==null?null:uri.getPath();
        if(trusted(uri)&&name!=null&&name.matches("/[a-zA-Z0-9_.-]+\\.(html|js|svg|css)")){
            try{
                String mime=name.endsWith(".html")?"text/html":name.endsWith(".js")?"application/javascript":name.endsWith(".svg")?"image/svg+xml":"text/css";
                Map<String,String> headers=new HashMap<>();
                headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
                return new WebResourceResponse(mime,"utf-8",200,"OK",headers,getAssets().open("ui"+name));
            }catch(IOException ignored){}
        }
        return new WebResourceResponse("text/plain","utf-8",404,"Not found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
    }
    @SuppressWarnings("SetJavaScriptEnabled")
    private void openChat(File models){
        try{
            engine=new Engine(this,models);
        }catch(Exception e){
            caption.setText("无法读取练习资料，请重新安装完整安装包。");return;
        }
        caption.setText("正在打开本地语伴…");
        bar.setIndeterminate(true);
        web=new WebView(this);
        web.setBackgroundColor(0xfff3faf6);
        WebSettings s=web.getSettings();
        s.setAllowContentAccess(false);s.setAllowFileAccess(false);
        s.setBlockNetworkLoads(true);
        s.setDomStorageEnabled(true);s.setJavaScriptEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setGeolocationEnabled(false);s.setSupportMultipleWindows(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setTextZoom(100);s.setSupportZoom(false);
        if(Build.VERSION.SDK_INT>=33)s.setAlgorithmicDarkeningAllowed(false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                return !(ROOT+"index.html").equals(r.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                if(!"GET".equals(r.getMethod()))return offline(null);
                return offline(r.getUrl());
            }
            @Override public void onPageFinished(WebView v,String url){
                if(dead||!url.equals(ROOT+"index.html"))return;
                v.postVisualStateCallback(1,new WebView.VisualStateCallback(){
                    @Override public void onComplete(long request){
                        if(!dead&&v==web&&container.getChildCount()>1)container.removeViewAt(1);
                    }
                });
            }
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail info){
                if(!dead){container.removeView(v);web=null;v.destroy();recreate();}
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest req){
                String[] capabilities=req.getResources();
                if(dead||permission!=null||!trusted(req.getOrigin())||capabilities.length!=1||!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(capabilities[0])){
                    req.deny();return;
                }
                if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)req.grant(capabilities);
                else{
                    permission=req;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},REQUEST_MIC);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest req){if(permission==req)permission=null;}
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> done,FileChooserParams info){
                if(selection!=null)selection.onReceiveValue(null);
                selection=done;
                try {
                    Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("audio/*");
                    startActivityForResult(i,OPEN_AUDIO);
                }catch(ActivityNotFoundException e){selection=null;done.onReceiveValue(null);}
                return true;
            }
        });
        web.addJavascriptInterface(engine,"EchoAndroid");
        container.addView(web,0,new FrameLayout.LayoutParams(-1,-1));
        web.loadUrl(ROOT+"index.html");
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
        super.onRequestPermissionsResult(code,permissions,results);
        if(code==REQUEST_MIC&&permission!=null){
            PermissionRequest request=permission;permission=null;
            if(!dead&&results.length==1&&results[0]==PackageManager.PERMISSION_GRANTED)request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else request.deny();
        }
    }
    void post(JSONObject value){
        String json=value.toString();
        ui.post(()->{
            if(dead||web==null)return;
            // Partition PCM and synthesized WAVs for the WebView transport.
            for(int start=0;start<json.length();){
                int end=Math.min(start+128000,json.length());
                if(end<json.length()&&Character.isHighSurrogate(json.charAt(end-1)))end--;
                String part=JSONObject.quote(json.substring(start,end));
                web.evaluateJavascript("window.echoFeed&&window.echoFeed("+part+","+(end==json.length())+")",null);
                start=end;
            }
        });
    }
    void export(Engine.Job j,byte[] wav){
        ui.post(()->{
            if(dead||j.cancelled)return;
            if(saving!=null){j.fail("请先完成上次保存。");return;}
            saving=j;sound=wav;
            Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("audio/wav");
            i.putExtra(Intent.EXTRA_TITLE,"Echo-"+System.currentTimeMillis()+".wav");
            try{startActivityForResult(i,CREATE_AUDIO);}
            catch(ActivityNotFoundException e){saving=null;sound=null;j.fail("找不到手机文件管理器。");}
        });
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        Uri file=result==RESULT_OK&&data!=null?data.getData():null;
        if(file!=null&&!"content".equals(file.getScheme()))file=null;
        final Uri selected=file;
        if(request==OPEN_AUDIO&&selection!=null){
            ValueCallback<Uri[]> callback=selection;selection=null;
            callback.onReceiveValue(selected==null?null:new Uri[]{selected});
        }
        if(request==CREATE_AUDIO&&saving!=null){
            Engine.Job job=saving;byte[] wav=sound;saving=null;sound=null;
            if(job.cancelled)return;
            if(selected==null){job.finish(false);return;}
            disk.execute(()->{
                try(OutputStream out=getContentResolver().openOutputStream(selected,"wt")){
                    if(out==null)throw new IOException();
                    out.write(wav);
                }catch(Exception e){job.fail("无法写入文件，请换个位置。");return;}
                job.finish(true);
            });
        }
    }
    @Override public void onBackPressed(){
        if(web==null){super.onBackPressed();return;}
        web.evaluateJavascript("window.echoBack ? window.echoBack() : false",handled->{
            if(!dead&&!"true".equals(handled))moveTaskToBack(true);
        });
    }
    private final Runnable releaseMemory=()->{if(leaving&&engine!=null)engine.sleep();};
    @Override protected void onStop(){
        leaving=true;ui.removeCallbacks(releaseMemory);ui.postDelayed(releaseMemory,90000);
        if(web!=null){
            web.evaluateJavascript("window.echoPause&&window.echoPause()",null);
            web.onPause();
        }
        super.onStop();
    }
    @Override protected void onResume(){
        super.onResume();leaving=false;ui.removeCallbacks(releaseMemory);
        if(web!=null){web.onResume();engine.wake();}
    }
    @Override protected void onDestroy(){
        dead=true;ui.removeCallbacksAndMessages(null);
        if(permission!=null)permission.deny();
        if(selection!=null)selection.onReceiveValue(null);
        if(engine!=null)engine.close();
        disk.shutdownNow();sound=null;
        if(web!=null){
            container.removeView(web);web.removeJavascriptInterface("EchoAndroid");
            web.stopLoading();web.destroy();web=null;
        }
        super.onDestroy();
    }
}

