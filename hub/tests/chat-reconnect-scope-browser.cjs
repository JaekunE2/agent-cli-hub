'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const run=require('./chat-storage-fixture');

async function check(b,change){
  await run(b,async({p,send,sent})=>{
    const term=await p.evaluate(()=>state.terms.find(t=>t.id==='2'));
    let target=term;
    const checks=[],gate=Promise.withResolvers();
    await p.route('**/api/overview*',r=>r.fulfill({json:{
      terms:[target],features:{deliveryReceipts:true,deliveryLookup:true}
    }}));
    await p.route('**/api/term/send',async r=>{
      sent.push(r.request().postDataJSON());
      await gate.promise;
      await r.abort('internetdisconnected').catch(()=>{});
    });
    await p.route('**/api/term/delivery',r=>{
      checks.push(r.request().postDataJSON());
      return r.fulfill({json:{ok:true,replayed:true}});
    });
    try{
      const write=p.waitForRequest('**/api/term/send');
      await send('ack lost');
      await write;
      await p.context().setOffline(true);
      gate.resolve();
      await p.getByText('재연결 후 접수 확인',{exact:true}).first().waitFor();
      target={...term,...change};
      await p.context().setOffline(false);
      await p.waitForFunction(()=>!chatOutboxes.size);
      assert.deepEqual(checks,[]);
      assert.equal(await p.evaluate(()=>chatSendRecovery.size),0);
      target=term;
      const done=p.waitForResponse('**/api/term/delivery');
      await p.evaluate(()=>refreshOverview());
      await done;
      await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
      assert.deepEqual(checks,[sent[0]]);
      assert.equal(sent.length,1);
      console.log('PASS reconnect checks the original receipt',Object.keys(change)[0]);
    }finally{gate.resolve()}
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const change of [{sessionId:'other'},{account:{id:'other'}},{startedAt:456}])await check(b,change);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
