'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const history=require('./chat-account-fixture');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const [mode,width] of [['wait',390],['wait',1280],['retry',320],['missing',390],['edit',390],['leave',1280]]){
   const c=await history(app,b,width,width===1280);
   const {p,sid,field,acc,permit,launches,sends,errors}=c;
   c.failReads=+(mode==='retry');
   c.missing=mode==='missing';
   await field.fill('one message');
   const label=p.locator('[data-chat-conn]').first();
   assert.match(await label.textContent(),/저장 계정 확인 중/);
   await field.press('Enter');
   assert.match(await label.textContent(),/계정 확인 후 전송/);
   await field.press('Enter');
   if(mode==='edit')await field.fill('changed');
   if(mode==='leave')await p.evaluate(()=>select({kind:'home'}));
   permit.resolve();
   if(mode==='wait'||mode==='retry'){
    await p.waitForFunction(()=>document.querySelector('[data-chat-conn]')?.textContent.includes('유휴'));
    await p.waitForFunction(()=>!chatSendRecovery.size);
    assert.equal(c.reads,1+c.failReads);
    assert.deepEqual(launches.map(t=>[t.resume,t.account,t.model,t.effort]),[[sid,'chosen','demo-model','high']]);
    assert.deepEqual(sends.map(t=>[t.id,t.expectedStartedAt,t.text]),[['51',321,'one message']]);
    assert.equal(await p.locator('.toast-item.danger').count(),0);
   }else{
    if(mode==='missing'){
     await p.locator('[data-chat-me]:visible').waitFor();
     assert.equal(await acc.inputValue(),'');
     assert.equal(await field.inputValue(),'one message');
    }else if(mode==='edit'){
     await p.waitForFunction(()=>document.querySelector('[data-chat-acc]')?.value==='chosen');
     assert.equal(await field.inputValue(),'changed');
    }else await p.waitForFunction(()=>state.sel.kind==='home');
    await p.waitForTimeout(100);
    assert.deepEqual([launches,sends],[[],[]]);
   }
   assert.deepEqual(errors,[]);
   console.log('PASS account check',mode,width);
   await p.close();
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
