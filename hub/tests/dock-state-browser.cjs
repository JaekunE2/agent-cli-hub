'use strict';
const assert=require('node:assert/strict');
const { chromium }=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture=require('./browser-fixture');
(async()=>{
  let browser, closed=false;
  const errors=[];
  const app=await fixture({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    if(url.pathname!=='/api/console/read')return false;
    res.end(JSON.stringify(closed ? {ok:false,error:'closed'} : {ok:true,lines:['previous frame']}));
    return true;
  });
  try {
    browser=await chromium.launch();
    const page=await browser.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(app.url+'/?t=fixture&open=t:2&tab=split');
    const width=()=>page.locator('.dock-pane:visible').first().evaluate(el=>el.offsetWidth);
    const slider=page.locator('.dock-resizer'), input=page.locator('#tin');
    await slider.waitFor();
    const before=await width();
    await slider.press('ArrowRight');
    const after=await width();
    assert(after>before);
    if(!await input.isVisible())await page.click('#tDockToggle');
    await input.fill('한글 초안');
    await input.evaluate(el=>el.setSelectionRange(2,2));
    await page.click('#tDockToggle');
    await page.locator('#tDockToggle').getByText(/초안/).waitFor();
    await page.click('#tDockToggle');
    assert.equal(await input.evaluate(el=>el.selectionStart),2);
    await page.setViewportSize({width:390,height:470});
    await page.locator('.dock-compact').getByText(/열린 보기 2개/).waitFor();
    assert.equal(await page.locator('.dock-pane:visible').count(),1);
    await page.setViewportSize({width:1280,height:720});
    await slider.waitFor();
    await page.waitForFunction(w=>document.querySelector('.dock-pane:not([hidden])')?.offsetWidth===w,after);
    assert.equal(await width(),after);
    assert.equal(await input.inputValue(),'한글 초안');
    await page.evaluate(()=>{
      const session='aaaaaaaa-bbbb-cccc-dddd-000000000001';
      state.consoles=[{id:44,title:'external',pids:[44]}];
      state.live=[{pid:44,sessionId:session,startedAt:1000,agent:'codex'}];
      select({kind:'console',id:'44',session},'split');
    });
    await page.getByText('previous frame').waitFor();
    closed=true;
    await page.locator('.console-identity[data-readonly=true]').waitFor();
    assert.equal(await page.locator('#scr').textContent(),'previous frame');
    assert(await page.locator('#btnSend').isDisabled());
    assert(await page.locator('[data-chat-prompt]').evaluate(el=>el.readOnly));
    assert.deepEqual(errors,[]);
    console.log('PASS split, keyboard, caret and read-only console');
  } finally { await browser?.close(); await app.close(); }
})().catch(error=>{console.error(error); process.exitCode=1;});
