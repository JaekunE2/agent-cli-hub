'use strict';
const assert=require('node:assert/strict');
const input=p=>p.locator('[data-chat-prompt]:visible').first();
const send=async(p,text)=>{
  await input(p).fill(text);
  await input(p).press('Enter');
  assert.equal(await input(p).inputValue(),'');
};
(async()=>{
  const {open,release,term,incoming,errors,close}=await require('./chat-held-fixture')();
  try{
    const a=await open(true),b=await open();
    await input(b).waitFor();
    let target;
    await b.route('**/api/overview*',r=>r.fulfill({json:{
      terms:[target],features:{deliveryReceipts:true,deliveryLookup:true}
    }}));
    const wait=a.waitForRequest('**/api/term/send');
    await send(a,'original');
    await wait;
    const cases=[
      {startedAt:term.startedAt+1},
      {account:{id:'different'}},
      {sessionId:'different'}
    ];
    for(const change of cases){
      target={...term,...change};
      await b.evaluate(()=>refreshOverview());
      const label=Object.keys(change)[0];
      const sent=b.waitForRequest('**/api/term/send');
      await send(b,label);
      const body=(await sent).postDataJSON();
      assert.equal(body.text,label);
      assert.equal(body.expectedStartedAt,target.startedAt);
      assert.equal(body.expectedSessionId,target.sessionId);
      await b.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    }
    await input(b).fill('different draft');
    release();
    await a.locator('[data-chat-send-note]').getByText(/held test/).waitFor();
    await b.waitForTimeout(200);
    assert.equal(await b.evaluate(()=>chatSendRecovery.size+chatOutboxes.size),0);
    assert.equal(await input(b).inputValue(),'different draft');
    assert.deepEqual(incoming.map(x=>x.text),['original','startedAt','account','sessionId']);
    await a.locator('[data-chat-dismiss]').click();
    await a.waitForFunction(()=>!chatSendRecovery.size);
    assert.deepEqual(errors,[]);
    console.log('PASS pending and held requests stay within their terminal, account and session');
  }finally{await close()}
})().catch(e=>{console.error(e);process.exitCode=1});
