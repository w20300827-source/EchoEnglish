using System;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.IO;
using EchoEnglish;

class CoachCheck
{
    static int Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;
        Paths.Initialize();
        using (var server = new LocalModel())
        {
            var c = new Coach(server);
            var timer = Stopwatch.StartNew();
            try
            {
                c.Warm(CancellationToken.None);
                Console.WriteLine("warm {0} ms",timer.ElapsedMilliseconds);
                foreach (var line in args)
                {
                    var parts = line.Split('|');
                    string mode = parts.Length > 1 ? parts[1] : "auto";
                    string context = parts.Length > 2 ? parts[2] : "";
                    Console.WriteLine(parts[0]+" ["+Coach.Detect(parts[0],mode)+"]");
                    timer.Restart();
                    long first = -1;
                    var result = c.Analyze(parts[0],mode,context,(k,arr) => { if (first < 0) first = timer.ElapsedMilliseconds; }, CancellationToken.None);
                    Console.WriteLine("{0} / {1} ms {2}",first,timer.ElapsedMilliseconds,Json.Encode(result));
                }
                return 0;
            }
            catch(Exception e)
            {
                Console.WriteLine(e);
                return 1;
            }
        }
    }
}

