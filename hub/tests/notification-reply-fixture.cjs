'use strict';
const a=require('node:assert/strict');
module.exports=async function setup(page,device){
  await page.addInitScript(()=>{
    window.Notification=class {static permission='granted'};
  });
  await page.route('**/api/plugins/mobile-web/push',async r=>{
    const req=r.request();
    if(req.method()==='GET')return r.fulfill({json:{publicKey:Buffer.alloc(65).toString('base64url')}});
    const v=req.postDataJSON();
    a.equal(v.subscription.endpoint,'https://phone.invalid/demo');
    if(v.action==='allow-replies'){
      a.equal(v.confirmed,true);
      device.until=Date.now()+3600000;
    }else if(v.action==='revoke-replies')device.until=null;
    else if(v.action==='reply'){
      a.equal(v.confirmed,true);
      a.equal(v.target,'term:7');
      a.equal(v.text,'한 번만');
      a.ok(device.until>Date.now());
      device.sent++;
      return r.fulfill({json:{accepted:true}});
    }else a.equal(v.action,'status');
    return r.fulfill({json:{enabled:true,replySupported:true,replyUntil:device.until}});
  });
};
module.exports.install=()=>{
  Object.defineProperty(navigator.serviceWorker,'controller',{
    value:{scriptURL:location.origin+'/plugins/mobile-web/sw.js',postMessage(){}},configurable:true
  });
  hubPushWorker=async()=>({pushManager:{getSubscription:async()=>({endpoint:'https://phone.invalid/demo'})}});
  window.clickNotice=(message,trusted=true)=>{
    state.sel={kind:'term',id:'7'};state.tab='chat';
    state.terms=[{id:'7',customTitle:'테스트 세션',startedAt:1234,agent:'claude',status:'idle',exited:null}];
    const sw=navigator.serviceWorker;
    sw.dispatchEvent(Object.assign(new Event('message'),{data:message,source:trusted?sw.controller:null}));
  };
  HubSessionPush.open();
};
