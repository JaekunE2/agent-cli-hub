'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createCiWatch}=require('../project-ci-watch');

test('failed reads and uncertain dispatch do not stall other MR cards or cross versions',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-ci-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const tasks=['ok','uncertain','offline'].map(id=>({id,worktreePath:id}));
  const p={id:'p',currentVersion:'1',tasks};
  const requests=[];
  const hub={projects:{list:()=>[p]},submitProjectImprovement:async data=>{
    assert.match(data.prompt,/GitLab CI/);
    requests.push(data.taskId);
    if(data.taskId==='uncertain')throw Error();
    return {result:{state:'queued'}};
  }};
  let offline=false;
  const inspect=async id=>{
    if(id==='offline' && offline)throw Error();
    return {state:'failed',pull:{url:'https://gitlab.com/a/b/-/merge_requests/'+id,commit:'abc',state:'OPEN'}};
  };
  const w=createCiWatch(hub,path.join(dir,'ci.json'),inspect,async()=>'abc');
  for(const task of tasks)await w.configure(p,task,'abc',true);
  offline=true;
  await w.tick();
  await w.tick();
  assert.deepEqual(requests,['uncertain','ok']);
  assert.equal(w.view('p','uncertain').state,'uncertain');
  offline=false;
  p.currentVersion='2';
  await w.tick();
  assert.equal(w.view('p','offline').state,'stale');
});
