'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  const held=Promise.withResolvers();
  try{
    const p=await b.newPage();
    p.setDefaultTimeout(6500);
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    const writes=[],reads=[];
    await p.route('**/api/term/{new,send}',async r=>{
      const request=r.request();
      writes.push(request.postData());
      if(request.url().endsWith('/new'))await held.promise;
      else {
        await (await p.waitForResponse('**/api/term/delivery')).finished();
        await p.evaluate(()=>new Promise(requestAnimationFrame));
        await r.abort();
        return;
      }
      await r.fulfill({json:{ok:true,id:'late'}});
    });
    await p.route('**/api/term/{launch,delivery}',r=>{
      reads.push(r.request().postData());
      if(r.request().url().endsWith('/launch'))return r.fulfill({json:{ok:true,id:'77',replayed:true}});
      const count=reads.filter(x=>x===reads.at(-1)).length;
      if(count<=3)return r.fulfill({status:409,json:{code:count===1?'DELIVERY_UNKNOWN':'DELIVERY_MISSING'}});
      return r.fulfill({json:{ok:true,replayed:true}});
    });
    const result=await p.evaluate(async()=>{
      Object.assign(state.features,{deliveryReceipts:true,launchReceipts:true,deliveryLookup:true});
      const launch=api('/api/term/new',{method:'POST',body:{kind:'codex'}});
      const send=api('/api/term/send',{method:'POST',body:{id:'2',text:'fixture',expectedStartedAt:123,submit:true}});
      return Promise.all([launch,send]);
    });
    assert.equal(result[0].id,'77');
    assert.ok(result[1].replayed);
    assert.equal(writes.length,2);
    assert.equal(reads.length,5);
    assert.ok(reads.every(x=>writes.includes(x)));
    console.log('PASS stalled launch and no replay after an uncertain receipt');
  }finally{held.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
