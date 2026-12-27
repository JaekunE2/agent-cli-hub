'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const run=require('./chat-storage-fixture');

async function check(b,at,compact=false){
  await run(b,async({p,send,sent})=>{
    const term=await p.evaluate(()=>state.terms.find(t=>t.id==='2'));
    let target=term,restored=false;
    const checks=[];
    await p.route('**/api/overview*',r=>r.fulfill({json:{
      terms:[target],features:{deliveryReceipts:true,deliveryLookup:true,receiptPolling:compact}
    }}));
    await p.route('**/api/term/send',r=>{
      sent.push(r.request().postDataJSON());
      return sent.length===1?r.abort():r.fulfill({json:{ok:true}});
    });
    const endpoint='**/api/term/delivery'+(compact?'?poll=1':'');
    await p.route(endpoint,async r=>{
      checks.push(r.request().postDataJSON());
      if(restored)return r.fulfill({json:{ok:true,replayed:true}});
      if(checks.length===at){
        target={...term,account:{id:'other'}};
        await p.evaluate(()=>refreshOverview());
      }
      await r.fulfill({status:409,json:{code:'DELIVERY_MISSING'}});
    });
    if(compact)await p.evaluate(()=>refreshOverview());
    const first=p.waitForRequest(endpoint);
    await send(compact?'긴 입력 '.repeat(1000):'guard');
    await first;
    await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.equal(sent.length,1);
    assert.equal(checks.length,at);
    target=term;
    restored=true;
    const done=p.waitForResponse(endpoint);
    await p.evaluate(()=>refreshOverview());
    await done;
    await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    if(compact){
      assert.equal(checks[0].deliveryId,sent[0].deliveryId);
      assert.ok(checks[0].receiptDigest && !('text' in checks[0]));
    }
    assert.deepEqual(checks,Array(at+1).fill(compact?checks[0]:sent[0]));
    console.log('PASS switch during missing receipt check',at,compact?'compact':'full');
    assert.equal(sent.length,1);
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const compact of [false,true])for(const at of [1,2])await check(b,at,compact);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
