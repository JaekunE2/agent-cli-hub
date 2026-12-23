'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,390,760]){
      const p=await browser.newPage({viewport:{width,height:720},hasTouch:true,isMobile:true});
      p.setDefaultTimeout(6000);
      await p.route('**/*',route=>new URL(route.request().url()).origin===app.url ? route.continue() : route.abort());
      await p.route('**/api/apps',r=>r.fulfill({json:{apps:[{id:'ai-relay',aiRelay:true}]}}));
      await p.goto(app.url);
      await p.waitForFunction(()=>booted && window.openRelayFloat);
      await p.evaluate(()=>{
        applyStyle('sakuga');hubMotion.setMotion('standard');
        const tap=document.createElement('button');
        tap.style.cssText='position:fixed;left:8px;bottom:8px;width:80px;height:48px;z-index:61';
        tap.id='behind';
        window.fired=0;
        tap.onclick=tap.onpointerdown=()=>fired++;
        document.body.append(tap);
      });
      for(const tap of [()=>p.touchscreen.tap(30,684),()=>p.mouse.click(30,684)]){
        for(const kind of ['menu','server','floating']){
          await p.evaluate(kind=>{
            const anchor=document.querySelector('.mtop button');
            if(kind==='menu')openMoreMenu(anchor,[{label:'작업'}]);
            if(kind==='server')toggleServerStatusPopover(anchor);
            if(kind==='floating') window.openRelayFloat('settings');
          },kind);
          const shade=p.locator('.hub-menu-shade');
          await shade.waitFor();
          await tap();
          await shade.waitFor({state:'hidden',timeout:1200});
          assert.equal(await p.evaluate(()=>fired),0,kind);
        }
        await tap();
        assert.equal(await p.evaluate(()=>fired),2);
        await p.evaluate(()=>{window.fired=0});
      }
    }
  }finally{await browser.close();await app.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
