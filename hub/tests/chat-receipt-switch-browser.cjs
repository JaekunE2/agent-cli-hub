'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const run=require('./chat-storage-fixture');
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    await run(b,async({p,send,sent})=>{
      const term=await p.evaluate(()=>state.terms.find(t=>t.id==='2'));
      let target=term;
      const checks=[],gate=Promise.withResolvers();
      await p.route('**/api/overview*',r=>r.fulfill({json:{
        terms:[target],features:{deliveryReceipts:true,deliveryLookup:true}
      }}));
      await p.route('**/api/term/send',async r=>{
        sent.push(r.request().postDataJSON());
        if(sent.length===1)await gate.promise;
        await r.fulfill({json:{ok:true}}).catch(()=>{});
      });
      await p.route('**/api/term/delivery',r=>{
        checks.push(r.request().postDataJSON());
        return r.fulfill({json:{ok:true,replayed:true}});
      });
      try{
        const write=p.waitForRequest('**/api/term/send');
        await send('first');
        await write;
        target={...term,sessionId:'other'};
        await p.evaluate(()=>refreshOverview());
        await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size,null,{timeout:3500});
        assert.deepEqual(checks,[]);
        const second=p.waitForResponse('**/api/term/send');
        await send('second');
        await second;
        await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
        gate.resolve();
        target=term;
        const done=p.waitForResponse('**/api/term/delivery');
        await p.evaluate(()=>refreshOverview());
        await done;
        await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
        assert.deepEqual(checks,[sent[0]]);
        assert.deepEqual(sent.map(x=>[x.text,x.expectedSessionId]),[['first',term.sessionId],['second','other']]);
        console.log('PASS slow original response does not block another conversation');
      }finally{gate.resolve()}
    });
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
