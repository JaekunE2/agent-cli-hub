'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:820}});
    page.setDefaultTimeout(7500);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      window.resizeErrors=[];
      window.addEventListener('error',e=>{
        if (e.message?.includes('ResizeObserver')) window.resizeErrors.push(e.message);
      });
    });
    await page.route('**/api/apps',r=>r.fulfill({json:{apps:[{id:'ai-relay',aiRelay:true}]}}));
    await page.goto(app.url);
    await page.waitForSelector('.side-hd.df-tight #aiChatDock');
    for(const px of [380,248,330,270]){
      await page.evaluate(width=>document.documentElement.style.setProperty('--side-w',width+'px'),px);
      await page.waitForFunction(tight=>document.querySelector('.side-hd').classList.contains('df-tight')===tight,px<310);
    }
    for (const width of [390,1440,760,1280]) {
      await page.setViewportSize({width,height:820});
      await page.waitForFunction(mobile=>document.querySelector('#aiChatDock')?.previousElementSibling?.id===
        (mobile?'mBrandHome':'brandHome'),width<=760);
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      assert.equal(await page.locator('#aiChatDock').count(),1);
    }
    assert.deepEqual(await page.evaluate(()=>window.resizeErrors),[]);
    assert.deepEqual(errors,[]);
    console.log('PASS relay docking, mobile handoff and sidebar resizing');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
