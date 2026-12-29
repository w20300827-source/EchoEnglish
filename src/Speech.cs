using System;
using System.IO;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using SherpaOnnx;

namespace EchoEnglish
{
    // Model paths are relative to the app directory, also when it has a Chinese parent path.
    internal sealed class Speech : IDisposable
    {
        private const string Ear = "models/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25/";
        private const string Mandarin = "zh_CN-xiao_ya-medium";
        private const string English = "en_US-ljspeech-medium";
        private const string ClearEnglish = "en_US-lessac-medium";
        private const string Classic = "kokoro-multi-lang-v1_0";
        private readonly Dictionary<string,byte[]> rendered = new Dictionary<string,byte[]>();
        private readonly Queue<string> recent = new Queue<string>();
        private int storedBytes;
        private readonly object earLock = new object(), voiceLock = new object();
        private OfflineRecognizer ear;
        private readonly Dictionary<string,OfflineTts> voices = new Dictionary<string,OfflineTts>();
        private bool disposed;

        public void PrepareEar()
        {
            lock (earLock)
            {
                if (disposed) throw new ObjectDisposedException("Speech");
                if (ear != null) return;
                Require(Ear, "conv_frontend.onnx", "encoder.int8.onnx", "decoder.int8.onnx", "tokenizer/vocab.json", "tokenizer/merges.txt");
                var c = Activator.CreateInstance<OfflineRecognizerConfig>();
                c.ModelConfig.Qwen3Asr.ConvFrontend = Ear + "conv_frontend.onnx";
                c.ModelConfig.Qwen3Asr.Encoder = Ear + "encoder.int8.onnx";
                c.ModelConfig.Qwen3Asr.Decoder = Ear + "decoder.int8.onnx";
                c.ModelConfig.Qwen3Asr.Tokenizer = Ear + "tokenizer";
                c.ModelConfig.Qwen3Asr.MaxTotalLen = 1024;
                c.ModelConfig.Qwen3Asr.MaxNewTokens = 280;
                c.ModelConfig.Qwen3Asr.Hotwords = "中英混合英语口语练习，保留说话者的语法。English, web coding, web development, meeting, deadline, project, feedback, bored, boring.";
                c.ModelConfig.NumThreads = Math.Min(3, Environment.ProcessorCount);
                c.ModelConfig.Provider = "cpu";
                ear = new OfflineRecognizer(c);
            }
        }

        private OfflineTts GetSpeaker(string name)
        {
            if (disposed) throw new ObjectDisposedException("Speech");
            OfflineTts speaker;
            if (voices.TryGetValue(name, out speaker)) return speaker;
            if(name==Classic)
            {
                string root="models/"+Classic+"/";
                Require(root,"model.onnx","tokens.txt","voices.bin","lexicon-us-en.txt","espeak-ng-data/en_dict");
                var k=Activator.CreateInstance<OfflineTtsConfig>();
                k.Model.Kokoro.Model=root+"model.onnx";
                k.Model.Kokoro.Tokens=root+"tokens.txt";
                k.Model.Kokoro.Voices=root+"voices.bin";
                k.Model.Kokoro.Lexicon=root+"lexicon-us-en.txt";
                k.Model.Kokoro.Lang="en-us";
                k.Model.Kokoro.DataDir=root+"espeak-ng-data";
                k.Model.NumThreads=Math.Min(3,Environment.ProcessorCount);
                k.Model.Provider="cpu";
                k.SilenceScale=.55f;
                speaker=new OfflineTts(k);
                voices[name]=speaker;
                return speaker;
            }
            string path = "models/vits-piper-" + name + "/";
            Require(path, name + ".onnx", "tokens.txt");
            var c = Activator.CreateInstance<OfflineTtsConfig>();
            c.Model.Vits.Model = path + name + ".onnx";
            c.Model.Vits.Tokens = path + "tokens.txt";
            if (name == Mandarin)
            {
                Require(path, "lexicon.txt", "date.fst", "number.fst", "phone.fst");
                c.Model.Vits.Lexicon = path + "lexicon.txt";
                c.RuleFsts = path + "date.fst," + path + "number.fst," + path + "phone.fst";
            }
            else
            {
                Require(path, "espeak-ng-data/en_dict");
                c.Model.Vits.DataDir = path + "espeak-ng-data";
            }
            c.Model.NumThreads = Math.Min(2, Environment.ProcessorCount);
            c.Model.Provider = "cpu";
            c.SilenceScale = 0.4f;
            speaker = new OfflineTts(c);
            voices[name] = speaker;
            return speaker;
        }

        public void PrepareVoice()
        {
            lock (voiceLock) { GetSpeaker(Classic); GetSpeaker(Mandarin); }
        }

        private static void Require(string root, params string[] files)
        {
            foreach (var file in files)
                if (!File.Exists(root + file)) throw new FileNotFoundException("语音组件不完整，请检查 " + root + file);
        }

        // A microphone frame is little-endian mono signed 16-bit PCM, at 16 kHz.
        public string Recognize(byte[] pcm)
        {
            if (pcm == null || pcm.Length < 6400 || pcm.Length > 32000 * 61 || pcm.Length % 2 != 0)
                throw new ArgumentException("请说一句完整的话，时长在 1 到 60 秒之间。");
            float peak = 0;
            // Give the recognizer a complete end of utterance even for a tightly
            // trimmed recording. Keep the original PCM intact for instant replay.
            const int lead=3200, tail=13600;
            var samples = new float[pcm.Length / 2 + lead + tail];
            for (int i = 0; i < pcm.Length / 2; i++)
            {
                samples[i + lead] = BitConverter.ToInt16(pcm, i * 2) / 32768f;
                peak = Math.Max(peak, Math.Abs(samples[i + lead]));
            }
            if (peak < 0.005f) throw new ArgumentException("没听到声音，请检查麦克风或靠近一点再说。");
            if (peak < 0.1f)
            {
                float gain = Math.Min(10f, 0.3f / peak);
                for (int i = 0; i < samples.Length; i++) samples[i] *= gain;
            }
            lock (earLock)
            {
                PrepareEar();
                using (var stream = ear.CreateStream())
                {
                    stream.AcceptWaveform(16000, samples);
                    ear.Decode(stream);
                    string text = Regex.Replace(stream.Result.Text ?? "", @"<\|[^|]*\|>", "").Trim();
                    if (!Regex.IsMatch(text, @"[\p{L}\d]"))
                        throw new ArgumentException("没听清这句话，请再说一次，或改用文字输入。");
                    return text;
                }
            }
        }

        internal static byte[] Wave(float[] samples, int sampleRate)
        {
            using (var s = new MemoryStream())
            using (var w = new BinaryWriter(s))
            {
                w.Write(Encoding.ASCII.GetBytes("RIFF"));
                w.Write(36 + samples.Length * 2);
                w.Write(Encoding.ASCII.GetBytes("WAVEfmt "));
                w.Write(16); w.Write((short)1); w.Write((short)1);
                w.Write(sampleRate); w.Write(sampleRate * 2);
                w.Write((short)2); w.Write((short)16);
                w.Write(Encoding.ASCII.GetBytes("data"));
                w.Write(samples.Length * 2);
                float peak = 0.1f;
                foreach (var x in samples) peak = Math.Max(peak, Math.Abs(x));
                float mul = Math.Min(2f, 0.94f / peak) * 32767;
                foreach (var x in samples) w.Write((short)(x * mul));
                return s.ToArray();
            }
        }

        // Keep the English voice at its original 24 kHz. Interpolate the 22.05 kHz
        // Mandarin parts of a bilingual note with a 160:147 polyphase filter.
        private static readonly float[,] Coefficients=MakeFilter();
        private static float[,] MakeFilter()
        {
            var table=new float[160,16];
            for(int p=0;p<160;p++){
                double sum=0;
                for(int k=0;k<16;k++){
                    double x=Math.PI*(k-7-p/160.0);
                    double w=x==0?1:(Math.Sin(x)/x)*(Math.Sin(x/8)/(x/8));
                    table[p,k]=(float)w;
                    sum+=w;
                }
                for(int k=0;k<16;k++)table[p,k]/=(float)sum;
            }
            return table;
        }
        private static float[] To24k(float[] input)
        {
            var result=new float[(int)Math.Round(input.Length*160.0/147)];
            for(int i=0;i<result.Length;i++){
                int p=(i*147)%160, start=(i*147)/160-7;
                float v=0;
                for(int k=Math.Max(0,-start);k<16&&start+k<input.Length;k++)
                    v+=input[start+k]*Coefficients[p,k];
                result[i]=v;
            }
            return result;
        }
        private void Cache(string key,byte[] wave)
        {
            // The same text is often played, bookmarked, then exported. Keep
            // synthesized sound in a bounded RAM cache, never microphone data.
            const int max=12*1024*1024;
            if(wave.Length>max)return;
            while(recent.Count>0&&(storedBytes+wave.Length>max||recent.Count>=48)){
                var old=recent.Dequeue();
                storedBytes-=rendered[old].Length;
                rendered.Remove(old);
            }
            recent.Enqueue(key); rendered.Add(key,wave);storedBytes+=wave.Length;
        }
        public byte[] Speak(string text, int speaker, float speed)
        {
            if (String.IsNullOrWhiteSpace(text) || text.Length > 400 || !Regex.IsMatch(text, @"[\p{L}\d]"))
                throw new ArgumentException("没有可以朗读的内容。");
            if (speaker < 0 || speaker > 3 || speed < 0.6f || speed > 1.5f || Single.IsNaN(speed))
                throw new ArgumentException("请检查语速和音色。");
            text = text.Replace('’', '\'').Replace('“',' ').Replace('”',' ').Replace('‘',' ')
                .Replace('「',' ').Replace('」',' ').Replace('—', ',').Replace('…','.').Trim();
            text = Regex.Replace(text, @"\s+", " ");
            lock (voiceLock)
            {
                if(disposed)throw new ObjectDisposedException("Speech");
                string key=speaker+"|"+speed.ToString("R",System.Globalization.CultureInfo.InvariantCulture)+"|"+text;
                byte[] wav;
                if(rendered.TryGetValue(key,out wav))return wav;
                var output = new List<float>();
                bool classic = speaker >= 2;
                int hz=classic?24000:22050;
                string english = classic ? Classic : speaker==1 ? ClearEnglish : English;
                // A word mentioned in a Chinese explanation must use an English voice.
                foreach (Match match in Regex.Matches(text, @"[A-Za-z][A-Za-z0-9, .?!'&:/%+\-]*|[^A-Za-z]+"))
                {
                    string chunk = match.Value.Trim();
                    if (!Regex.IsMatch(chunk, @"[\p{L}\d]")) continue;
                    bool zh = Regex.IsMatch(chunk, @"[\u3400-\u9FFF]");
                    var synth = GetSpeaker(zh ? Mandarin : english);
                    float factor = zh ? 1.02f : classic ? .9625f : 1.0f;
                    var a = synth.Generate(chunk, speed * factor, !zh && classic ? speaker - 2 : 0);
                    try
                    {
                        if (a == null || a.NumSamples < 200 || a.SampleRate != (zh ? 22050 : hz))
                            throw new InvalidOperationException("朗读失败，请重试。");
                        float[] data = hz!=a.SampleRate ? To24k(a.Samples) : a.Samples;
                        int start = 0, end = data.Length;
                        while (start < end && Math.Abs(data[start]) < 0.005f) start++;
                        while (end > start && Math.Abs(data[end-1]) < 0.005f) end--;
                        if (end <= start) continue;
                        if (output.Count > 0) output.AddRange(new float[hz/18]);
                        start = Math.Max(0,start-640);
                        end = Math.Min(data.Length,end+880);
                        output.AddRange(new ArraySegment<float>(data,start,end-start));
                    }
                    finally { if (a != null) a.Dispose(); }
                }
                if (output.Count < 100) throw new InvalidOperationException("没有生成声音，请重试。");
                wav=Wave(output.ToArray(),hz);
                Cache(key,wav);
                return wav;
            }
        }

        // Join normalized PCM segments into one portable audio lesson. The microphone
        // clip is never passed here, only the explanation and example sentences.
        public byte[] Export(string[] lines,int speaker,float speed,CancellationToken token)
        {
            if (lines==null || lines.Length==0 || lines.Length>64)
                throw new ArgumentException("请等待讲解完整生成后再保存。");
            using (var buffer=new MemoryStream())
            using (var writer=new BinaryWriter(buffer))
            {
                int total=0,hz=0;
                foreach (var s in lines)
                {
                    token.ThrowIfCancellationRequested();
                    total+=s.Length;
                    if (total>4000) throw new ArgumentException("讲解太长，请拆成两次练习。");
                    byte[] wav=Speak(s,speaker,speed);
                    if (buffer.Length==0) {hz=BitConverter.ToInt32(wav,24);writer.Write(wav);}
                    else
                    {
                        if(BitConverter.ToInt32(wav,24)!=hz)throw new InvalidDataException("音频采样率不一致。");
                        writer.Write(new byte[hz*3/5]); // 300 ms pause
                        writer.Write(wav,44,wav.Length-44);
                    }
                }
                writer.Write(new byte[hz*2/5]);
                buffer.Position=4;writer.Write((int)buffer.Length-8);
                buffer.Position=40;writer.Write((int)buffer.Length-44);
                return buffer.ToArray();
            }
        }

        public void Dispose()
        {
            lock (earLock) { disposed = true; if (ear != null) ear.Dispose(); ear = null; }
            lock (voiceLock) { foreach (var v in voices.Values) v.Dispose(); voices.Clear(); rendered.Clear(); recent.Clear(); storedBytes=0; }
        }
    }
}

