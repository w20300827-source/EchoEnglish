using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace EchoEnglish
{
    // A small set of verifiable claims that are easy to lose while paraphrasing.
    // These checks are deliberately narrow, not a general semantic equivalence test.
    internal sealed class Details
    {
        private sealed class Detail
        {
            internal string Hint;
            internal Regex Pattern;
        }
        private readonly List<Detail> items = new List<Detail>();
        private static readonly string[] Days = {"Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"};
        private static readonly string[] HourWords = {"midnight","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve"};
        private const RegexOptions Ignore = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
        private static readonly Regex ChineseTime = new Regex(@"(?<![一二三四五六七八九十两\d])(?<hour>二十[一二三]?|十[一二三四五六七八九]?|[一二三四五六七八九两零]|\d{1,2})(?:点(?:(?<m>半|一刻|三刻)|(?<min>\d{1,2})分?)?|[:：](?<min>\d{2}))(?![一二三四五六七八九十零\d])");
        private void Add(string hint, string pattern)
        {
            if(!items.Any(i=>i.Hint==hint))items.Add(new Detail{Hint=hint,Pattern=new Regex(pattern,Ignore)});
        }
        private static int Number(string t)
        {
            int n;
            if(Int32.TryParse(t,out n))return n;
            t=t.Replace('两','二');
            var tens=t.Split('十');
            if(tens.Length==2)return (tens[0].Length==0?1:Number(tens[0]))*10+(tens[1].Length==0?0:Number(tens[1]));
            return "零一二三四五六七八九".IndexOf(t);
        }
        private void Clock(Match match,string text)
        {
            string raw=match.Value;
            int hour=Number(match.Groups["hour"].Value);
            if(hour<0||hour>23) return;
            int minute=0;
            string before=text.Substring(0,match.Index);
            string after=text.Substring(match.Index+match.Value.Length);
            if(match.Groups["min"].Success)minute=Number(match.Groups["min"].Value);
            if(minute>59)return;
            if(match.Groups["m"].Success)
                minute=match.Groups["m"].Value=="半"?30:match.Groups["m"].Value=="一刻"?15:45;
            if (minute==0 && raw.EndsWith("点"))
            {
                // 一点 can mean "a little", 三点 can mean "three points".
                if(Regex.IsMatch(after,@"^(?:儿|东西|建议|理由|看法|意见|问题|水|钱|事情|五|多的|小|点|半的|几|原因|不同|区别|好处|要求|想法|时间|都不|也不|也没|都没)"))return;
                if(hour==1 && !Regex.IsMatch(before,@"(?:下午|凌晨|中午|晚上|改到|挪到|今天|明天|星期.|周.|午后|上午|早上|约在)$")&&!after.StartsWith("钟"))return;
                if(hour!=1 && !Regex.IsMatch(before,@"(?:约|到|在|从|改|定|是|早|晚|上|午|天|后|至|和|前|周.|星期.|需要|我们|我|你|他|她|[,:，：])$") &&
                    !Regex.IsMatch(after,@"^(?:钟|多|以前|之前|以后|之后|开始|左右|出发|见|到|就|半|整|开会)"))return;
            }
            int h=hour%12==0?12:hour%12;
            string spec=hour+":"+minute.ToString("00");
            string period=null, marker=null;
            if(hour!=12&&hour<=12)
            {
                if(Regex.IsMatch(before,@"(?:凌晨|清晨|早上|早晨|上午|今早|明早|昨早)\s*$")||Regex.IsMatch(after,@"^\s*a\.?m\b",Ignore))
                {
                    period=" a.m.";
                    marker=@"\bmorning\b|a\.?m\b";
                }
                else if(Regex.IsMatch(before,@"(?:下午|晚上|今晚|昨晚|明晚|夜里|傍晚|中午)\s*$")||Regex.IsMatch(after,@"^\s*p\.?m\b",Ignore))
                {
                    period=" p.m.";
                    marker=@"\b(?:afternoon|evening|tonight|night)\b|p\.?m\b|\b"+(hour+12)+@":[0-5]\d";
                }
            }
            var names=HourWords[h]+"|0?"+h+(hour!=h?"|"+hour:"")+(period==" p.m."?"|"+(hour+12):"")+(h==12?"|noon|midnight":"");
            string possible=@"\b(?:"+names+@")(?=\b|[ap]\.?m\b)";
            if(minute!=0)
            {
                string m=minute.ToString("00")+(minute==30?"|thirty":minute==15?"|fifteen":minute==45?"|forty[- ]five":"");
                string tail=possible+@"[\s:.\-]+(?:"+m+@")(?=\b|[ap]\.?m\b)";
                if(minute==30 || minute==15)tail+="|"+(minute==30?"half":"quarter")+@"\s+(?:past\s+)?"+possible;
                if(minute==45)tail+=@"|quarter (?:to|of) (?:the )?(?:"+HourWords[h%12+1]+"|"+(h%12+1)+@")\b";
                possible=tail;
            }
            // For uncommon minute values prefer a hint, since "ten past" and digit forms both work.
            if(period!=null)
            {
                // Do not let a different hour's AM/PM qualify this clock.
                string wrong=period==" p.m."?"a":"p";
                possible="(?:"+possible+@")(?!(?::00)?\s*"+wrong+@"\.?m\b)";
                Add(spec+period, "^(?=.*(?:"+marker+@")).*(?:"+possible+")");
            }
            else Add(raw+" ("+spec+")",minute%15==0?possible:".");
        }

        internal Details(string goal,string input,string context)
        {
            if(goal=="word" || !String.IsNullOrWhiteSpace(context))return;
            var text=input.Trim();
            Action<string,string,string> keep=(source,hint,expression)=>{
                if(Regex.IsMatch(text,source,Ignore)) Add(hint,expression);
            };
            keep(@"昨天(?!晚上|夜里)|昨日|昨早|\byesterday\b","yesterday",@"\byesterday\b|the (?:previous )?day before\b");
            keep(@"明天|明日|明早|明晚|\btomorrow\b","tomorrow",@"\btomorrow\b|the (?:next|following) day\b");
            keep(@"明天下午","tomorrow afternoon",@"\bafternoon\b|\bp\.?m\b|\b(?:1[3-7]):[0-5]\d");
            keep(@"(?:我们|咱们)[^，。？!！?]{0,15}(?:几点|什么时候)[^，。？!！?]{0,10}(?:见面|碰面|见[？? ]|见$)","我们见面 (we meet)",@"\bwe\b.*\b(?:meet(?:ing)?|see|catch(?:ing)? up|get(?:ting)? together)\b");
            keep(@"这(?:一)?(?:个|件|双|条|杯|份|本|把|张|瓶|顶|台|款|辆|只)[^，。？!！?]{0,16}多少钱","眼前这件 (this / these)",@"\b(?:this|these)\b");
            keep(@"(?:这|那)(?:一)?件外套","外套 (jacket / coat)",@"\b(?:jacket|coat|outerwear)\b");
            keep(@"(?<!以|然|最)后天(?!气)","the day after tomorrow",@"day after tomorrow|in (?:two|2) days");
            keep(@"前天(?!气)","the day before yesterday",@"day before yesterday|(?:two|2) days ago");
            keep(@"昨晚|昨天晚上|昨天夜里|\blast night\b","last night",@"last (?:night|evening)|yesterday (?:night|evening)|night before");
            keep(@"今晚|今天晚上","tonight",@"tonight|this evening|p\.?m\b");
            keep(@"上周|上星期|上个星期","last week",@"last |previous |week before");
            keep(@"下周|下星期|下个星期","next week",@"next |following |week after");
            keep(@"周末","weekend",@"\bweekends?\b|\bSaturday and Sunday\b");
            keep(@"这(?:个)?周末|本周末","this weekend",@"\b(?:this|coming|upcoming) weekend\b|\bSaturday and Sunday\b");
            if(!Regex.IsMatch(text,@"不管|无论|不论|随便|哪都|哪儿都|哪里都|什么时候都|想去哪(?:儿|里)?就|没多少|赚多少|存多少|借多少|花多少")){
                keep(@"(?:去|到|在|住|从|往)(?:哪儿|哪里|哪[个座家]?(?:地方|城市|餐厅)|哪(?=[吗呢呀啊了?？。 ]|$)|什么地方)","问地点 (where)",@"\b(?:where|which|what (?:place|city|restaurant|destination))\b");
                keep(@"什么时候|几点(?:钟)?(?:见|走|出发|开始|结束|开|关|到|回来|回家|了|[？?]|$)","问时间 (when / what time)",@"\b(?:when|what time|which time|what day|what date|how soon|how early|how late)\b");
                keep(@"(?:想|要|打算|准备)(?:去)?(?:做什么|干什么|干嘛)(?:呢|呀|啊|吗)?[。！？?! ]*$","问活动 (what to do)",@"\b(?:what|anything|something|plans?)\b");
                keep(@"(?:多少[钱块]|什么价(?:格|钱))","问价钱 (how much)",@"\b(?:how much|cost\w*|price\w*|rate\w*|charge\w*|how expensive)\b");
            }
            keep(@"上个月|上月|\blast month\b","last month",@"last month|previous month|month before");
            keep(@"下个月|下月|\bnext month\b","next month",@"next month|following month|month after");
            keep(@"(?:错过|没赶上|未赶上|没能赶上|没搭上).{0,9}(?:车|飞机|航班|地铁|船)|\bmissed (?:my |his |her |the |our |their )?(?:last )?(?:bus|train|flight|plane)\b",
                "没赶上交通工具 (missed)",@"\bmiss(?:ed|es|ing)?\b|\b(?:not|n['’]t|didn['’]t|couldn['’]t|unable to) (?:catch|make|get|take)\b|\btoo late (?:for|to)\b");
            keep(@"(?:没能|没有|未能|无法|不能|没)来[，,。！？]|(?:没能|没有|未能|无法|不能|没)来$","没能来 (didn't come / couldn't make it)",
                @"\b(?:not|never|unable|absent|failed|no|neither|missed (?:the )?(?:class|meeting|event|party))\b|\w+n['’]t\b");
            keep(@"(?<!儿子)(?<!女儿)(?:去)?接(?:我的|我家)?孩子","接孩子 (pick up my child / kid)",@"\b(?:kids?|child|children|baby|little ones?)\b");
            keep(@"(?:航班|飞机|火车|高铁).{0,5}(?:晚点|延误)","交通工具延误 (delayed / late)",@"\b(?:delay\w*|late|behind schedule|pushed back|held up)\b");
            keep(@"你[^。！？,，]{0,35}(?:发给我|给我发|寄给我|传给我|发我)(?!们)","你发给我 (you send it to me)",
                @"\b(?:you|please)\b.{0,60}\b(?:send|mail|email|forward|text|share|pass|get|give|ship|deliver)\w*\b.{0,70}\bme\b|\bI\b.{0,60}\bfrom you\b|^(?:send|mail|email|forward|text|share|pass)\b.{0,65}\bme\b");
            keep(@"(?:得先|要先|先去|请先)(?:去|到|把|在|做|问|看|回|等|买|说|找|吃|跟|拿|超市|商店|银行)","先 (first)",@"\b(?:first|before|start by|on the way|ahead of)\b");
            if(Regex.IsMatch(text,@"(?:她说|他说|他们说|我说|她告诉我|他告诉我)"))
                keep(@"^(?:她说|他说|他们说|我说|她告诉我|他告诉我)","保留说话人和转述 (said / says / told)",@"\b(?:said|say|says|telling|told|explained|mentioned|reported|claimed|asked|according|thinks?|thought|was like|wrote|texted|let me know)\b");
            foreach(Match m in Regex.Matches(text,@"(?:周|星期|礼拜)([一二三四五六日天])"))
            {
                int i="日一二三四五六".IndexOf(m.Groups[1].Value);
                string day=Days[Math.Max(0,i)];
                Add(day,@"\b(?:"+day+@"s?|"+day.Substring(0,3)+@"\.?)\b");
            }
            foreach(var day in Days)keep(@"\b"+day+@"s?\b",day,@"\b(?:"+day+@"s?|"+day.Substring(0,3)+@"\.?)\b");
            foreach(Match m in ChineseTime.Matches(text))Clock(m,text);
        }
        public string Reminder
        {
            get { return items.Count==0?"":"\n两种英文都要保留这些信息，不得省略或互换时间："+String.Join("、",items.Select(x=>x.Hint)); }
        }
        public bool Preserved(string sentence) { return items.All(x=>x.Pattern.IsMatch(sentence)); }
        // Optional paraphrases are omitted if they introduce a conflicting event
        // or unsupported details. The main sentence can still stand on its own.
        public bool AllowsAlternative(string first,string alternative)
        {
            if(!Preserved(alternative))return false;
            Func<string,string,bool> has=(line,pattern)=>Regex.IsMatch(line,@"\b(?:"+pattern+@")\b",Ignore);
            if(has(first,@"flight|plane|bus|train|ride")&&has(first,@"delayed|late|pushed back") &&
                !has(first,@"miss\w*|cancel\w*") && has(alternative,@"miss\w*|cancel\w*|stuck"))return false;
            if(has(first,@"missed")&&has(first,@"flight|plane|bus|train|ride|subway") &&
                has(alternative,@"caught|boarded|made it (?:onto|on|to)"))return false;
            if(has(first,@"kid|child|children|kids")&&!has(first,@"sons?|daughters?|boys?|girls?") &&
                has(alternative,@"sons?|daughters?|boys?|girls?"))return false;
            if(has(first,@"reschedule\w*|postpone\w*|push\w* back|move\w*") &&
                !has(first,@"cancel\w*") && has(alternative,@"cancel\w*"))return false;
            foreach(Match n in Regex.Matches(first,@"(?<![:.])\b\d{2,}\b(?![:.]\d)"))
                if(!has(alternative,n.Value))return false;
            foreach(string newFact in new []{"morning","tonight","every day","yesterday","tomorrow","always","never"})
                if(has(alternative,newFact)&&!has(first,newFact))return false;
            return true;
        }
        public string Missing(string sentence)
        {
            return String.Join("、",items.Where(x=>!x.Pattern.IsMatch(sentence)).Select(x=>x.Hint));
        }
    }
}

