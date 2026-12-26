'use strict';
const assert=require('node:assert/strict');
require('./sidechat-fixture.cjs')(async({p,panel,field,open,jobs,polls})=>{
  await open('스트림 확인');
  await field.press('Enter');
  const stream=panel.locator('[data-sc-stream]'),body=panel.locator('.sidechat-msgs');
  await stream.filter({hasText:'시작'}).waitFor();
  await stream.evaluate(el=>{
    window.writes=0;
    new MutationObserver(list=>window.writes+=list.length).observe(el,{childList:true});
  });
  for(let i=0;i<360;i++)jobs[0].delta(i+'번째 기록을 보냅니다.\n');
  await stream.filter({hasText:'359번째'}).waitFor();
  assert.equal(await stream.textContent(),jobs[0].status.reply);
  assert.ok(await p.evaluate(()=>writes<90));
  await body.evaluate(e=>e.scrollTop=25);
  await stream.evaluate(el=>getSelection().setBaseAndExtent(el.firstChild,1,el.firstChild,10));
  jobs[0].delta('선택 중 도착');
  await p.waitForTimeout(100);
  assert.ok(!(await stream.textContent()).includes('선택 중 도착'));
  await p.evaluate(()=>getSelection().removeAllRanges());
  await stream.filter({hasText:'선택 중 도착'}).waitFor();
  jobs[0].finish(jobs[0].status.reply);
  await panel.locator('[data-sc-send]').waitFor();
  assert.ok(Math.abs(await body.evaluate(e=>e.scrollTop)-25)<2);

  await field.fill('중단된 작업');
  await field.press('Enter');
  await stream.filter({hasText:'시작 side1'}).waitFor();
  assert.deepEqual(jobs[1].payload.history.map(m=>m.text),['스트림 확인',jobs[0].status.reply.slice(0,600)]);
  Object.assign(jobs[1].status,{ok:false,status:'error',error:'network disconnected'});
  let reads=0;
  await p.route('**/api/transcript/sidechat/status?*',r=>
    ++reads===1?r.fulfill({status:503,json:{error:'일시 중단'}}):r.fallback());
  await p.reload();
  await panel.getByText('⚠ network disconnected',{exact:true}).waitFor();
  assert.ok(await field.isEnabled());
  assert.equal(reads,2);
  assert.deepEqual(polls,['side1']);
  assert.equal(jobs.length,2);
  console.log('PASS delta batching, selection and recovery after temporary status error');
}).catch(e=>{console.error(e);process.exitCode=1});
