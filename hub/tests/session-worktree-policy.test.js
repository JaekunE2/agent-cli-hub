'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {createSessionRoutes}=require('../routes-sessions');

test('ordinary and child launches reuse cwd, explicit isolation starts at HEAD in the same subfolder',async t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-policy-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true}).trim();
  const cwd=path.join(root,'source');
  fs.mkdirSync(cwd);
  git('init','-q');
  const file=path.join(cwd,'a.txt');
  fs.writeFileSync(file,'base');
  git('add','source/a.txt');
  git('-c','user.name=fixture','-c','user.email=a@example.org','commit','-qm','base');
  fs.writeFileSync(file,'draft');
  const head=git('branch','--show-current');
  const terms=new Map();
  let response={ok:true};
  const {handleSessionRoutes}=createSessionRoutes({
    baseDir:root,config:{},terms,termInfo:t=>({id:t.id,cwd:t.meta.cwd}),
    workspaceExecution:{plan:async()=>null,native:()=>null,hasContext:()=>false,forTerm:()=>null,describe:()=>null},
    createTerm(meta){
      const term={id:String(terms.size+1),cwd:meta.cwd,meta,startedAt:101,exited:null,spawnResult:Promise.resolve(response)};
      terms.set(term.id,term);
      return term;
    }
  });
  const launch=async fields=>{
    let result;
    await handleSessionRoutes('/api/term/new',null,{method:'POST',socket:{remoteAddress:'127.0.0.1',localPort:7777},headers:{host:'localhost:7777'}},null,async()=>({kind:'cmd',cwd,...fields}),
      (_,status,data)=>{result={status,...data}},()=>true);
    return result;
  };
  assert.equal((await launch()).cwd,cwd);
  assert.equal((await launch({parentTermId:'1',cwd:undefined})).cwd,cwd);
  assert.equal((await launch({parentTermId:'1',cwd:root})).cwd,root);
  assert.equal((await launch({cwd:path.join(root,'missing')})).status,400);
  const empty=path.join(root,'untracked');
  fs.mkdirSync(empty);
  assert.equal((await launch({cwd:empty,isolateWorktree:true})).status,400);
  assert.equal(git('branch','--format=%(refname:short)'),head);
  assert.equal(fs.existsSync(path.join(root,'.hub-worktrees')),false);
  response={error:'fixture'};
  assert.equal((await launch({isolateWorktree:true})).status,502);
  assert.equal(git('branch','--format=%(refname:short)'),head);
  response=null;
  const lost=await launch({isolateWorktree:true});
  assert.equal(lost.status,503);
  assert.match(lost.error,/hub-branch-/);
  assert.equal(git('worktree','list','--porcelain').split('worktree ').length,3);
  response={ok:true};
  const from=startedAt=>launch({cwd:root,isolateWorktree:true,isolateFrom:{term:'1',startedAt}});
  assert.equal((await from(99)).status,409);
  const task=await from(101);
  assert.match(task.isolatedBranch||'',/^hub-branch-/);
  assert.equal(task.status,200,task.error);
  assert.equal(path.basename(task.cwd),'source');
  assert.match(git('-C',task.cwd,'branch','--show-current'),/^hub-branch-/);
  assert.equal(fs.readFileSync(path.join(task.cwd,'a.txt'),'utf8'),'base');
  assert.equal(fs.readFileSync(file,'utf8'),'draft');
  assert.equal(git('branch','--show-current'),head);
});
