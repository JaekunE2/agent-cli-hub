'use strict';
const assert=require('node:assert/strict');
const input=p=>p.locator('[data-chat-prompt]:visible').first();
async function pending(p){
  return p.evaluate(()=>new Promise((resolve,reject)=>{
    const db=indexedDB.open('hub-delivery:'+hubRelayPrefix,1);
    db.onsuccess=()=>{
      const read=db.result.transaction('pending','readonly').objectStore('pending').getAll();
      read.onsuccess=()=>{db.result.close();resolve(read.result)};
      read.onerror=()=>reject(read.error);
    };
    db.onerror=()=>reject(db.error);
  }));
}
(async()=>{
  const {ctx,open,release,incoming,errors,close}=await require('./chat-held-fixture')();
  try{
    const a=await open(),b=await open();
    const stamp=Date.now();
    for(const p of [a,b]){
      await input(p).waitFor();
      await p.evaluate(ts=>{Date.now=()=>ts},stamp);
    }
    await ctx.setOffline(true);
    for (const text of ['A','B','C','D']){
      const p=['A','C'].includes(text)?a:b;
      await input(p).fill(text);
      await input(p).press('Enter');
      await p.waitForFunction(msg=>chatOutboxes.get('term:2')?.some(j=>j.entry.text===msg&&!j.entry.saving),text);
    }
    const rows=await pending(a);
    assert.equal(rows.filter(x=>x.at===stamp).length,4);
    for (const p of [a,b])await p.goto('about:blank');
    await ctx.setOffline(false);
    const restored=await open(true);
    release();
    await restored.locator('[data-chat-send-note]').getByText(/held test/).waitFor();
    assert.deepEqual(incoming.map(x=>x.text),['A']);
    await restored.locator('[data-chat-dismiss]').click();
    await restored.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.deepEqual(incoming.map(x=>x.text),['A','B','C','D']);
    assert.equal(new Set(incoming.map(x=>x.deliveryId)).size,4);
    assert.deepEqual(await pending(restored),[]);
    assert.deepEqual(errors,[]);
    console.log('PASS simultaneous offline timestamps keep commit order after reload, queue empty');
  }finally{await close()}
})().catch(e=>{console.error(e);process.exitCode=1});
