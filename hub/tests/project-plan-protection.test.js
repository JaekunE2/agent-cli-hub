'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {beforeLaunch}=require('../project-plan-guard');
test('only approved files in this version can reach dispatch',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-plan-files-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const db=require('../projects')(path.join(dir,'db.json'));
  const p=db.save({name:'p',cwd:dir,goal:'test',agent:'codex',tasks:[],termIds:[],planFirst:true});
  const file=path.join(dir,'app.js');
  fs.writeFileSync(file,'old');
  let dispatches=0;
  const leader=require('../project-leader')(db,async()=>({
    intent:'run',reply:'ok',tasks:[{id:'x',title:'edit',detail:'edit app',writePaths:['app.js','future.js'],checks:['test'],after:[],stage:'planned',termId:''}]
  }),async()=>{dispatches++});
  const send=decision=>leader('POST',{id:'a'.repeat(32),projectId:p.id,prompt:'edit app',decision});
  assert.ok((await send()).turn.pendingApproval);
  fs.writeFileSync(file,'new');
  assert.equal((await send('approve')).status,409);
  assert.equal(dispatches,0);
  fs.writeFileSync(file,'old');
  fs.writeFileSync(path.join(dir,'other.js'),'keep');
  assert.equal((await send('approve')).status,200);
  assert.equal(dispatches,1);
  const latest=db.getProject(p.id),task=latest.tasks[0];
  assert.ok(task.leaderTurnId);
  await beforeLaunch(db,latest,task,dir);
  fs.writeFileSync(path.join(dir,'future.js'),'someone else');
  await assert.rejects(beforeLaunch(db,latest,task,dir),/담당 파일/);
});
test('pending work survives the 80 turn and 24 activity windows',()=>{
  const tasks=Array.from({length:200},(_,i)=>({id:String(i),stage:'doing',reviewStatus:i?'':'awaiting-input'}));
  const history=tasks.map(t=>({id:t.id,taskIds:[t.id]}));
  const {visible,forPlan}=require('../project-attention');
  const result=visible(history,tasks);
  assert.equal(result.activityCards.size,24);
  assert.ok(result.activityCards.has('0'));
  assert.equal(result.turns[0].id,'0');
  assert.equal(forPlan(tasks,'')[0].id,'0');
});
