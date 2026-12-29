using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;

namespace EchoEnglish
{
    // Editorial notes for common false friends, near synonyms and the practice examples.
    // Only complete source phrases are matched. Unrecognized intent goes to the model.
    internal static class Lessons
    {
        private sealed class Entry
        {
            public string kind {get;set;}
            public string[] input {get;set;}
            public string[] fields {get;set;}
            public string[] practice {get;set;}
        }

        private static readonly Lazy<Dictionary<string,string[]>> Examples =
            new Lazy<Dictionary<string,string[]>>(Read);
        private static Dictionary<string,string[]> Read()
        {
            var map=new Dictionary<string,string[]>(StringComparer.Ordinal);
            try
            {
                var entries=Json.Decode<Entry[]>(File.ReadAllText("lessons.json"));
                foreach(var entry in entries)
                {
                    if(entry.fields.Length!=(entry.kind=="word"?8:entry.kind=="correct"?6:5)||entry.fields.Any(String.IsNullOrWhiteSpace))continue;
                    foreach(var alias in entry.input){
                        map[Key(alias,entry.kind)]=entry.fields;
                        if(entry.kind=="word"&&entry.practice!=null&&entry.practice.Length%2==0)
                            map[Key(alias,"practice")]=entry.practice;
                    }
                }
            }
            catch(Exception){ map.Clear(); } // A missing phrasebook must not block free-form input.
            return map;
        }

        private static string Key(string input,string kind)
        {
            var t=input.Trim().ToLowerInvariant().Replace('’','\'').Replace('‘','\'');
            t=Regex.Replace(t,@"[。\.,，！？!?]+$","").Trim();
            if(kind=="word")
            {
                t=Regex.Replace(t,@"^(?:can you |could you |please )?explain (?:the )?meaning of ","");
                // Combine a definition request and an optional generic request for examples.
                t=Regex.Replace(t,@"(?<=意思|含义)[，,。？? ]*(?:它)?在不同(?:的)?语境(?:下|里|中)?(?:有)?(?:什么(?:不同的)?意思|怎么用|有哪些(?:不同)?含义|的用法)(?:啊|呢|吗)?$","");
                t=Regex.Replace(t,@"^(?:what does (?:the (?:word|term|phrase) )?|what is the meaning of |what is |what's |define |explain (?:the (?:word|phrase|term) )?)","",RegexOptions.IgnoreCase);
                t=Regex.Replace(t,@"\s+mean$","");
                t=Regex.Replace(t,@"^(?:请问|什么是|什么叫|帮我|能不能|可以|麻烦你|解释一下|解释下|解释|讲一下|讲讲|说说|我想问一下|查一下|我想知道|这个词|这个单词|这个短语|一下|[，, ])+","");
                t=Regex.Replace(t,@"\s*(?:这个单词|这个词组|这个词|这个短语|这个表达|在不同(?:的)?语境(?:下|里|中)?|[，, ])*(?:是什么意思|什么意思|怎么理解|怎么用|是啥意思|什么含义|的意思|的用法|有哪些意思|有哪些含义|有什么不同(?:的)?意思|有几种意思|是什么|的含义|是个什么意思|这个单词|这个词|这个短语|的不同用法)(?:啊|呀|呢|吗)?$","");
                t=t.Trim('“','”','"','\'','「','」',' ');
            }
            t=Regex.Replace(t,@"\s+"," ");
            t=Regex.Replace(t,@"(?<=[\u3400-\u9fff]) | (?=[\u3400-\u9fff])","");
            return kind+"|"+t;
        }
        public static string[] Find(string input,string kind,string context)
        {
            if(String.IsNullOrWhiteSpace(input)||input.Length>480)return null;
            string[] fields;
            if(!Examples.Value.TryGetValue(Key(input,kind),out fields))return null;
            if(String.IsNullOrWhiteSpace(context))return fields;
            if(kind!="correct"||context.Length>70||Regex.IsMatch(context,"并不|不想|不是|不是说|不要|没觉得|不要说|不觉得|否定|[？?]"))return null;
            // Narrow disambiguations for two common false friends. Do not
            // substitute them in questions or in unrelated role-play contexts.
            var key=Key(input,kind);
            if(key=="correct|i am boring"||key=="correct|i'm boring")
            {
                if(Regex.IsMatch(context,@"自嘲|我是个|我是一个|我这个人|让别人|让人|很没趣的人|没有趣的人") && Regex.IsMatch(context,"没趣|无趣|无聊|没意思|枯燥"))
                    return new[]{"I'm boring.","自然","如果在自嘲自己没趣，原句就能表达这个意思。换成 bored 会变成你自己感到无聊。","I'm not the most interesting person.","这句说得更委婉，适合带点自嘲的语气。",fields[5]};
                if(Regex.IsMatch(context,@"(?:现在|自己|有点|感到|感觉|觉得).{0,6}无聊")&&!Regex.IsMatch(context,"电影|事情|工作|这本|课|他|她|昨天|之前|以后"))
                {
                    bool mild=Regex.IsMatch(context,"有点|有一点|有些");
                    return new[]{mild?"I'm a bit bored.":"I'm bored.","含义","你在说自己此刻的感受，用 bored。原句里的 boring 描述的是你给别人的感觉。",mild?"I'm feeling a little bored.":"I feel bored.","用 feel 更明确地说出自己的感受。",fields[5]};
                }
            }
            if((key=="correct|i don't care"||key=="correct|i do not care")&&Regex.IsMatch(context,"都可以|都行|都好|均可")&&Regex.IsMatch(context,"两|还是|二选一"))
                return new[]{"Either is fine with me.","含义","两种选择你都能接受，用 either 表达很友好。原句语法没错，但对方可能会觉得你不想理会这个问题。","I'm happy with either one.","这句听起来更积极，表示两种选择你都满意。",fields[5]};
            return null;
        }
    }
}

