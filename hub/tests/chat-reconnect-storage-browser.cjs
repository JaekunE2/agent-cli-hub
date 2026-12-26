'use strict';
const {chromium}=require('playwright');
const storageTest=require('./chat-storage-fixture');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const mode of ['changed','original']){
   await storageTest(b,async({p,input,send,sent,pauseStorage})=>{
    const gate=Promise.withResolvers();
    const term={id:'2',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',agent:'codex',status:'idle',exited:null,startedAt:mode==='changed'?456:123};
    const features={deliveryReceipts:true,deliveryLookup:true};
    try{
     await p.context().setOffline(true);
     await p.evaluate(pauseStorage,'write');
     await send('offline first');
     await p.waitForFunction(()=>window.resumeStorage);
     await p.route('**/api/overview*',async r=>{
       await gate.promise;
       await r.fulfill({json:{terms:[term],features}}).catch(()=>{});
     });
     const refresh=p.waitForRequest('**/api/overview*');
     await p.context().setOffline(false);
     await refresh;
     await p.evaluate(()=>resumeStorage());
     await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[0]?.offline && !chatSendRecovery.size);
     assert.equal(sent.length,0);
     gate.resolve();
     await p.waitForFunction(()=>!chatOutboxes.size);
     assert.deepEqual(sent.map(x=>x.expectedStartedAt),mode==='changed'?[]:[123]);
     if(mode==='changed'){
       await p.locator('[data-chat-send-note]').getByText(/자동 전송을 보류/).waitFor();
       assert.equal(await input.inputValue(),'');
     }
     console.log('PASS offline storage settled during reconnect',mode);
    }finally{gate.resolve()}
   });
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
