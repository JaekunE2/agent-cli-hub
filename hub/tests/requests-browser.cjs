'use strict';
const fixture=require('./browser-fixture');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const page=await browser.newPage({serviceWorkers:'block',viewport:{width:320,height:650}});
    await page.route('**/*',r=>new URL(r.request().url()).origin===app.url?r.continue():r.abort());
    page.setDefaultTimeout(5000);
    const items=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/api/plugins/requests**',r=>{
      if(r.request().method()==='GET')return r.fulfill({json:{items,maxText:15}});
      const row={...r.request().postDataJSON(),id:'R432',status:'open',createdAt:Date.now()};
      items.push(row);
      return r.fulfill({json:{item:row}});
    });
    await page.goto(app.url+'/?t=fixture');
    await page.waitForFunction(()=>booted);
    await page.addScriptTag({path:require.resolve('../plugins/requests/ui.js')});
    // The Hub excludes Requests from its registry. Exercise the plugin's own form.
    assert.equal(await page.evaluate(()=>!!HubPlugins.views.requests),false);
    await page.evaluate(()=>{state.sel={kind:'requests'};return viewRequests()});
    await page.fill('#rqTitle','세션별 확인');
    await page.fill('#rqText','가'.repeat(16));
    assert(await page.isDisabled('#rqAdd'));
    await page.fill('#rqText','요청 내용');
    await page.selectOption('#rqFilter','done');
    await page.waitForSelector('#rqForm');
    assert.equal(await page.inputValue('#rqText'),'요청 내용');
    await page.click('#rqAdd');
    await page.getByText('접수 R432 · 대기').waitFor();
    assert.equal(await page.inputValue('#rqFilter'),'active');
    assert.equal(items.length,1);
    assert.equal(items[0].title,'세션별 확인');
    assert.equal(items[0].text,'요청 내용');
    assert.equal(await page.locator('[data-rq=R432]').count(),1);
    assert.deepEqual(errors,[]);
    console.log('PASS limit, filter and receipt');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
