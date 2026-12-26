'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:390,height:800},isMobile:true});
  await p.goto(app.url);
  await p.waitForFunction(()=>booted);
  let writes=0,checks=0,stalled;
  await p.route('**/api/term/send',r=>{
    writes++;
    return r.fulfill({status:503,body:''});
  });
  await p.route('**/api/term/delivery?poll=1',r=>{
    checks++;
    if(checks===4){stalled=r;return}
    return checks<=10?r.fulfill({status:202,json:{ok:false,code:'DELIVERY_PENDING'}}):
      r.fulfill({json:{ok:true,replayed:true}});
  });
  const outcome=await p.evaluate(async()=>{
    Object.assign(state.features,{deliveryReceipts:true,deliveryLookup:true,receiptPolling:true});
    const timeout=window.setTimeout,deadline=AbortSignal.timeout;
    window.shortTimeouts=0;
    AbortSignal.timeout=ms=>{
      if(ms===8000){shortTimeouts++;ms=150}
      return deadline.call(AbortSignal,ms);
    };
    const delays=[];
    window.setTimeout=(fn,ms,...args)=>{
      if([350,700,1400,2500,3000,4000].includes(ms)){
        delays.push(ms);
        ms=10;
      }
      return timeout(fn,ms,...args);
    };
    const body={id:'2',submit:true,expectedStartedAt:50,text:'delivery'};
    try{
      const result=await api('/api/term/send',{method:'POST',body,deferOffline:true});
      return [result.replayed,delays.reduce((a,b)=>a+b,0)];
    }catch(e){return [e.code,delays.reduce((a,b)=>a+b,0)]}
    finally{window.setTimeout=timeout;AbortSignal.timeout=deadline}
  });
  assert.equal(writes,1);
  assert.equal(outcome[0],true,JSON.stringify({writes,checks,outcome}));
  assert.ok(outcome[1]>20000);
  assert.equal(checks,11);
  assert.ok(await p.evaluate(()=>shortTimeouts>0));
  await stalled.abort().catch(()=>{});
  console.log('PASS pending dispatch survives initial recovery window',writes,checks,outcome[1]);
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
