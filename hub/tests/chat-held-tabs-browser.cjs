'use strict';
const assert=require('node:assert/strict');
const held=p=>p.locator('[data-chat-send-note]').getByText(/held test/).waitFor();
const drained=p=>p.waitForFunction(()=>booted && !chatSendRecovery.size && !chatOutboxes.size);
const input=p=>p.locator('[data-chat-prompt]:visible').first();

async function tabs(mode){
  const {ctx,start,open,release,incoming,checks,errors,close}=await require('./chat-held-fixture')();
  try{
    if(mode==='reload'||mode==='focus'||mode==='cache')await ctx.addInitScript(()=>{delete window.BroadcastChannel});
    if(mode==='lan')await ctx.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
    const one=await start();
    const two=await open();
    await two.waitForFunction(()=>chatOutboxes.get('term:2')?.length===2);
    release();
    await Promise.all([held(one),held(two)]);
    assert.equal(incoming.length,1,'a waiting tab must respect an explicit rejection');
    assert.equal(checks.length,0);
    const both=mode==='both'||mode==='lan';
    const edit=mode==='retry'||both;
    if(edit){
      await input(one).fill('new draft');
      await one.waitForFunction(()=>HUB_UX.drafts.get('original')==='new draft');
    }
    const retry=page=>page.evaluate(()=>document.querySelector('[data-chat-retry]').click());
    if(both)await Promise.all([retry(one),retry(two)]);
    else if(mode==='retry')await retry(two);
    else await two.locator('[data-chat-dismiss]').click();
    await drained(two);
    if(mode==='reload')await one.reload();
    if(mode==='focus')await one.evaluate(()=>window.dispatchEvent(new Event('focus')));
    if(mode==='cache')await one.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await drained(one);
    assert.deepEqual(incoming.map(x=>x.text),edit?['A','A','B']:['A','B']);
    if(edit)assert.equal(incoming[0].deliveryId,incoming[1].deliveryId);
    assert.equal(checks.length,Number(edit));
    assert.equal(await input(one).inputValue(),edit?'new draft':'');
    assert.equal(await one.evaluate(()=>HUB_UX.drafts.get('original')),edit?'new draft':'');
    assert.equal(await input(two).inputValue(),'');
    for(const p of [one,two])assert.ok(await p.locator('[data-chat-retry]').isHidden());
    assert.deepEqual(errors,[]);
    console.log('PASS two tabs',mode);
  }finally{await close()}
}

(async()=>{
  for(const mode of ['retry','skip','both','reload','focus','cache','lan'])await tabs(mode);
})().catch(e=>{console.error(e);process.exitCode=1});
