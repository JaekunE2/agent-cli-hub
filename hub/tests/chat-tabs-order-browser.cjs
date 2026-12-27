'use strict';
const assert=require('node:assert/strict');
const input=p=>p.locator('[data-chat-prompt]:visible').first();
const held=p=>p.locator('[data-chat-send-note]').getByText(/held test/).waitFor();
const focus=p=>p.evaluate(()=>window.dispatchEvent(new Event('focus')));
const send=async(p,text)=>{
  await input(p).fill(text);
  await input(p).press('Enter');
  assert.equal(await input(p).inputValue(),'');
};
async function tabs(mode){
  const {ctx,term,open,release,incoming,errors,close}=await require('./chat-held-fixture')();
  try{
    const manual=mode==='focus';
    if(mode==='binding')delete term.sessionId;
    if(manual)await ctx.addInitScript(()=>{delete window.BroadcastChannel});
    if(mode==='lan')await ctx.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
    const one=await open(true),two=await open();
    for(const p of [one,two])await input(p).waitFor();
    const active=mode!=='passive'&&!manual;
    const write=one.waitForRequest('**/api/term/send');
    await send(one,'A');
    await write;
    await send(one,'B');
    await one.waitForFunction(()=>chatOutboxes.get('term:2')?.[1]?.entry.saving===false);
    if(mode==='binding'){
      term.sessionId='original';
      for (const p of [one,two])await p.evaluate(()=>refreshOverview());
    }
    if(active){
      await send(two,'C');
      await two.waitForFunction(()=>chatOutboxes.get('term:2')?.length===3);
      assert.deepEqual(await two.locator('.pending-line .msg-body').allTextContents(),['A','B','C']);
    }
    await input(two).fill('작성 중');
    release();
    await held(one);
    if(manual)await focus(two);
    await held(two);
    assert.deepEqual(incoming.map(x=>x.text),['A']);
    const retry=mode==='retry';
    await two.locator(retry?'[data-chat-retry]':'[data-chat-dismiss]').click();
    await two.waitForFunction(()=>!chatSendRecovery.size&&!chatOutboxes.size);
    if(manual)await focus(one);
    await one.waitForFunction(()=>!chatSendRecovery.size&&!chatOutboxes.size);
    assert.deepEqual(incoming.map(x=>x.text),retry?['A','A','B','C']:active?['A','B','C']:['A','B']);
    if(retry)assert.equal(incoming[0].deliveryId,incoming[1].deliveryId);
    assert.equal(await input(two).inputValue(),'작성 중');
    assert.equal(await input(one).inputValue(),'');
    assert.deepEqual(errors,[]);
    console.log('PASS previously open tabs preserve order and drafts',mode);
  }finally{await close()}
}
(async()=>{
  for(const mode of ['skip','retry','lan','passive','focus','binding'])await tabs(mode);
})().catch(e=>{console.error(e);process.exitCode=1});
