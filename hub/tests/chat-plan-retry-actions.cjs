'use strict';
const assert=require('node:assert/strict');
module.exports=async({p,data,mode,sessionId,mobile,writes,checks})=>{
  const input=p.locator('[data-chat-prompt]:visible').first();
  const card=p.locator('[data-plan-card]'),run=card.locator('[data-plan-run]');
  const row=p.locator('[data-pq-id]'), retry=p.locator('[data-chat-retry]');
  const lock=status=>p.evaluate(({status,sessionId})=>{
    HUB_OPS.upsertPipelineState({id:'review',termId:'2',sessionId,status});
  },{status,sessionId});
  const activate=button=>mobile?button.tap():button.press('Enter');
  await input.fill('다음 초안');
  await card.locator('summary').click();
  await card.locator('[data-plan-idx]').first().uncheck();
  await p.evaluate(()=>{window.confirmHubAction=async()=>true});
  await activate(run);
  await retry.waitFor();
  if(mode==='relock'){
    await p.evaluate(sessionId=>{
      window.confirmHubMessage=async()=>{
        window.confirmHubMessage=async()=>true;
        HUB_OPS.upsertPipelineState({id:'review',termId:'2',sessionId,status:'running'});
        return true;
      };
    },sessionId);
  }else await lock('running');
  await activate(retry);
  await p.locator('[data-chat-pipeline-lock]').waitFor();
  await p.waitForFunction(()=>document.querySelector('[data-pq-id]')||!chatSendRecovery.size);
  assert.equal(writes.length,1);
  await row.waitFor();
  if(mode==='cancel'){
    await activate(row.locator('[data-pq-action="remove"]'));
    await lock('completed');
    await retry.waitFor();
    assert.equal(await row.count(),0);
    await lock('running');
    await activate(retry);
  }
  await activate(run);
  await row.waitFor();
  assert.equal(await row.count(),1);
  assert.match(await row.innerText(),/Second/);
  assert.ok(await retry.isHidden());
  assert.equal(writes.length,1);
  assert.deepEqual(checks,[]);
  assert.equal(await input.inputValue(),'다음 초안');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(mode==='echo'){
    data.messages.push({role:'user',text:writes[0].text,ts:new Date().toISOString()});
    data.rev++;
    await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    await p.waitForFunction(()=>!chatSendRecovery.size);
  }
  if(mode==='cancel'){
    await activate(p.locator('[data-chat-pipeline-cancel]'));
    const send=row.locator('[data-pq-action="send-now"]');
    await send.waitFor();
    assert.equal(writes.length,1);
    assert.deepEqual(checks,[]);
    await activate(send);
  }
  await lock('completed');
  await lock('completed');
  await p.waitForFunction(()=>!chatSendRecovery.size&&!chatOutboxes.size);
  assert.equal(await row.count(),0);
  assert.equal(await input.inputValue(),'다음 초안');
};
