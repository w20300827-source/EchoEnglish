using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace EchoEnglish
{
    internal static class Json
    {
        public static string Encode(object value) { return new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 }.Serialize(value); }
        public static T Decode<T>(string json) { return new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 }.Deserialize<T>(json); }
    }

    // Keep the model process private to this window, including if the GUI exits unexpectedly.
    internal sealed class ChildJob : IDisposable
    {
        [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
        [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int info, IntPtr data, uint n);
        [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr obj);
        private IntPtr job;
        public ChildJob()
        {
            job = CreateJobObject(IntPtr.Zero, null);
            // JOBOBJECT_EXTENDED_LIMIT_INFORMATION, x64. BasicLimitInformation.LimitFlags at 16.
            var limits = new byte[144];
            limits[17] = 0x20; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            var memory = Marshal.AllocHGlobal(limits.Length);
            try
            {
                Marshal.Copy(limits, 0, memory, limits.Length);
                if (job != IntPtr.Zero && !SetInformationJobObject(job, 9, memory, (uint)limits.Length)) Dispose();
            }
            finally { Marshal.FreeHGlobal(memory); }
        }
        public bool Add(Process process) { return job != IntPtr.Zero && AssignProcessToJobObject(job, process.Handle); }
        public void Dispose()
        {
            var handle = Interlocked.Exchange(ref job, IntPtr.Zero);
            if (handle != IntPtr.Zero) CloseHandle(handle);
        }
    }

    internal sealed class LocalModel : IDisposable
    {
        private const string FileName = "models/Qwen3.5-4B-Q4_K_M.gguf";
        private const long FileBytes = 2740937888L;
        private readonly object gate = new object();
        private readonly object inference = new object();
        private readonly ChildJob job = new ChildJob();
        private Process child;
        private string key, address;
        private volatile bool disposed;
        private volatile bool ready;

        private static int FreePort()
        {
            var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            try { return ((IPEndPoint)listener.LocalEndpoint).Port; }
            finally { listener.Stop(); }
        }

        private HttpWebRequest Request(string route, int timeout)
        {
            var req = (HttpWebRequest)WebRequest.Create(address + route);
            req.Proxy = null;
            req.AllowAutoRedirect = false;
            req.Timeout = timeout;
            req.ReadWriteTimeout = timeout;
            req.Headers[HttpRequestHeader.Authorization] = "Bearer " + key;
            req.ServicePoint.Expect100Continue = false;
            req.KeepAlive = false;
            return req;
        }

        private void Start()
        {
            if (!File.Exists(FileName) || new FileInfo(FileName).Length != FileBytes)
                throw new FileNotFoundException("找不到完整的英语模型，请保留 app 和 models 文件夹。");
            var port = FreePort();
            key = Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");
            address = "http://127.0.0.1:" + port;
            var threads = Math.Max(1, Math.Min(6, Environment.ProcessorCount / 2));
            var info = new ProcessStartInfo {
                FileName = Path.Combine(Paths.Root, "engine", "llama-server.exe"),
                Arguments = "--model ../" + FileName + " --offline --no-ui --no-slots --host 127.0.0.1 --port " + port +
                    " -ngl 0 --fit off --no-mmproj --ctx-size 4096 --parallel 1 --threads-http 2 --cache-ram 64" +
                    " --threads " + threads + " --threads-batch " + threads +
                    " --ubatch-size 64 --batch-size 256 --ctx-checkpoints 3 --checkpoint-min-step 96" +
                    " --no-warmup --log-disable",
                WorkingDirectory = Path.Combine(Paths.Root, "engine"),
                UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden,
                RedirectStandardOutput = true, RedirectStandardError = true
            };
            // Avoid inheriting settings meant for an unrelated local server.
            foreach (string name in new List<string>(GetLlamaVariables(info))) info.EnvironmentVariables.Remove(name);
            info.EnvironmentVariables["LLAMA_API_KEY"] = key;
            info.EnvironmentVariables["OMP_NUM_THREADS"] = threads.ToString();
            child = Process.Start(info);
            job.Add(child);
            child.BeginErrorReadLine();
            child.BeginOutputReadLine();
        }

        private static IEnumerable<string> GetLlamaVariables(ProcessStartInfo info)
        {
            foreach (string s in info.EnvironmentVariables.Keys)
                if (s.StartsWith("LLAMA_", StringComparison.OrdinalIgnoreCase)) yield return s;
        }

        public void EnsureReady(CancellationToken token)
        {
            lock (gate)
            {
                if (disposed) throw new ObjectDisposedException("Model");
                if (child == null || child.HasExited)
                {
                    ready = false;
                    if (child != null) child.Dispose();
                    Start();
                }
                if (ready) return;
                var timer = Stopwatch.StartNew();
                while (timer.Elapsed.TotalSeconds < 100)
                {
                    token.ThrowIfCancellationRequested();
                    if (disposed) throw new ObjectDisposedException("Model");
                    if (child.HasExited) throw new InvalidOperationException("本机英语模型未能启动。请关闭占用内存过多的其他程序后重试。");
                    try
                    {
                        using (var response = (HttpWebResponse)Request("/health", 1600).GetResponse())
                        {
                            if (response.StatusCode == HttpStatusCode.OK) { ready = true; return; }
                        }
                    }
                    catch (WebException e) { if (e.Response != null) e.Response.Close(); }
                    token.WaitHandle.WaitOne(200);
                }
                throw new TimeoutException("启动时间较长。可以稍等几秒后重试。");
            }
        }

        public string Complete(string prompt, string grammar, int tokens, Action<string> onText, CancellationToken token, bool chat=false)
        {
            lock (inference)
            {
                token.ThrowIfCancellationRequested();
                EnsureReady(token);
                var req = Request("/completion", 150000);
                req.Method = "POST";
                req.ContentType = "application/json; charset=utf-8";
                var options = new Dictionary<string,object> {
                    {"prompt",prompt}, {"n_predict",tokens}, {"stream",true}, {"cache_prompt",true},
                    {"temperature",chat?0.42:0.12}, {"top_k", chat?25:12}, {"top_p", 0.86}, {"repeat_penalty",chat?1.06:1.02},
                    {"seed", 41}, {"stop",new [] {"<|im_end|>", "<|im_start|>"}}
                };
                if (!String.IsNullOrEmpty(grammar)) options["grammar"] = grammar;
                var raw = Encoding.UTF8.GetBytes(Json.Encode(options));
                req.ContentLength = raw.Length;
                var partial = new StringBuilder();
                using (token.Register(req.Abort))
                {
                    try
                    {
                        using (var input = req.GetRequestStream()) input.Write(raw, 0, raw.Length);
                        using (var res = req.GetResponse())
                        using (var reader = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
                        {
                            string line;
                            while ((line = reader.ReadLine()) != null)
                            {
                                token.ThrowIfCancellationRequested();
                                if (!line.StartsWith("data:")) continue;
                                var data = line.Substring(5).Trim();
                                if (data == "[DONE]") break;
                                var piece = Json.Decode<Dictionary<string,object>>(data);
                                object content;
                                if (piece.TryGetValue("content",out content) && content is string && ((string)content).Length > 0)
                                {
                                    partial.Append((string)content);
                                    if (onText != null) onText(partial.ToString());
                                }
                            }
                        }
                    }
                    catch (WebException e)
                    {
                        if (e.Response != null) e.Response.Close();
                        token.ThrowIfCancellationRequested();
                        ready = false;
                        throw new InvalidOperationException("本机英语模型没有响应。请重试或将长句分开说。", e);
                    }
                }
                token.ThrowIfCancellationRequested();
                return partial.ToString();
            }
        }

        public void Dispose()
        {
            disposed = true;
            lock (gate)
            {
                job.Dispose();
                if (child == null) return;
                try { if (!child.HasExited) child.Kill(); } catch (InvalidOperationException) { }
                catch (System.ComponentModel.Win32Exception) { }
                child.Dispose();
                child = null;
            }
        }
    }
}

