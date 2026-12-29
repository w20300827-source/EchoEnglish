using System;
using System.Collections.Generic;
using System.Text;
using System.Diagnostics;
using System.Threading;
using EchoEnglish;
class ChatCheck{
 static int Main(string[] args){
    Console.OutputEncoding=Encoding.UTF8;
    Paths.Initialize();
    using(var server=new LocalModel()){
        var chat=new Conversation(server,new Coach(server));
        var timer=Stopwatch.StartNew();
        var token=CancellationToken.None;
        try{
            chat.Warm(token);
            Console.WriteLine("Ready {0} ms",timer.ElapsedMilliseconds);
            var history=new List<string[]>();
            history.Add(new[]{"","Hey, I'm Mia! How's your day going?"});
            var cases=args.Length>0?args:new[]{
                "I am boring.","Maybe. It's raining outside.","我喜欢在下雨天喝 green tea。","What kind of tea did I just mention?","再给我一句能跟读的英语。|example","web coding","I want to make a website for my dog.","Her name is Cookie.","What was her name?|talk","I go to the park yesterday.","我快到家了。","I have a headache."};
            foreach(var example in cases){
                var a=example.Split('|');
                var text=a[0];
                string mode=a.Length>1?a[1]:"exchange";
                timer.Restart();
                long first=-1;
                var r=chat.Send(text,mode,history.ToArray(),m=>{if(first<0)first=timer.ElapsedMilliseconds;},token);
                Console.WriteLine("{0}  {1}/{2}ms  {3}",text,first,timer.ElapsedMilliseconds,Json.Encode(r));
                if(String.IsNullOrWhiteSpace(r.reply)&&r.fields==null) return 1;
                history.Add(new[]{text,r.reply??r.fields[0],r.kind??"",r.fields==null?"":r.fields[0]});
                if(history.Count>6)history.RemoveAt(0);
            }
            return 0;
        }catch(Exception ex){Console.WriteLine(ex.ToString());return 1;}
    }
 }
}
