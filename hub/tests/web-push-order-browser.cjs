'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const site=await require('./web-push-site')();
  const b=await chromium.launch({args:['--disable-gpu']});
  let release;
  try {
    const p=await site.open(b);
    p.setDefaultTimeout(5000);
    await p.addInitScript(sub=>{
      window.Notification=class {static permission='granted';};
      localStorage.setItem('ach-session-push','1');
      let current;
      PushManager.prototype.getSubscription=async()=>current;
      PushManager.prototype.subscribe=async()=>current={...sub,unsubscribe:async()=>{current=null;}};
    },site.sub);
    const held=new Promise(done=>release=done);
    let pending=true;
    await p.route('**/api/plugins/mobile-web/push',async r=>{
      if(!pending)return r.continue();
      pending=false;
      await held;
      return r.fulfill({status:503,json:{error:'offline'}});
    });
    await p.goto(site.url+'/?t=fixture');
    await p.waitForFunction(()=>booted && navigator.serviceWorker.controller);
    await p.evaluate(()=>HubSessionPush.open());
    await p.getByText('알림 켜기',{exact:true}).click();
    await p.locator('[data-push=test]:visible').waitFor();
    const delayed=p.waitForResponse(r=>r.status()===503 && r.url().endsWith('/plugins/mobile-web/push'));
    release();
    await (await delayed).finished();
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))));
    assert.equal(await p.evaluate(()=>HubSessionPush.enabled()),true);
    assert.equal(site.push.enabled,true);
    console.log('PASS older failed check cannot undo a successful push registration');
  } finally {release?.();await b.close();await site.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
