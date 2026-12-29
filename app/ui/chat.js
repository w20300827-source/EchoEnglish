'use strict';
(()=>{
  const scroll=$('chatScroll'), log=$('messages'), input=$('chatText'), send=$('chatSend');
  const menus=['chatMenu','learnMenu','attachMenu','emojiList'].map($);
  const papers=['mint','sky','peach','lilac'];
  const options={learn:true,translate:false,paper:'mint',...read('conversationOptions',{})};
  const welcome=()=>({id:freshId(),hello:true,time:Date.now(),text:'',reply:"How's your day going so far?",chinese:'你今天过得怎么样？',complete:true});
  const welcomeKey='chatWelcome',rowsKey='conversation';
  let greeting=read(welcomeKey,null)||welcome();
  let rows=read(rowsKey,[]);
  if(!Array.isArray(rows))rows=[];
  rows=rows.filter(r=>r&&r.id&&r.text&&(r.reply||r.fields)).slice(-300);
  let run=null,recognizer=null,saving=null,phase='idle',attachment=null,manual='',prefetch=null;
  let hits=[],hit=-1,wasSticky=true,topic=0,drawing=false;
  const sound=new Narrator(nowPlaying,notice);
  const records=new Map(),clips=new Map(),waves=new Map(),barNodes=new Map(),tipButtons=new Map();
  const rates=[.65,.8,1,1.15,1.3];
  const clockText=t=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
  const elapsed=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
  function save(){
    if(!prefs.save)return;
    const stable=rows.filter(r=>!r.temp&&(r.reply||r.fields)).slice(-300).map(r=>{
      const {id,text,time,reply,chinese,mode,kind,fields,example,reviewed,voice,after}=r;
      return {id,text,time,reply,chinese,mode,kind,fields,example,reviewed,voice,after};
    });
    write(rowsKey,stable);write(welcomeKey,greeting);
  }
  function status(){
    const state=phase!=='idle'?'mic':run?'writing':modelState;
    $('partnerInfo').dataset.state=state;
    $('chatStatus').textContent=state==='mic'?'正在听…':state==='writing'?(run.row.reply?'正在整理讲解…':'正在输入…'):
    state==='ready'?'在线 · 美式英语':state==='web'?'请打开桌面版':state==='offline'?'本机模型未就绪':'正在准备本地语伴…';
  }
  function sync(){
    const on=prefs.autoplay!=='off';
    $('chatAuto').setAttribute('aria-checked',String(on));
    setIcon($('chatAuto').querySelector('i'),on?'volume':'mute');
    $('chatAuto').title=on?'关闭自动朗读':'打开自动朗读';
    $('learnSwitch').setAttribute('aria-checked',String(options.learn));
    $('learnSwitch').querySelector('span').textContent=options.learn?'边聊边学':'只聊天';
    $('learnSwitch').title='选择聊天方式';
    setIcon($('learnSwitch').querySelector('i'),options.learn?'spark':'chat');
    show($('learnMode').lastElementChild,options.learn);
    show($('talkMode').lastElementChild,!options.learn);
    $('showBilingual').setAttribute('aria-checked',String(options.translate));
    $('chatWall').dataset.bg=papers.includes(options.paper)?options.paper:'mint';
    for(const b of $('papers').querySelectorAll('button[data-bg]'))b.setAttribute('aria-pressed',String(b.dataset.bg===options.paper));
    for(const r of document.querySelectorAll('.chat-rate'))r.textContent=prefs.rate+'×';
    sound.rate(prefs.rate);
    write('conversationOptions',options);
    status();
  }
  function hideMenus(){
    menus.forEach(m=>show(m,false));
    $('chatMore').setAttribute('aria-expanded','false');
  }
  function menu(button,panel){
    $(button).onclick=()=>{
      const visible=$(panel).hidden;
      hideMenus();show($(panel),visible);
      $(button).setAttribute('aria-expanded',String(visible));
    };
  }
  menu('addToChat','attachMenu');menu('chatMore','chatMenu');menu('learnSwitch','learnMenu');menu('emoji','emojiList');
  document.addEventListener('pointerdown',e=>{
    if(page==='chat'&&!e.target.closest('.chat-menu,#addToChat,#chatMore,#learnSwitch,#emoji'))hideMenus();
  });
  function bottom(){scroll.scrollTop=scroll.scrollHeight;wasSticky=true;show($('jumpDown'),false);}
  function nearBottom(){return scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop < 88;}
  scroll.onscroll=()=>{wasSticky=nearBottom();show($('jumpDown'),!wasSticky);};
  $('jumpDown').onclick=bottom;
  new ResizeObserver(()=>{if(page==='chat'&&wasSticky)bottom();}).observe(scroll);
  function jumpIfNeeded(stuck){if(stuck&&page==='chat')bottom();}
  function day(t){const d=new Date(t);return [d.getFullYear(),d.getMonth(),d.getDate()].join('-');}
  function dayName(t){
    const previous=new Date();previous.setDate(previous.getDate()-1);
    return day(t)===day(Date.now())?'今天':day(t)===day(previous)?'昨天':new Date(t).toLocaleDateString('zh-CN',{month:'long',day:'numeric',year:new Date(t).getFullYear()===new Date().getFullYear()?undefined:'numeric'});
  }
  function stamp(t,own=false){
    const e=el('span','stamp',clockText(t));e.title=new Date(t).toLocaleString('zh-CN');
    if(own)e.append(icon('double'));return e;
  }
  function waveBars(host,bars){
    const n=bars.length;
    const frag=document.createDocumentFragment();
    for(let i=0;i<n;i++){
      const b=el('b');b.style.height=bars[i]+'px';frag.append(b);
    }
    host.replaceChildren(frag);
  }
  const waveKey=(key)=>key.startsWith('user-')?key:key+'-'+prefs.accent;
  async function measure(key,blob){
    const cacheKey=waveKey(key);
    if(!waves.has(cacheKey)){
      const buf=await blob.arrayBuffer();
      const samples=new Int16Array(buf,44);
      const hz=new DataView(buf).getUint32(24,true);
      if(!hz||!records.has(key.slice(key.indexOf('-')+1)))return;
      const bars=[],step=Math.max(1,Math.floor(samples.length/49));
      for(let i=0;i<49;i++){
        let peak=0;
        for(let k=i*step;k<(i+1)*step&&k<samples.length;k+=3)peak=Math.max(peak,Math.abs(samples[k]));
        bars.push(peak);
      }
      const max=Math.max(100,...bars);
      waves.set(cacheKey,{bars:bars.map(p=>Math.round(3+21*Math.pow(p/max,.61))),seconds:samples.length/hz});
    }
    const node=barNodes.get(key);
    if(!node||!node.root.isConnected)return;
    const data=waves.get(cacheKey);
    waveBars(node.meter,data.bars);node.seconds=data.seconds;
    node.time.textContent=elapsed(Math.max(1,Math.round(data.seconds)));
    if(sound.active)sound.notify(sound.active);
  }
  function voiceWidget(row,own){
    const key=(own?'user-':'mia-')+row.id;
    const box=el('div','voice-widget');
    const control=btn('voice-go',own?'听自己的录音':'听 Mia 的语音','play',()=>playMessage(row,own),true);
    const col=el('div','wave-detail'),meter=el('div','wave-meter'),time=el('span','wave-time','听语音');
    const info=waves.get(waveKey(key));
    waveBars(meter,info?.bars||Array.from({length:49},(_,i)=>Math.round(4+14*Math.abs(Math.sin((i+4)*2.42)*Math.cos(i*.49))+3*Math.cos(i*.41))));
    if(info)time.textContent=elapsed(Math.max(1,Math.round(info.seconds)));
    col.append(meter,time);box.append(control,col);
    if(!own){
      const rate=btn('chat-rate',prefs.rate+'×',null,()=>{
        prefs.rate=rates[(rates.indexOf(prefs.rate)+1)%rates.length];syncPrefs();
      });
      rate.title='调整语速';rate.setAttribute('aria-label','调整语速');box.append(rate);
    }
    meter.onclick=e=>{
      const now=sound.active;
      if(!now?.audio||now.units[now.index]?.id!==key||!Number.isFinite(now.audio.duration)){playMessage(row,own);return;}
      const rect=meter.getBoundingClientRect();
      now.audio.currentTime=now.audio.duration*Math.max(0,Math.min(.999,(e.clientX-rect.left)/rect.width));
    };
    barNodes.set(key,{root:box,control,meter,time,seconds:info?.seconds});
    return box;
  }
  function playMessage(row,own=false){
    const key=(own?'user-':'mia-')+row.id;
    if(sound.active?.units[sound.active.index]?.id===key){sound.toggle();return;}
    if(own&&!clips.has(row.id)){notice('本次录音已释放，文字仍可查看。');return;}
    const unit=own?{blob:clips.get(row.id),id:key,label:'原声'}:{text:row.reply,id:key,label:'英文回复'};
    play([unit],key,own?1:prefs.rate);
  }
  function play(units,scope,speed=prefs.rate,waiting=false){
    stopAudio();sound.stop();
    if(!units.length)return;
    return sound.start(units,{speaker:prefs.accent,speed,scope,waiting});
  }
  function tipUnits(row,scope){
    if(!row.fields)return [];
    const group='tip-'+row.id;
    const full=scope!=='en';
    const units=spoken(row,scope);
    if(row.reply && full && row.kind!=='word')units.unshift({text:row.fields[1]==='自然'?'你的原句很自然。':'你的话可以这样说。',label:'讲解'});
    return units.map(u=>({...u,id:group}));
  }
  function whole(row,scope='all'){
    const list=row.reply?[{id:'mia-'+row.id,text:row.reply,label:'Mia 的回复'}]:[];
    // Keep a natural exchange short. Corrections and translations are fully voiced.
    if(!row.reply||row.fields?.[1]!=='自然')list.push(...tipUnits(row,scope));
    return list;
  }
  function autoplay(job){
    if(page!=='chat'||run!==job||prefs.autoplay==='off'||document.querySelector('dialog[open]'))return;
    const items=whole(job.row,prefs.autoplay);
    if(!items.length)return;
    if(!job.started){
      job.started=true;
      job.auto=play(items,'all-'+job.row.id,prefs.rate,!job.done);
    }else if(job.auto && sound.active===job.auto)sound.extend(items,!job.done);
  }
  function nowPlaying(state){
    for(const [key,w] of barNodes){
      const active=state?.id===key;
      if(!active&&!w.wasActive)continue;
      w.wasActive=active;
      const ico=!active||state.paused?'play':state.loading?'loader':'pause';
      const current=w.control.querySelector('i');
      if(current.dataset.i!==ico)setIcon(current,ico);
      w.control.title=active&&!state.paused?'暂停':'播放语音';
      w.control.setAttribute('aria-label',w.control.title);
      w.meter.classList.toggle('scrub',active);
      const a=active?sound.active?.audio:null;
      if(w.seconds)w.time.textContent=a&&!state.loading?elapsed(a.currentTime)+' / '+elapsed(Math.max(1,Math.round(w.seconds))):elapsed(Math.max(1,Math.round(w.seconds)));
      const fraction=a?.duration>0?a.currentTime/a.duration:0;
      [...w.meter.children].forEach((v,i)=>v.classList.toggle('played',active&&i<Math.ceil(fraction*w.meter.children.length)));
    }
    for(const [key,b] of tipButtons){
      const active=state?.id===key;
      if(active===b.classList.contains('active'))continue;
      b.classList.toggle('active',active);
      b.replaceChildren(icon(active?'stop':'volume'),active?'停止讲解':'听讲解');
    }
  }
  sound.prepared=(unit,blob)=>{if(!unit.id.startsWith('tip-'))measure(unit.id,blob).catch(()=>{});};
  function pause(){if(run)run.started=true;sound.stop();cancelMicChat();hideMenus();}
  async function prepareHello(){
    if(rows.length || !(window.echoHost||window.chrome?.webview) || phase!=='idle')return;
    if(waves.has(waveKey('mia-'+greeting.id)))return;
    const row=greeting,job=prefetch=new AbortController();
    try{
      const blob=await sound.synth({text:row.reply},{ctl:job,speaker:prefs.accent});
      if(!job.signal.aborted)await measure('mia-'+row.id,blob);
    }catch{}finally{if(prefetch===job)prefetch=null;}
  }

  async function copyText(text){
    try{await navigator.clipboard.writeText(text);notice('已复制');}
    catch{
      const temp=el('textarea');temp.value=text;document.body.append(temp);temp.select();
      const ok=document.execCommand('copy');temp.remove();notice(ok?'已复制':'请选择文字后按 Ctrl + C。');
    }
  }
  async function exportSound(row,tip=false){
    if(saving){saving.abort();saving=null;notice('已取消保存');return;}
    const job=saving=new AbortController();
    notice('正在准备语音…');
    try{
      const group=tip?tipUnits(row,'all'):[{text:row.reply}];
      const lines=group.flatMap(u=>!tip&&u.text.length<=260?[u.text]:audioChunks(u.text));
      const ok=await bridge.call('export',{lines:JSON.stringify(lines),speaker:prefs.accent,speed:prefs.rate*.96},{signal:job.signal});
      if(!job.signal.aborted)notice(ok?'语音已保存':'已取消保存');
    }catch(e){if(!job.signal.aborted)notice(e.message);}
    finally{if(saving===job)saving=null;}
  }
  function starLink(row,isTip=false){
    const id=(isTip?'note-':'reply-')+row.id;
    let saved=library.some(r=>r.id===id&&r.favorite);
    const mark=btn('',saved?'已收藏':'收藏','bookmark',()=>{
      const existing=library.find(r=>r.id===id);
      const entry=existing||{id,time:Date.now(),text:row.text||row.reply,context:'',kind:isTip?row.kind:'chat',mode:isTip?row.kind:'correct',fields:isTip?row.fields:[row.reply,'语伴回复',row.chinese||'','',''],favorite:false,complete:true,reviewed:!!row.reviewed};
      const change=()=>{
        toggleSaved(entry);saved=!!entry.favorite;
        mark.classList.toggle('saved',saved);
        mark.replaceChildren(icon('bookmark'),saved?'已收藏':'收藏');
        mark.setAttribute('aria-pressed',String(saved));mark.title=saved?'取消收藏':'收藏';
      };
      if(saved&&!existing?.history)dialogConfirm('取消收藏？','这条消息会从收藏夹移除，聊天内容仍然保留。',change,'取消收藏');
      else change();
    });
    mark.setAttribute('aria-pressed',String(saved));mark.classList.toggle('saved',saved);
    return mark;
  }
  function askDetails(row){
    begin(row.text,row.kind||(row.mode==='translate'?'translate':'auto'),'',clips.get(row.id)||null);
  }
  function ownMessage(row){
    const b=el('div','bubble outgoing');
    if(clips.has(row.id))b.append(voiceWidget(row,true));
    b.append(el('p','',row.text));
    const footer=el('div','bubble-footer');
    footer.append(btn('','精练','wave',()=>askDetails(row)),
      btn('','修改','edit',()=>{
        if(phase!=='idle')return;
        input.value=row.text;input.focus();input.setSelectionRange(0,input.value.length);
        manual=['correct','translate','word'].includes(row.mode)?row.mode:'';attachment=null;inputState();
      }),stamp(row.time,true));
    b.append(footer);return b;
  }
  function message(row){
    const b=el('div','bubble incoming voice-in'+(row.hello?' welcome':''));
    b.append(voiceWidget(row,false));
    const t=el('p','chat-english',row.reply);t.lang='en';b.append(t);
    const zh=el('p','gloss',row.chinese);
    const footer=el('div','bubble-footer');
    if(row.chinese){
      b.append(zh);show(zh,!!(row.hello||row.openZh||options.translate));
      const read=btn('',zh.hidden?'译文':'收起译文','translate',()=>{
        const was=nearBottom();show(zh,zh.hidden);row.openZh=!zh.hidden;
        read.replaceChildren(icon('translate'),zh.hidden?'译文':'收起译文');jumpIfNeeded(was);
      });
      footer.append(read);
    }
    footer.append(btn('','复制英文','copy',()=>copyText(row.reply),true));
    if(row.chinese)footer.append(starLink(row));
    footer.append(btn('','保存英文语音','download',()=>exportSound(row),true),stamp(row.after||row.time));
    b.append(footer);return b;
  }
  function tipMessage(row){
    const b=el('div','bubble incoming tip');
    const word=row.kind==='word',f=row.fields;
    const title=word?'词语讲解':row.kind==='translate'?'换成英文可以说':f[1]==='自然'?'这句说得很自然':f[1]==='含义'?'留意这层意思':'更自然的说法';
    const header=el('div','tip-head');
    const key='tip-'+row.id;
    const hear=btn('listen-tip chat-link','听讲解','volume',()=>{
      if(sound.active?.units[sound.active.index]?.id===key){sound.stop();if(run)run.started=true;return;}
      play(tipUnits(row,'all'),key);
    });
    tipButtons.set(key,hear);
    header.append(icon(word?'word':'spark'),el('span','',title),hear);b.append(header);
    const primary=el('p','tip-main',f[0]);primary.lang='en';
    if(word||f[1]!=='自然'||!row.reply)b.append(primary);
    if(word)b.append(el('p','tip-preview',f[1]));
    const full=el('div','tip-details');
    const sections=answerSections(row).filter(s=>s.id!=='main'&&(!word||s.id!=='reason'));
    for(const s of sections){
      const block=el('div','tip-block');
      block.append(el('strong','',s.label));
      if(s.en){const e=el('p','',s.en);e.lang='en';block.append(e);}
      if(s.zh)block.append(el('p','',s.zh));
      full.append(block);
    }
    const expanded=row.openTip??(!row.reply||word);
    show(full,expanded);b.append(full);
    const foot=el('div','bubble-footer');
    const toggle=btn('',expanded?'收起':'看讲解',expanded?'up':'down',()=>{
      const stick=nearBottom();show(full,full.hidden);row.openTip=!full.hidden;
      toggle.replaceChildren(icon(full.hidden?'down':'up'),full.hidden?'看讲解':'收起');
      jumpIfNeeded(stick);
    });
    foot.append(toggle,starLink(row,true),btn('','复制英文','copy',()=>copyText(f[0]),true),btn('','保存完整讲解','download',()=>exportSound(row,true),true),stamp(row.after||row.time));
    b.append(foot);return b;
  }
  function render(row,force=false){
    const stick=!drawing&&(force||nearBottom());
    let wrap=records.get(row.id);
    if(!wrap){
      wrap=el('div','exchange');
      wrap.dataset.key=row.id;
      if(log.lastElementChild?.dataset.day!==day(row.time))log.append(el('div','chat-date',dayName(row.time)));
      wrap.dataset.day=day(row.time);
      log.append(wrap);records.set(row.id,wrap);
    }
    const content=document.createDocumentFragment();
    if(row.hello){
      const sticker=el('img','sticker');sticker.src='welcome.svg';sticker.alt='挥手打招呼的小狗';sticker.width=166;sticker.height=141;
      const hello=el('div','bubble incoming intro');
      const text=el('p','',"Hey, I'm Mia! 👋");text.lang='en';
      hello.append(text,stamp(row.time));content.append(sticker,hello);
    }else if(row.text)content.append(ownMessage(row));
    if(row.reply)content.append(message(row));
    if(row.fields)content.append(tipMessage(row));
    if(row.pending){
      const busy=el('div','bubble incoming writing');
      const dots=el('span','loading-dots');
      dots.append(el('b'),el('b'),el('b'));
      busy.append(dots,el('span','',row.reply?'正在整理讲解':modelState==='loading'?'正在准备语伴':'Mia 正在输入'),
        btn('chat-icon','停止生成','close',()=>cancelRun(true),true));
      content.append(busy);
    }
    if(row.error){
      const failure=el('div','bubble incoming feedback');failure.append(el('p','',row.error));
      const footer=el('div','bubble-footer');
      footer.append(btn('','重新发送','rotate',()=>request(row)),btn('','修改后再发','edit',()=>{input.value=row.text;inputState();input.focus();}));
      failure.append(footer);content.append(failure);
    }
    wrap.replaceChildren(content);
    const myKey='user-'+row.id;
    if(clips.has(row.id)&&!waves.has(myKey))measure(myKey,clips.get(row.id)).catch(()=>{});
    if(sound.active)sound.notify(sound.active);
    jumpIfNeeded(stick);
  }
  function draw(){
    drawing=true;
    records.clear();barNodes.clear();tipButtons.clear();log.replaceChildren();
    if(rows.length<300)render(greeting);
    for(const row of rows)render(row);
    drawing=false;
    bottom();
  }
  function enter(){
    sync();draw();inputState();prepareHello();
    requestAnimationFrame(()=>{if(page==='chat')bottom();});
  }
  function leave(){
    pause();cancelRun(false);cancelSave();
    prefetch?.abort();prefetch=null;
    attachment=null;clips.clear();manual='';waves.clear();sound.clearCache();
    closeSearch();log.replaceChildren();records.clear();barNodes.clear();tipButtons.clear();
  }
  function cancelSave(){saving?.abort();saving=null;}
  function cancelRun(showFailure){
    if(!run)return;
    const job=run;
    run=null;
    job.controller.abort();
    if(sound.active===job.auto)sound.stop();
    job.row.pending=false;
    if(!job.row.reply&&!job.row.fields)job.row.error='这次回复已停止。';
    if(showFailure)render(job.row);save();status();inputState();
  }
  function historyFor(row){
    const history=[];
    const turns=rows.slice(0,rows.indexOf(row)).filter(v=>v.reply||v.fields);
    // Keep the beginning of the active context stable over several messages.
    // The local engine can reuse more of the same model prefix this way.
    const before=turns.slice(-(turns.length<=5?5:4+((turns.length-4)%3)));
    if(turns.length<=5)history.push(['',greeting.reply]);
    // A follow-up example needs the last term or the corrected sentence.
    // Keep it separate from the partner's reply and from the learner's own words.
    before.forEach(v=>history.push([v.text,v.reply||v.fields?.[0]||'',v.kind||'',v.fields?.[0]||'']));
    return JSON.stringify(history);
  }
  async function request(row){
    if(run)cancelRun(true);
    sound.stop();hideMenus();closeSearch();
    const controller=new AbortController();
    const job=run={row,controller,started:false,done:false};
    row.pending=true;row.error=null;
    render(row,true);inputState();status();
    try{
      const result=await bridge.call('chat',{text:row.text,mode:row.mode,history:historyFor(row)},{
        signal:controller.signal,
        progress:p=>{
          if(job!==run)return;
          if(!row.after)row.after=Date.now();
          if(p.reply)row.reply=p.reply;
          if(p.chinese)row.chinese=p.chinese;
          render(row);status();inputState();autoplay(job);
        }
      });
      if(job!==run)return;
      Object.assign(row,result,{pending:false,after:row.after||Date.now()});
      job.done=true;
      render(row);autoplay(job);save();
    }catch(e){
      if(controller.signal.aborted||job!==run)return;
      if(job.auto===sound.active)sound.stop();
      row.error=e.message||'暂时无法回复，请重试。';row.pending=false;render(row);save();
    }finally{if(run===job){run=null;inputState();status();}}
  }
  function submit(text,mode,clip){
    if(page!=='chat')return;
    text=text.trim();
    if(!text){notice('请先说一句或写一句。');return;}
    if(text.length>480){notice('这段话超过了 480 个字符，请分两次发。');return;}
    if(run&&!run.row.reply){notice('Mia 正在回复，稍等一下就能继续发送。');return;}
    if(run)cancelRun(true);
    const row={id:freshId(),time:Date.now(),text,mode:mode||manual||(options.learn?'exchange':'talk'),voice:!!clip,temp:!prefs.save};
    if(clip){
      clips.set(row.id,clip);
      if(clips.size>10){
        const old=clips.keys().next().value;
        clips.delete(old);
        const r=rows.find(x=>x.id===old);if(r)render(r);
      }
    }
    rows.push(row);
    if(rows.length>300){rows.shift();draw();}
    input.value='';manual='';attachment=null;inputState();request(row);
  }
  function submitDraft(){if(!phase||phase==='idle')submit(input.value,manual,attachment);}

  const live=[...Array(48)].map(()=>{const b=el('b');$('voiceBar').querySelector('.live-wave').append(b);return b;});
  function inputState(){
    const idle=phase==='idle',recording=phase==='recording',text=!!input.value.trim();
    const waiting=!!(run&&!run.row.reply);
    show($('voiceBar'),!idle);
    input.disabled=!idle;
    for(const id of ['addToChat','emoji','learnSwitch'])$(id).disabled=!idle;
    for(const id of ['sentencePrompt','changeTopic','newSubject'])$(id).disabled=!idle||waiting;
    input.style.height='40px';if(input.value)input.style.height=Math.min(112,input.scrollHeight)+'px';
    const act=recording?'stop':idle?(text?'send':'mic'):'loader';
    const name=recording?'结束并识别录音':idle?(text?'发送消息':'开始录音（空格键）'):'处理中';
    send.disabled=waiting||!(idle||recording);
    if(send.dataset.action!==act){
      send.dataset.action=act;setIcon(send.querySelector('i'),act);
      send.title=name;send.setAttribute('aria-label',name);
    }
    const note=manual?modes[manual]:'';
    show($('composeNote'),idle&&!!(attachment||manual));
    $('composeNote').querySelector('span').textContent=[note,attachment?'请核对识别的内容，再发送':''].filter(Boolean).join('　·　');
    setIcon($('composeNote').querySelector('i'),manual||'mic');
    input.placeholder=manual==='word'?'输入或说出要查的词语…':manual==='translate'?'说中文或中英文混合的句子…':manual==='correct'?'说一句英文…':'发消息，中文、英文都可以…';
    status();
  }
  function stopDraft(){if(attachment)input.value='';attachment=null;manual='';inputState();}
  function micState(value){
    phase=value;inputState();
    $('chatTimer').textContent='00:00';
    $('chatMicState').textContent=({request:'正在准备麦克风',recording:'说完点发送',working:'正在识别…'})[value]||'';
    for(const b of live)b.style.height='4px';
  }
  function cancelMicChat(){
    const job=recognizer;recognizer=null;
    job?.controller.abort();job?.mic?.close();
    if(phase!=='idle')micState('idle');
  }
  function failRecording(job,e){
    if(job!==recognizer)return;
    cancelMicChat();reportMicError(e);
  }
  async function finishRecording(job,file){
    if(job!==recognizer||!file&&phase!=='recording')return;
    micState('working');
    const signal=job.controller.signal;
    try{
      const pcm=await (file?readRecording(file,signal):job.mic.finish());
      if(signal.aborted||!pcm||job!==recognizer)return;
      const text=await bridge.call('recognize',{pcm:pcmBase64(pcm)},{signal});
      if(job!==recognizer||signal.aborted||page!=='chat')return;
      const clip=micBlob(pcm);
      recognizer=null;micState('idle');
      if(file||prefs.review||text.length>480){
        input.value=text;attachment=clip;inputState();input.focus();bottom();
      }else submit(text,manual,clip);
    }catch(e){failRecording(job,e);}
  }
  async function startRecording(file=null){
    if(page!=='chat'||phase!=='idle'||(run&&!run.row.reply))return;
    if(run)cancelRun(true);
    sound.stop();hideMenus();
    const job=recognizer={controller:new AbortController()};
    if(file)return finishRecording(job,file);
    micState('request');
    job.mic=new Microphone({
      autoEnd:prefs.autoEnd,
      onReady:()=>{if(recognizer===job)micState('recording');},
      onFrame:(volume,t,voiced)=>{
        if(job!==recognizer||phase!=='recording')return;
        $('chatTimer').textContent='00:'+String(Math.floor(t)).padStart(2,'0');
        $('chatMicState').textContent=t>50?'还剩 '+Math.ceil(60-t)+' 秒':voiced?'点红色按钮结束':'我在听…';
        for(const [i,b] of live.entries())b.style.height=Math.min(25,3+volume*(16+8*Math.sin(i*3.7+t*26)))+'px';
      },
      onLimit:()=>finishRecording(job),
      onFailure:e=>failRecording(job,e)
    });
    try{await job.mic.open();}catch(e){failRecording(job,e);}
  }
  input.oninput=()=>{if(!input.value.trim())attachment=null;inputState();};
  input.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submitDraft();}
  };
  send.onclick=()=>{
    if(phase==='recording')finishRecording(recognizer);
    else if(input.value.trim())submitDraft();
    else startRecording();
  };
  $('cancelVoice').onclick=cancelMicChat;
  $('resetSend').onclick=stopDraft;
  $('chatImport').onclick=()=>{hideMenus();$('chatFile').click();};
  $('chatFile').onchange=()=>{
    const file=$('chatFile').files?.[0];$('chatFile').value='';
    if(file)return startRecording(file);
  };
  for(const b of document.querySelectorAll('[data-special]')){
    b.onclick=()=>{manual=b.dataset.special;hideMenus();inputState();input.focus();};
  }
  for(const face of ['😊','👋','😂','🙂','👍','🥰','🥳','😅','🥲','🤔','🙌','❤️','😉','✨','🙏']){
    $('emojiList').append(btn('',face,null,()=>{
      if(input.value.length+face.length<=480)input.setRangeText(face,input.selectionStart,input.selectionEnd,'end');
      hideMenus();input.focus();inputState();
    }));
  }
  function quick(text,mode){
    if(phase!=='idle'||run&&!run.row.reply)return;
    const draft=input.value,clip=attachment,chosen=manual;
    submit(text,mode);
    input.value=draft;attachment=clip;manual=chosen;inputState();
  }
  $('sentencePrompt').onclick=()=>quick('给我一句可以跟读的英文。','example');
  const subjects=['想换个话题，聊聊周末计划吧。','聊聊你喜欢的电影吧。','来模拟一下在咖啡店点单吧，你是店员。','我们聊聊想去旅行的地方吧。','聊聊最近在学的东西吧。','我们聊聊家乡的美食吧。'];
  $('changeTopic').onclick=$('newSubject').onclick=()=>{
    hideMenus();quick(subjects[topic++%subjects.length],'talk');
  };
  $('learnMode').onclick=$('talkMode').onclick=e=>{
    options.learn=e.currentTarget.id==='learnMode';sync();hideMenus();
    notice(options.learn?'聊天时也会帮你看表达。':'接下来只聊天，仍能点「精练」看讲解。');
  };
  $('showBilingual').onclick=()=>{
    options.translate=!options.translate;
    for(const row of rows)row.openZh=false;
    hideMenus();sync();draw();
  };
  $('chatAuto').onclick=()=>{
    $('autoToggle').click();
    if(prefs.autoplay==='off'){if(run)run.started=true;sound.stop();}
    sync();
  };
  $('chatSettings').onclick=$('railSettings').onclick=()=>openSettings();
  $('choosePaper').onclick=()=>{pause();$('papers').showModal();};
  for(const b of $('papers').querySelectorAll('[data-bg]'))b.onclick=()=>{options.paper=b.dataset.bg;sync();$('papers').close();};
  $('partnerInfo').onclick=()=>{pause();$('profile').showModal();};
  $('clearChat').onclick=()=>{
    pause();
    dialogConfirm('清空和 Mia 的聊天？','本机的聊天记录和对话上下文将被清空。单句练习和收藏仍会保留。',()=>{
      cancelRun(false);cancelSave();clips.clear();waves.clear();sound.clearCache();
      rows=[];greeting=welcome();write(rowsKey,[]);write(welcomeKey,greeting);
      hideMenus();closeSearch();draw();notice('已清空聊天记录');
    },'清空聊天');
  };
  function selectHit(i){
    document.querySelectorAll('.exchange.match').forEach(e=>e.classList.remove('match'));
    hit=hits.length?(i+hits.length)%hits.length:-1;
    $('chatMatches').textContent=$('chatQuery').value?(hit+1)+' / '+hits.length:'';
    $('olderHit').disabled=$('newerHit').disabled=!hits.length;
    if(hit<0)return;
    const wrap=records.get(hits[hit].id);wrap?.classList.add('match');wrap?.scrollIntoView({block:'center'});
  }
  function search(){
    const q=$('chatQuery').value.trim().toLowerCase();
    hits=q?[greeting,...rows].filter(r=>[r.text,r.chinese,r.reply,...(r.fields||[])].join(' ').toLowerCase().includes(q)):[];
    selectHit(hits.length-1);
  }
  function closeSearch(){show($('chatFind'),false);$('chatQuery').value='';search();}
  $('chatSearch').onclick=()=>{
    hideMenus();
    if(!$('chatFind').hidden){closeSearch();return;}
    show($('chatFind'),true);$('chatQuery').focus();search();
  };
  $('closeFind').onclick=closeSearch;
  $('chatQuery').oninput=search;
  $('chatQuery').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)selectHit(hit+(e.shiftKey?1:-1));};
  $('olderHit').onclick=()=>selectHit(hit-1);
  $('newerHit').onclick=()=>selectHit(hit+1);
  document.addEventListener('keydown',e=>{
    if(page!=='chat'||e.isComposing||document.querySelector('dialog[open]'))return;
    if(e.key==='Escape'){
      if(menus.some(m=>!m.hidden)){hideMenus();return;}
      if(phase!=='idle'){cancelMicChat();return;}
      if(!$('chatFind').hidden){closeSearch();return;}
      if(sound.active){if(run)run.started=true;sound.stop();return;}
      if(attachment||manual){stopDraft();return;}
      if(saving)cancelSave();
    }
    if(e.ctrlKey&&e.key.toLowerCase()==='f'){e.preventDefault();$('chatSearch').click();return;}
    if(e.code==='Space'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target.closest('input,textarea,select,button:not(#chatSend)')){
      e.preventDefault();
      if(!e.repeat){if(phase==='recording')finishRecording(recognizer);else if(!input.value.trim())startRecording();}
    }
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&recognizer){cancelMicChat();notice('窗口已隐藏，录音已取消。');}
  });
  window.addEventListener('pagehide',()=>{if(page==='chat')leave();});
  window.conversationUI={enter,leave,pause,status,sync,bottom};
  go('chat');
})();

