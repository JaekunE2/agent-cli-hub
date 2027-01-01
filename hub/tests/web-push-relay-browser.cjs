'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async()=>{
  const site=await require('./web-push-site')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await site.open(b,{viewport:{width:360,height:750},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(12500);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(sub=>{
      window.HUB_RELAY=window.QUICK_TUNNEL=true;
      window.HUB_RELAY_BASE=location.pathname.slice(0,-1);
      window.Notification=class {
        static permission='granted';
        constructor(){window.notified=true;}
      };
      let current;
      PushManager.prototype.getSubscription=async()=>current;
      PushManager.prototype.subscribe=async()=>current={...sub,unsubscribe:async()=>{current=null;}};
    },site.sub);
    const open=async id=>{
      await p.goto(site.url+'/h/'+id+'/?t=fixture');
      await p.waitForFunction(()=>booted && state.mobileWeb?.push);
      await p.evaluate(()=>HubSessionPush.open());
      await p.locator('[data-push=toggle]:visible').waitFor();
      assert.equal(await p.locator('[data-push=toggle]').textContent(),'알림 켜기');
    };
    await open('alpha');
    await p.locator('[data-push=toggle]').click();
    await p.locator('[data-push=test]').click();
    await p.getByText(/푸시 서비스가 요청/).waitFor();
    await require('./web-push-contract.cjs').verifyTest(site,p,'/h/alpha/');
    assert.equal(await p.evaluate(async()=>(await navigator.serviceWorker.ready).scope),site.url+'/h/alpha/');
    await open('other');
    assert.equal(await p.evaluate(()=>HubSessionPush.enabled()),false);
    assert.equal(await p.evaluate(async()=>(await navigator.serviceWorker.ready).scope),site.url+'/h/other/');
    assert.deepEqual(await p.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).map(r=>new URL(r.scope).pathname).sort()),['/h/alpha/','/h/other/']);
    assert.deepEqual(errors,[]);
    console.log('PASS isolated relay push registration, opt-in and worker notice');
  } finally {await b.close();await site.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
