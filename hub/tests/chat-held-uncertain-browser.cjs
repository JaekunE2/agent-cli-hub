'use strict';
const assert=require('node:assert/strict');
async function check(stale){
  const {ctx,start,open,release,incoming,checks,errors,close}=await require('./chat-held-fixture')({uncertain:true});
  try{
    if(stale)await ctx.addInitScript(()=>{delete window.BroadcastChannel});
    const p=await start();
    release();
    const held=page=>page.locator('[data-chat-send-note]').getByText(/held test/).waitFor();
    await held(p);
    const other=await open();
    await held(other);
    const attention=p.locator('#side [data-sfilt="attention"]');
    await p.evaluate(()=>setSidebarOpen(true));
    await attention.getByText('1',{exact:true}).waitFor();
    await other.locator('[data-chat-retry]').click();
    const uncertain=page=>page.waitForFunction(()=>chatSendRecovery.get('term:2')?.uncertain &&
      document.querySelector('[data-chat-send-note]')?.textContent.includes('전달 여부 확인 필요'));
    await uncertain(other);
    const retry=()=>p.evaluate(()=>document.querySelector('[data-chat-retry]').click());
    if(stale)await retry();
    await uncertain(p);
    assert.match(await p.locator('[data-chat-send-note]').textContent(),/전달 여부 확인 필요/);
    await p.evaluate(()=>setSidebarOpen(false));
    await retry();
    await p.locator('.hub-confirm-text').getByText(/이미 받았을 수/).first().waitFor();
    await p.keyboard.press('Escape');
    assert.equal(checks.length,1);
    assert.deepEqual(incoming.map(r=>r.text),['A','A']);
    await p.locator('[data-chat-dismiss]').click();
    await p.waitForFunction(()=>!chatSendRecovery.size&&!chatOutboxes.size);
    await p.evaluate(()=>setSidebarOpen(true));
    assert.equal(await attention.textContent(),'확인 필요');
    assert.deepEqual(incoming.map(r=>r.text),['A','A','B']);
    assert.deepEqual(errors,[]);
    console.log('PASS uncertain receipt, consent and sidebar',stale?'stale':'live');
  }finally{await close()}
}
check(false).then(()=>check(true)).catch(e=>{console.error(e);process.exitCode=1});
