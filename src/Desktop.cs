using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace EchoEnglish
{
    internal partial class Desktop : Form
    {
        private const string Domain = "practice.echo-english.invalid";
        private const string Page = "https://" + Domain + "/index.html";
        private WebView2 web;
        private Bridge bridge;
        private bool closed;

        internal Desktop()
        {
            Text = "Echo 英语";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            StartPosition = FormStartPosition.CenterScreen;
            var area = Screen.FromPoint(Cursor.Position).WorkingArea;
            float scale;
            using (var g = CreateGraphics()) scale = g.DpiX/96f;
            Size = new Size(Math.Min((int)(1180*scale),(int)(area.Width*0.96)),
                            Math.Min((int)(862*scale),(int)(area.Height*0.96)));
            MinimumSize = new Size(Math.Min(area.Width,(int)(540*scale)), Math.Min(area.Height,(int)(550*scale)));
            BackColor = Color.FromArgb(248,250,249);
            web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor, AllowExternalDrop = false };
            Controls.Add(web);
            bridge = new Bridge(Deliver,SaveAudio);
            FormClosing += (sender,args) => { closed = true; bridge.Dispose(); };
            Shown += Display;
        }

        private bool SaveAudio(byte[] wave)
        {
            if(closed || !IsHandleCreated) return false;
#if PREVIEW
            return SavePreview(wave);
#else
            string path=(string)Invoke((Func<string>)(()=>{
                if (closed) return null;
                using (var picker=new SaveFileDialog())
                {
                    picker.Title="保存英文和完整讲解";
                    picker.DefaultExt="wav";
                    picker.Filter="WAV 音频文件 (*.wav)|*.wav";
                    picker.AddExtension=true;
                    picker.OverwritePrompt=true;
                    picker.RestoreDirectory=true;
                    picker.FileName="Echo-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".wav";
                    if (picker.ShowDialog(this)!=DialogResult.OK) return null;
                    return picker.FileName;
                }
            }));
            if (String.IsNullOrEmpty(path) || closed) return false;
            if (!String.Equals(Path.GetExtension(path),".wav",StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("请使用 .wav 文件扩展名。");
            File.WriteAllBytes(path,wave);
            return true;
#endif
        }

        private void Deliver(string json)
        {
            if (closed || !IsHandleCreated) return;
            try
            {
                BeginInvoke((Action)(() => {
                    if (!closed && web.CoreWebView2 != null && web.CoreWebView2.Source == Page)
                        web.CoreWebView2.PostWebMessageAsJson(json);
                }));
            }
            catch (InvalidOperationException) { }
        }

        private async void Display(object sender, EventArgs args)
        {
            try
            {
                if (!File.Exists("ui/index.html")) throw new FileNotFoundException("找不到界面文件 app/ui/index.html。");
                string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EchoEnglish","Profile");
                var options = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required --disable-background-networking");
#if PREVIEW
                ConfigurePreview(ref profile,options);
#endif
                var environment = await CoreWebView2Environment.CreateAsync(null,profile,options);
                if (closed) return;
                await web.EnsureCoreWebView2Async(environment);
                if (closed) return;
                var browser = web.CoreWebView2;
                browser.Settings.AreDevToolsEnabled = false;
                browser.Settings.AreDefaultContextMenusEnabled = false;
                browser.Settings.AreBrowserAcceleratorKeysEnabled = false;
                browser.Settings.IsStatusBarEnabled = false;
                browser.Settings.IsPasswordAutosaveEnabled = false;
                browser.Settings.IsGeneralAutofillEnabled = false;
                browser.Settings.IsZoomControlEnabled = false;
                browser.Settings.IsWebMessageEnabled = true;
                browser.Settings.AreHostObjectsAllowed = false;
                browser.Settings.IsBuiltInErrorPageEnabled = false;
                browser.SetVirtualHostNameToFolderMapping(Domain,Path.Combine(Paths.Root,"ui"),CoreWebView2HostResourceAccessKind.DenyCors);
                browser.NavigationStarting += (s,e) => { e.Cancel = e.Uri != Page; };
                browser.NewWindowRequested += (s,e) => { e.Handled = true; };
                browser.DownloadStarting += (s,e) => { e.Cancel = true; };
                browser.WebMessageReceived += (s,e) => {
                    if (!closed && e.Source == Page) bridge.Receive(e.WebMessageAsJson);
                };
                browser.PermissionRequested += (s,e) => {
                    // The local page opens the microphone only in direct response to an explicit user action.
                    bool ours = String.Equals(new Uri(e.Uri).Host,Domain,StringComparison.OrdinalIgnoreCase);
                    e.SavesInProfile = false;
                    e.State = ours && e.PermissionKind==CoreWebView2PermissionKind.Microphone
                        ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
                };
                browser.NavigationCompleted += (s,e) => {
                    if (!e.IsSuccess && !closed) ShowFailure("加载界面失败，请检查 app/ui 文件夹。");
                    else web.Focus();
                };
#if PREVIEW
                AttachPreview(browser);
#endif
                browser.Navigate(Page);
            }
            catch (Exception ex)
            {
                if (!closed) ShowFailure("启动失败。请确认已安装 Microsoft Edge WebView2，且 app 目录完整。\n" + ex.Message);
            }
        }

        private void ShowFailure(string text)
        {
#if PREVIEW
            File.WriteAllText("../.build/web-error.log",text);
#else
            MessageBox.Show(this,text,"Echo 英语",MessageBoxButtons.OK,MessageBoxIcon.Warning);
#endif
            Close();
        }
    }
}

