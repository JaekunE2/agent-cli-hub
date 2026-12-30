'use strict';
const a=require('node:assert/strict');
module.exports=async({work,card,post,h})=>{
  const read=async()=>(await h.api('projects/harness')).json();
  const initial=await read();
  a.ok(initial.ok);
  a.equal(initial.harness.roles.review.readOnly,true);
  const roles={review:{template:'fixture role'},dev:{writableGlobs:'src/**'}};
  const patch=await post('/harness',{roles});
  a.equal(patch.harness.roles.review.template,'fixture role');
  a.equal(patch.harness.roles.plan.model,initial.harness.roles.plan.model);
  a.equal((await read()).harness.roles.dev.writableGlobs,'src/**');
  await post('/harness',{roles:{dev:{agent:'shell'}}},400);
  await post('/harness',{roles,updatedAt:0},409);
  const {project:p}=await post('',{name:'Roles',cwd:work,termIds:[],agent:'codex',
    tasks:[card('a',{role:'review',writePaths:['src/file']}),
    card('b',{role:'dev',writePaths:['docs/file']}),card('c',{stage:'done',role:'ops'})]});
  for(const taskId of ['a','b']){
    const err=await post('/start',{projectId:p.id,taskId},409);
    a.match(err.error,/역할/);
  }
  a.equal((await read()).stats.ops.done,1);
  const {harness}=await post('/harness',{action:'reset'});
  a.deepEqual(harness.roles,initial.harness.roles);
  console.log('PASS role settings, partial patch, stale save, reset, stats, read-only and writable scope');
};
