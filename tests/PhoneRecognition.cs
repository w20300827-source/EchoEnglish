using System;
using System.IO;
using System.Diagnostics;
using System.Text;
using System.Linq;
using EchoEnglish;
using SherpaOnnx;

class PhoneRecognition {
    static int Main(string[] args) { Paths.Initialize();Console.OutputEncoding=Encoding.UTF8;return Run(args); }
    static int Run(string[] args) {
        foreach(string kind in args){
            string path=Directory.GetDirectories("../.build/mobile","sherpa-onnx-"+kind+"*").Single()+"/";
            var c=Activator.CreateInstance<OfflineRecognizerConfig>();
            c.ModelConfig.NumThreads=3;
            c.ModelConfig.Provider="cpu";
            c.ModelConfig.Tokens=path+"tokens.txt";
            if(kind=="x-asr"){
                c.DecodingMethod="modified_beam_search";c.MaxActivePaths=4;
                c.ModelConfig.Transducer.Encoder=path+"encoder-epoch-99-avg-1.int8.onnx";
                c.ModelConfig.Transducer.Decoder=path+"decoder-epoch-99-avg-1.onnx";
                c.ModelConfig.Transducer.Joiner=path+"joiner-epoch-99-avg-1.int8.onnx";
            }else{
                c.ModelConfig.SenseVoice.Model=path+"model.int8.onnx";
                c.ModelConfig.SenseVoice.Language="auto";
                c.ModelConfig.SenseVoice.UseInverseTextNormalization=1;
            }
            var watch=Stopwatch.StartNew();
            using(var model=new OfflineRecognizer(c)){
                Console.WriteLine("{0} ready in {1} ms",kind,watch.ElapsedMilliseconds);
                foreach (var f in Directory.GetFiles("../.build","pcm*.raw").OrderBy(s=>s)){
                    var pcm=File.ReadAllBytes(f);
                    var a=new float[pcm.Length/2+6400];
                    for(int i=0;i<pcm.Length/2;i++)a[i+1600]=BitConverter.ToInt16(pcm,i*2)/32768f;
                    watch.Restart();
                    using(var stream=model.CreateStream()){
                        stream.AcceptWaveform(16000,a);
                        model.Decode(stream);
                        Console.WriteLine("{0} {1} ms -> {2}",Path.GetFileName(f),watch.ElapsedMilliseconds,stream.Result.Text);
                    }
                }
            }
        }
        return 0;
    }
}
