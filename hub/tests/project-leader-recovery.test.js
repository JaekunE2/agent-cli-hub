'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function setup(t) {
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'leader-recovery-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const projects=require('../projects')(path.join(cwd,'projects.json'));
  const card=(id,after=[])=>({id,title:id,detail:'task',stage:'planned',termId:'',after});
  const p=projects.save({name:'p',cwd,goal:'demo',agent:'codex',tasks:[card('other')],termIds:[],autopilot:true});
  const started=[];
  const hub={projects,terms:new Map(),startProjectTaskById:async(_,id)=>{started.push(id);return {id}}};
  const leader=require('../project-leader')(projects,async()=>({intent:'run',reply:'ok',
    tasks:[card('a'),card('b',['a']),card('c')]}),async (id,scope)=>{
    if(!scope)throw Error('worker offline');
    return require('../project-autopilot').runProjectAutopilot(hub,id,{onlyTurnId:scope});
  });
  const post=(decision,body={})=>leader('POST',{id:'1'.repeat(32),projectId:p.id,prompt:'plan',planFirst:true,decision,...body});
  return {post,projects,p,started};
}
test('scope validation, partial approval and retry never launch other queued work',async t=>{
  const {post,projects,p,started}=setup(t);
  await post();
  for(const selectedIds of [[],['a','a'],['b'],['a','other'],['z']])
    assert.equal((await post('approve-selected',{selectedIds})).status,400);
  const response=await post('approve-selected',{selectedIds:['a','b']});
  const turn=response.turn;
  assert.equal(turn.dispatchError,'worker offline');
  assert.deepEqual(turn.omitted,['c']);
  assert.deepEqual(turn.cards[1].needs,['a']);
  assert.equal(projects.planAttention(projects.getProject(p.id))[0].reason,'작업 배정 실패');
  assert.equal((await post('approve')).status,409);
  assert.equal((await post('dispatch',{revision:0})).status,409);
  const retried=await post('dispatch',{revision:turn.retryRevision});
  assert.equal(retried.turn.dispatchError,undefined);
  assert.deepEqual(started,['a']);
  assert.equal((await post('dispatch',{revision:turn.retryRevision})).status,409);
  assert.equal(projects.planAttention(projects.getProject(p.id)).length,0);
  assert.deepEqual(projects.getProject(p.id).tasks.map(t=>t.id),['other','a','b']);
});
