'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');

test('refinement binds exact passing pair, rejects duplicate and stale requests, and checks the result again',async t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'refine-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}));
  let calls=0;
  const {hub,git}=require('./candidate-fixture')(root,spec=>{
    calls++;
    assert.equal(spec.guarded,true);
    assert.equal(spec.cli,'codex');
    fs.writeFileSync(path.join(spec.cwd,'index.html'),'<p>broken</p>');
  });
  const scope={term:1,startedAt:10};
  const {project,task}=await require('../candidate-chat').chatScope(hub,scope);
  project.chatScope=scope;
  task.title='button for mobile';
  const api=hub.projectCandidates;
  const wait=async()=>{
    for(let n=0;n<400;n++){
      const {run}=api.view(project,task);
      if(run.state==='done')return run;
      await delay(50);
    }
    assert.fail('comparison timeout');
  };
  await api.start(project,task,{candidates:['codex','claude'],path:'page.test.cjs'});
  const {id,candidates:[a,b]}=await wait();
  const body={id,base:a.id,other:b.id,agent:'codex',instruction:'버튼만 가져와',last:b.id};
  const request=changes=>api.refine(project,task,{...body,...changes});
  for(const bad of [{base:b.id},{last:a.id},{agent:'unknown'},{instruction:' '},{id:'stale'}])
    await assert.rejects(request(bad));
  assert.equal(calls,0);
  await request();
  await assert.rejects(request());
  const result=await wait();
  await assert.rejects(request());
  const row=result.candidates.at(-1);
  assert.equal(row.check,'fail',row.error);
  assert.equal(calls,1);
  await assert.rejects(api.apply(project,task,{id,candidateId:row.id}));
  await assert.rejects(request({base:row.id,last:row.id}));
  git('checkout','-q','-b','changed');
  await assert.rejects(request({last:row.id}),/브랜치/);
  assert.match(git('show','HEAD:web/index.html'),/original/);
});
