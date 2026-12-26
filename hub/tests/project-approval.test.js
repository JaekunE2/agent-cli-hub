'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

for(const agent of ['claude','codex','agy','cursor']) test('saved plan before dispatch · '+agent,async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-plan-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const projects=require('../projects')(path.join(dir,'projects.json'));
  const project=projects.save({name:'test',cwd:dir,goal:'test',agent,termIds:[],tasks:[],planFirst:true});
  if(agent==='cursor') projects.saveLeaderSettings(project.id,{agent:'claude',account:'',model:'',effort:''});
  let calls=0,runs=0;
  const leader=()=>require('../project-leader')(projects,async()=>{
    calls++;
    return {intent:'run',reply:'go',tasks:['x','y'].map((id,i)=>({
      id,title:id,detail:'exact '+id,after:i?['x']:[],stage:'planned',termId:''
    }))};
  },async()=>runs++);
  const input={id:'a'.repeat(32),projectId:project.id,version:''};
  const send=(decision)=>leader()('POST',{...input,decision,prompt:'do it'});
  const r=await send();
  assert.deepEqual(r.turn.details,['exact x','exact y']);
  assert.equal(runs,0);
  assert.equal(projects.list()[0].tasks.length,0);
  if(agent==='agy'){
    const p=projects.list()[0];
    projects.save({...p,goal:'changed'});
    assert.equal((await send('approve')).status,409);
    assert.equal((await send('discard')).turn.state,'discarded');
    assert.equal(runs,0);
    return;
  }
  assert.equal((await send('approve')).status,200);
  await send('approve');
  assert.equal(calls,1);
  assert.equal(runs,1);
  assert.deepEqual(projects.list()[0].tasks.map(x=>x.detail),['exact x','exact y']);
  assert.deepEqual(projects.list()[0].tasks[1].after,['x']);
});
