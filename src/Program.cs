using System;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Echo 英语")]
[assembly: AssemblyDescription("随口说一句，听懂地道英语。")]
[assembly: AssemblyProduct("Echo 英语")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace EchoEnglish
{
    static class Program
    {
        [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
        [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr handle, int n);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr handle);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr handle);
        [STAThread]
        public static void Main()
        {
            try
            {
                try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Paths.Initialize();
                bool first;
                string instance=@"Local\EchoEnglishPractice_0D69A9789F23";
#if PREVIEW
                instance+="_Testing";
#endif
                using (var single = new Mutex(true, instance, out first))
                {
                    if (!first)
                    {
                        var self = Process.GetCurrentProcess();
                        foreach (var p in Process.GetProcessesByName(self.ProcessName))
                        {
                            if (p.Id==self.Id || p.MainWindowHandle==IntPtr.Zero) continue;
                            if (IsIconic(p.MainWindowHandle)) ShowWindowAsync(p.MainWindowHandle,9);
                            SetForegroundWindow(p.MainWindowHandle);
                            break;
                        }
                        return;
                    }
                    OpenWindow();
                }
            }
            catch (Exception e)
            {
#if PREVIEW
                Environment.ExitCode=1;
#endif
                MessageBox.Show("无法打开 Echo 英语。请确保 app 文件夹与程序在一起，并已安装 Microsoft Edge WebView2。\n\n" +
                    e.Message,"Echo 英语",MessageBoxButtons.OK,MessageBoxIcon.Warning);
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void OpenWindow()
        {
            using (var window=new Desktop())
            {
                Application.Run(window);
#if PREVIEW
                // Application.Run can reset Environment.ExitCode on the way out.
                Environment.ExitCode=window.TestPassed?0:1;
#endif
            }
        }
    }
}

