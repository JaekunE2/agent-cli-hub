'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const page=await browser.newPage({viewport:{width:320,height:700},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(4500);
    await require('./ui-catalog/mock.cjs')(page,app.url,'dark');
    let hold=false,failed=false;
    const response={json:{key:'demo',enabled:false,available:true,recent:[]}};
    const pending=[];
    await page.route('**/api/term/read?*',r=>r.fulfill({json:{ok:true,lines:[]}}));
    await page.route('**/api/transcript?*',r=>failed?r.abort():r.fallback());
    await page.route('**/api/chat-progress?*',r=>{
      if(!hold)return r.fulfill(response);
      pending.push(r);
    });
    const select=id=>page.evaluate(id=>select({kind:'term',id},'chat',true),id);
    const run=()=>page.evaluate(()=>{void sessionRefresh.run()});
    const text=()=>page.locator('.ptr-pill').textContent();
    await select('2');
    await page.locator('.smart-switch:visible').waitFor();
    hold=true;
    await page.evaluate(()=>{void ChatProgress.refresh();void ChatProgress.refresh()});
    await run();
    await page.waitForTimeout(240);
    assert.equal(pending.length,2);
    assert.equal(await text(),'세션 새로고침 중…');
    hold=false;
    await Promise.all(pending.splice(0).map(r=>r.fulfill(response)));
    await page.locator('.ptr-pill.complete').waitFor();
    await select('1');
    assert.equal(await page.locator('.ptr-pill').getAttribute('aria-hidden'),'true');
    await select('2');
    await page.locator('.smart-switch:visible').waitFor();
    failed=true;
    await run();
    await page.locator('.ptr-pill:has-text("실패")').waitFor();
    assert.equal(await page.locator('.ptr-pill.complete').count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    console.log('PASS queued SMART, session switch and failed transcript');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
