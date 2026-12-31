'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  // Use only an isolated browser context. No real notification, device or server write.
  await page.evaluate(async()=>{
    const real=api;
    const reg=await hubPushWorker(AbortSignal.timeout(5000));
    if(!reg.active)throw Error('worker');
    let subscription;
    window.testActions=[];
    window.Notification=class {
      static permission='default';
      static async requestPermission(){return this.permission='granted'}
    };
    hubPushWorker=async()=>({pushManager:{
      getSubscription:async()=>subscription,
      subscribe:async options=>{
        if(options.applicationServerKey.length!==65)throw Error('invalid key');
        return subscription={options,unsubscribe:async()=>{subscription=null}};
      }
    }});
    api=(path,opts)=>{
      if(path!=='/api/plugins/mobile-web/push'||!opts?.body)return real(path,opts);
      testActions.push(opts.body.action);
      return Promise.resolve({ok:true,enabled:!!subscription});
    };
  });
  await page.locator('[aria-controls="settings-sgNotifications"]').click();
  await page.locator('[data-notify-push]').click();
  const toggle=page.locator('[data-push=toggle]');
  await toggle.filter({hasText:'알림 켜기'}).click();
  await page.locator('[data-push=test]').click();
  await page.locator('[data-push=message]').filter({hasText:'요청을 받았습니다'}).waitFor();
  await toggle.filter({hasText:'알림 끄기'}).click();
  await page.locator('[data-push=registration]').filter({hasText:'미등록'}).waitFor();
  assert.deepEqual(await page.evaluate(()=>testActions),['subscribe','test','unsubscribe']);
  console.log('Mock device registration, test and removal passed');
};
