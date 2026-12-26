'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createSessionRoutes} = require('../routes-sessions');

test('managed conversation never forks into the original workspace when isolation was requested', async () => {
  const {handleSessionRoutes} = createSessionRoutes({
    index:{get:()=>({agent:'claude',msgs:[{role:'user',text:'fixture'}],cwd:__dirname})},
    validSessionId:()=>true, conversationBranches:{getTitle:()=> 'Fixture'}, terms:new Map(),
    workspaceExecution:{native:()=>({}),plan:async()=>({row:{primary:{path:__dirname}}})},
    createTerm(){assert.fail('must not launch');}
  });
  let code;
  await handleSessionRoutes('/api/transcript/fork', null, {method:'POST'}, null,
    async()=>({id:'test',cwd:__dirname,isolateFiles:true,targetAgent:'claude',atIndex:0}),
    (_,status)=>{code=status;},()=>true);
  assert.equal(code,409);
});

test('rollback preserves draft copies, ignored output and workspaces in use',async t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-rollback-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>require('node:child_process').execFileSync('git',args,{cwd:root,windowsHide:true,stdio:'pipe'});
  git('init','-q');
  git('config','user.name','fixture');
  git('config','user.email','a@example.org');
  const write=(name,text)=>fs.writeFileSync(path.join(root,name),text);
  write('.gitignore','cache.txt\n');
  write('a','base');
  git('add','.');
  git('commit','-qm','base');
  write('a','draft');
  write('new','untracked');
  const {create,rollback}=require('../session-isolation');
  const copy=await create(root,true);
  assert.equal(fs.readFileSync(path.join(copy.wtRoot,'a'),'utf8'),'draft');
  assert.equal(fs.existsSync(path.join(copy.wtRoot,'new')),false);
  assert.equal(await rollback(copy),false);
  const clean=await create(root);
  await assert.rejects(create(clean.wtRoot),/이미 격리/);
  assert.equal(await rollback(clean,new Map([[1,{cwd:clean.wtRoot,exited:null}]])),false);
  fs.writeFileSync(path.join(clean.wtRoot,'cache.txt'),'keep');
  assert.equal(await rollback(clean),false);
  assert.equal(fs.readFileSync(path.join(clean.wtRoot,'cache.txt'),'utf8'),'keep');
  git('worktree','add','--detach','other','HEAD');
  await assert.rejects(create(path.join(root,'other')),/연결된 워크트리/);
});
