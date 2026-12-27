'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture=require('./chat-progress-fixture.cjs');

(async()=>{
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [390,1366]){
      const app=await fixture('ko');
      const page=await browser.newPage({viewport:{width,height:800}});
      page.setDefaultTimeout(3500);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      try{
        await page.addInitScript(()=>{
          window.QUICK_TUNNEL=true;
          window.LOCAL_TOKEN='quick-session';
        });
        async function open(){
          await page.goto(app.url);
          await page.evaluate(id=>select({kind:'gemini',id}),app.id);
        }
        await open();
        assert.equal(await page.evaluate(()=>state.recentFilter),'live');
        await page.locator('.smart-switch:visible').click();
        await page.locator('.smart-switch:enabled[aria-checked=true]').waitFor();
        await page.waitForFunction(()=>state.chatEventsOnline?.());
        const job=app.start();
        job.report(35,'[Build] 테스트');
        await page.locator('.smart-meter[aria-valuenow="35"]').waitFor();
        await open();
        await page.locator('.smart-meter[aria-valuenow="35"]').waitFor();
        await page.locator('#side [data-rfilt=""]').evaluate(el=>el.click());
        await open();
        assert.equal(await page.evaluate(()=>state.recentFilter),'');
        assert.equal(await page.locator('.smart-switch:visible[aria-checked=true]').count(),1);
        await page.locator('.smart-meter[aria-valuenow="35"]').waitFor();
        await page.locator('#side [data-rfilt="live"]').evaluate(el=>el.click());
        await page.locator('.smart-meter[aria-valuenow="35"]').waitFor();
        await page.goto(app.url+'/?open=t:2&tab=screen');
        await page.locator('.smart-switch:visible').click();
        await page.locator('.smart-switch:enabled[aria-checked=true]').waitFor();
        await page.waitForFunction(()=>state.chatEventsOnline?.());
        const task=app.startTerm();
        task.report(42,'[Test] Codex');
        await page.locator('.smart-meter[aria-valuenow="42"]').waitFor();
        await page.locator('#side [data-rfilt=""]').evaluate(el=>el.click());
        await page.reload();
        await page.locator('.smart-meter[aria-valuenow="42"]').waitFor();
        assert.equal(await page.locator('.smart-switch:visible[aria-checked=true]').count(),1);
        await page.waitForFunction(()=>state.chatEventsOnline?.());
        task.report(77,'[Test] Codex');
        await page.locator('.smart-meter[aria-valuenow="77"]').waitFor();
        await page.evaluate(()=>select({kind:'term',id:'2'},'chat'));
        await page.locator('.smart-meter[aria-valuenow="77"]').waitFor();
        assert.equal(await page.locator('.chat-progress-host').count(),1);
        assert.deepEqual(errors,[]);
        console.log('SMART quick-session OK',width);
      }finally{await page.close();await app.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
