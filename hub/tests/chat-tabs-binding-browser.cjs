'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const run=require('./chat-storage-fixture');

async function check(b,prepared){
  await run(b,async({p,sent,send,pauseStorage})=>{
    const term=await p.evaluate(()=>state.terms.find(t=>t.id==='2'));
    const other=await p.context().newPage();
    const wrong={...term,account:{id:'other'}};
    const receipts=[];
    let target=prepared?wrong:term;
    if(prepared){
      const post=p.waitForRequest('**/api/term/send');
      await p.route('**/api/term/send',r=>{sent.push(r.request().postDataJSON())});
      await send('one');
      await post;
    }else{
      await p.evaluate(()=>Object.defineProperty(navigator,'onLine',{value:false}));
      await send('one');
      await other.addInitScript(pauseStorage,'read');
    }
    await send('two');
    await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[1]?.entry.saving===false);
    const url=p.url();
    await p.goto('about:blank');
    await other.route('**/api/overview*',r=>r.fulfill({json:{
      terms:[target],features:{deliveryReceipts:true,deliveryLookup:true}
    }}));
    await other.route('**/api/term/delivery',r=>{
      receipts.push(r.request().postDataJSON());
      return r.fulfill({json:{ok:true,replayed:true}});
    });
    await other.goto(url);
    await other.waitForFunction(()=>booted);
    if(!prepared){
      await other.waitForFunction(()=>window.resumeStorage);
      target=wrong;
      await other.evaluate(()=>refreshOverview());
      await other.evaluate(()=>resumeStorage());
    }
    await other.evaluate(()=>refreshOverview());
    assert.equal(await other.evaluate(()=>chatOutboxes.size+chatSendRecovery.size),0);
    assert.deepEqual(receipts,[]);
    assert.equal(sent.length,Number(prepared));
    target=term;
    const done=other.waitForResponse('**/api/term/send');
    await other.evaluate(()=>refreshOverview());
    await done;
    await other.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.deepEqual(sent.map(x=>x.text),['one','two']);
    assert.deepEqual(receipts,prepared?[sent[0]]:[]);
    console.log('PASS delayed binding and exact receipt recovery',prepared);
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{await check(b,false);await check(b,true)}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
