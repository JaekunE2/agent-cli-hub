'use strict';
const assert=require('node:assert/strict');
require('./sidechat-fixture.cjs')(async({p,feed,jobs})=>{
  const writes=[],plans=[];
  const input=p.locator('[data-chat-prompt]:visible').first();
  await p.route('**/api/term/send',r=>{
    writes.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true}});
  });
  await p.route('**/api/delegation/after',r=>{
    plans.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:false,error:'예약 거부'}});
  });
  await input.fill('/before @claude /after @agy 확인 요청');
  await input.press('Enter');
  await feed.getByText(/시작 side0/).waitFor();
  await input.fill('작성 중인 초안');
  jobs[0].finish('검토 결과');
  await p.getByText(/예약 거부/).first().waitFor();
  assert.match(await p.getByText(/예약 거부/).first().innerText(),/작업은 전달됐지만/);
  assert.equal(plans.length,1);
  assert.equal(writes.length,1);
  assert.equal(plans[0].expectedStartedAt,1000);
  assert.equal(plans[0].sessionId,writes[0].expectedSessionId);
  assert.equal(writes[0].clearDraft,false);
  assert.equal(await input.inputValue(),'작성 중인 초안');
  await input.fill('/before @claude 다른 요청');
  await input.press('Enter');
  await feed.getByText(/시작 side1/).waitFor();
  await p.evaluate(()=>state.terms.find(t=>t.id==='2').startedAt++);
  jobs[1].finish('다음 검토');
  await p.getByText(/세션 자동 전달 실패/).first().waitFor();
  assert.equal(writes.length,1);
  assert.equal(plans.length,1);
  console.log('PASS partial success and no cross-session handoff');
},1150).catch(e=>{console.error(e);process.exitCode=1});
