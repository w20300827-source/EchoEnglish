'use strict';

// Both native models return the same fields. Remove unhelpful comparisons
// before a partial explanation is displayed, read aloud, or saved.
function cleanFeedback(result) {
  const f=result?.fields;
  if(!Array.isArray(f)||!['translate','correct'].includes(result.kind)||result.reviewed)return result;
  for(const i of [2,4]){
    if(!f[i])continue;
    const note=f[i].replace(/\balternative\b/gi,'另一种说法');
    const comparison=note.match(/['"‘“「]([A-Za-z][A-Za-z ,’'?!.-]{0,65}?)['"’”」]\s*(?:比|相较于|相比于)\s*['"‘“「]\1['"’”」]/i);
    if(!comparison){f[i]=note;continue;}
    const phrase=comparison[1];
    if(/^on (?:\w+ )?(?:days?|mornings?|afternoons?|evenings?|nights?)$/i.test(phrase))
      f[i]='说到具体哪一天或哪一类日子时，用 on，比如 '+phrase+'。';
    else if(/^at (?:[0-9]{1,2}(?::[0-9]{2})?|noon|midnight)\b/i.test(phrase))
      f[i]='表达具体时刻时，用 at，比如 '+phrase+'。';
    else if(i===2)f[i]=result.kind==='correct'&&f[1]==='自然'?'原句可以直接使用。':'可以把 '+phrase+' 当作一个整体来练习。';
    else f[i]='这两种说法都可以用来表达同一层意思。';
  }
  return result;
}

// Messages never cross a web server. Only the packaged WebView can access the native engine.
const bridge = (() => {
  const host = window.echoHost||window.chrome?.webview;
  const pending = new Map();
  let seq=0;
  const cancelError = () => new DOMException('已取消','AbortError');
  host?.addEventListener('message', ({data}) => {
    if(data.type==='status'){
      window.dispatchEvent(new CustomEvent('modelstatus',{detail:data.state}));
      return;
    }
    const job=pending.get(data.id);
    if(!job) return;
    if(data.part) { job.progress?.(cleanFeedback(data.part)); return; }
    job.done();
    if(data.error) job.reject(new Error(data.error));
    else job.resolve(cleanFeedback(data.value));
  });
  function call(method, params, {signal, progress}={}) {
    return new Promise((resolve,reject)=>{
      if(!host) return reject(new Error('请双击文件夹里的 Echo英语.exe 使用本地教练。'));
      if(signal?.aborted) return reject(cancelError());
      const id=++seq;
      function done(){
        clearTimeout(timer);
        pending.delete(id);
        signal?.removeEventListener('abort',abort);
      }
      function abort(){
        done();
        host.postMessage({method:'cancel',id});
        reject(cancelError());
      }
      const timer=setTimeout(()=>{
        done();
        host.postMessage({method:'cancel',id});
        reject(new Error('这次处理时间较长，请重试或把长句分开说。'));
      }, (method==='coach'||method==='chat')?180000:90000);
      pending.set(id,{done,resolve,reject,progress});
      signal?.addEventListener('abort',abort,{once:true});
      try {host.postMessage({id,method,...params});}
      catch(e){done();reject(e);}
    });
  }
  return {call,hello(){
    if(host) host.postMessage({method:'hello'});
    else window.dispatchEvent(new CustomEvent('modelstatus',{detail:'web'}));
  }};
})();

function pcmBase64(pcm) {
  // Remove variable leading and trailing silence on the recognition copy. The
  // recognizer adds its own fixed padding. Retain soft consonants at both ends.
  // In particular a long auto-stop tail can make a bilingual utterance look
  // like a translation task to a generative recognizer.
  let first=0,last=pcm.length;
  while(first<last&&Math.abs(pcm[first])<96)first++;
  while(last>first&&Math.abs(pcm[last-1])<96)last--;
  if(last>first){
    first=Math.max(0,first-1440);last=Math.min(pcm.length,last+2400);
    if(last-first>=3200)pcm=pcm.subarray(first,last);
  }
  const raw=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength);
  let s='';
  for(let i=0;i<raw.length;i+=0x4000) s+=String.fromCharCode(...raw.subarray(i,i+0x4000));
  return btoa(s);
}
function micBlob(pcm) {
  const raw=new ArrayBuffer(44), view=new DataView(raw);
  const str=(p,s)=>[...s].forEach((v,i)=>view.setUint8(p+i,v.charCodeAt(0)));
  str(0,'RIFF');view.setUint32(4,pcm.byteLength+36,true);str(8,'WAVEfmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);
  view.setUint16(34,16,true);str(36,'data');view.setUint32(40,pcm.byteLength,true);
  return new Blob([raw,pcm],{type:'audio/wav'});
}

// Decode and downmix a single, explicitly selected file in memory. Check duration
// before decoding as compressed audio can be far larger than its file size.
async function readRecording(file,signal){
  if(!file.size || file.size>20*1024*1024)throw new Error('请选择大小在 20 MB 以内的录音文件。');
  const unsupported='无法读取这段录音，请换用 WAV 或 MP3 文件。';
  const lengthHint='请导入 60 秒以内的录音，较长的内容可以分段练习。';
  const source=URL.createObjectURL(file);
  const probe=new Audio();
  try {
    const seconds=await new Promise((resolve,reject)=>{
      function done(err){
        clearTimeout(timeout);
        signal.removeEventListener('abort',abort);
        if(err)reject(err);else resolve(probe.duration);
      }
      const abort=()=>done(new DOMException('已取消','AbortError'));
      const timeout=setTimeout(()=>done(new Error(unsupported)),8000);
      signal.addEventListener('abort',abort,{once:true});
      probe.onloadedmetadata=()=>done();
      probe.onerror=()=>done(new Error(unsupported));
      probe.preload='metadata';probe.src=source;
    });
    if(!Number.isFinite(seconds)||seconds<=0)throw new Error(unsupported);
    if(seconds>60.05)throw new Error(lengthHint);
  }finally{
    probe.onloadedmetadata=probe.onerror=null;
    probe.removeAttribute('src');probe.load();URL.revokeObjectURL(source);
  }
  if(signal.aborted)return;
  const context=new OfflineAudioContext(1,1,16000);
  let sound;
  try{sound=await context.decodeAudioData(await file.arrayBuffer());}
  catch {throw new Error(unsupported);}
  if(signal.aborted)return;
  if(sound.duration>60.05)throw new Error(lengthHint);
  if(sound.length<4800)throw new Error('录音太短，请换一段录音。');
  const samples=new Float32Array(Math.min(sound.length,60*16000));
  for(let ch=0;ch<sound.numberOfChannels;ch++){
    const channel=sound.getChannelData(ch);
    for(let i=0;i<samples.length;i++)samples[i]+=channel[i]/sound.numberOfChannels;
  }
  return Int16Array.from(samples,v=>Math.round(Math.max(-1,Math.min(1,v))*32767));
}
class Microphone {
  constructor({autoEnd,onReady,onFrame,onLimit,onFailure}) {
    Object.assign(this,{autoEnd,onReady,onFrame,onLimit,onFailure});
    this.chunks=[];this.n=0;this.activeTime=0;this.lastVoice=0;
    this.noise=0.0015;this.closed=false;this.ending=false;
  }
  async open(){
    if(!navigator.mediaDevices?.getUserMedia) throw new Error(window.echoHost?'系统 WebView 不支持录音。请先更新系统 WebView，或导入录音。':'当前环境不支持录音，请打开桌面程序。');
    const stream=await navigator.mediaDevices.getUserMedia({audio:{
      channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true
    }});
    if(this.closed) { stream.getTracks().forEach(t=>t.stop());return; }
    this.stream=stream;
    stream.getAudioTracks()[0].onended=()=>{
      if(!this.closed && !this.ending) this.onFailure(new Error('麦克风连接中断，请检查设备后重试。'));
    };
    let ctx;
    try {ctx=new AudioContext({sampleRate:16000,latencyHint:'interactive'});}
    catch {ctx=new AudioContext();}
    this.ctx=ctx;
    await ctx.resume();
    if(this.closed) return;
    this.rate=ctx.sampleRate;
    const input=ctx.createMediaStreamSource(stream);
    const mute=ctx.createGain();mute.gain.value=0;mute.connect(ctx.destination);
    if(ctx.audioWorklet){
      await ctx.audioWorklet.addModule('capture.js');
      if(this.closed) return;
      this.node=new AudioWorkletNode(ctx,'echo-capture',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
      this.node.port.onmessage=({data})=>data===null?this.drained?.():this.feed(data);
    } else {
      this.node=ctx.createScriptProcessor(2048,1,1);
      this.node.onaudioprocess=e=>this.feed(new Float32Array(e.inputBuffer.getChannelData(0)));
    }
    input.connect(this.node);this.node.connect(mute);
    this.safety=setTimeout(()=>{ if(!this.closed && !this.ending)this.onLimit(); },60000);
    this.onReady();
  }
  feed(samples){
    if(this.closed) return;
    this.chunks.push(samples);this.n+=samples.length;
    if(this.ending) return;
    let energy=0;
    for(let i=0;i<samples.length;i++) energy+=samples[i]*samples[i];
    const vol=Math.sqrt(energy/samples.length), secs=this.n/this.rate;
    const threshold=Math.max(.006,Math.min(.045,this.noise*2.6));
    if(vol>threshold){
      this.lastVoice=secs;this.activeTime+=samples.length/this.rate;
    }else this.noise=this.noise*.91+vol*.09;
    const heard=this.activeTime>.14;
    this.onFrame(Math.min(1,vol*10),secs,heard);
    if(secs>=59.8 || (this.autoEnd && heard && secs-this.lastVoice>=this.autoEnd)) this.onLimit();
    else if(!heard && secs>12 && this.autoEnd) this.onFailure(new Error('还没听到说话声。请靠近麦克风，或检查系统的默认输入设备。'));
  }
  async finish(){
    if(this.ending || this.closed)return;
    this.ending=true;clearTimeout(this.safety);
    if(this.node?.port) await new Promise(resolve=>{
      this.drained=resolve;
      this.node.port.postMessage('drain');
      setTimeout(resolve,180);
    });
    if(this.closed) return;
    const input=new Float32Array(this.n);
    let offset=0;
    for(const chunk of this.chunks) {input.set(chunk,offset);offset+=chunk.length;}
    this.close();
    const ratio=this.rate/16000;
    const len=Math.min(60*16000,Math.floor(input.length/ratio));
    if(len<4800) throw new Error('录音太短，请等麦克风亮起后说完一句话。');
    const pcm=new Int16Array(len);
    for(let i=0;i<len;i++) {
      const a=Math.floor(i*ratio),b=Math.min(input.length,Math.max(a+1,Math.floor((i+1)*ratio)));
      let total=0;
      for(let j=a;j<b;j++) total+=input[j];
      pcm[i]=Math.round(Math.min(1,Math.max(-1,total/(b-a)))*32767);
    }
    return pcm;
  }
  close(){
    this.closed=true;clearTimeout(this.safety);
    if(this.node?.port) this.node.port.onmessage=null;
    if(this.node) {this.node.onaudioprocess=null;this.node.disconnect();}
    this.stream?.getTracks().forEach(t=>t.stop());
    this.ctx?.close().catch(()=>{});
    this.chunks=[];
  }
}

function audioChunks(text) {
  const clean=text.replace(/[*_#~]/g,' ').replace(/\s+/g,' ').trim();
  if(clean.length<120)return [clean];
  // Keep the time to first sound short without splitting a word mid-syllable.
  const chunks=[];
  let rest=clean;
  while(rest.length>120){
    const head=rest.slice(0,120);
    const stops=[...head.matchAll(/[。！？，；]|[,.?!;] +/g)];
    const last=stops.at(-1);
    let at=last?last.index+last[0].length:0;
    if(at<25)at=head.lastIndexOf(' ');
    if(at<25)at=120;
    chunks.push(rest.slice(0,at).trim());
    rest=rest.slice(at).trim();
  }
  if(rest)chunks.push(rest);
  return chunks.filter(s=>/[\p{L}\p{N}]/u.test(s));
}

class Narrator {
  constructor(update,error){
    this.update=update;this.error=error;this.run=null;
    this.cache=new Map();this.memory=0;
  }
  clearCache(){ this.cache.clear();this.memory=0; }
  get active(){return this.run;}
  stop(){
    const r=this.run;
    if(!r)return;
    this.run=null;
    r.ctl.abort();
    this.disposeClip(r);
    this.update(null);
  }
  disposeClip(r){
    if(r.audio){
      r.audio.onended=r.audio.onerror=r.audio.ontimeupdate=r.audio.onplaying=null;
      r.audio.pause();
      r.audio.removeAttribute('src');
      r.audio.load();
      r.audio=null;
    }
    if(r.url){URL.revokeObjectURL(r.url);r.url=null;}
  }
  toggle(){
    const r=this.run;
    if(!r)return;
    r.paused=!r.paused;
    if(r.paused) r.audio?.pause();
    else if(r.audio) r.audio.play().catch(e=>this.fail(r,e));
    else this.pump(r);
    this.notify(r);
  }
  rate(value){
    if(!this.run)return;
    this.run.speed=value;
    if(this.run.audio)this.run.audio.playbackRate=value;
  }
  start(units,{speaker=2,speed=1,scope='all',waiting=false}={}){
    this.stop();
    const r=this.run={speaker,speed,scope,waiting,paused:false,loading:false,index:0,ctl:new AbortController(),units:[],fetched:new Map()};
    this.extend(units,waiting);
    return r;
  }
  extend(units,waiting=false){
    const r=this.run;
    if(!r)return;
    r.waiting=waiting;
    r.units=units.flatMap(u=>u.blob||(u.id?.startsWith('mia-')&&u.text.length<=260)?[u]:audioChunks(u.text).map(text=>({...u,text})));
    this.pump(r);
  }
  notify(r){
    if(r!==this.run)return;
    const u=r.units[r.index];
    const frac=r.audio?.duration>0?r.audio.currentTime/r.audio.duration:0;
    const pct=(r.index+frac)/Math.max(1,r.units.length+(r.waiting?1:0));
    this.update({scope:r.scope,label:u?.label||'等待下一段',id:u?.id,paused:r.paused,
       loading:r.loading || !u,percent:Math.round(pct*100)});
  }
  async synth(u,r){
    if(u.blob)return u.blob;
    const key=r.speaker+'\n'+u.text;
    if(this.cache.has(key))return this.cache.get(key);
    const b64=await bridge.call('speak',{text:u.text,speaker:r.speaker,speed:.96},{signal:r.ctl.signal});
    const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    const blob=new Blob([bytes],{type:'audio/wav'});
    while(this.cache.size && (this.memory+blob.size>18*1024*1024 || this.cache.size>=48)){
      const first=this.cache.keys().next().value;
      this.memory-=this.cache.get(first).size;this.cache.delete(first);
    }
    if(!this.cache.has(key)){this.memory+=blob.size;this.cache.set(key,blob);}
    return blob;
  }
  prefetch(r,index){
    if(!r.units[index]||r.fetched.has(index))return;
    // Handle rejections here, since prefetched segments may be cancelled before playback.
    r.fetched.set(index,this.synth(r.units[index],r).then(blob=>({blob}),error=>({error})));
  }
  async pump(r){
    if(this.run!==r || r.paused)return;
    if(r.audio||r.loading){this.prefetch(r,r.index+1);return;}
    if(r.index>=r.units.length){
      if(!r.waiting)this.stop();else this.notify(r);
      return;
    }
    r.loading=true;
    this.notify(r);
    this.prefetch(r,r.index);
    try {
      const {blob,error}=await r.fetched.get(r.index);
      if(r!==this.run)return;
      if(error)throw error;
      this.prepared?.(r.units[r.index],blob,r);
      r.loading=false;
      r.url=URL.createObjectURL(blob);
      const audio=r.audio=new Audio(r.url);
      audio.playbackRate=r.speed;
      audio.preservesPitch=true;
      audio.onplaying=()=>this.notify(r);
      audio.ontimeupdate=()=>this.notify(r);
      audio.onerror=()=>this.fail(r,new Error('音频播放失败，请检查输出设备后重试。'));
      audio.onended=()=>{
        if(this.run!==r)return;
        this.disposeClip(r);r.fetched.delete(r.index++);this.pump(r);
      };
      this.prefetch(r,r.index+1);
      if(!r.paused)await audio.play();
    }catch(e){this.fail(r,e);}
  }
  fail(r,e){
    if(this.run!==r || (r.paused && e.name==='AbortError')) return;
    this.stop();
    this.error(e.name==='NotAllowedError'?'请点击“播放全部”开始收听。':e.message);
  }
}

