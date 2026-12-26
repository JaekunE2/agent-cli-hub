'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {record,recover}=require('../project-start-recovery');
const {signature}=require('../project-start-guard');

test('recover once only before spawn and without changing the scope or replaying uncertain work',async t=>{
  const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pending-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const p={id:'p',tasks:[],cwd:baseDir};
  const hub={baseDir,terms:new Map(),projects:{list:()=>[p]},getPtyHostPid:()=>2,isProjectTaskStarting:()=>false};
  const started=[];
  for(const id of ['ok','changed','paused','spawned','live','custom']){
    const row={id,stage:'planned',after:[]};
    p.tasks.push(row);
    const clear=record(hub,p,row,id==='custom'?{_rawPrompt:'private'}:{},{},signature(p,row));
    if(id==='changed')row.after.push('new');
    if(id==='paused')row.reviewPaused=true;
    if(id==='spawned')clear();
    if(id==='live')hub.terms.set('1',{meta:{projectTask:{projectId:p.id,taskId:id}}});
  }
  for(let i=0;i<2;i++)await recover(hub,draft=>started.push(draft.taskId));
  assert.deepEqual(started,['ok']);
});

test('account-specific model quotas only remove exhausted models',()=>{
  const project={agent:'agy',autoModel:true,account:'selected'};
  const swap={fetchedAt:new Date().toISOString(),accounts:[
    {id:'other',groups:[{models:'a',fiveH:75}]},
    {id:'selected',groups:[{models:'a',weekly:100},{models:'b',fiveH:12}]}]};
  const hub={projectModelQuota:(agent,account)=>require('../project-model-quota')({agent,account,swap}),
    projectModelCatalog:()=>['a-low','b-high','z-high'].map(id=>({id}))};
  const routing=require('../project-auto-model').catalog(hub,project);
  assert.deepEqual(routing.options,['b-high@high','z-high@high']);
  assert.equal(routing.remaining['b-high'],88);
  const prompt=require('../project-task-selection').instruction(routing);
  assert.match(prompt,/88/);
  assert.ok(!prompt.includes('selected'));
});
