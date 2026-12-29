'use strict';
(()=>{
  if(!window.EchoAndroid)return;
  const listeners=[];
  let incoming='';
  window.echoFeed=(part,last)=>{
    incoming+=part;
    if(!last)return;
    const payload=incoming;incoming='';
    const data=JSON.parse(payload);
    listeners.forEach(fn=>fn({data}));
  };
  window.echoHost={
    addEventListener(type,fn){if(type==='message')listeners.push(fn);},
    postMessage(request){window.EchoAndroid.postMessage(JSON.stringify(request));}
  };
  const $=id=>document.getElementById(id);
  document.documentElement.classList.add('android');
  ['0','1'].forEach(key=>$('accent').querySelector('option[value="'+key+'"]')?.remove());
  const more=$('chatMenu'),before=$('newSubject');
  for(const button of document.querySelectorAll('.rail-tabs [data-page]:not([data-page="chat"])')){
    const other=button.cloneNode(true);
    other.removeAttribute('aria-current');
    other.lastChild.textContent=button.title;
    other.classList.add('mobile-link');
    more.insertBefore(other,before);
  }
  const links={chat:'聊天',practice:'精练',history:'记录',favorites:'收藏'};
  for(const b of document.querySelectorAll('nav button[data-page]'))b.lastChild.textContent=links[b.dataset.page]||b.lastChild.textContent;
  $('chooseClip').title='从手机导入 60 秒以内的录音';
  $('chatText').placeholder='发消息，中文、英文都可以…';
  window.echoBack=()=>{
    const modal=document.querySelector('dialog[open]');
    if(modal){modal.close();return true;}
    if(page==='chat'){
      if(!$('voiceBar').hidden){$('cancelVoice').click();return true;}
      if(document.querySelector('.chat-menu:not([hidden])')){
        document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));return true;
      }
      if(!$('chatFind').hidden){$('closeFind').click();return true;}
      if(!$('composeNote').hidden){$('resetSend').click();return true;}
      return false;
    }
    if(page==='lesson')$('back').click();
    else if(phase!=='idle')cancelMic();
    else go('chat');
    return true;
  };
  window.echoPause=()=>{
    if(page==='chat')window.conversationUI?.pause();
    if(phase!=='idle')cancelMic();
    stopAudio();
  };
  document.addEventListener('DOMContentLoaded',()=>{
    const entry=$('chatText');
    entry.setAttribute('enterkeyhint','send');
    entry.setAttribute('autocapitalize','sentences');
    // Android keyboards can emit a line break without a keydown event.
    entry.addEventListener('beforeinput',e=>{
      if(e.isComposing||!['insertParagraph','insertLineBreak'].includes(e.inputType))return;
      e.preventDefault();
      const send=$('chatSend');
      if(entry.value.trim()&&!send.disabled)send.click();
    });
    const label=$('localStatus')?.nextElementSibling;
    if(label)label.textContent='识别、聊天和朗读都在手机本地运行。麦克风原声只供临时回听。';
    $('profile').querySelector('.about').textContent='我会用美式英语跟你聊天。你可以说中文、英文，也可以混着说。点语音跟读，点「译文」看中文。所有对话都在手机上处理，断网也能使用。';
  });
})();

