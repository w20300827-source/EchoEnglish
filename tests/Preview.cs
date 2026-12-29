#if PREVIEW
using Microsoft.Web.WebView2.Core;
using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;

namespace EchoEnglish
{
    internal partial class Desktop
    {
        private string logPath;
        public bool TestPassed { get; private set; }
        private int testOutput;
        private bool SavePreview(byte[] wave)
        {
            var names=Environment.GetEnvironmentVariable("ECHO_TEST")=="chat"
                ? new[]{"mia-demo"}:new[]{"mixed-demo","correction-demo","webcoding-demo"};
            if(wave==null || wave.Length<44100 || testOutput>=names.Length) return false;
            File.WriteAllBytes("../.build/"+names[testOutput++]+".wav",wave);
            return true;
        }
        private void ConfigurePreview(ref string profile,CoreWebView2EnvironmentOptions options)
        {
            profile = Path.GetFullPath("../.build/ui-test-profile");
            logPath = Path.GetFullPath("../.build/native-test.log");
            File.WriteAllText(logPath,"Preparing test renderer\n",Encoding.UTF8);
            options.AdditionalBrowserArguments += " --mute-audio --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows";
            ShowInTaskbar=false;
            Opacity=.01;
            web.ZoomFactor=1;
        }

        private void AttachPreview(CoreWebView2 browser)
        {
            browser.IsMuted=true;
            browser.NavigationCompleted += async (sender,args) => {
                try
                {
                    File.AppendAllText(logPath,"Loaded " + browser.Source + " " + args.IsSuccess + Environment.NewLine);
                    if(!args.IsSuccess) { Close();return; }
                    string test=File.ReadAllText("../tests/e2e.js",Encoding.UTF8);
                    var clip=File.ReadAllBytes("../.build/sample-5.wav");
                    var contextClip=File.ReadAllBytes("../.build/sample-11.wav");
                    string config=Environment.GetEnvironmentVariable("ECHO_TEST")??"suite";
                    string source="window.__clip=" + Json.Encode(Convert.ToBase64String(clip)) + ";window.__contextClip="+ Json.Encode(Convert.ToBase64String(contextClip)) +";window.__scenario="+Json.Encode(config)+";\n"+test;
                    string initial=await browser.ExecuteScriptAsync(source);
                    File.AppendAllText(logPath,"Started " + initial + Environment.NewLine);
                    string last = "";
                    for (int i=0;i<2000;i++)
                    {
                        await Task.Delay(235);
                        if(closed)return;
                        string state=Json.Decode<string>(await browser.ExecuteScriptAsync("window.__state||'not started'"));
                        if(state==last)continue;
                        last=state;
                        File.AppendAllText(logPath,DateTime.Now.ToString("HH:mm:ss.fff ") + state + Environment.NewLine);
                        if(state.StartsWith("capture:"))
                        {
                            string name=state.Substring(8);
                            using (var file=File.Create("../.build/native-" + name + ".png"))
                                await browser.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
                            await browser.ExecuteScriptAsync("window.__state='continue';");
                        }
                        if(state.StartsWith("FAILED") || state=="PASSED")
                        {
                            TestPassed=state=="PASSED";
                            if(state.StartsWith("FAILED"))
                            {
                                using (var file=File.Create("../.build/native-error.png"))
                                    await browser.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
                                Environment.ExitCode=1;
                            }
                            Close();return;
                        }
                    }
                    throw new TimeoutException("Native WebView test timed out");
                }
                catch(Exception e)
                {
                    File.AppendAllText(logPath,"FAILED " + e + Environment.NewLine);
                    Environment.ExitCode=1;
                    Close();
                }
            };
        }
    }
}
#endif

