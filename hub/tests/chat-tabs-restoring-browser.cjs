'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const run=require('./chat-storage-fixture');
async function check(b,change){
  await run(b,async({p,send,sent})=>{
    const term=await p.evaluate(()=>state.terms.find(t=>t.id==='2'));
    const ctx=p.context(),url=p.url();
    await ctx.setOffline(true);
    await send('late');
    await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[0]?.offline);
    await p.goto('about:blank');
    await ctx.setOffline(false);
    const other=await ctx.newPage();
    let ready=false;
    await other.route('**/api/overview*',r=>r.fulfill({json:{
      terms:ready?[term]:change?[{...term,...change}]:[{...term,id:'9'}],features:{deliveryReceipts:true,deliveryLookup:true}
    }}));
    await other.goto(url);
    await other.waitForFunction(()=>booted);
    assert.equal(sent.length,0);
    const start=Date.now();
    ready=true;
    await other.waitForResponse('**/api/term/send',{timeout:3000});
    console.log('PASS automatic delivery after delayed binding',change,Date.now()-start,'ms');
    await other.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.deepEqual(sent.map(r=>r.text),['late']);
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const change of [{restoring:true},{sessionId:null},null])await check(b,change);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
