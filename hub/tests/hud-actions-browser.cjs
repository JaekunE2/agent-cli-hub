'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const hud=require('../hud-actions');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,1280]){
      const page=await browser.newPage({viewport:{width,height:740},userAgent:width===320?'Mozilla/5.0 (Linux; Android 16) Chrome/139 Mobile':'desktop'});
      page.setDefaultTimeout(3500);
      const calls=[];
      const device={
        phones:async()=>{calls.push('adb');return []},
        phoneKey:async(id,key)=>{calls.push([id,key])}
      };
      await page.route('**/api/hud-control',async route=>{
        const json=await hud(route.request().postDataJSON(),device,key=>{calls.push(key)});
        await route.fulfill({json});
      });
      await page.route('**/api/relay/status',r=>r.fulfill({json:{connected:true,fixedUrl:'https://relay.example/h/example'}}));
      await page.route('**/app-signal-hud/*/channel',async route=>{
        const {op,client,text}=route.request().postDataJSON();
        calls.push(op);
        const room={state:'idle',rev:'one'};
        const plan={client,rev:'one',steps:[{kind:'scroll',value:'down'}]};
        await route.fulfill({json:op==='home'?room:plan});
      });
      await page.goto(app.url+'/?t=fixture');
      await page.evaluate(()=>{
        const holder=document.createElement('div');
        holder.style.cssText='position:fixed;inset:0;z-index:9999';
        document.body.append(holder);
        const pc=document.createElement('div');
        pc.id='hud-demo';
        holder.append(pc);
        mountHudControls(pc);
      });
      const panel=page.locator('.hud-control');
      await page.locator('#hud-demo').evaluate(async el=>{
        const f=document.createElement('iframe');
        el.append(f);
        f.contentDocument.body.innerHTML='<input id="wake" value="시그널,허브"><img id="picture">';
        const img=f.contentDocument.querySelector('img');
        img.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle r="16"/></svg>');
        await img.decode();
      });
      await panel.getByText('워치 동기화').click();
      await page.click('.hub-confirm [value=ok]');
      await panel.getByText(/허브 설정 받기/).waitFor();
      const synced=await hud({target:'pc',action:'profile'});
      assert.equal(synced.word,'시그널');
      assert(synced.portrait.length>0);
      await panel.getByText('재생 / 일시정지').click();
      await panel.locator('[data-target=phone]').click();
      assert(await page.locator('#hud-demo').isHidden());
      assert.doesNotMatch(await panel.innerText(),/ADB|USB|디버깅/i);
      assert.equal(await panel.locator('select').count(),0);
      assert.doesNotMatch(await panel.innerText(),/DroidDive|Gemini|연결 앱/);
      await panel.getByText(/릴레이 연결됨/).waitFor();
      assert.match(await panel.locator('[data-apk]').getAttribute('href'),/\/app-hud-studio\/[^/]+\/signal-hud-android\.apk$/);
      await panel.getByText('아래로 스크롤').click();
      await panel.getByText(/인식한 동작 · 스크롤 · 미실행/).waitFor();
      assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
      await panel.locator('[data-target=pc]').click();
      await panel.getByText('PC 상태 확인').waitFor();
      assert(!await page.locator('#hud-demo').evaluate(el=>el.hidden));
      assert.deepEqual(calls,[179,'home','phone']);
      assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
      console.log('PASS HUD',width);
      await page.close();
    }
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
