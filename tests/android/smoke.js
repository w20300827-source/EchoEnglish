// Disposable test emulator only. The release app never loads this test script.
(async()=>{
  const by=id=>document.getElementById(id);
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const log=value=>window.__log.push(value);
  const assert=(ok,message)=>{if(!ok)throw new Error(message);};
  const wait=async(f,ms=210000)=>{
    const start=performance.now();
    while(!f()){
      if(performance.now()-start>ms)throw new Error(window.__phase+' timeout '+by('notice').textContent+' '+last()?.innerText);
      await pause(180);
    }
  };
  const step=async value=>{
    window.__phase=value;
    await wait(()=>window.__phase==='resume',35000);
  };
  const shot=async label=>{by('chatText').blur();await pause(500);by('jumpDown').click();await step('shot:'+label);};
  const last=()=>Array.from(document.querySelectorAll('.exchange')).pop();
  const ready=()=>!document.querySelector('.writing')&&!by('chatSend').disabled;
  const content=()=>read('conversation',[]).slice(-1)[0];
  const message=async text=>{
    window.__phase='Sending '+text;
    by('chatText').value=text;
    by('chatText').dispatchEvent(new Event('input'));
    by('chatSend').click();
    await wait(ready);
    assert(!last().querySelector('.feedback'),last().innerText);
    const row=content();
    assert(row?.text===text,'Wrong message '+last().innerText);
    log(JSON.stringify(row));
    return row;
  };
  const reset=()=>{
    by('chatMore').click();by('clearChat').click();by('confirmYes').click();
    show(by('notice'),false);
    by('learnSwitch').click();by('learnMode').click();show(by('notice'),false);
  };
  window.__log=[];
  window.__phase='Waiting for offline model';
  await wait(()=>modelState==='ready',85000);
  const all=__suite==='all';
  const events=[];
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(...args){
    this.addEventListener('playing',()=>{if(this.src.startsWith('blob:'))events.push(this.duration);},{once:true});
    return play.apply(this,args);
  };
  Object.assign(prefs,defaults);syncPrefs();
  if(all||__suite==='mixed'||__suite==='mic'){
    reset();
    window.__phase='Mixed speech';
    const binary=Uint8Array.from(atob(__clip),c=>c.charCodeAt(0));
    if(__suite==='mic'){
      prefs.review=true;prefs.autoEnd=1.6;syncPrefs();
      const test=new AudioContext();
      await test.resume();
      const clip=await test.decodeAudioData(binary.buffer);
      let media,source,target;
      const feed=Microphone.prototype.feed;
      let audible=false;
      Microphone.prototype.feed=function(buffer){
        if(!audible&&buffer.some(v=>Math.abs(v)>.08)){audible=true;log('AudioWorklet received speech at '+this.rate+' Hz');}
        return feed.call(this,buffer);
      };
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
        target=test.createMediaStreamDestination();
        source=test.createBufferSource();
        source.buffer=clip;source.connect(target);
        const muted=test.createGain();muted.gain.value=0;source.connect(muted);muted.connect(test.destination);
        return media=target.stream;
      }});
      by('chatSend').click();
      await wait(()=>by('chatSend').dataset.action==='stop',14000);
      await wait(()=>by('chatTimer').textContent==='00:01',6000);
      log('Fixture starting at '+test.currentTime+'s, '+test.sampleRate+' Hz');
      source.start(test.currentTime+.35);
      await step('shot:device-mic');
      window.__phase='Microphone speech recognition';
      await wait(()=>by('chatText').value.trim()||by('chatSend').dataset.action==='mic',75000);
      assert(by('chatText').value.trim(),'Captured no sound '+by('notice').textContent);
      assert(media.getTracks().every(t=>t.readyState==='ended'),'Microphone still open');
      await test.close();
    }else{
      const files=new DataTransfer();
      files.items.add(new File([binary],'mixed.wav',{type:'audio/wav'}));
      by('chatFile').files=files.files;
      by('chatFile').dispatchEvent(new Event('change'));
      await wait(()=>by('chatText').value.trim(),75000);
    }
    const raw=by('chatText').value;
    log('ASR '+raw);
    assert(/学/.test(raw)&&/web\s*coding/i.test(raw),'ASR '+raw);
    window.__phase='Generating English response';
    by('chatSend').click();
    await wait(ready);
    assert(!last().querySelector('.feedback'),last().innerText);
    const row=content();
    log(JSON.stringify(row));
    assert(row.voice&&row.reply&&row.chinese&&/website|web development/i.test(row.fields[0]),'Mixed reply '+last().innerText);
    assert(!/blob:|base64|"clip"/.test(localStorage.getItem('echo.1.conversation')),'Audio saved unexpectedly');
    await wait(()=>events.length>=1,45000);
    await shot('device-dialog');
    window.__phase='Playing response and explanation';
    await wait(()=>events.length>=4,85000);
    log('Audio events '+JSON.stringify(events));
    await wait(()=>!document.querySelector('.listen-tip.active,.wave-meter.scrub'),110000);
    await shot('device-mixed');
    window.__wave=await bridge.call('speak',{text:row.reply,speaker:2,speed:.96});
    await step('wave:device-mia');
    window.__wave=await bridge.call('speak',{text:row.fields[2],speaker:2,speed:.96});
    await step('wave:device-note');
  }
  prefs.autoplay='off';syncPrefs();
  if(__suite==='spoken'){
    reset();
    for(const [id,source,mode,target] of [
      [1,/i am boring/i,'correct',/I'm bored/i],
      [4,/周末.*去哪里/,'translate',/where.*weekend/i],
      [0,/web\s*coding/i,'word',/web coding/i]
    ]){
      const clips=new DataTransfer();
      window.__phase='Recorded sentence '+id;
      const bytes=Uint8Array.from(atob(window.__speech[id]),c=>c.charCodeAt(0));
      clips.items.add(new File([bytes],'voice.wav',{type:'audio/wav'}));
      by('chatFile').files=clips.files;
      by('chatFile').dispatchEvent(new Event('change'));
      await wait(()=>by('chatText').value.trim(),80000);
      const text=by('chatText').value;
      log('ASR '+text);
      assert(source.test(text),'Wrong transcript '+text);
      by('chatSend').click();
      await wait(ready);
      const row=content();
      log(JSON.stringify(row));
      assert(row.text===text&&row.voice&&row.kind===mode&&target.test(row.fields[0]),'Spoken answer '+last().innerText);
      const sample=await bridge.call('speak',{text:row.fields[0],speaker:2,speed:.96});
      assert(atob(sample.slice(0,8)).slice(0,4)==='RIFF'&&sample.length>8000,'Missing spoken answer');
      log('Voice generated for '+row.fields[0]);
      if(id===4)await shot('device-chinese');
    }
  }
  if(all||__suite==='core'){
    reset();
    const first=await message('I am boring.');
    assert(first.reply&&first.reply!=="How's your day going so far?"&&first.fields[0]==="I'm bored.",'Meaning check');
    last().querySelector('.tip .bubble-footer button').click();
    await shot('device-intent');
    const intent=await bridge.call('coach',{text:'I am boring.',context:'我想自嘲我这个人很没趣',mode:'correct'});
    log(JSON.stringify(intent));
    assert(intent.fields[1]==='自然'&&/boring/.test(intent.fields[0]),'Explicit intent');
    const word=await message('web coding');
    assert(word.kind==='word'&&word.fields.length===8&&/web development/.test(word.fields[1]),'Word check');
    await shot('device-word');
    const reply=await message('给我一句可以跟读的英文。');
    assert(reply.example&&reply.reply&&reply.chinese&&reply.reply!==first.reply&&/web coding/i.test(reply.reply),'New sentence');
    await shot('device-sentence');
    const another=await message('再来一句英文。');
    assert(another.example&&another.reply!==reply.reply&&/web coding/i.test(another.reply),'Another on the same subject');
    const road=await message('请用 hit the road 造个句子。');
    assert(road.example&&/hit the road/i.test(road.reply),'Manual example request');
  }
  if(all||__suite==='questions'){
    window.__phase='Unscripted questions';
    for(const [raw,match] of [
      ['你明天下午想去哪里？',/^where .*tomorrow afternoon/i],
      ['我们明天几点见面？',/^what time .*we meet.*tomorrow/i],
      ['这件外套多少钱？',/^how much .*this .*(jacket|coat)/i]
    ]){
      const res=await bridge.call('coach',{text:raw,mode:'translate',context:''});
      log(raw+' '+JSON.stringify(res));
      assert(!res.reviewed&&match.test(res.fields[0]),'Question '+raw+' '+res.fields[0]);
      assert(!res.fields[3]||match.test(res.fields[3]),'Question alternative '+raw+' '+res.fields[3]);
    }
  }
  if(all||__suite==='model'){
    window.__phase='Freeform translation and correction';
    for(const [raw,match] of [['我喜欢在下雨天喝绿茶。',/green tea/i],['I go to the park yesterday.',/went to the park yesterday/i],['你可以在下午三点之前把 report 发给我吗？',/send.*me|send.*to me/i]]){
      const kind=/^[a-z]/i.test(raw)?'correct':'translate';
      const res=await bridge.call('coach',{text:raw,mode:kind,context:''});
      log(raw+' '+JSON.stringify(res));
      assert(match.test(res.fields[0]),'AI '+raw+' '+res.fields[0]);
    }
    window.__phase='Conversational memory';
    const ask=await bridge.call('chat',{text:'Can you remember the name of my dog?',mode:'talk',history:JSON.stringify([['My dog is named Cookie.','What a cute name!']])});
    log(JSON.stringify(ask));assert(/Cookie/i.test(ask.reply),'Name memory');
  }
  if(all||__suite==='ui'){
    window.__phase='Navigation';
    by('chatMore').click();
    assert(!by('chatMenu').hidden&&by('chatMenu').querySelectorAll('.mobile-link').length===3,'Menu');
    await shot('device-menu');
    by('chatMenu').querySelector('[data-page="practice"]').click();
    assert(page==='practice','Practice');
    await shot('device-practice');
    window.echoBack();
    assert(page==='chat','Back');
  }
  Object.assign(prefs,defaults);syncPrefs();
  window.__phase='OK';
})().catch(e=>{window.__phase='FAIL '+e.message+' '+e.stack;});

