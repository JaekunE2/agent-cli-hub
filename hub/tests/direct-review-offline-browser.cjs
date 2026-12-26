'use strict';
const assert=require('node:assert/strict');
require('./sidechat-fixture.cjs')(async({p,feed,jobs})=>{
  const writes=[];
  const input=p.locator('[data-chat-prompt]:visible').first();
  await p.route('**/api/overview*',async route=>{
    const res=await route.fetch();
    const body=await res.json();
    return route.fulfill({json:{...body,features:{deliveryReceipts:true}}});
  });
  await p.evaluate(()=>refreshOverview());
  await p.route('**/api/term/send',r=>{
    writes.push(r.request().postDataJSON());
    return r.fulfill({json:writes.length===1?{ok:false,error:'rejected',delivery:'not-sent'}:{ok:true}});
  });
  await input.fill('@claude 검토 요청');
  await p.locator('[data-main-review]').uncheck();
  await input.press('Enter');
  await feed.getByText(/시작 side0/).waitFor();
  jobs[0].finish('단일 검토');
  const send=feed.locator('[data-direct-apply]').first();
  await send.waitFor();
  await input.fill('다른 작업 초안');
  await p.context().setOffline(true);
  await send.click();
  await p.locator('.msg-pending').getByText('연결 후 자동 전송').first().waitFor();
  assert.equal(writes.length,0);
  await p.context().setOffline(false);
  const retry=p.locator('[data-chat-retry]');
  await retry.waitFor();
  assert.equal(await input.inputValue(),'다른 작업 초안');
  await retry.click();
  await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
  assert.equal(writes.length,2);
  assert.ok(writes[0].deliveryId);
  assert.equal(writes[0].deliveryId,writes[1].deliveryId);
  for(const d of writes){
    assert.equal(d.id,'2');
    assert.equal(d.expectedStartedAt,1000);
    assert.ok(!d.clearDraft);
    assert.match(d.text,/단일 검토/);
    assert.doesNotMatch(d.text,/다른 작업 초안/);
  }
  assert.equal(await input.inputValue(),'다른 작업 초안');
  console.log('PASS offline review, retry and independent draft');
}).catch(e=>{console.error(e);process.exitCode=1});
