'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const site=await require('./web-push-site')({holdInstall:true});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await site.open(b);
    p.setDefaultTimeout(10000);
    await p.addInitScript(sub=>{
      const sw=navigator.serviceWorker;
      const register=sw.register.bind(sw);
      sw.register=(url,opts)=>String(url).endsWith('/plugins/mobile-web/sw.js') && !location.search.includes('ok') ?
        Promise.reject(Error('fixture')):register(url,opts);
      window.Notification=class {static permission='granted';};
      localStorage.setItem('ach-session-push','1');
      PushManager.prototype.getSubscription=async()=>sub;
      PushManager.prototype.subscribe=async()=>{throw Error('unexpected subscription')};
    },site.sub);
    await p.goto(site.url+'/?t=fixture');
    await p.waitForFunction(()=>booted && navigator.serviceWorker.controller);
    assert.equal(await p.evaluate(()=>new URL(navigator.serviceWorker.controller.scriptURL).pathname),'/sw.js');
    await p.evaluate(()=>HubSessionPush.open());
    const toggle=p.locator('[data-push=toggle]');
    await toggle.waitFor();
    assert.equal(site.push.enabled,false);
    assert.equal(await toggle.textContent(),'다시 시도');
    assert.equal(await p.locator('[data-push=test]').isVisible(),false);
    await p.goto(site.url+'/?t=fixture&ok=1');
    await p.waitForFunction(()=>booted && navigator.serviceWorker.controller?.scriptURL.endsWith('/plugins/mobile-web/sw.js'));
    await p.waitForFunction(()=>HubSessionPush.enabled());
    assert.equal(site.push.enabled,true);
    assert.deepEqual(site.tests,[]);
    console.log('PASS fallback cannot claim push delivery, verified worker recovery');
  } finally {await b.close();await site.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
