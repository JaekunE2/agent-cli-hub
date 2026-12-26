'use strict';
const assert=require('node:assert/strict');
async function held(edit){
  const {start,release,open,close,term,incoming,checks,errors,hide}=await require('./chat-held-fixture')();
  try{
    const p=await start();
    release();
    await p.locator('[data-chat-send-note]').getByText(/held test/).waitFor();
    await p.waitForTimeout(300); // Let the sidebar draft debounce expire before closing.
    assert.equal(await p.evaluate(()=>HUB_UX.drafts.get('original')),'');
    if(!edit)await p.evaluate(()=>HUB_UX.drafts.set('original','A')); // Older clients wrote this duplicate.
    await p.close();
    const second=await open();
    await second.locator('[data-chat-send-note]').getByText(/held test/).waitFor();
    assert.equal(incoming.length,1);
    hide(true);
    await second.evaluate(()=>refreshOverview());
    hide(false);
    await second.evaluate(()=>refreshOverview());
    assert.equal(await second.evaluate(()=>chatSendRecovery.size),1);
    assert.equal(incoming.length,1);
    const change=async sessionId=>{
      term.sessionId=sessionId;
      await second.evaluate(()=>refreshOverview());
    };
    const draft=second.locator('[data-chat-prompt]:visible').first();
    const retry=second.locator('[data-chat-retry]');
    const pending=second.locator('.msg-pending');
    await pending.getByText('B',{exact:true}).waitFor();
    await change('other-session');
    assert.equal(await draft.inputValue(),'');
    assert.equal(await pending.count(),0);
    assert.ok(await retry.isHidden());
    assert.equal(incoming.length,1);
    await change('original');
    await pending.getByText('B',{exact:true}).waitFor();
    assert.equal(await draft.inputValue(),'A');
    if(edit)await draft.fill('edited');
    await change('other-session');
    assert.equal(await draft.inputValue(),'');
    if(edit)assert.equal(await second.evaluate(()=>HUB_UX.drafts.get('original')),'edited');
    await change('original');
    assert.equal(await draft.inputValue(),edit?'edited':'A');
    await retry.click();
    await second.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.deepEqual(incoming.map(d=>d.text),['A','A','B']);
    assert.deepEqual(checks,[incoming[0]]);
    assert.equal(await draft.inputValue(),edit?'edited':'');
    assert.equal(incoming[1].deliveryId,incoming[0].deliveryId);
    assert.deepEqual(errors,[]);
    console.log('PASS held delivery retries once after reload',edit?'edited':'unchanged');
  }finally{await close()}
}
held(false).then(()=>held(true)).catch(e=>{console.error(e);process.exitCode=1});
