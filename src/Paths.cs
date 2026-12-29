using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;

namespace EchoEnglish
{
    internal static class Paths
    {
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool SetDllDirectory(string path);
        public static string Root;
        public static void Initialize()
        {
            Root = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app");
            if (!Directory.Exists(Root)) Root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "../app"));
            Directory.SetCurrentDirectory(Root);
            var nativeDir = Path.Combine(Root, "native");
            SetDllDirectory(nativeDir);
            AppDomain.CurrentDomain.AssemblyResolve += (sender, args) => {
                string name = new AssemblyName(args.Name).Name;
                if (name == "sherpa-onnx" || name == "Microsoft.Web.WebView2.Core" || name == "Microsoft.Web.WebView2.WinForms")
                    return Assembly.LoadFrom(Path.Combine(nativeDir, name + ".dll"));
                return null;
            };
        }
    }
}

