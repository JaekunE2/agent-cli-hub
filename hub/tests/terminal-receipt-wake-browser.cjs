'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
async function check(mode){
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 const gate=Promise.withResolvers();
 try{
  const p=await b.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(5000);
  await p.goto(app.url);
  await p.waitForFunction(()=>booted);
  const writes=[],reads=[];
  await p.route('**/api/term/send',async r=>{
    writes.push(r.request().postData());
    await gate.promise;
    await r.fulfill({json:{ok:true}}).catch(()=>{});
  });
  await p.route('**/api/term/delivery',async r=>{
    reads.push(r.request().postData());
    if(reads.length<=(mode==='network'?3:1))await gate.promise;
    await r.fulfill({json:{ok:true,replayed:true}}).catch(()=>{});
  });
  const first=p.waitForRequest('**/api/term/delivery');
  await p.evaluate(()=>{
    window.HUB_RELAY=true;
    Object.assign(state.features,{deliveryReceipts:true,deliveryLookup:true});
    window.done=false;
    api('/api/term/send',{method:'POST',body:{id:'2',text:'one',expectedStartedAt:123,submit:true}})
      .then(r=>{window.done=r.replayed});
  });
  await first;
  if(mode==='network'){
    for(let i=0;i<3;i++){
      const next=p.waitForRequest('**/api/term/delivery');
      await p.context().setOffline(true);
      await p.waitForFunction(()=>!navigator.onLine);
      await p.context().setOffline(false);
      await next;
    }
  }else await p.evaluate(mode=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    if(mode==='cache')window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    const clock=Date.now;
    Date.now=()=>clock()+8*3600000;
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    if(mode==='cache')window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  },mode);
  await p.waitForFunction(()=>window.done,null,{timeout:2500});
  assert.equal(writes.length,1);
  assert.deepEqual(reads,Array(mode==='network'?4:2).fill(writes[0]));
  console.log('PASS suspended relay read resumed without a second write',mode);
 }finally{gate.resolve();await b.close();await app.close()}
}
check('cache').then(()=>check('visibility')).then(()=>check('network')).catch(e=>{console.error(e);process.exitCode=1});
