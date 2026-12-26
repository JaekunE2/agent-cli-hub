'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  const held=Promise.withResolvers();
  try{
    const p=await b.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(7500);
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    const writes=[],reads=new Map();
    await p.route('**/api/term/{new,send}',async r=>{
      writes.push(r.request().postData());
      await held.promise;
      await r.abort().catch(()=>{});
    });
    await p.route('**/api/term/{delivery,launch}',r=>{
      const body=r.request().postData();
      const count=1+(reads.get(body)||0);
      reads.set(body,count);
      if(count===1)return r.fulfill({status:503,body:'relay temporarily unavailable'});
      if(count===2)return r.abort('connectionreset');
      return r.fulfill({json:{ok:true,replayed:true,id:'7'}});
    });
    await p.evaluate(()=>{
      Object.assign(state.features,{deliveryReceipts:true,launchReceipts:true,deliveryLookup:true});
      const send=api('/api/term/send',{method:'POST',body:{id:'2',text:'test',expectedStartedAt:1,submit:true}});
      const launch=api('/api/term/new',{method:'POST',body:{kind:'codex'}});
      Promise.all([send,launch]).then(items=>window.received=items);
    });
    await p.waitForFunction(()=>window.received);
    assert.equal(writes.length,2);
    assert.equal(reads.size,2);
    assert.deepEqual(writes.map(k=>reads.get(k)),[3,3]);
    assert.ok(await p.evaluate(()=>received.every(item=>item.ok&&item.replayed)));
    console.log('PASS transient receipt failures do not stall or duplicate send and launch');
  }finally{held.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
