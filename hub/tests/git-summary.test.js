'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');

test('turn summary keeps changes and checkpoints without worktree, remote or history queries',async t=>{
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hub-git-summary-'));
 t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
 const git=(...args)=>cp.execFileSync('git',args,{cwd,windowsHide:true});
 git('init','-q');
 fs.writeFileSync(path.join(cwd,'a'),'a');
 git('add','a');
 fs.writeFileSync(path.join(cwd,'b'),'b');
 const calls=[];
 const real=cp.ChildProcess.prototype.spawn;
 t.mock.method(cp.ChildProcess.prototype,'spawn',function(options){
   if(options.file==='git')calls.push(options.args[1]);
   return real.call(this,options);
 });
 const {inspectGit}=require('../git-inspector');
 const {createGitReviewRoutes}=require('../routes-git-review');
 let inspections=0,watches=0;
 const store=require('../git-checkpoints').createGitCheckpoints({dataDir:cwd});
 const routes=createGitReviewRoutes({hub:{watchEventGit(){watches++}},projects:{},authed:()=>true,
   inspectGit,send:(res,status,data)=>Object.assign(res,{status,data}),
   gitCheckpoints:{listCheckpoints:async(...args)=>({...await store.listCheckpoints(...args),checkpoints:[{id:'1'}]}),
    inspectWorktrees:async()=>{inspections++;return {worktrees:[]}}}});
 async function read(summary,view){
   const res={},url=new URL('http://localhost/api/git/review');
   url.searchParams.set('cwd',cwd);
   if(view)url.searchParams.set('view',view);
   if(summary)url.searchParams.set('summary','1');
   await routes.handle(url.pathname,url,{method:'GET'},res);
   assert.equal(res.status,200);
   assert.ok(res.data.ok);
   return res.data;
 }
 const small=await read(true);
 assert.deepEqual(calls,['rev-parse','status']);
 assert.equal(inspections,0);
 assert.equal(watches,0);
 assert.equal(small.staged[0].path,'a');
 assert.equal(small.untracked[0].path,'b');
 assert.equal(small.checkpoints[0].id,'1');
 calls.length=0;
 const full=await read(false);
 assert.equal(inspections,1);
 assert.equal(watches,1);
 for(const key of ['staged','unstaged','untracked','checkpoints'])assert.deepEqual(full[key],small[key]);
 assert.ok(calls.includes('log')&&calls.includes('worktree'));
 for(const [summary,view] of [[false,'changes'],[true,'changes'],[false,'worktrees']]){
   const result=await read(summary,view);
   assert.deepEqual(result.checkpoints,[]);
 }
 assert.equal(inspections,2);
 assert.equal((await read(false,'checkpoints')).checkpoints[0].id,'1');
});
