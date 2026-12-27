'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  const hold=Promise.withResolvers();
  try{
    const p=await b.newPage({viewport:{width:390,height:790},isMobile:true});
    p.setDefaultTimeout(9000);
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    const posts=[],reads={};
    await p.route('**/api/term/{new,send}',async r=>{
      const body=r.request().postDataJSON();
      posts.push(body);
      if(body.deliveryId==='send-long-latency'){
        await hold.promise;
        return r.abort().catch(()=>{});
      }
      return r.fulfill({status:503,body:''});
    });
    await p.route('**/api/term/{delivery,launch}?poll=1',r=>{
      const body=r.request().postDataJSON(),id=body.deliveryId||body.launchId;
      const n=(reads[id]??=[]).push(body);
      const codes=id==='send-long-latency'?['MISSING','PENDING','UNKNOWN']:['PENDING','MISSING','MISSING'];
      const code=codes[n-1];
      if(!code)return r.fulfill({json:{ok:true,id:'2',replayed:true}});
      return r.fulfill({status:code==='PENDING'?202:409,json:{ok:false,code:'DELIVERY_'+code}});
    });
    await p.evaluate(()=>{
      Object.assign(state.features,{deliveryReceipts:true,deliveryLookup:true,receiptPolling:true,launchReceipts:true});
      window.pending=0;
      const send=(path,body)=>api('/api/term/'+path,{method:'POST',body,onDeliveryUnknown(){pending++}});
      const body={id:'2',submit:true,expectedStartedAt:50,text:'한글'.repeat(3000)};
      Promise.all([send('send',{...body,deliveryId:'send-long-latency'}),
        send('send',{...body,deliveryId:'send-receipt-503'}),
        send('delivery',{...body,deliveryId:'restore-missing-id'}),
        send('new',{kind:'codex',launchId:'launch-once-only'})]).then(r=>window.done=r);
    });
    await p.waitForFunction(()=>window.done);
    assert.deepEqual(await p.evaluate(()=>[pending,done.filter(r=>r.replayed).length]),[4,4]);
    assert.equal(posts.length,3);
    for(const values of Object.values(reads))assert.equal(values.length,4);
    const probes=reads['send-long-latency'];
    assert.ok(probes.slice(0,3).every(v=>v.receiptDigest&&!v.text));
    assert.deepEqual(probes[3],posts.find(v=>v.deliveryId==='send-long-latency'));
    console.log('PASS no replay on pending, late arrival and queue recovery');
  }finally{hold.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
