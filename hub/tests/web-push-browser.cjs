'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const site=require('./web-push-site');
(async()=>{
  const app=await site();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const page=await app.open(b,{viewport:{width:320,height:650},isMobile:true,hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(7500);
    await page.addInitScript(sub=>{
      window.allowed='default';
      window.requests=0;
      class Notify {
        static get permission(){return allowed;}
        static async requestPermission(){requests++;return window.allowed='granted';}
        constructor(title,opts){window.notice=[title,opts.body,opts.data?.target];}
      }
      window.Notification=Notify;
      let current;
      PushManager.prototype.getSubscription=async()=>current;
      PushManager.prototype.subscribe=async options=>{
        if(!options.userVisibleOnly||options.applicationServerKey.length!==65)throw Error('key');
        return current={...sub,unsubscribe:async()=>{current=null;return true;}};
      };
    },app.sub);
    await page.goto(app.url+'/?t=fixture');
    await page.waitForFunction(()=>booted && navigator.serviceWorker.controller && state.mobileWeb?.push);
    if(await page.locator('#btnMenu').isVisible())await page.click('#btnMenu');
    await page.click('#btnSideMore');
    await page.getByText('세션 푸시 알림',{exact:true}).click();
    const toggle=page.locator('[data-push=toggle]');
    await toggle.waitFor();
    const permission=page.locator('[data-push=permission]');
    const registration=page.locator('[data-push=registration]');
    assert.equal(await permission.textContent(),'허용 전');
    assert.equal(await registration.textContent(),'미등록');
    assert.equal(await page.evaluate(()=>requests),0);
    await toggle.click();
    await page.locator('[data-push=test]').click();
    assert.equal(await permission.textContent(),'허용됨');
    assert.equal(await registration.textContent(),'등록됨');
    await page.getByText(/푸시 서비스가 요청/).waitFor();
    await require('./web-push-contract.cjs').verifyTest(app,page);
    assert.equal(await page.evaluate(()=>requests),1);
    assert.ok(await page.evaluate(()=>document.querySelector('.push-device').scrollWidth<=innerWidth));
    await page.evaluate(async()=>{state.notifyEnabled=true;await notifyTerminal('7','private',false);});
    assert.equal(await page.evaluate(()=>!!window.notice),false);
    await toggle.click();
    await page.getByText('알림 켜기',{exact:true}).waitFor();
    assert.equal(await permission.textContent(),'허용됨');
    assert.equal(await registration.textContent(),'미등록');
    assert.equal(app.push.enabled,false);
    assert.deepEqual(await page.evaluate(async()=>{
      await notifyTerminal('7','private',false,'앱 개발','작업 완료');
      return window.notice;
    }),['앱 개발','작업 완료','term:7']);
    assert.equal(await page.evaluate(async()=>{
      await notifyTerminal('7','private',false,'D:/private','작업 완료');
      return window.notice[0];
    }),'Agent CLI Hub · #7');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.push-device').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS mobile opt-in, test request and worker notice, no duplicate, unsubscribe');
  } finally {await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
