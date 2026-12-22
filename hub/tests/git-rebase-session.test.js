'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {execFileSync,execFile}=require('node:child_process');
const exec=require('node:util').promisify(execFile);
const run=(cmd,args,opts)=>exec(cmd,args,{...opts,env:{...process.env,...opts.env}});
const operate=require('../git-session');

test('rebase conflict is session scoped and only resolves the reviewed version', async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hub-git-ui-'));
  t.after(()=>{if(path.dirname(tmp)===path.resolve(os.tmpdir()) && path.basename(tmp).startsWith('hub-git-ui-')) fs.rmSync(tmp,{recursive:true,force:true});});
  const cwd=path.join(tmp,'repo');
  fs.mkdirSync(cwd);
  const git=(...args)=>execFileSync('git',args,{cwd,windowsHide:true});
  git('init','-q','-b','main');
  git('config','user.name','Test');
  git('config','user.email','test@example.invalid');
  git('commit','--allow-empty','-qm','init');
  const store=require('../git-checkpoints').createGitCheckpoints({dataDir:tmp});
  const term={id:'1',startedAt:12,exited:null,cwd},hub={terms:new Map([['1',term]])};
  const call=(action,value,extra)=>operate(hub,{term:'1',startedAt:12,root:cwd,action,value,...snap,...extra},store,run);
  let snap={};
  async function read(){
    const list=await call('list');
    snap={head:list.head,branch:list.branch};
    return list;
  }
  function commit(text) {
    fs.writeFileSync(path.join(cwd,'shared.txt'),text+'\n');
    git('add','shared.txt');
    git('commit','-qm',text);
  }
  commit('base');
  git('switch','-q','-c','topic');
  commit('topic');
  git('switch','-q','main');
  commit('main');
  git('switch','-q','topic');
  await read();
  for (const abort of [true,false]) {
    assert.equal((await call('rebase','main')).paused,true);
    const {conflicts,rebase}=await read();
    assert(rebase);
    assert.equal(conflicts[0].name,'shared.txt');
    if (abort) {
      await call('abort');
      assert.equal((await read()).branch,'topic');
      continue;
    }
    const {name,version}=conflicts[0];
    await assert.rejects(call('resolved',name,{version}),/표시/);
    await assert.rejects(call('ours',name,{version:'stale'}),/다시 확인/);
    await call('theirs',name,{version});
    assert.equal((await read()).conflicts.length,0);
    await call('continue');
    assert.equal((await read()).branch,'topic');
    assert.equal(fs.readFileSync(path.join(cwd,name),'utf8').trim(),'topic');
  }
});
