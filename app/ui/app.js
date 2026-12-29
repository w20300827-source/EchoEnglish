'use strict';
const $=id=>document.getElementById(id);
function el(tag,cls,text){
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(text!=null)e.textContent=text;
  return e;
}
function btn(cls,name,graphic,func,iconOnly=false){
  const b=el('button',cls);
  b.type='button';
  if(graphic)b.append(icon(graphic));
  if(!iconOnly)b.append(document.createTextNode(name));
  b.setAttribute('aria-label',name);b.title=name;b.onclick=func;
  return b;
}
function show(e,yes){ e.hidden=!yes; }
let noticeTimer;
function notice(text){
  clearTimeout(noticeTimer);
  const host=document.querySelector('dialog[open]')||document.body;
  host.append($('notice'));
  $('notice').textContent=text;
  show($('notice'),true);
  noticeTimer=setTimeout(()=>show($('notice'),false),4300);
}
function read(key,fallback){
  try {return JSON.parse(localStorage.getItem('echo.1.'+key))??fallback;}catch{return fallback;}
}
function write(key,value){
  try{localStorage.setItem('echo.1.'+key,JSON.stringify(value));}
  catch{notice('本机存储空间不足，暂时无法保存，请清理部分记录。');}
}
const defaults={accent:2,rate:1,autoplay:'all',autoEnd:2.5,review:false,save:true};
const prefs={...defaults,...read('prefs',{})};
// Switch the original default once. A later explicit selection always wins.
if(!prefs.voiceEdition&&prefs.accent===1)prefs.accent=defaults.accent;
if(![0,1,2,3].includes(prefs.accent))prefs.accent=defaults.accent;
prefs.voiceEdition=2;
let library=read('library',[]);
if(!Array.isArray(library))library=[];
const modes={auto:'智能识别',correct:'英文纠正',translate:'翻成英文',word:'词语讲解'};
const labels={correct:'英文纠正',translate:'中译英',mixed:'中英混说',word:'词语讲解'};
const savedLabels={...labels,chat:'语伴消息'};
const topic=(kind,text)=>kind==='translate'&&/[a-z]/i.test(text)&&/[\u3400-\u9fff]/.test(text)?'mixed':kind;
const examples=[
  ['I am boring.','我快到家了。','这个 meeting 能改到明天吗？','web coding'],
  ['I very like this movie.','我最近有点忙。','我今天有两个 deadline。','pick up'],
  ['I have been here since two years.','你方便现在接电话吗？','我需要一点 feedback。','break down'],
  ['I forgot my keys at home.','我们找天一起吃饭吧。','我想把这个 project 做完。','get around to'],
  ['Can you borrow me a pen?','这杯咖啡可以打包吗？','周五之前能发我一份 report 吗？','on the same page']
];
let page='practice',originPage='practice',mode='auto',context='',group=0,filter='all';
let phase='idle',current=null,coachTask=null,recognitionTask=null,rec=null,modelState='loading';
let editingFrom='practice',pendingClip=null,autoSession=null,dictation=null;
let exporting=null;
const player=new Narrator(onPlayback,notice);
const freshId=()=>crypto.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
function syncPrefs(){
  for(const key of Object.keys(defaults)){
    const field=$(key);
    if(field.type==='checkbox')field.checked=!!prefs[key];
    else field.value=String(prefs[key]);
  }
  const audible=prefs.autoplay!=='off';
  $('autoToggle').setAttribute('aria-checked',String(audible));
  setIcon($('autoToggle').querySelector('i'),audible?'volume':'mute');
  $('autoToggle').title=audible?'关闭自动朗读':'开启完整自动朗读';
  $('speed').value=String(prefs.rate);
  write('prefs',prefs);
  window.conversationUI?.sync();
}
function setStatus(state){
  modelState=state;
  const messages={
    ready:['本地就绪','本机模型已就绪'],
    loading:['正在准备','正在加载本机模型，可以先输入或录音'],
    offline:['重新连接','本机英语模型未启动'],
    web:['桌面版','请打开 Echo英语.exe 使用本地教练']
  };
  const [short,long]=messages[state]||messages.loading;
  $('engine').dataset.state=state;
  $('engine').lastElementChild.textContent=short;
  $('engine').title=long+'，点击查看设置';
  $('localStatus').textContent=long;
  window.conversationUI?.status();
  show($('reconnect'),state==='offline');
  if(coachTask && !current?.fields.length) $('busyLabel').textContent=state==='loading'?'首次准备需要一点时间，正在加载…':'正在理解这句话…';
}
window.addEventListener('modelstatus',event=>setStatus(event.detail));
function stopAudio(){autoSession=null;player.stop();}
function openSettings(){
  window.conversationUI?.pause();
  stopAudio();
  if(phase!=='idle')cancelMic();
  $('settings').showModal();
}
$('engine').onclick=$('settingsBtn').onclick=openSettings;
$('reconnect').onclick=()=>{setStatus('loading');bridge.hello();};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d=>{
  d.addEventListener('click',e=>{
    if(e.target!==d)return;
    const r=d.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();
  });
  d.addEventListener('close',()=>{
    if(d===$('settings'))stopAudio();
    if(d.contains($('notice'))){show($('notice'),false);document.body.append($('notice'));}
  });
});
for(const [key,def] of Object.entries(defaults)){
  $(key).onchange=e=>{
    prefs[key]=typeof def==='boolean'?e.target.checked:typeof def==='number'?Number(e.target.value):e.target.value;
    if(key==='rate')player.rate(prefs.rate);
    if(key==='accent')stopAudio();
    syncPrefs();
  };
}
$('defaults').onclick=()=>{stopAudio();Object.assign(prefs,defaults);syncPrefs();notice('已恢复默认设置');};
$('autoToggle').onclick=()=>{
  prefs.autoplay=prefs.autoplay==='off'?'all':'off';
  syncPrefs();
};
$('previewVoice').onclick=()=>{
  if(player.active?.scope==='preview'){stopAudio();return;}
  playUnits([{text:"Oh, I'd love to hear more. What was your favorite part of the story?",id:'preview',label:'试听'}],'preview');
};
$('speed').onchange=()=>{
  prefs.rate=Number($('speed').value);
  player.rate(prefs.rate);
  syncPrefs();
};
function dialogConfirm(title,caption,action,yes='确认删除'){
  $('confirmTitle').textContent=title;$('confirmCaption').textContent=caption;
  $('confirmYes').textContent=yes;
  $('confirmYes').onclick=()=>{$('confirm').close();action();};
  $('confirm').showModal();
}

function setPage(target){
  show($('chat'),target==='chat');
  document.body.classList.toggle('chatting',target==='chat');
  show($('practice'),target==='practice');
  show($('lesson'),target==='lesson');
  show($('library'),target==='history'||target==='favorites');
  document.querySelectorAll('nav button').forEach(b=>{
    if(b.dataset.page===(target==='lesson'?originPage:target))b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
  page=target;
  document.documentElement.scrollTop=0;
}
function leavePractice(){
  cancelExport();
  cancelCoach();cancelMic();stopAudio();hideModeMenu();
  pendingClip=null;current=null;player.clearCache();
}
function go(target, reset=false){
  if(target===page && !reset && target==='practice')return;
  if(page==='chat' && target==='chat'){window.conversationUI?.bottom();return;}
  const prev=page;
  if(prev==='chat')window.conversationUI?.leave();
  leavePractice();
  setPage(target);
  if(target==='chat'){
    window.conversationUI?.enter();
  } else if(target==='practice'){
    if(reset){$('input').value='';context='';setMode('auto');}
    inputChanged();
  } else {
    if(prev!=='lesson'){filter='all';$('filterText').value='';}
    renderList();
  }
}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));
$('back').onclick=()=>go(originPage);
$('next').onclick=()=>{go('practice',true);$('input').focus();};
$('reRecord').onclick=()=>{go('practice',true);startMic();};
function hideModeMenu(){
  show($('modeMenu'),false);
  $('modeBtn').setAttribute('aria-expanded','false');
}
function setMode(next){
  mode=next;
  $('modeBtn').querySelector('span').textContent=modes[mode];
  setIcon($('modeBtn').querySelector('i'),mode==='auto'?'spark':mode);
  for(const b of $('modeMenu').children)b.setAttribute('aria-checked',String(b.dataset.mode===mode));
  hideModeMenu();
}
for(const [key,name] of Object.entries(modes)){
  const b=btn('',name,key==='auto'?'spark':key,()=>{setMode(key);$('input').focus();});
  b.dataset.mode=key;b.setAttribute('role','menuitemradio');b.append(icon('check'));
  $('modeMenu').append(b);
}
$('modeBtn').onclick=()=>{
  if(!$('modeMenu').hidden){hideModeMenu();return;}
  show($('modeMenu'),true);$('modeBtn').setAttribute('aria-expanded','true');
  $('modeMenu').querySelector('[aria-checked=true]').focus();
};
$('modeMenu').onkeydown=e=>{
  if(!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const list=Array.from($('modeMenu').children);
  list[(list.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+list.length)%list.length].focus();
};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#modeMenu,#modeBtn'))hideModeMenu();});
document.addEventListener('focusin',e=>{if(!e.target.closest('#modeMenu,#modeBtn'))hideModeMenu();});
function inputChanged(){
  const box=$('input');
  box.style.height='24px';
  if(box.value)box.style.height=Math.min(72,box.scrollHeight)+'px';
  $('send').disabled=!box.value.trim()||phase!=='idle';
  $('contextBtn').classList.toggle('on',!!context);
  $('contextBtn').title=context?'使用场景或本意：'+context:'补充想表达的意思或语境';
}
$('input').oninput=()=>{if(!$('input').value.trim())pendingClip=null;inputChanged();};
$('input').onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();sendInput();}
};
function sendInput(){
  if(!current && phase==='idle' && $('input').value.trim())begin($('input').value,mode,context,pendingClip);
}
$('send').onclick=sendInput;
function paintExamples(){
  $('examples').replaceChildren();
  Object.keys(labels).forEach((kind,i)=>{
    const tile=$('sampleTemplate').content.firstElementChild.cloneNode(true);
    tile.dataset.kind=kind;
    tile.querySelector('.art-icon').append(icon(kind));
    tile.querySelector('strong').textContent=labels[kind];
    const text=examples[group][i];
    tile.querySelector('p').textContent=text;
    if(kind==='correct'||kind==='word')tile.querySelector('p').lang='en';
    const arrow=tile.querySelector('i[data-i=diagonal]');
    setIcon(arrow,'diagonal');
    tile.onclick=()=>{if(phase==='idle')begin(text,kind==='mixed'?'translate':kind,'',null);};
    $('examples').append(tile);
  });
}
$('refresh').onclick=()=>{group=(group+1)%examples.length;paintExamples();};
function openEditor(from){
  stopAudio();
  if(phase!=='idle')return;
  editingFrom=from;
  const record=from==='lesson'?current:{text:$('input').value,context,mode};
  $('editText').value=record.text;
  $('editContext').value=record.context||'';
  $('editMode').value=record.mode||'auto';
  resetDictation();
  $('editTitle').textContent=from==='review'?'核对识别文字':from==='lesson'?'修改原句或补充本意':'补充语境';
  $('editSubmit').textContent=from==='practice'?'保存':'开始练习';
  $('editor').showModal();
  if(from==='practice')$('editContext').focus();
}
$('contextBtn').onclick=()=>openEditor('practice');
$('edit').onclick=()=>openEditor('lesson');
$('editForm').onsubmit=e=>{
  e.preventDefault();
  if(dictation)return;
  const s=$('editText').value.trim(),m=$('editMode').value,c=$('editContext').value.trim();
  if(!s && editingFrom!=='practice'){notice('请填写原句或词语。');$('editText').focus();return;}
  $('editor').close();
  if(editingFrom==='practice'){
    setMode(m);context=c;$('input').value=s;inputChanged();$('input').focus();
  }else begin(s,m,c,editingFrom==='lesson'?current?.clip:pendingClip);
};

const waveHeights=[10,17,23,15,32,46,29,19,12,24,35,19,12,9,18,28,19,11,6,14,9,6,4,7,4];
const waveBars=[];
document.querySelectorAll('.wave').forEach(w=>{
  waveHeights.forEach((h,i)=>{
    const b=el('b');b.style.setProperty('--h',h+'px');w.append(b);
    waveBars.push({b,i,h});
  });
});
function micPhase(next){
  phase=next;
  $('hero').dataset.phase=next;
  const idle=next==='idle', speaking=next==='recording';
  for(const id of ['input','modeBtn','contextBtn','refresh','chooseClip'])$(id).disabled=!idle;
  $('examples').querySelectorAll('button').forEach(b=>b.disabled=!idle);
  $('mic').disabled=!(idle||speaking);
  setIcon($('mic').querySelector('i'),idle?'mic':speaking?'stop':'loader');
  $('mic').title=speaking?'结束录音（空格键）':idle?'开始录音（空格键）':'正在准备';
  $('mic').setAttribute('aria-label',speaking?'结束录音':idle?'开始录音':'处理中');
  $('recLabel').textContent=({idle:'点击麦克风开始说话',request:'正在打开麦克风…',recording:'我在听，点击结束  00:00',working:'正在识别你的话…'})[next];
  show($('cancelRecord'),!idle);
  if(idle)waveBars.forEach(({b})=>b.style.removeProperty('height'));
  inputChanged();
}
function cancelMic(){
  recognitionTask?.abort();recognitionTask=null;
  rec?.close();rec=null;
  if(phase!=='idle')micPhase('idle');
}
function micError(e){
  cancelMic();
  reportMicError(e);
}
function reportMicError(e){
  const msg={
    NotAllowedError:window.echoHost?'请在手机的应用信息 → 权限里，允许 Echo 英语使用麦克风。':'没有麦克风权限。请在 Windows 的“隐私和安全性 → 麦克风”中允许桌面应用访问。',
    NotFoundError:'没有找到麦克风，请连接设备后重试。也可以先打字。',
    NotReadableError:'麦克风暂时无法使用，请检查是否被其他程序占用。',
    OverconstrainedError:'当前输入设备不支持所需的录音格式。'
  };
  if(e.name!=='AbortError')notice(msg[e.name]||e.message||'麦克风没有响应，请重试。');
}
// Intent audio is ephemeral and separate from the sentence being practiced.
function setDictation(state){
  const idle=state==='idle',recording=state==='recording';
  $('dictate').dataset.state=state;
  $('dictate').disabled=!(idle||recording);
  $('editSubmit').disabled=!idle;
  $('editContext').readOnly=!idle;
  show($('dictationState'),!idle);
  $('dictationState').firstElementChild.textContent=state==='request'?'正在打开麦克风…':recording?'请说出你的本意':'正在识别语境…';
  $('dictationCancel').textContent=state==='working'?'取消识别':'取消录音';
  $('dictate').querySelector('span').textContent=recording?'说完了':$('editContext').value.trim()?'重新口述':'说出本意';
  setIcon($('dictate').querySelector('i'),recording?'stop':idle?'mic':'loader');
}
function resetDictation(){
  const job=dictation;
  dictation=null;
  job?.controller.abort();
  job?.mic.close();
  setDictation('idle');
}
function dictationError(job,e){
  if(dictation!==job)return;
  resetDictation();reportMicError(e);
}
async function finishDictation(job){
  if(!job||dictation!==job||$('dictate').dataset.state!=='recording')return;
  setDictation('working');
  try{
    const samples=await job.mic.finish();
    if(dictation!==job||!samples)return;
    const text=await bridge.call('recognize',{pcm:pcmBase64(samples)},{signal:job.controller.signal});
    if(dictation!==job||!$('editor').open)return;
    if(text.length>160)throw new Error('补充的本意超过 160 个字，请说得简短一些。');
    $('editContext').value=text;
    resetDictation();
    $('editContext').focus();
  }catch(e){dictationError(job,e);}
}
$('dictate').onclick=async()=>{
  if(dictation)return finishDictation(dictation);
  if(!$('editor').open||phase!=='idle')return;
  const job=dictation={controller:new AbortController()};
  setDictation('request');
  job.mic=new Microphone({
    autoEnd:prefs.autoEnd,
    onReady:()=>{if(dictation===job)setDictation('recording');},
    onFrame:(volume,t,voiced)=>{
      if(dictation!==job||$('dictate').dataset.state!=='recording')return;
      $('dictationState').firstElementChild.textContent=(voiced?'正在听':'请说出你的本意')+'　00:'+String(Math.floor(t)).padStart(2,'0');
    },
    onLimit:()=>finishDictation(job),
    onFailure:e=>dictationError(job,e)
  });
  try{await job.mic.open();}catch(e){dictationError(job,e);}
};
$('dictationCancel').onclick=resetDictation;
$('editor').addEventListener('cancel',e=>{if(dictation){e.preventDefault();resetDictation();}});
$('editor').addEventListener('close',resetDictation);
$('editContext').oninput=()=>{if(!dictation)setDictation('idle');};
async function startMic(){
  if(page!=='practice'||phase!=='idle')return;
  hideModeMenu();stopAudio();micPhase('request');
  const run=rec=new Microphone({
    autoEnd:prefs.autoEnd,
    onReady:()=>{if(rec===run)micPhase('recording');},
    onFrame:(vol,t,voiced)=>{
      if(rec!==run || phase!=='recording')return;
      for(const {i,b,h} of waveBars){
        b.style.height=Math.min(72,5+h*(.15+vol*(1.05+.47*Math.sin(t*18+i*.8))))+'px';
      }
      const left=Math.max(0,Math.ceil(60-t));
      $('recLabel').textContent=left<=10?'还可以说 '+left+' 秒':(voiced?'正在听，点击结束':'我在听，请开始说话')+'　00:'+String(Math.floor(t)).padStart(2,'0');
    },
    onLimit:()=>{ if(run===rec)finishMic(); },
    onFailure:e=>{if(rec===run)micError(e);}
  });
  try{await run.open();}catch(e){if(rec===run)micError(e);}
}
async function transcribe(getSamples,importing=false){
  micPhase('working');
  if(importing)$('recLabel').textContent='正在读取录音…';
  const task=recognitionTask=new AbortController();
  try{
    const pcm=await getSamples(task.signal);
    if(!pcm||task.signal.aborted)return;
    rec=null;
    $('recLabel').textContent='正在识别你的话…';
    const text=await bridge.call('recognize',{pcm:pcmBase64(pcm)},{signal:task.signal});
    if(task.signal.aborted)return;
    recognitionTask=null;micPhase('idle');
    const clip=micBlob(pcm);
    if(prefs.review||text.length>480||importing){
      pendingClip=clip;$('input').value=text;inputChanged();openEditor('review');
    }else begin(text,mode,context,clip);
  }catch(e){if(!task.signal.aborted)micError(e);}
}
function finishMic(){
  if(!rec || phase!=='recording')return;
  const run=rec;
  return transcribe(()=>run.finish());
}
$('chooseClip').onclick=()=>{
  if(phase!=='idle')return;
  hideModeMenu();
  $('clipFile').click();
};
$('clipFile').onchange=()=>{
  const file=$('clipFile').files?.[0];
  $('clipFile').value='';
  if(!file||page!=='practice'||phase!=='idle')return;
  stopAudio();
  return transcribe(signal=>readRecording(file,signal),true);
};
function toggleMic(){
  if(phase==='idle')startMic();
  else if(phase==='recording')finishMic();
}
$('mic').onclick=toggleMic;
$('cancelRecord').onclick=cancelMic;

function cancelCoach(){
  const task=coachTask;
  coachTask=null;
  task?.abort();
  show($('busy'),false);
}
function displayLesson(record){
  setPage('lesson');
  $('originalText').textContent=record.text;
  $('originalContext').textContent=record.context?'本意或场景　'+record.context:'';
  show($('originalContext'),!!record.context);
  show($('replayOriginal'),!!record.clip);
  $('back').querySelector('span').textContent=({practice:'返回练习',chat:'返回聊天',history:'返回练习记录',favorites:'返回我的收藏'})[originPage];
  $('content').replaceChildren();
  show($('failure'),false);
  show($('answerFoot'),false);
  show($('player'),false);
  show($('verdict'),false);
  $('quickMode').replaceChildren();
  delete $('quickMode').dataset.key;
  $('copy').disabled=true;$('star').disabled=true;$('exportVoice').disabled=true;
  setStar(record.favorite);
  $('kind').textContent='地道说法';
  if(record.fields.length)paintAnswer(record);
}
function setStar(value){
  $('star').setAttribute('aria-pressed',String(!!value));
  $('star').setAttribute('aria-label',value?'取消收藏':'收藏这条练习');
  $('star').title=value?'取消收藏':'收藏这条练习';
}
function answerSections({kind,fields:f}){
  const sections=[];
  if(!f[0])return sections;
  sections.push({id:'main',label:kind==='word'?'词语发音':'地道说法',en:f[0]});
  if(kind==='word'){
    if(f[1])sections.push({id:'reason',label:'意思和用法',zh:f[1]});
    if(f[4])sections.push({id:'one',label:f[2],number:'01',en:f[3],zh:f[4]});
    if(f[7])sections.push({id:'two',label:f[5],number:'02',en:f[6],zh:f[7]});
  }else{
    if(kind==='correct' && f[5])sections.push({id:'heard',label:'对方可能听到的意思',zh:f[5]});
    if(f[2])sections.push({id:'reason',label:kind==='chat'?'中文翻译':kind==='translate'?'为什么这样说':'表达讲解',zh:f[2]});
    if(f[3]&&f[4])sections.push({id:'alt',label:'还可以这样说',en:f[3],zh:f[4]});
  }
  return sections;
}
function spoken(record,scope){
  const units=[];
  for(const s of answerSections(record)){
    if(!['all','en'].includes(scope) && scope!==s.id)continue;
    if(s.number && scope!=='en')units.push({id:s.id,text:s.label+'。',label:s.label});
    if(s.id==='alt'&&scope==='all')units.push({id:s.id,text:'还可以这样说。',label:s.label});
    if(s.en)units.push({id:s.id,text:s.en,label:s.label});
    if(s.zh && scope!=='en'){
      let text=s.zh;
      if(s.id==='heard'){
        // Clarify the contrast even when the learner isn't looking at the screen.
        const repeat=record.fields[1]!=='自然'&&record.text.length<=85&&!/[\u3400-\u9FFF]/.test(record.text);
        if(repeat)units.push({id:s.id,text:'你刚才的原句是，'+record.text,label:s.label});
        text=(repeat?'对方可能理解成，':'原句表达的意思，')+s.zh;
      }
      units.push({id:s.id,text,label:s.number?'例句翻译':s.label});
    }
  }
  return units;
}
function playUnits(units,scope,waiting=false,rate=prefs.rate){
  stopAudio();
  return player.start(units,{speaker:prefs.accent,speed:rate,scope,waiting});
}
function playSection(id){
  if(player.active?.scope===id){stopAudio();return;}
  playUnits(spoken(current,id),id);
}
function paintAnswer(record){
  const word=record.kind==='word';
  const f=record.fields;
  $('kind').textContent=word?'词语讲解':record.kind==='translate'?'地道翻译':record.kind==='chat'?'Mia 的消息':'地道说法';
  if(!word&&f[1]){
    const verdict=({自然:'原句自然',表达:'表达建议',语法:'语法调整',含义:'留意含义',翻译:topic(record.kind,record.text)==='mixed'?'中英混说':'中译英'})[f[1]]||f[1];
    $('verdict').textContent=verdict;
    $('verdict').dataset.type=['翻译','自然'].includes(f[1])?'ok':'change';
    show($('verdict'),true);
  }
  const target=word?(/[\u3400-\u9fff]/.test(record.text)?'translate':'correct'):'word';
  if(record.kind && record.kind!=='chat' && $('quickMode').dataset.key!==record.id+target){
    $('quickMode').dataset.key=record.id+target;
    $('quickMode').replaceChildren(btn('link',word?'改为整句练习':'改为词语讲解','rotate',()=>{
      if(!current)return;
      begin(current.text,target,current.context,current.clip);
    }));
  }
  if(!f.length)return;
  show($('player'),true);$('copy').disabled=false;
  for(const s of answerSections(record)){
    if($('block-'+s.id))continue;
    const block=el('div','answer-block');block.id='block-'+s.id;
    const replay=btn('round-icon','朗读'+s.label,'volume',()=>playSection(s.id),true);
    replay.dataset.replay=s.id;
    if(s.id==='main'){
      const text=el('span','big-phrase',s.en);text.lang='en';
      replay.classList.add('inline-audio');
      block.append(text,replay);
    }else{
      const head=el('div','section-head');
      if(s.number)head.append(el('span','number',s.number));
      head.append(el('span','',s.label),replay);
      block.append(head);
      if(s.en){const p=el('p','en',s.en);p.lang='en';block.append(p);}
      if(s.zh)block.append(el('p','zh',s.zh));
    }
    $('content').append(block);
  }
  if(record.complete){
    $('star').disabled=false;$('exportVoice').disabled=false;
    $('answerFoot').querySelector('span').textContent=record.reviewed
      ?'精选讲解。补充你的本意，可以获得针对当前语境的建议。'
      :'本地 AI 生成。如果理解有偏差，可以补充你的本意。';
    show($('answerFoot'),true);
  }
}
function refreshSpeech(record){
  if(!record.fields.length)return;
  if(autoSession && player.active===autoSession){
    player.extend(spoken(record,autoSession.scope),!record.complete);
  }else if(!record.started){
    record.started=true;
    if(prefs.autoplay!=='off'&&!document.querySelector('dialog[open]')){
      autoSession=playUnits(spoken(record,prefs.autoplay),prefs.autoplay,!record.complete);
    }
  }
}
async function begin(raw,chosen,scene,clip){
  const text=raw.trim();
  if(!text || !/[\p{L}\d]/u.test(text)){notice('请说或输入一句话，也可以输入一个词。');return;}
  if(text.length>480){notice('这句话有点长，请分两次练习。');return;}
  if(page!=='lesson')originPage=page;
  if(page==='chat')window.conversationUI?.leave();
  cancelExport();cancelMic();cancelCoach();stopAudio();hideModeMenu();
  pendingClip=null;
  const task=coachTask=new AbortController();
  const record=current={id:freshId(),time:Date.now(),text,mode:chosen,context:scene,clip,kind:null,fields:[],complete:false,favorite:false,started:false};
  displayLesson(record);
  show($('busy'),true);
  $('busyLabel').textContent=modelState==='loading'?'正在加载本机模型，可以稍等一会儿…':'正在理解这句话…';
  try{
    const result=await bridge.call('coach',{text,mode:chosen,context:scene},{
      signal:task.signal,
      progress:part=>{
        if(current!==record||task.signal.aborted)return;
        Object.assign(record,part);
        paintAnswer(record);
        if(record.fields.length)$('busyLabel').textContent=record.kind==='word'?'正在准备语境和例句…':'正在整理表达讲解…';
        refreshSpeech(record);
      }
    });
    if(task.signal.aborted||current!==record)return;
    Object.assign(record,result,{complete:true});
    paintAnswer(record);
    refreshSpeech(record);
    if(prefs.save)storeRecord(record);
    $('input').value='';context='';inputChanged();
  }catch(e){
    if(e.name==='AbortError'||task.signal.aborted||current!==record)return;
    if(autoSession)stopAudio();
    show($('failure'),true);
    $('failure').querySelector('p').textContent=e.message;
  }finally{
    if(coachTask===task){coachTask=null;show($('busy'),false);}
  }
}
$('retry').onclick=()=>begin(current.text,current.mode,current.context,current.clip);
$('cancelCoach').onclick=()=>{
  const record=current;
  go('practice',true);
  $('input').value=record.text;setMode(record.mode);context=record.context;inputChanged();
};
$('copy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText(current.fields[0]);notice('英文已复制');
  }catch{
    const r=document.createRange();r.selectNodeContents(document.querySelector('.big-phrase'));
    window.getSelection().removeAllRanges();window.getSelection().addRange(r);
    if(document.execCommand('copy'))notice('英文已复制');else notice('已选中英文，请按 Ctrl + C 复制');
  }
};
function cancelExport(){
  exporting?.abort();exporting=null;
  setIcon($('exportVoice').querySelector('i'),'download');
  $('exportVoice').title='保存完整语音（WAV）';
}
$('exportVoice').onclick=async()=>{
  if(exporting){cancelExport();notice('已取消保存');return;}
  if(!current?.complete)return;
  const lines=spoken(current,'all').flatMap(u=>audioChunks(u.text));
  const task=exporting=new AbortController();
  setIcon($('exportVoice').querySelector('i'),'loader');
  $('exportVoice').title='正在合成，点击取消';
  notice('正在准备完整语音…');
  try{
    const saved=await bridge.call('export',{lines:JSON.stringify(lines),speaker:prefs.accent,speed:prefs.rate*.96},{signal:task.signal});
    if(!task.signal.aborted)notice(saved?'完整语音已保存':'已取消保存');
  }catch(e){if(!task.signal.aborted)notice(e.message);}
  finally{if(exporting===task)cancelExport();}
};
$('star').onclick=()=>{
  const item=library.find(r=>r.id===current.id);
  if(item?.favorite&&!item.history)dialogConfirm('取消这条收藏？','这条练习没有其他记录。取消收藏后，内容会从本机移除。',()=>toggleSaved(current),'取消收藏');
  else toggleSaved(current);
};
$('replayOriginal').onclick=()=>{
  if(player.active?.scope==='original')stopAudio();
  else if(current?.clip)playUnits([{blob:current.clip,label:'你的原声',id:'original'}],'original',false,1);
};
$('playAll').onclick=()=>{
  if(player.active?.scope==='all'){player.toggle();return;}
  if(current?.fields.length){
    current.started=true;
    autoSession=playUnits(spoken(current,'all'),'all',!!coachTask);
  }
};
$('playStop').onclick=stopAudio;
function onPlayback(status){
  const all=status?.scope==='all';
  const action=!all?'播放全部':status.paused?'继续播放':'暂停';
  $('playAll').querySelector('span').textContent=action;
  $('playAll').title=action;
  setIcon($('playAll').querySelector('i'),all&&!status.paused?'pause':'play');
  $('playingInfo').textContent=!status?'英文和中文讲解':status.paused?'已暂停':status.loading?'正在准备声音…':status.label;
  $('player').querySelector('.track span').style.width=(status?.percent||0)+'%';
  show($('playStop'),!!status);
  for(const b of document.querySelectorAll('[data-replay]')){
    const active=status?.id===b.dataset.replay;
    b.classList.toggle('playing',active);
    b.closest('.answer-block').classList.toggle('active',active);
    setIcon(b.querySelector('i'),active && status.scope===status.id?'stop':'volume');
  }
  $('replayOriginal').replaceChildren(icon(status?.scope==='original'?'stop':'play'),status?.scope==='original'?'停止':'听原声');
  $('previewVoice').replaceChildren(icon(status?.scope==='preview'?'stop':'volume'),status?.scope==='preview'?'停止':'试听');
  document.querySelectorAll('[data-listen]').forEach(b=>{
    const active=status?.scope==='item-'+b.dataset.listen;
    b.classList.toggle('playing',active);setIcon(b.querySelector('i'),active?'stop':'volume');
  });
}

function persist(){
  library.sort((a,b)=>b.time-a.time);
  let count=0;
  library=library.filter(r=>{
    if(r.history && ++count>300)r.history=false;
    return r.history||r.favorite;
  });
  write('library',library);
}
function storeRecord(record){
  const old=library.find(r=>r.id===record.id);
  const {id,time,text,mode,context,kind,fields,favorite,reviewed}=record;
  const entry={id,time,text,mode,context,kind,fields,favorite,reviewed,history:old?old.history:(record.kind!=='chat'&&prefs.save),complete:true};
  if(old)Object.assign(old,entry);else library.unshift(entry);
  persist();
}
function toggleSaved(record){
  if(!record?.complete)return;
  record.favorite=!record.favorite;
  if(!record.favorite && !library.some(r=>r.id===record.id))return;
  storeRecord(record);
  if(page==='lesson')setStar(record.favorite);
  else if(page!=='chat')renderList();
  notice(record.favorite?'已加入我的收藏':'已取消收藏');
}
function viewRecord(row){
  stopAudio();originPage=page;
  current={...row,clip:null,started:true,complete:true};
  displayLesson(current);
}
function readableTime(t){
  const d=new Date(t),now=new Date();
  const date=d.toDateString()===now.toDateString()?'今天':d.toLocaleDateString('zh-CN',{year:'numeric',month:'numeric',day:'numeric'});
  return date+' '+d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
}
function renderList(){
  const bookmarked=page==='favorites';
  $('libTitle').textContent=bookmarked?'我的收藏':'练习记录';
  const choices={all:'全部',...(bookmarked?savedLabels:labels)};
  const samples=library.filter(r=>bookmarked?r.favorite:r.history);
  show($('clearHistory'),!bookmarked&&samples.length);
  const query=$('filterText').value.toLowerCase().trim();
  const records=samples.filter(r=>(filter==='all'||topic(r.kind,r.text)===filter)&&[r.text,r.context,...r.fields].join(' ').toLowerCase().includes(query));
  $('filters').replaceChildren();
  for(const [key,title] of Object.entries(choices)){
    const choice=btn('',title,null,()=>{filter=key;stopAudio();renderList();});
    choice.setAttribute('aria-pressed',String(key===filter));
    $('filters').append(choice);
  }
  const items=$('items');
  items.replaceChildren();
  if(!records.length){
    const box=el('div','empty');
    const [name,title,sub]=samples.length?['search','没找到匹配的练习','换个关键词，或试试其他分类。']:bookmarked?
      ['bookmark','还没有收藏','在练习结果里点击书签，就能在这里反复听。']:
      ['clock','还没有练习记录',prefs.save?'完成第一条练习后，可以在这里复习和重听。':'已关闭文字记录。仍然可以手动收藏想复习的内容。'];
    box.append(icon(name),el('h2','',title),el('p','',sub));
    box.append(samples.length?btn('outline','重置筛选',null,()=>{filter='all';$('filterText').value='';renderList();}):
      btn('primary small','去练习','mic',()=>go('practice',true)));
    items.append(box);return;
  }
  for(const row of records){
    const type=topic(row.kind,row.text);
    const card=el('div','item panel');card.dataset.kind=type;
    const main=el('button','item-main');
    const meta=el('div');
    meta.append(el('span','tag',savedLabels[type]),el('span','',readableTime(row.time)));
    const title=el('p','en',row.fields[0]);title.lang='en';
    const sub=el('p','zh',row.kind==='word'?row.fields[1]:row.kind==='chat'?row.fields[2]:row.text);
    main.append(meta,title,sub);
    main.onclick=()=>viewRecord(row);
    const actions=el('div','actions');
    const listen=btn('round-icon','朗读英文','volume',()=>{
      const id='item-'+row.id;
      if(player.active?.scope===id)stopAudio();
      else playUnits(spoken(row,'main'),id);
    },true);
    listen.dataset.listen=row.id;
    const favorite=btn('round-icon',row.favorite?'取消收藏':'收藏','bookmark',()=>{
      if(row.favorite&&!row.history)dialogConfirm('取消这条收藏？','这条练习没有其他记录。取消收藏后，内容会从本机移除。',()=>{stopAudio();toggleSaved(row);},'取消收藏');
      else {stopAudio();toggleSaved(row);}
    },true);
    favorite.setAttribute('aria-pressed',String(row.favorite));
    actions.append(listen,favorite);
    if(!bookmarked) actions.append(btn('round-icon','删除记录','trash',()=>{
      stopAudio();
      dialogConfirm('删除这条练习记录？',row.favorite?'收藏夹里的内容会保留。':'原句和讲解将从本机移除，删除后无法恢复。',()=>{
        row.history=false;persist();renderList();player.clearCache();
      });
    },true));
    card.append(main,actions);items.append(card);
  }
}
$('filterText').oninput=()=>{stopAudio();renderList();};
$('clearHistory').onclick=()=>{
  stopAudio();
  dialogConfirm('清空所有练习记录？','本机的练习记录将被清空，已收藏的内容会保留。这个操作无法撤销。',()=>{
    library.forEach(r=>r.history=false);persist();filter='all';$('filterText').value='';renderList();player.clearCache();notice('练习记录已清空');
  },'确认清空');
};
document.addEventListener('keydown',e=>{
  if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]'))return;
  if(e.key==='Escape'){
    if(!$('modeMenu').hidden){hideModeMenu();$('modeBtn').focus();return;}
    if(phase!=='idle'){cancelMic();return;}
    if(player.active){stopAudio();return;}
    if(page==='lesson'&&!coachTask)go(originPage);
    return;
  }
  if(e.code==='Space' && (page==='practice'||page==='lesson') && !e.target.closest('input,textarea,select,[contenteditable],button:not(#mic)')){
    e.preventDefault();
    if(!e.repeat){
      if(page==='lesson')$('reRecord').click();
      else toggleMic();
    }
  }
});
window.addEventListener('pagehide',leavePractice);
window.addEventListener('pagehide',resetDictation);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden && dictation){resetDictation();notice('已取消口述，原有文字已保留。');}
  if(document.hidden && (phase==='recording'||phase==='request')){cancelMic();notice('窗口已隐藏，录音已取消。');}
});
setMode('auto');syncPrefs();micPhase('idle');paintExamples();bridge.hello();

