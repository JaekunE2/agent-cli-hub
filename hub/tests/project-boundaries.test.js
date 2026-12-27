'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

test('separate worktrees may edit the same path but integration checks the real destination',t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'project-writers-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const task={id:'a',title:'schema',stage:'doing',writePaths:['src/schema.ts']};
  const p={id:'p',cwd,tasks:[task]};
  const q={id:'q',name:'Other',cwd,tasks:[{...task,writePaths:['src']}]};
  const hub={projects:{list:()=>[p,q]},terms:new Map()};
  const {conflict}=require('../project-writer');
  assert.match(conflict(hub,p,task),/Other/);
  const isolated={...task,worktreePath:path.join(cwd,'branch')};
  fs.mkdirSync(isolated.worktreePath);
  assert.equal(conflict(hub,p,isolated),undefined);
  assert.match(conflict(hub,p,isolated,null,true),/Other/);
  q.tasks=[];
  hub.terms.set('4',{id:'4',cwd,exited:null,meta:{sessionId:'agent'}});
  hub.index=new Map([['agent',{mtime:Date.now(),_work:{files:[{path:'src/schema.ts'}]}}]]);
  assert.match(conflict(hub,p,task),/t:4/);
  assert.equal(conflict(hub,p,{...task,writePaths:[]}),undefined);
});

test('receipt lookup uses this version only and records the observed phase',()=>{
  const receipt=require('../project-receipt');
  const p={tasks:[{id:'a',stage:'doing',timeline:[{phase:'delivered'}]}]};
  const turns=[{id:'r',version:'1',state:'delegated',taskIds:['a']},{id:'old',version:'2',state:'answered',reply:'x'}];
  assert.equal(receipt(p,turns,'r','1').state,'delivered');
  assert.equal(receipt(p,turns,'r','2').state,'unknown');
  p.tasks[0].timeline.push({phase:'writing'});
  assert.equal(receipt(p,turns,'','1').state,'responding');
});

test('read-only sibling does not create an extra worktree',async()=>{
  const p={cwd:'project',tasks:[]};
  const task={id:'read',writePaths:[],stage:'planned'};
  const result=await require('../project-dispatch').prepare(p,[task],1,{},true,()=>assert.fail());
  assert.deepEqual(result.launchable,[task]);
});
