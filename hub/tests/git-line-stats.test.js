'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');

test('Git review counts index, worktree, untracked text and commit separately',async t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hub-lines-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd,windowsHide:true,encoding:'utf8'}).trim();
  const write=(name,value)=>fs.writeFileSync(path.join(cwd,name),value);
  git('init','-q');
  git('config','core.autocrlf','false');
  write('예시.txt','one\ntwo\n');
  write('old','same');
  git('add','-A');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','first');
  git('mv','old','renamed');
  write('예시.txt','one\nnew\nextra\n');
  git('add','-A');
  write('예시.txt','one\nnew\n');
  write('empty','');
  write('fresh','a\nb');
  write('binary',Buffer.from([0,1,2]));
  const route=require('../routes-git-review').createGitReviewRoutes({
    hub:{},projects:{list:()=>[]},inspectGit:require('../git-inspector').inspectGit,
    local:()=>true,authed:()=>true,send:(r,status,data)=>Object.assign(r,data)
  });
  async function read(p,q){
    const url=new URL('http://localhost/api/git/'+p);
    url.search=new URLSearchParams({cwd,...q});
    const res={};
    await route.handle(url.pathname,url,{method:'GET'},res);
    assert.ok(res.ok,res.error);
    return res;
  }
  const r=await read('review',{view:'changes'});
  const counts=(a,name)=>{const f=a.find(x=>x.path===name);return [f.added,f.removed]};
  assert.deepEqual(counts(r.staged,'예시.txt'),[2,1]);
  assert.deepEqual(counts(r.staged,'renamed'),[0,0]);
  assert.deepEqual(counts(r.unstaged,'예시.txt'),[0,1]);
  assert.deepEqual(counts(r.untracked,'fresh'),[2,0]);
  assert.deepEqual(counts(r.untracked,'empty'),[0,0]);
  assert.equal(r.untracked.find(f=>f.path==='binary').binary,true);
  const c=await read('commit-files',{hash:git('rev-parse','HEAD')});
  assert.deepEqual(counts(c.files,'예시.txt'),[2,0]);
  const quick=await read('review',{view:'changes',summary:1});
  assert.equal(quick.staged[0].added,undefined);
});
