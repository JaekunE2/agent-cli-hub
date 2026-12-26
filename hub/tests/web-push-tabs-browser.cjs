'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const site=await require('./web-push-site')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const ctx=await b.newContext();
    ctx.setDefaultTimeout(5500);
    await ctx.addInitScript(sub=>{
      window.Notification=class {static permission='granted';};
      const current=()=>localStorage.mockPush?{...sub,unsubscribe:async()=>{delete localStorage.mockPush;return true;}}:null;
      PushManager.prototype.getSubscription=async()=>current();
      PushManager.prototype.subscribe=async()=>{localStorage.mockPush='1';return current();};
    },site.sub);
    const open=async()=>{
      const p=await ctx.newPage();
      await p.goto(site.url+'/?t=fixture');
      await p.waitForFunction(()=>booted && navigator.serviceWorker.controller);
      await p.evaluate(()=>HubSessionPush.open());
      const toggle=p.locator('[data-push=toggle]:visible');
      await toggle.waitFor();
      return {p,toggle};
    };
    const a=await open(), other=await open();
    assert.equal(await a.toggle.textContent(),'알림 켜기');
    await other.toggle.click();
    await other.p.locator('[data-push=test]:visible').waitFor();
    await a.p.waitForFunction(()=>HubSessionPush.enabled());
    const before=await a.toggle.textContent();
    await a.toggle.click();
    await a.p.waitForFunction(()=>!HubSessionPush.enabled());
    assert.deepEqual([before,site.push.enabled,await a.p.evaluate(()=>!!localStorage.mockPush)],['알림 끄기',false,false]);
    await other.p.waitForFunction(()=>document.querySelector('[data-push=toggle]')?.textContent==='알림 켜기');
    await other.p.reload();
    await other.p.waitForFunction(()=>booted && navigator.serviceWorker.controller);
    await other.p.evaluate(()=>HubSessionPush.open());
    await other.p.getByText('알림 켜기',{exact:true}).waitFor();
    assert.equal(site.push.enabled,false);
    await other.p.evaluate(()=>localStorage.setItem('ach-notify','1'));
    await a.p.waitForFunction(()=>state.notifyEnabled);
    await other.p.evaluate(()=>localStorage.setItem('ach-notify','0'));
    await a.p.waitForFunction(()=>!state.notifyEnabled);
    assert.deepEqual(site.messages,[]);
    console.log('PASS push settings follow another tab without leaving a live subscription');
  } finally {await b.close();await site.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
