using System;
using System.IO;
using System.Diagnostics;
using System.Text;
using EchoEnglish;

internal class AudioCheck
{
    static int Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;
        Paths.Initialize();
        return Check(args);
    }

    static byte[] To16k(byte[] wav)
    {
        int rate = BitConverter.ToInt32(wav,24);
        int start = 12;
        while (start < wav.Length-8 && Encoding.ASCII.GetString(wav,start,4)!="data") start += 8+BitConverter.ToInt32(wav, start+4);
        int n = BitConverter.ToInt32(wav,start+4)/2;
        start+=8;
        byte[] samples = new byte[(int)(n * (16000.0 / rate)) * 2];
        for (int i=0; i<samples.Length/2; i++)
        {
            double pos = i*(rate / 16000.0);
            int j = (int)pos;
            short a=BitConverter.ToInt16(wav,start+j*2), b=BitConverter.ToInt16(wav,start+Math.Min(j+1,n-1)*2);
            short v=(short)(a+(b-a)*(pos-j));
            samples[2*i]=(byte)v; samples[2*i+1]=(byte)(v>>8);
        }
        return samples;
    }

    static int Check(string[] args)
    {
        using(var s = new Speech())
        {
            var timer=Stopwatch.StartNew();
            s.PrepareEar();
            Console.WriteLine("ASR load {0} ms",timer.ElapsedMilliseconds);
            if (args.Length > 0 && args[0] == "decode")
            {
                foreach (var f in Directory.GetFiles("../.build", "sample-*.wav"))
                {
                    timer.Restart();
                    string text=s.Recognize(To16k(File.ReadAllBytes(f)));
                    Console.WriteLine("{0} {1}ms -> {2}",Path.GetFileName(f),timer.ElapsedMilliseconds,text);
                }
                return 0;
            }
            timer.Restart();
            s.PrepareVoice();
            Console.WriteLine("TTS load {0} ms",timer.ElapsedMilliseconds);
            string[] texts = args.Length > 0 ? args : new[]{
                "1|Web coding.",
                "1|I am boring.",
                "1|I am bored.",
                "1|今天我有个 morning meeting。",
                "1|这个周末你想去哪里？",
                "1|我想学 web coding。",
                "1|I was late because I missed the bus.",
                "1|这个词在不同的场合是什么意思？",
                "1|I'm learning how to build websites.",
                "1|我今天有个 deadline，但是还没做完。",
                "0|Could we move our meeting to tomorrow afternoon?",
                "1|我想说自己觉得有点无聊。"
            };
            int count=0;
            foreach (string line in texts)
            {
                var pair=line.Split('|');
                int voice = int.Parse(pair[0]);
                timer.Restart();
                byte[] wav=s.Speak(pair[1],voice,0.97f);
                long tts=timer.ElapsedMilliseconds;
                File.WriteAllBytes("../.build/sample-"+count+".wav",wav);
                timer.Restart();
                string transcript=s.Recognize(To16k(wav));
                Console.WriteLine("{0} {1}ms / {2}ms ({3:F1}s) {4} -> {5}",count++,tts,timer.ElapsedMilliseconds,(wav.Length-44)/44100.0,pair[1],transcript);
                if(wav.Length < 4000 || transcript.Length==0) return 1;
            }
            try { s.Recognize(new byte[32000]); return 1; } catch(ArgumentException){}
            return 0;
        }
    }
}

