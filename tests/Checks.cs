using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using EchoEnglish;

// Fast regression checks without loading the language or audio models.
class Checks
{
    private static int count, errors;
    private static void Assert(bool ok,string reason)
    {
        count++;
        if (ok) return;
        Console.WriteLine("FAIL " + reason);
        errors++;
    }
    private static void Route(string expected,params string[] phrases)
    {
        foreach(string phrase in phrases)
        {
            string got=Coach.Detect(phrase,"auto");
            Assert(expected==got,phrase+" -> "+got+", expected "+expected);
        }
    }
    private static Details Rule(string s) { return new Details("translate",s,""); }

    static int Main()
    {
        Paths.Initialize();
        Console.OutputEncoding=Encoding.UTF8;
        Route("word","web coding","what does web coding mean?","web coding 这个单词是什么意思？","web coding 在不同的语境下有什么不同的意思？","什么是 web coding？","break down","How do you do? 这个短语的意思是什么？","Could you explain the meaning of sustainability?","adapt","charge","take off","present","apply for","what does record mean?","work out","define sound","get over it","make up for","run into","will","had","What is a framework?");
        Route("translate","这个 report 能改到下周五吗？","我很喜欢这里。","明天我要在家 work from home。","这些账单付完以后，我还想买个 keyboard。","我想学 web coding","我还不知道怎么用这个 app。","我想找人帮我改这个 PPT。","怎么用英文说我一会就到？","我准备 cancel 那个 appointment。","这个 project 已经完成了。");
        Route("correct","I am boring.","I'm boring.","I am bored.","I don't know.","He go to work by bus.","Can you lend me a hand?","I really like music.","Please close the door.","I am agree","What is the best way to learn English?","Where is the train station?","What time is it?","I am boring 这句语法正确吗？","I am so exciting 这样说对吗？","I have a headache.","I'm going home.","They come from Canada.","Thank you!","She don't speak English.","I don't care.","I'm sorry.","Long time no see.");
        Assert(Coach.Detect("web coding","correct")=="correct","manual override");
        Assert(Coach.Detect("你好吗","word")=="word","manual word");
        Assert(Conversation.Route("Pretty good.","exchange",false)=="exchange","greeting response");
        Assert(Conversation.Route("我想学 web coding","exchange",true)=="exchange","mixed chat");
        Assert(Conversation.Route("web coding","exchange",true)=="word","word in chat");
        Assert(Conversation.Route("hit the road 是什么意思？","exchange",true)=="word","explicit vocab");
        Assert(Conversation.Route("web coding","talk",true)=="talk","talk only");
        Assert(Conversation.Route("green tea","exchange",true)=="exchange","follow-up is not a definition");
        Assert(Conversation.Route("给我发个英文句子。","exchange",true)=="example","requested example");
        Assert(Conversation.Route("Please use it in a sentence.","exchange",true)=="example","follow-up example");
        Assert(Conversation.Route("再来一句英文。","exchange",true)=="example","another example");
        Assert(Conversation.Route("请用 hit the road 造个句子","exchange",true)=="example","example with term");
        Assert(Conversation.RequestedTerm("请用 hit the road 造个句子")=="hit the road","Chinese request");
        Assert(Conversation.RequestedTerm("Can you use web coding in a sentence?")=="web coding","English request");
        Assert(Conversation.RequestedTerm("Use it in a sentence.")=="","pronoun is not a term");
        Assert(Conversation.UsesTerm("We run every day.","run"),"phrase present");
        Assert(!Conversation.UsesTerm("I work for a startup.","art"),"avoid partial match");
        Assert(!Conversation.UsesTerm("I'm learning to code.","web coding"),"missing requested term");
        Assert(Conversation.Route("👋","exchange",true)=="talk","emoji");
        Assert(Conversation.Route("I go yesterday.","correct",true)=="correct","manual correction");
        Assert(Lessons.Find("I am boring.","correct","我想说自己觉得有点无聊。")[0]=="I'm a bit bored.","intent feeling");
        Assert(Lessons.Find("I am boring.","correct","我想自嘲我这个人没意思。")[0]=="I'm boring.","intent personality");
        Assert(Lessons.Find("I don't care.","correct","米饭还是面，我想客气说都可以。")[0]=="Either is fine with me.","polite intent");
        foreach(var phrase in new[]{"web coding","“web coding” 是什么意思？","What does web coding mean?","Could you explain the meaning of web coding?","请问 web coding 这个单词在不同的语境下有什么不同的意思？","web coding是什么意思，在不同语境下怎么用？"})
            Assert(Lessons.Find(phrase,"word","")!=null,"dictionary wrapper: "+phrase);
        Assert(Lessons.Find("我想学 web coding","word","")==null,"do not discard a mixed sentence");
        Assert(Lessons.Find("I am boring.","correct","我想自嘲") == null,"explicit context must reach the model");
        Assert(Lessons.Find("I'm not boring","correct","")==null,"negation lost");
        var items=Json.Decode<Dictionary<string,object>[]>(File.ReadAllText("lessons.json"));
        var seen=new HashSet<string>();
        foreach(var entry in items)
        {
            string kind=(string)entry["kind"];
            string[] inputs=Json.Decode<string[]>(Json.Encode(entry["input"]));
            string[] expected=Json.Decode<string[]>(Json.Encode(entry["fields"]));
            if(kind=="word"){
                string[] drill=Lessons.Find(expected[0],"practice","");
                Assert(drill!=null&&drill.Length>=4&&drill.Length%2==0,"practice examples "+expected[0]);
                if(drill!=null){
                    var examples=new HashSet<string>(new[]{expected[3],expected[6]});
                    for(int j=0;j+1<drill.Length;j+=2){
                        Assert(Conversation.UsesTerm(drill[j],expected[0]),"contains target "+drill[j]);
                        Assert(examples.Add(drill[j]),"new sentence "+drill[j]);
                        Assert(drill[j+1].Any(c=>c>=0x3400&&c<=0x9fff),"Chinese gloss "+drill[j]);
                    }
                }
            }
            foreach(var input in inputs)
            {
                var fields=Lessons.Find(input,kind,"");
                Assert(fields!=null && fields.SequenceEqual(expected),"lookup "+input);
                Assert(seen.Add(kind+input.ToLowerInvariant()),"duplicate "+input);
                Route(kind,input);
            }
        }
        var t=Rule("你能把明天上午十点的 meeting 改到下午三点吗？");
        Assert(t.Preserved("Could you move tomorrow's meeting from 10 a.m. to 3 p.m.?"),"AM/PM");
        Assert(t.Preserved("Can we move tomorrow's meeting from 10am to 3pm?"),"compact clock");
        Assert(t.Preserved("Could we move tomorrow's meeting from ten in the morning to three in the afternoon?"),"word clock");
        Assert(!t.Preserved("Can we change tomorrow's meeting to 3 p.m.?"),"missing start time");
        Assert(!t.Preserved("Can we change tomorrow's meeting from 10 p.m. to 3 a.m.?"),"AM/PM transposed");
        t=Rule("我晚上七点半要去接孩子，能改到六点吗？");
        Assert(t.Preserved("I have to pick up my kid at 7:30 tonight. Can we make it six instead?"),"two times");
        Assert(t.Preserved("I have to pick up my child at 7:30 p.m. Could we meet at 6?"),"PM");
        Assert(!t.Preserved("I have to pick up my kid at seven. Could we meet at six?"),"missing half");
        Assert(!t.Preserved("Could you change it to six?"),"missing time");
        t=Rule("她说她昨天没来，因为她错过了最后一班车。");
        Assert(t.Preserved("She said she didn't come yesterday because she missed the last bus."),"reported speech");
        Assert(!t.Preserved("She said she didn't make it because she missed the last bus."),"missing yesterday");
        Assert(!t.Preserved("She didn't come yesterday because she missed the last bus."),"missing she said");
        Assert(!t.Preserved("She said she didn't come yesterday since she caught the last bus."),"missed vs caught");
        Assert(!t.Preserved("She said she came yesterday because she missed the last bus."),"negation missing");
        t=Rule("你可以在下午三点之前把 report 发给我吗？");
        Assert(t.Preserved("Could you send me the report by 3 p.m.?"),"receiver");
        Assert(t.Preserved("Please email the report to me before 3 p.m."),"receiver at end");
        Assert(!t.Preserved("Do you mind if I send you the report by 3 p.m.?"),"reversed direction");
        Assert(!t.Preserved("Could you send me the report by 3 a.m.?"),"wrong delivery time");
        Assert(Rule("你能把链接发给我们吗？").Preserved("Could you send us the link?"),"plural recipient");
        var where=Rule("这个周末你想去哪里？");
        Assert(where.Preserved("Where would you like to go this weekend?"),"where");
        Assert(!where.Preserved("What do you want to do this weekend?"),"destination vs activity");
        Assert(!where.Preserved("Where do you want to go next weekend?"),"which weekend");
        Assert(!where.Preserved("What about going somewhere this weekend?"),"where vs suggestion");
        var afternoon=Rule("你明天下午想去哪里？");
        Assert(afternoon.Preserved("Where would you like to go tomorrow afternoon?"),"afternoon");
        Assert(!afternoon.Preserved("Where would you like to go tomorrow morning?"),"morning vs afternoon");
        Assert(!where.AllowsAlternative("Where shall we go this weekend?","What should we do this weekend?"),"destination in paraphrases");
        Assert(!Rule("周末你想干嘛？").Preserved("Where do you want to go this weekend?"),"activity vs destination");
        Assert(Rule("周末你想干嘛？").Preserved("What do you want to do this weekend?"),"activity");
        Assert(Rule("我们明天几点见？").Preserved("What time should we meet tomorrow?"),"time");
        Assert(!Rule("我们明天几点见？").Preserved("Where should we meet tomorrow?"),"time vs destination");
        Assert(!Rule("我们明天几点见面？").Preserved("What time is the meeting tomorrow?"),"meeting up vs a meeting");
        Assert(Rule("我们明天几点见面？").Preserved("What time are we meeting up tomorrow?"),"meeting up");
        Assert(!Rule("这件外套多少钱？").Preserved("How much is that?"),"lost item");
        Assert(!Rule("这件外套多少钱？").Preserved("How much is that jacket?"),"changed item");
        Assert(Rule("这件外套多少钱？").Preserved("How much does this jacket cost?"),"item price");
        Assert(Rule("我什么时候都行").Preserved("Any time works for me."),"open availability");
        Assert(Rule("买这个要多少钱？").Preserved("How much is this?"),"asking price");
        Assert(!Rule("买这个要多少钱？").Preserved("Should I buy it?"),"missing price");
        var clean=Rule("");
        Assert(!clean.AllowsAlternative("My flight was delayed.","I missed my flight."),"different events");
        Assert(!clean.AllowsAlternative("I need to pick up my child.","I have to pick up my daughter."),"invented gender");
        Assert(!clean.AllowsAlternative("I like coffee.","I have coffee every morning."),"invented time");
        Assert(!clean.AllowsAlternative("My rent is 2000 dollars a month.","I pay 1000 dollars a month in rent."),"changed amount");
        Assert(clean.AllowsAlternative("It costs 15 dollars.","It's $15."),"same amount");
        Assert(Rule("昨天晚上我加班了。").Preserved("I worked late last night."),"last night");
        Assert(Rule("我们周五去旅行。").Preserved("We're going on a trip on Friday."),"weekday");
        Assert(!Rule("我们周三见。").Preserved("See you at the wedding."),"weekday false positive");
        Assert(Rule("我今天一点都不困。").Preserved("I'm not at all tired today."),"a little");
        Assert(Rule("我只要一点水。").Preserved("I'd just like a little water."),"a little water");
        Assert(Rule("这是三点建议。").Preserved("Here are three suggestions."),"points");
        Assert(Rule("我们要讨论第三点。").Preserved("We should discuss the third point."),"third point");
        Assert(Rule("以后天气不好就别来了。").Preserved("In future, don't come if the weather's bad."),"day after tomorrow false positive");
        Assert(new Details("word","tomorrow","").Preserved("the next day"),"word ignored");
        Assert(new Details("correct","I went home yesterday.","我说的是上周").Preserved("I went home last week."),"intent priority");
        Console.WriteLine("{0} checks, {1} lessons, {2} failures.",count,items.Length,errors);
        return errors==0 ? 0 : 1;
    }
}

