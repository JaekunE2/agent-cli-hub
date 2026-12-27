'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const history=require('./chat-account-fixture');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const mode of ['missing','mismatch','replayed','late']){
   const {p,sid,field,permit,sends,errors}=await history(app,b,mode==='mismatch'?1280:390);
   const other=sid.slice(0,-1)+'9';
   const term={id:'51',agent:'codex',startedAt:321,exited:null,account:{id:'chosen'},
     sessionId:mode==='missing'?undefined:mode==='late'?sid:other,status:'idle'};
   await p.route('**/api/term/new',r=>{
     if(mode==='replayed')return r.fulfill({status:503,body:''});
     return r.fulfill({json:term});
   });
   await p.route('**/api/term/launch',r=>r.fulfill({json:{...term,ok:true,replayed:true}}));
   if(mode==='replayed')await p.evaluate(()=>Object.assign(state.features,{launchReceipts:true,deliveryLookup:true}));
   if(mode==='late')await p.route('**/api/term/send',async r=>{
     sends.push(r.request().postDataJSON());
     if(sends.length>1)return r.fulfill({json:{ok:true}});
     term.sessionId=other;
     await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[term]}}));
     await p.evaluate(()=>refreshOverview());
     return r.fulfill({status:409,json:{code:'SESSION_CHANGED',delivery:'not-sent',error:'changed'}});
   });
   await field.fill('original');
   await field.press('Enter');
   const next=mode==='missing'&&p.waitForRequest('**/api/term/send');
   permit.resolve();
   if(mode==='missing'){
    await next;
    await p.waitForFunction(()=>!chatSendRecovery.size);
   }else{
    if(mode==='late'){
     await p.getByText(/이전 세션의 자동 전송을 보류/).first().waitFor();
     assert.equal(await field.inputValue(),'');
     assert.equal(await p.locator('[data-chat-retry]:visible').count(),0);
     term.sessionId=sid;
     await p.evaluate(()=>refreshOverview());
    }
    await p.locator('[data-chat-retry]:visible').first().waitFor();
    assert.equal(await field.inputValue(),'original');
   }
   assert.deepEqual(sends.map(x=>[x.expectedSessionId,x.expectedStartedAt]),mode==='late'||mode==='missing'?[[sid,321]]:[]);
   if(mode==='late'){
    await p.locator('[data-chat-retry]:visible').first().click();
    await p.waitForFunction(()=>!chatSendRecovery.size);
    assert.deepEqual(sends.map(t=>t.expectedSessionId),[sid,sid]);
   }
   assert.deepEqual(errors,[]);
   console.log('PASS history send',mode);
   await p.close();
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
