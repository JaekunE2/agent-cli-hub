'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=require('./workspace-folder-browser-fixture.cjs');

(async()=>{
  const browser=await chromium.launch({args:['--disable-gpu']});
  const app=await fixture('en');
  try{
    for(const forwarded of [true,false]){
      const page=await browser.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
      const errors=[];
      page.setDefaultTimeout(8000);
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{window.HUB_RELAY=true});
      if(forwarded)await page.setExtraHTTPHeaders({'x-hub-relay-internal':'fixture'});
      await page.goto(app.url+'/?t=fixture&open=t:1&tab=dock');
      await page.locator('[data-session-views]').waitFor();
      const folder=page.locator('#bar [data-workspace-folder]').first();
      assert.ok(!(await folder.getAttribute('title')).includes(app.main));
      await page.locator('[data-session-views]').click();
      const response=page.waitForResponse(r=>r.url().includes('/folders')&&r.request().method()==='GET');
      await page.getByRole('menuitem',{name:'Reference folder settings',exact:true}).click();
      const data=await (await response).json();
      assert.equal('primaryCwd' in data,!forwarded);
      const detail=page.locator('[data-folder-detail]');
      await detail.filter({hasText:'Reference folders 0'}).waitFor();
      assert.ok(!(await detail.innerText()).includes(app.main));
      assert.equal(await page.locator('[data-folder-main]').count(),0);
      assert.deepEqual(errors,[]);
      await page.close();
    }
    assert.deepEqual(app.errors,[]);
    console.log('PASS mobile relay hides local folder controls with current and legacy replies');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
