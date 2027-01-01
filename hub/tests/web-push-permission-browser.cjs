'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const site=await require('./web-push-site')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await site.open(b);
    p.setDefaultTimeout(5000);
    await p.addInitScript(()=>{
      window.allowed=new URL(location.href).searchParams.get('allowed')||'denied';
      window.Notification=class {
        static get permission() {return allowed;}
        constructor(){window.shown=true;}
      };
      PushManager.prototype.getSubscription=async()=>null;
      PushManager.prototype.subscribe=async()=>{throw Error('unexpected subscription')};
      localStorage.setItem('ach-notify','1');
      localStorage.setItem('ach-session-push','1');
    });
    await p.goto(site.url+'/?t=fixture');
    await p.waitForFunction(()=>booted);
    assert.equal(await p.evaluate(()=>state.notifyEnabled),false);
    await p.click('#btnSideMore');
    await p.getByText('작업 완료 · AI 비서 알림',{exact:true}).click();
    await p.getByText(/기기 또는 브라우저 설정에서 Hub 알림을 허용/).first().waitFor();
    assert.equal(await p.evaluate(()=>state.notifyEnabled),false);
    await p.setViewportSize({width:320,height:640});
    await p.evaluate(()=>HubSessionPush.open());
    const permission=p.locator('[data-push=permission]');
    const toggle=p.locator('[data-push=toggle]');
    assert.equal(await permission.textContent(),'차단됨');
    assert.equal(await toggle.isVisible(),false);
    await p.evaluate(()=>{allowed='granted';window.dispatchEvent(new Event('focus'));});
    await toggle.waitFor();
    assert.equal(await permission.textContent(),'허용됨');
    assert.equal(await p.locator('[data-push=registration]').textContent(),'미등록');
    assert.equal(site.push.enabled,false);
    await p.route('**/api/plugins/mobile-web/push',r=>r.fulfill({status:503,json:{error:'unavailable'}}));
    await p.goto(site.url+'/?t=fixture&allowed=granted');
    await p.waitForFunction(()=>booted && state.mobileWeb?.push);
    await p.evaluate(()=>HubSessionPush.open());
    await toggle.waitFor();
    assert.equal(await toggle.textContent(),'다시 시도');
    assert.equal(await p.locator('[data-push=registration]').textContent(),'확인 불가');
    assert.equal(await p.evaluate(async()=>{
      await notifyTerminal('7','done',false);
      return !!window.shown;
    }),true);
    assert.equal(site.push.enabled,false);
    console.log('PASS denied permission and local fallback for an unverified push device');
  } finally {await b.close();await site.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
