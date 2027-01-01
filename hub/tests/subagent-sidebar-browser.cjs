'use strict';
const assert=require('node:assert/strict');
require('./subagent-view-fixture')(async p=>{
  const rows=[
    {id:'a',name:'Old',status:'stopped'},
    {id:'b',name:'Next',status:'waiting'},
    {id:'c',name:'Live',status:'running',targetTermId:'1',targetStartedAt:99},
    {id:'d',name:'Done',status:'done'}
  ];
  await p.route('**/api/session/subagents?*',r=>r.fulfill({json:{subagents:rows}}));
  await p.route('**/api/session/subagent-detail?*',r=>{
    const id=new URL(r.request().url()).searchParams.get('id');
    return r.fulfill({json:rows.find(x=>x.id===id)});
  });
  const button=p.locator('[data-ts-subagents]');
  const list=p.locator('.ts-subagent-list');
  const live=list.locator('[data-ts-item=c]');
  await button.click();
  await live.waitFor();
  assert.equal(await button.getAttribute('aria-label'),'서브에이전트 실행 1 대기 1');
  assert.deepEqual(await list.locator('h3:visible').allTextContents(),['실행 중','대기 중']);
  await list.getByText('이전 작업 2개',{exact:true}).press('Enter');
  assert.deepEqual(await list.locator('[data-ts-item]:visible strong').allTextContents(),['Live','Next','Old','Done']);
  for(const [name,status] of [['Old','중단'],['Done','완료']]){
    const viewer=p.locator('dialog.ts-subagent-viewer');
    await list.getByText(name,{exact:true}).click();
    await viewer.locator('[data-ts-status]').filter({hasText:status}).waitFor();
    assert.equal(await viewer.locator('h3').innerText(),name);
    await p.keyboard.press('Escape');
    await viewer.waitFor({state:'detached'});
    await button.click();
  }
  await live.click();
  await p.getByText('세션 상태가 변경되었습니다. 다시 열어 주세요.').first().waitFor();
  assert.equal(await p.evaluate(()=>state.sel.id),'2');
  rows[2].targetStartedAt=1000;
  rows[2].description='새 세션';
  await button.click();
  await live.filter({hasText:'새 세션'}).click();
  await p.waitForFunction(()=>state.sel.kind==='term'&&state.sel.id==='1');
  console.log('PASS subagent groups, previous outcomes, stale child guard and live jump');
},1280).catch(e=>{console.error(e);process.exitCode=1});
