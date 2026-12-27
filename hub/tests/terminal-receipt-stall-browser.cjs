'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  const gate=Promise.withResolvers();
  try{
    const p=await b.newPage();
    p.setDefaultTimeout(16000);
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    const counts={},writes=[];
    await p.route('**/api/term/send',async r=>{
      writes.push(r.request().postDataJSON().text);
      await gate.promise;
      await r.fulfill({json:{ok:true}}).catch(()=>{});
    });
    await p.route('**/api/term/delivery',async r=>{
      const {text}=r.request().postDataJSON();
      const n=counts[text]=(counts[text]||0)+1;
      if(text==='denied')return r.fulfill({status:403,body:'denied'});
      if(text==='missing')return r.fulfill({status:409,json:{code:'DELIVERY_MISSING'}});
      if(text==='unavailable')return r.fulfill({status:503,json:{ok:false}});
      if(n===1)await gate.promise;
      return r.fulfill({json:{ok:true,replayed:true}}).catch(()=>{});
    });
    await p.evaluate(()=>{
      Object.assign(state.features,{deliveryReceipts:true,deliveryLookup:true});
      window.done=[];
      for(const text of ['slow','missing','denied','unavailable']){
        api('/api/term/send',{method:'POST',body:{id:'2',text,expectedStartedAt:123,submit:true}})
          .then(r=>{if(r.ok)done.push(text)});
      }
    });
    await p.waitForFunction(()=>done.includes('slow'));
    assert.deepEqual(await p.evaluate(()=>done),['slow']);
    assert.deepEqual(counts,{slow:2,denied:1,missing:1,unavailable:3});
    gate.resolve();
    await p.waitForFunction(()=>done.length===4);
    assert.deepEqual(writes.sort(),['denied','missing','slow','unavailable']);
    console.log('PASS stalled lookup recovered, bounded retries, original submissions preserved');
  }finally{gate.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
