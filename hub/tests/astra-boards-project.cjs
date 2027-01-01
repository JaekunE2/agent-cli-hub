'use strict';
const assert=require('node:assert/strict');
module.exports=async(p,mode,mobile)=>{
  const el=s=>p.locator(s);
  const key=k=>p.keyboard.press(k);
  const press=async s=>mobile?el(s).tap():el(s).press('Enter');
  const close=async s=>{await key('Escape');await el(s).waitFor({state:'hidden'})};
  if(mode==='design'){
    assert.equal(await el('.pj-row').count(),50);
    await press('#projectGoalPreview');
    await el('.pj-goal-body').waitFor();
    await close('.pj-goal-dialog');
    await press('[data-plan-task=t0]');
    await el('[data-drw-stage=planned].on').waitFor();
    await close('[data-drw-stage=planned]');
    await press('#projectBackBoard');
    await el('.pj-board').waitFor();
    return;
  }
  const waits=await p.evaluate(()=>['owner','worktree','limit','other'].map(type=>{
    const dispatchWait={type,taskId:type==='owner'?'t1':'',message:'<custom>'};
    const html=projectWaitHTML({autopilot:true,tasks:[{id:'t1'}]},{stage:'planned',after:[],dispatchWait},[]);
    const el=document.createElement('template');
    el.innerHTML=html;
    const node=el.content.firstElementChild;
    return [node.dataset.planAppliedTask,node.children.length,node.textContent];
  }));
  const labels=process.env.ACH_LANG==='en'
    ? ['Waiting for another task to finish editing this path.','Connect the assigned worktree first.','Waiting for a free slot']
    : ['같은 경로를 수정하는 작업을 기다리고 있습니다.','지정한 격리 작업 폴더를 먼저 연결하세요.','동시 실행 한도 대기'];
  assert.deepEqual(waits,[...labels,'<custom>'].map((v,i)=>[i===0?'t1':undefined,0,v]));
  if(process.env.ACH_LANG==='en'){
    await el('[data-leader-config]').filter({hasText:'CLI Login'}).waitFor();
    assert.ok((await el('[data-task=t0] .pj-title').innerText()).includes('온보딩'));
  }
  await press('[data-close-leader]');
  await el('#projectLeaderPanel').waitFor({state:'hidden'});
  await el('#projectLeader[aria-expanded=false]:focus').waitFor();
  await press('#projectLeader');
  await el('#projectLeaderInput:focus').waitFor();
  await press('.pj-leader-history-button');
  await el('#projectLeaderHistory').waitFor();
  await close('#projectLeaderHistory');
  for(const [s,body] of [['[data-toggle-lane=planned]','[data-task=t0]'],
      ['[data-toggle-collapse=t0]','[data-task=t0] .pj-card-desc']]){
    await press(s);
    assert.equal(await el(s).getAttribute('aria-expanded'),'false');
    await el(body).waitFor({state:'hidden'});
    await press(s);
    await el(body).waitFor();
  }
  await el('[data-edit=t0]').focus();
  await key('Tab');
  assert.ok(await el('[data-task-more=t0]').evaluate(b=>
    b.matches(':focus-visible')&&getComputedStyle(b).outlineStyle!=='none'));
  for(const s of ['[data-task-more=t0]','#projectMore']){
    await el(s).press('Enter');
    await key('Home');
    await key('ArrowDown');
    assert.ok(await el('.more-menu .mm-item:enabled').nth(1).evaluate(b=>b===document.activeElement));
    await close('.more-menu');
    assert.ok(await el(s).evaluate(b=>b===document.activeElement));
  }
  await press('#projectAdd');
  await el('.pj-dialog [name=title]').fill('Discard');
  await close('.pj-dialog');
  assert.equal(await el('.pj-task').count(),50);
  for(const stage of ['done','planned']){
    await press('[data-edit=t0]');
    await press('[data-drw-stage='+stage+']');
    await el('[data-drop='+stage+'] [data-task=t0]').waitFor();
  }
  for(const value of ['false','true']){
    await press('[data-toggle-auto=t0]');
    await el('[data-toggle-auto=t0][aria-pressed='+value+']').waitFor();
  }
};
