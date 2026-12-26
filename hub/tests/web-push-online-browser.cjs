'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const site=await require('./web-push-site')();
  const b=await chromium.launch({args:['--disable-gpu']});
  let release;
  const firstCheck=new Promise(done=>release=done);
  try {
    const p=await b.newPage();
    p.setDefaultTimeout(4500);
    await p.addInitScript(sub=>{
      localStorage.setItem('ach-session-push','1');
      window.Notification=class {
        static permission='granted';
        static requestPermission(){throw Error('must not prompt');}
      };
      PushManager.prototype.getSubscription=async()=>sub;
      PushManager.prototype.subscribe=async()=>{throw Error('must not create a new subscription');};
    },site.sub);
    const calls=[];
    let down=true;
    await p.route('**/api/plugins/mobile-web/push',async r=>{
      const req=r.request();
      calls.push(req.method()==='GET'?'read':req.postDataJSON().action);
      if(down) {
        await firstCheck;
        return r.fulfill({status:503,json:{error:'offline'}});
      }
      return r.continue();
    });
    await p.goto(site.url+'/?t=fixture');
    await p.waitForFunction(()=>booted && navigator.serviceWorker.controller);
    assert.equal(site.push.enabled,false);
    assert.equal(await p.evaluate(()=>HubSessionPush.enabled()),false);
    down=false;
    await p.evaluate(()=>{for(let i=0;i<5;i++)window.dispatchEvent(new Event('online'));});
    release();
    await p.waitForFunction(()=>HubSessionPush.enabled());
    assert.equal(site.push.enabled,true);
    assert.deepEqual(calls,['read','read','subscribe']);
    assert.deepEqual(site.messages,[]);
    console.log('PASS reconnect verifies an existing device once without prompting');
  } finally {release();await b.close();await site.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
