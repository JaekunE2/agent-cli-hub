'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFile,execFileSync}=require('node:child_process');
const {promisify}=require('node:util');

test('simultaneous saves in different repositories retain both backup records',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'editor-roots-'));
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
  const roots=['one','two'].map(name=>{
    const cwd=path.join(dataDir,name);
    fs.mkdirSync(cwd);
    execFileSync('git',['init','-q'],{cwd,windowsHide:true});
    fs.writeFileSync(path.join(cwd,'test.txt'),name);
    return cwd;
  });

  // Release both Git commands together to expose a stale read of the shared JSON.
  const run=promisify(execFile),refs=Promise.withResolvers();
  let count=0;
  const delayed=async(cmd,args,opts)=>{
    const result=await run(cmd,args,opts);
    if (args[0]==='update-ref') {
      if (++count===2) refs.resolve();
      await refs.promise;
    }
    return result;
  };
  t.mock.method(require('node:util'),'promisify',fn=>fn===execFile?delayed:promisify(fn));
  const {createGitCheckpoints}=require('../git-checkpoints');
  const store=createGitCheckpoints({dataDir});
  const release=setTimeout(()=>refs.resolve(),12000);
  const tasks=roots.map(cwd=>store.createCheckpoint(cwd,{source:'backup'}));
  const saved=await Promise.allSettled(tasks);
  clearTimeout(release);
  for (const r of saved) if (r.status==='rejected')throw r.reason;
  assert.equal(count,2);
  const reopened=createGitCheckpoints({dataDir});
  for (const [i,cwd] of roots.entries()){
    const {checkpoints}=await reopened.listCheckpoints(cwd);
    assert.deepEqual(checkpoints.map(c=>c.id),[saved[i].value.checkpoint.id]);
    assert.equal(execFileSync('git',['diff','--cached','--name-only'],{cwd,windowsHide:true,encoding:'utf8'}),'');
  }
  const history=path.join(dataDir,'git-checkpoints.json');
  fs.writeFileSync(history,'{"repos":');
  await assert.rejects(store.createCheckpoint(roots[0]),{message:'체크포인트 목록을 읽지 못했습니다.'});
  assert.equal(fs.readFileSync(history,'utf8'),'{"repos":');
});
