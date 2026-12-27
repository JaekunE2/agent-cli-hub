'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const run=require('./chat-storage-fixture');

(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    await run(b,async({p,send,sent})=>{
      const term=await p.evaluate(()=>state.terms.find(t=>t.id==='2'));
      const ctx=p.context(),other=await ctx.newPage();
      let target=term;
      await other.route('**/api/overview*',r=>r.fulfill({json:{
        terms:[target],features:{deliveryReceipts:true,deliveryLookup:true}
      }}));
      await other.goto(p.url());
      await other.getByText('ready',{exact:true}).waitFor();
      await ctx.setOffline(true);
      await send('original');
      await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[0]?.offline);
      await p.goto('about:blank');
      await ctx.setOffline(false);
      await other.waitForFunction(()=>chatOutboxes.get('term:2')?.[0]?.peer);
      target={...term,sessionId:'other'};
      await other.evaluate(()=>refreshOverview());
      await other.waitForFunction(()=>!chatOutboxes.size);
      assert.equal(await other.evaluate(()=>chatSendRecovery.size),0);
      assert.deepEqual(sent,[]);
      target=term;
      const done=other.waitForResponse('**/api/term/send');
      await other.evaluate(()=>refreshOverview());
      await done;
      await other.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
      assert.deepEqual(sent.map(r=>[r.text,r.expectedSessionId]),[['original',term.sessionId]]);
      console.log('PASS session change during handoff cannot hold the original queue');
    });
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
