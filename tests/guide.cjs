const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright');
(async()=>{
  const root=path.resolve(__dirname,'..');
  fs.mkdirSync(path.join(root,'.build'),{recursive:true});
  const browser=await chromium.launch({headless:true,executablePath:process.env.ECHO_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--autoplay-policy=no-user-gesture-required','--mute-audio']});
  try{
    const page=await browser.newPage({viewport:{width:1260,height:950},locale:'zh-CN'});
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    page.on('request',request=>{if(!request.url().startsWith('file:'))errors.push('Nonlocal request');});
    await page.goto(pathToFileURL(path.join(root,'开始使用.html')).href);
    await page.waitForFunction(()=>[...document.images].every(i=>i.complete&&i.naturalWidth>0),{},{timeout:9000});
    await page.waitForFunction(()=>[...document.querySelectorAll('audio')].every(a=>a.duration>0||a.error),{},{timeout:10000});
    const media=await page.evaluate(()=>[...document.querySelectorAll('audio')].map(a=>({name:a.getAttribute('src'),duration:a.duration,error:a.error?.message})));
    console.log(media);
    assert(media.length===6&&media.every(a=>a.duration>1&&!a.error));
    for(const href of await page.locator('a').evaluateAll(links=>links.map(e=>e.getAttribute('href')))){
      if(href==='https://github.com/w20300827-source/EchoEnglish/releases/download/v1.0.3/EchoEnglish-1.0.3.apk')continue;
      assert(fs.existsSync(path.join(root,href)),href);
    }
    const snap=async(name,width)=>{
      await page.setViewportSize({width,height:940});
      await page.evaluate(async()=>{await document.getElementById('shot').decode();});
      const check=await page.evaluate(()=>[document.body.scrollWidth,document.documentElement.scrollWidth,innerWidth]);
      assert(check[0]<=width&&check[1]<=width,name+' overflow '+check);
      await page.screenshot({path:path.join(root,'.build','guide-'+name+'.png'),fullPage:true});
    };
    await snap('android',1260);
    await page.locator('#windows').click();
    assert(await page.locator('#desktop').isVisible());
    assert(!await page.locator('#mobile').isVisible());
    await snap('windows',1080);
    await page.locator('#android').click();
    assert(!await page.locator('#desktop').isVisible());
    await snap('mobile',360);
    await snap('narrow',320);
    for(let i=0;i<media.length;i++){
      await page.locator('audio').nth(i).evaluate(a=>a.play());
      await page.waitForFunction(n=>{
        const a=document.querySelectorAll('audio')[n];
        return a.currentTime>.1||a.error||a.paused;
      },i,{timeout:9000});
      const status=await page.locator('audio').nth(i).evaluate(a=>({time:a.currentTime,paused:a.paused,error:a.error?.message}));
      console.log(media[i].name,status);
      assert(status.time>.1&&!status.paused&&!status.error);
      assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('audio')).filter(a=>!a.paused).length),1);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS guide / 4 screen layouts / 6 playable WAVs / no network');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1});

