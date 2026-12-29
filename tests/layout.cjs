/* Deterministic layout baselines. The real model and audio path is exercised by Preview.cs. */
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
fs.mkdirSync(path.join(root,'.build'),{recursive:true});
const assert=require('node:assert/strict');
const url='https://practice.echo-english.invalid/';
const script=async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.ECHO_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--autoplay-policy=no-user-gesture-required','--mute-audio']});
  try {
    const page=await browser.newPage({viewport:{width:1150,height:770},deviceScaleFactor:1,locale:'zh-CN'});
    const issues=[];
    page.on('pageerror',e=>issues.push(String(e)));
    page.on('console',m=>{ if(m.type()==='error')issues.push(m.text()); });
    await page.route('**/*',async route=>{
      const raw=route.request().url();
      if(raw.startsWith('blob:')||raw.startsWith('data:'))return route.continue();
      if(!raw.startsWith(url))return route.abort();
      const name=path.basename(raw);
      if(!fs.existsSync(path.join(root,'app','ui',name)))return route.fulfill({status:404,body:'missing'});
      await route.fulfill({path:path.join(root,'app','ui',name)});
    });
    await page.addInitScript(()=>{
      const listeners=[];
      const send=data=>setTimeout(()=>listeners.forEach(f=>f({data})),5);
      const message=raw=>{
        const {id,method,text,mode}=raw;
        if(method==='hello')send({type:'status',state:'ready'});
        if(method==='speak')send({id,error:'Audio not enabled in layout test'});
        if(method==='chat'){
          const reply=mode==='example'?'I always drink green tea on rainy afternoons.':'That sounds cozy! Do you prefer it sweet or plain?';
          send({id,part:{reply}});
          send({id,value:{reply,chinese:mode==='example'?'下雨的下午我总会喝绿茶。':'听起来真舒服！你喜欢加糖还是喝原味的？',kind:mode==='exchange'?'translate':null,fields:mode==='exchange'?['I like drinking green tea on rainy days.','翻译','用 on rainy days 表示在下雨天。','','']:null}});
        }
        if(method==='coach'){
          const kind=mode==='auto'?'correct':mode;
          const fields=kind==='word'?
          ['web coding','指为网页编写代码。日常说到这个领域时，英语母语者更常用 web development。','刚开始学做网页',"I'm learning how to build websites.",'我正在学怎么做网站。','谈论工作方向','I work in web development.','我从事网站开发。']:
          ["I'm bored.",'含义','如果你想表达自己觉得无聊，用 bored。原句语法没错，但 boring 形容的是让人觉得无聊的人或事。',"I'm getting a little bored.",'表示开始觉得有点无聊，语气更委婉。','我这个人很没趣。'];
          send({id,value:{kind,fields}});
        }
      };
      window.chrome=window.chrome||{};
      window.chrome.webview={addEventListener:(_,f)=>listeners.push(f),postMessage:message};
      if(!localStorage.getItem('echo.1.prefs'))localStorage.setItem('echo.1.prefs',JSON.stringify({autoplay:'off'}));
    });
    await page.goto(url+'index.html');
    const note=await page.evaluate(()=>cleanFeedback({kind:'translate',fields:['I like drinking green tea on rainy days.','翻译',"在美式口语中，'on rainy days' 比 'on rainy days' 更自然。",'I enjoy sipping tea whenever it rains.','alternative 更强调享受过程。']}).fields);
    assert(note[2].includes('on rainy days')&&!note[2].includes('比 \'on rainy days\''));
    assert(!note[4].includes('alternative'));
    const ss=async(name,w,h)=>{
      await page.setViewportSize({width:w,height:h});
      await page.waitForTimeout(210);
      const check=await page.evaluate(()=>({scroll:document.body.scrollWidth,win:innerWidth,height:document.body.scrollHeight,overlaps:[...document.querySelectorAll('.hero .rec-status, .compose, .examples, .hero h1, .recorder .mic')].filter(n=>n.offsetWidth).map(n=>[n.className,n.getBoundingClientRect().top,n.getBoundingClientRect().bottom])}));
      console.log(name,JSON.stringify(check));
      assert(check.scroll<=check.win);
      await page.screenshot({path:path.join(root,'.build',name+'.png')});
    };
    await ss('conversation',1150,770);
    await ss('conversation-small',540,610);
    await page.setViewportSize({width:1150,height:770});
    await page.locator('#chatText').fill('我喜欢在下雨天喝 green tea。');
    await page.locator('#chatText').press('Enter');
    await page.locator('.tip-main').waitFor({timeout:3500});
    await ss('dialogue',1150,770);
    await ss('dialogue-narrow',520,670);
    await page.locator('#sentencePrompt').click();
    await page.locator('.chat-english').nth(2).waitFor({timeout:3500});
    await page.locator('#chatSearch').click();
    await page.locator('#chatQuery').fill('green tea');
    assert.equal(await page.locator('#chatMatches').textContent(),'2 / 2');
    await page.locator('#closeFind').click();
    await page.locator('#chatMore').click();await page.locator('#choosePaper').click();
    await page.locator('button[data-bg=sky]').click();
    assert.equal(await page.locator('#chatWall').getAttribute('data-bg'),'sky');
    await page.reload();
    assert.equal(await page.locator('.exchange').count(),3);
    await page.locator('.rail [data-page=practice]').click();
    await page.locator('#autoToggle').click();
    await ss('home',1150,770);await ss('compact',1000,634);await ss('wide',1450,910);await ss('narrow',585,788);await ss('phone',390,844);
    await page.setViewportSize({width:1150,height:770});
    await page.locator('#autoToggle').click();
    await page.locator('.sample').first().click();
    await page.locator('#answerFoot').waitFor();
    await ss('response',1150,770);
    await page.locator('#star').click();
    await page.locator('#edit').click();await ss('editing',1150,770);await page.keyboard.press('Escape');
    await page.locator('#back').click();
    await page.locator('.sample').nth(3).click();
    await page.locator('#answerFoot').waitFor();
    await ss('word',1150,770);await ss('word-small',560,720);
    await page.setViewportSize({width:1150,height:770});
    await page.locator('nav [data-page=history]').click();
    assert.equal(await page.locator('.item').count(),2);
    await ss('history',1150,770);
    await page.locator('#settingsBtn').click();
    await ss('settings',1150,770);
    await page.keyboard.press('Escape');
    await page.locator('#clearHistory').click();await page.locator('#confirmYes').click();
    assert.equal(await page.locator('.item').count(),0);
    await page.locator('nav [data-page=favorites]').click();
    assert.equal(await page.locator('.item').count(),1);
    await page.reload();await page.locator('.rail [data-page=favorites]').click();
    assert.equal(await page.locator('.item').count(),1);
    await page.locator('.item-main').click();
    assert.equal(await page.locator('.big-phrase').textContent(),"I'm bored.");
    await page.locator('#back').click();await page.locator('nav [data-page=practice]').click();
    await page.locator('#modeBtn').click();await page.locator('button[data-mode=word]').click();
    assert.equal(await page.locator('#modeBtn span').textContent(),'词语讲解');
    await page.locator('#input').fill('<img src="error" onerror=alert(1)>');
    await page.locator('#send').click();
    await page.locator('#answerFoot').waitFor();
    assert.equal(await page.locator('#originalText img').count(),0);
    assert.deepEqual(issues,[]);
    console.log('layout and interaction tests passed');
  } finally{await browser.close();}
};
script().catch(e=>{console.error(e);process.exitCode=1;});

