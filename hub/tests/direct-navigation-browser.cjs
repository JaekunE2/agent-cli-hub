'use strict';
const assert=require('node:assert/strict');
require('./sidechat-fixture.cjs')(async({p,feed,jobs,change,cancels,polls})=>{
  const field=p.locator('[data-chat-prompt]:visible').first();
  const start=async n=>{
    await field.fill('@agy 검토 질문 '+n);
    const review=p.locator('[data-main-review]');
    await review.waitFor();
    if(await review.isChecked())await review.uncheck();
    await field.press('Enter');
    await feed.locator('[data-direct-body]').filter({hasText:'시작 side'+n}).waitFor();
    return jobs[n];
  };
  await feed.evaluate(el=>el._jumpToIndex(12));
  const landed=feed.locator('.msg-jump-flash[data-gi="12"]');
  await landed.waitFor();
  assert.ok(await landed.evaluate(node=>{
    const box=node.closest('.chat-scroll').getBoundingClientRect(),r=node.getBoundingClientRect();
    return Math.abs(box.top-r.top)<2&&r.bottom<=box.bottom+1;
  }));
  const job=await start(0);
  assert.equal(job.payload.afterIndex,499);
  assert.equal(await feed.locator('.btn-latest').count(),0);
  const body=feed.locator('[data-direct-body]');
  const node=await body.elementHandle();
  for(let i=1;i<=4;i++){
    job.delta(' 갱신'+i);
    await body.filter({hasText:'갱신'+i}).waitFor();
    await feed.evaluate(el=>el._triggerPoll());
    assert.ok(await node.evaluate(el=>el.isConnected));
  }
  await change('1');
  job.delta(' 백그라운드');
  assert.equal(await body.count(),0);
  await change('2');
  await body.filter({hasText:'백그라운드'}).waitFor();
  job.delta(' 복귀');
  await body.filter({hasText:'복귀'}).waitFor();
  await feed.locator('[data-direct-time]').filter({hasNotText:'0.0초'}).waitFor();
  assert.match(await feed.locator('.direct-card-meta').innerText(),/빠름 · .*초/);
  await field.fill('유지할 초안');
  await body.evaluate(el=>getSelection().selectAllChildren(el));
  job.finish('완료된 답변');
  await p.waitForFunction(key=>!isDirectCallRunning(key,'2'),job.payload.sessionId);
  assert.match(await p.evaluate(()=>getSelection().toString()),/복귀/);
  await p.evaluate(()=>getSelection().removeAllRanges());
  const card=feed.locator('.msg-direct-a');
  await card.filter({hasText:'완료된 답변'}).waitFor();
  assert.equal(await card.count(),1);
  assert.equal(await card.locator('[data-direct-cancel]').count(),0);
  assert.equal(await card.locator('[data-direct-copy]').count(),1);
  assert.equal(await field.inputValue(),'유지할 초안');
  await feed.evaluate(el=>{el.scrollTop=3000;el._chatScrollFn()});
  const next=await start(1);
  assert.ok(await body.evaluate(el=>{
    const rect=el.closest('.msg-direct-a').getBoundingClientRect();
    const area=el.closest('.chat-scroll').getBoundingClientRect();
    return rect.top>=area.top && rect.bottom<=area.bottom;
  }));
  next.finish('두 번째 결과');
  await card.filter({hasText:'두 번째 결과'}).waitFor();
  assert.equal(jobs.length,2);
  assert.equal(await card.count(),2);
  assert.deepEqual([cancels,polls],[[],[]]);
  console.log('PASS direct history, stable stream, selection and session return');
},390).catch(e=>{console.error(e);process.exitCode=1});
