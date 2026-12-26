'use strict';
const assert=require('node:assert/strict');
require('./subagent-view-fixture')(async p=>{
  const rows=[
    {id:'a',name:'Old',status:'stopped'},
    {id:'b',name:'Next',status:'waiting'},
    {id:'c',name:'Live',status:'running',targetTermId:'1',targetStartedAt:99},
    {id:'d',name:'Done',status:'done'}
  ];
  await p.route('**/api/session/subagents?*',r=>r.fulfill({json:rows}));
  const activate=()=>p.evaluate(()=>{
    state.terms.find(t=>t.id==='2').subagents={running:1,total:4};
    renderSide();
    const btn=document.querySelector('[data-side-subagents="2"]');
    if(!btn)throw Error('missing sidebar entry');
    btn.click();
  });
  await activate();
  const options=p.locator('[data-sub-jump]');
  await options.first().waitFor();
  assert.deepEqual(await options.locator('.badge').allTextContents(),['실행 중','대기 중','중단','완료']);
  await options.first().click();
  await p.getByText('세션 상태가 변경되었습니다. 다시 열어 주세요.').first().waitFor();
  assert.equal(await p.evaluate(()=>state.sel.id),'2');
  rows[2].targetStartedAt=1000;
  await activate();
  await options.first().click();
  await p.waitForFunction(()=>state.sel.kind==='term'&&state.sel.id==='1');
  console.log('PASS sidebar order, accurate status, stale child guard and live jump');
},1280).catch(e=>{console.error(e);process.exitCode=1});
