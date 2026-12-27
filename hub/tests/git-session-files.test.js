'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {execFileSync}=require('node:child_process');
const {target}=require('../git-target');

test('session edit candidates, manual selection, Korean files and hidden staged changes',async t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hub-edit-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const a=path.join(cwd,'a'), b=path.join(cwd,'b');
  const git=(dir,...args)=>execFileSync('git',args,{cwd:dir,windowsHide:true});
  for(const dir of [a,b]){
    fs.mkdirSync(dir);
    git(dir,'init','-q');
  }
  const file=path.join(a,'검토 파일.js');
  fs.writeFileSync(file,'test');
  const doc={msgs:[{workResult:{files:[{path:file}]}},{}]};
  const term={id:'1',cwd,exited:null,startedAt:42};
  const hub={terms:new Map([['1',term]]),termSessionId:()=>'sid',index:{get:()=>doc}};
  const store=require('../git-checkpoints').createGitCheckpoints({dataDir:cwd});
  const key={term:'1',startedAt:42};
  const read=()=>target(hub,store,key,false);
  const info=await read();
  assert.equal(info.suggested,fs.realpathSync.native(a));
  assert.deepEqual(info.repos[0].files,['검토 파일.js']);
  assert.equal(term.gitTarget,undefined);
  doc._work={files:[{path:path.join(b,'other.txt')}]};
  assert.equal((await read()).suggested,undefined);
  assert.equal((await read()).repos.length,2);
  await target(hub,store,{...key,cwd:b,revision:0},true);
  doc._work=null;
  assert.equal((await read()).cwd,fs.realpathSync.native(b));
  assert.equal((await read()).suggested,undefined);
  assert.equal(term.cwd,cwd);
  fs.writeFileSync(path.join(a,'outside'),'outside');
  git(a,'add','-A');
  const r=await require('../git-inspector').inspectGit(a,{changesOnly:true});
  assert.ok(r.staged.some(f=>f.path==='검토 파일.js'));
  await assert.rejects(store.commitChanges(a,'blocked',{expectedStaged:['검토 파일.js']}),/스테이지 목록/);
});
