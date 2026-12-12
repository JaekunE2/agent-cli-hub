'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {readTokens}=require('../codex-token-ledger');

test('quota lock retries transient Windows open failures without weakening exclusive creation',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'quota-test-'));
  t.after(()=>fs.rm(dir,{force:true,recursive:true,maxRetries:4}));
  const file=path.join(dir,'ledger.json');
  const lock=file+'.subscription.json.lock';
  const write=fs.writeFile;
  let code='EPERM', attempts=0;
  t.mock.method(fs,'writeFile',async(name,data,opts)=>{
    if(name===lock){
      assert.equal(opts.flag,'wx');
      attempts++;
      if(code)throw Object.assign(new Error('lock creation'),{syscall:'open',code});
    }
    return write(name,data,opts);
  });
  const load=()=>readTokens({week:true,now:1000},file);
  await assert.rejects(load,{code:'EPERM'});
  assert.equal(attempts,process.platform==='win32'?5:1);
  code='ENOSPC';
  attempts=0;
  await assert.rejects(load,{code:'ENOSPC'});
  assert.equal(attempts,1);
  const mock=fs.writeFile.mock;
  mock.restore();
  attempts=0;
  t.mock.method(fs,'writeFile',async(name,data,opts)=>{
    if(name===lock && ++attempts===1 && process.platform==='win32'){
      throw Object.assign(new Error('lock being removed'),{code:'EPERM',syscall:'open'});
    }
    return write(name,data,opts);
  });
  await load();
  assert.equal(attempts,process.platform==='win32'?2:1);
  await assert.rejects(fs.stat(lock),{code:'ENOENT'});
});

test('a temporarily busy ledger is atomically replaced without losing the old snapshot',async t=>{
  const {saveState}=require('../codex-token-storage');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ledger-busy-'));
  t.after(()=>fs.rm(dir,{force:true,recursive:true,maxRetries:4}));
  const file=path.join(dir,'ledger.json');
  await saveState(file,{n:1});
  const rename=fs.rename;
  let attempts=0;
  t.mock.method(fs,'rename',async (tmp,dest)=>{
    if(dest===file && ++attempts<=5){
      assert.equal(await fs.readFile(file,'utf8'),'{"n":1}');
      throw Object.assign(new Error('reader still open'),{syscall:'rename',code:'EPERM'});
    }
    return rename(tmp,dest);
  });
  if(process.platform==='win32'){
    await saveState(file,{n:2});
    assert.equal(attempts,6);
    assert.equal(await fs.readFile(file,'utf8'),'{"n":2}');
  }else{
    await assert.rejects(saveState(file,{n:2}),{code:'EPERM'});
    assert.equal(attempts,1);
    assert.equal(await fs.readFile(file,'utf8'),'{"n":1}');
  }
  assert.deepEqual(await fs.readdir(dir),['ledger.json']);
});
