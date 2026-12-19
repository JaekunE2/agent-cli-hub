'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  let browser;
  try{
    browser=await chromium.launch({args:['--disable-gpu']});
    for(const width of [360,1280]){
      const p=await browser.newPage({viewport:{width,height:760}});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(5000);
      await p.goto(app.url);
      await p.evaluate(()=>{
        const now=Date.now();
        state.services={...state.services,hub:{ok:true,
          recovery:{build:String(now),node:'v24',lostAt:now-5500,readyAt:now,apiAt:now,ptyAt:now,exitCode:'0x00000001'},
          lastError:{code:'ENOSPC',tag:'write',at:now,count:3}}};
        toggleServerStatusPopover(document.querySelector(innerWidth<600?'#mBrandHome':'#brandHome'));
      });
      await p.locator('.srv-detail summary').press('Enter');
      const detail=p.locator('.srv-detail[open]');
      const text=await detail.innerText();
      for(const key of ['ENOSPC','디스크','5.5 s','0x00000001','× 3'])assert.ok(text.includes(key),key);
      assert.ok(await p.locator('.srv-pop').evaluate(el=>el.scrollWidth<=el.clientWidth));
      await p.keyboard.press('Escape');
      await p.locator('.srv-pop').waitFor({state:'detached'});
      assert.deepEqual(errors,[]);
      console.log('PASS recovery details',width);
      await p.close();
    }
  }finally{await browser?.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
