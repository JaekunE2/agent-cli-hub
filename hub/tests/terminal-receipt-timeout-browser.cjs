'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 const gate=Promise.withResolvers();
 try{
  const p=await b.newPage({viewport:{width:375,height:740},isMobile:true});
  await p.addInitScript(()=>window.HUB_RELAY=true);
  await p.goto(app.url+'/#home');
  await p.waitForFunction(()=>booted);
  const writes=[],reads={};
  await p.route('**/api/term/{send,new}',r=>{
    writes.push(r.request().postData());
    return r.fulfill({status:503,body:''});
  });
  await p.route('**/api/term/{delivery,launch}',async r=>{
    const key=r.request().postData();
    const n=reads[key]=(reads[key]||0)+1;
    if(n===1)await gate.promise;
    await r.fulfill({json:{id:'2',ok:true,replayed:true}}).catch(()=>{});
  });
  const start=Date.now();
  await p.evaluate(()=>{
   Object.assign(state.features,{deliveryReceipts:true,launchReceipts:true,deliveryLookup:true});
   const body={id:'2',text:'test',expectedStartedAt:123,submit:true};
   const post=(route,body)=>api('/api/term/'+route,{method:'POST',body});
   window.done=[];
   for(const req of [post('send',body),post('new',{kind:'codex'}),post('delivery',{...body,deliveryId:'restored_delivery'})])
     req.then(r=>done.push(r.replayed));
  });
  await p.waitForFunction(()=>done.length===3,null,{timeout:6500});
  assert.equal(writes.length,2);
  assert.deepEqual(Object.values(reads),[2,2,2]);
  assert.deepEqual(await p.evaluate(()=>done),[true,true,true]);
  console.log('PASS receipt recovery after a stalled lookup',Date.now()-start);
 }finally{gate.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
