'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');

exports.before=async({git,host,file,old})=>{
  git('config','core.autocrlf','false');
  const state='config.json';
  git('add','--force',state);
  const apply=()=>host.api('system/update/apply',{method:'POST',body:JSON.stringify({stash:true,tag:'v9.2.0'})});
  a.equal((await apply()).status,409,'do not stash settings');
  a.equal(git('rev-parse','HEAD'),old);
  a.ok(fs.existsSync(file(state)));
  git('restore','--staged',state);
  fs.writeFileSync(file('draft.txt'),'stage');
  git('add','draft.txt');
  fs.writeFileSync(file('draft.txt'),'work');
};

exports.replay=async({git,file,state,read,checkpoint,old,next,reopen})=>{
  const save=plan=>fs.writeFileSync(state,JSON.stringify({...checkpoint,pendingUpdate:plan}));
  const plan=checkpoint.pendingUpdate;
  a.ok(plan.fastForward&&plan.beforeTree);
  const missing={...plan,stashMarker:'hub-update-missing'};
  fs.writeFileSync(file('another.txt'),'unrelated');
  git('stash','push','-u','-m','another task');
  const theirs=git('rev-parse','refs/stash');
  const host=await reopen(()=>save(missing));
  const undo=async()=> (await host.api('system/update/rollback',{method:'POST'})).status;
  a.equal((await (await host.api('system/update')).json()).recoveryRequired,true);
  a.equal(await undo(),409,'missing stash');
  a.equal(git('rev-parse','HEAD'),next);
  a.ok(read().pendingUpdate);
  save(plan);
  a.equal(await undo(),200);
  a.equal(git('rev-parse','refs/stash'),theirs);
  a.equal(git('show',':draft.txt'),'stage');
  a.equal(fs.readFileSync(file('draft.txt'),'utf8'),'work');
  a.ok(!fs.existsSync(file('another.txt')));
  save(plan);
  a.equal(await undo(),200,'already restored');
  save(missing);
  fs.writeFileSync(file('draft.txt'),'edit');
  a.equal(await undo(),409,'unrelated edit after interruption');
  a.equal(fs.readFileSync(file('draft.txt'),'utf8'),'edit');
  fs.writeFileSync(file('draft.txt'),'work');
  a.equal(await undo(),200,'stop before stash');
  a.equal(git('rev-parse','HEAD'),old);
  console.log('PASS protected settings, late stash, missing stash, index, draft, interrupted before/after stash');
};
