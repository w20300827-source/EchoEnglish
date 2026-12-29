using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace EchoEnglish
{
    // Only the local practice page can request these operations.
    internal sealed class Bridge : IDisposable
    {
        private readonly LocalModel engine = new LocalModel();
        private readonly Speech audio = new Speech();
        private readonly Coach teacher;
        private readonly Conversation chat;
        private readonly Action<string> reply;
        private readonly Func<byte[],bool> save;
        private readonly CancellationTokenSource closing = new CancellationTokenSource();
        private readonly ConcurrentDictionary<int,CancellationTokenSource> active = new ConcurrentDictionary<int,CancellationTokenSource>();
        private readonly SemaphoreSlim voiceGate = new SemaphoreSlim(1);
        private readonly SemaphoreSlim listenGate = new SemaphoreSlim(1);
        private readonly object startGate = new object();
        private string state = "loading";
        private bool booting;

        public Bridge(Action<string> callback, Func<byte[],bool> saveFile)
        {
            reply = callback;
            save = saveFile;
            teacher = new Coach(engine);
            chat = new Conversation(engine,teacher);
        }
        private void Post(object record)
        {
            if (!closing.IsCancellationRequested) reply(Json.Encode(record));
        }
        private void State()
        {
            Post(new { type = "status", state = state });
        }
        public void Start()
        {
            lock (startGate)
            {
                if (booting || state=="ready") { State(); return; }
                booting = true;
                state = "loading";
                State();
            }
            Task.Run(() => {
                try { audio.PrepareEar(); } catch (Exception) { /* Retried with an actionable error on use. */ }
            });
            Task.Run(() => {
                try { audio.PrepareVoice(); } catch (Exception) { }
            });
            Task.Run(() => {
                try
                {
                    chat.Warm(closing.Token);
                    state = "ready";
                }
                catch (Exception) { state = "offline"; }
                finally { lock(startGate) { booting = false; } State(); }
            });
        }

        private static string Field(Dictionary<string,object> request,string name)
        {
            object s;
            return request.TryGetValue(name,out s) ? Convert.ToString(s,CultureInfo.InvariantCulture) : "";
        }
        private static int Speaker(Dictionary<string,object> request)
        {
            int id;
            return Int32.TryParse(Field(request,"speaker"),out id)&&id>=0&&id<=3 ? id : 2;
        }
        public void Receive(string payload)
        {
            if (closing.IsCancellationRequested || payload.Length > 3000000) return;
            Dictionary<string,object> request;
            try { request = Json.Decode<Dictionary<string,object>>(payload); }
            catch (Exception) { return; }
            if (request==null) return;
            var method = Field(request,"method");
            if (method == "hello") { Start(); return; }
            int id;
            if (!Int32.TryParse(Field(request,"id"),out id) || id<=0) return;
            CancellationTokenSource task;
            if (method == "cancel")
            {
                if (active.TryGetValue(id,out task))
                    try { task.Cancel(); } catch(ObjectDisposedException) { }
                return;
            }
            if (active.Count >= 12)
            {
                Post(new { id, error = "正在处理其他请求，请稍后再试。" });
                return;
            }
            task = CancellationTokenSource.CreateLinkedTokenSource(closing.Token);
            if (!active.TryAdd(id,task)) { task.Dispose(); return; }
            Task.Run(() => {
                var token = task.Token;
                try
                {
                    token.ThrowIfCancellationRequested();
                    if (method=="recognize")
                    {
                        listenGate.Wait(token);
                        try
                        {
                            byte[] bytes = Convert.FromBase64String(Field(request,"pcm"));
                            string value = audio.Recognize(bytes);
                            if (!token.IsCancellationRequested) Post(new { id, value });
                        }
                        finally { listenGate.Release(); }
                    }
                    else if (method=="speak")
                    {
                        voiceGate.Wait(token);
                        try
                        {
                            int speaker = Speaker(request);
                            float speed;
                            if (!float.TryParse(Field(request,"speed"),NumberStyles.Float,CultureInfo.InvariantCulture,out speed)) speed = 1;
                            string value = Convert.ToBase64String(audio.Speak(Field(request,"text"),speaker,speed));
                            if (!token.IsCancellationRequested) Post(new { id, value });
                        }
                        finally { voiceGate.Release(); }
                    }
                    else if (method=="export")
                    {
                        int speaker = Speaker(request);
                        float speed;
                        if (!float.TryParse(Field(request,"speed"),NumberStyles.Float,CultureInfo.InvariantCulture,out speed)) speed=.96f;
                        string[] lines=Json.Decode<string[]>(Field(request,"lines"));
                        var wav=audio.Export(lines,speaker,speed,token);
                        token.ThrowIfCancellationRequested();
                        bool saved=save(wav);
                        if(!token.IsCancellationRequested) Post(new {id,value=saved});
                    }
                    else if(method=="chat")
                    {
                        string history=Field(request,"history");
                        if(history.Length>26000)throw new ArgumentException("对话内容过长，请新开一段聊天。");
                        var turns=String.IsNullOrEmpty(history)?null:Json.Decode<string[][]>(history);
                        var value=chat.Send(Field(request,"text"),Field(request,"mode"),turns,part=>{
                            if(!token.IsCancellationRequested)Post(new {id,part});
                        },token);
                        if(!token.IsCancellationRequested)Post(new {id,value});
                    }
                    else if (method=="coach")
                    {
                        string text = Field(request,"text");
                        string mode = Field(request,"mode");
                        string context = Field(request,"context");
                        string kind = Coach.Detect(text,mode);
                        Post(new { id, part = new { kind, fields = new string[0] } });
                        var fields = teacher.Analyze(text,mode,context,(k,items) => {
                            if (!token.IsCancellationRequested) Post(new { id, part = new { kind = k, fields = items } });
                        },token);
                        if (!token.IsCancellationRequested)
                        {
                            Post(new { id, value = new {kind, fields, reviewed = Lessons.Find(text,kind,context)!=null} });
                            if (state == "offline") Start();
                        }
                    }
                    else throw new ArgumentException("不支持这个操作。");
                }
                catch (Exception ex)
                {
                    if (!token.IsCancellationRequested)
                    {
                        bool expected = ex is ArgumentException || ex is InvalidDataException ||
                            ex is FileNotFoundException || ex is TimeoutException || ex is InvalidOperationException;
                        string error = expected ? ex.Message : method=="export" ? "语音未能保存，请换一个有写入权限的文件夹。" : method=="speak" ? "本地朗读暂时不可用。" :
                            method=="recognize" ? "语音识别暂时不可用。请重试或使用文字输入。" : "英语教练遇到了问题，请重试。";
                        Post(new { id, error });
                    }
                }
                finally
                {
                    CancellationTokenSource c;
                    if (active.TryRemove(id,out c)) c.Dispose();
                }
            });
        }
        public void Dispose()
        {
            closing.Cancel();
            engine.Dispose();
            // Unload ONNX sessions before WebView/CLR teardown. Native memory must not
            // be freed from a background thread while its DLLs are being unloaded.
            audio.Dispose();
        }
    }
}

