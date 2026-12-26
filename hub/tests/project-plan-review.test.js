'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function setup(t) {
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'plan-review-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const db=require('../projects')(path.join(cwd,'projects.json'));
  const p=db.save({name:'p',cwd,goal:'a',agent:'codex',tasks:[],termIds:[],planFirst:true});
  const runs=[];
  const leader=require('../project-leader')(db,async()=>({
    intent:'run',reply:'ok',tasks:['x','y'].map((id,i)=>({id,title:id,detail:'task',checks:['one'],after:i?['x']:[],stage:'planned',termId:''}))
  }),async id=>runs.push(id));
  const call=(decision,body={})=>leader('POST',{id:'b'.repeat(32),projectId:p.id,prompt:'Fix',decision,...body});
  const get=since=>leader('GET',{projectId:p.id,since});
  return {db,p,call,get,runs};
}
test('edited scope stays fixed, outdated approvals fail, duplicate clicks dispatch once',async t=>{
  const {db,call,get,runs}=setup(t);
  await call();
  const first=await get();
  assert.equal((await get(first.turnsRevision)).unchanged,true);
  const edit={id:'x',title:'Revised',detail:'test',checks:['ok'],after:['y'],agent:'agy',stage:'done'};
  const next=await call('edit',{edit});
  assert.equal(next.turn.planRevision,1);
  assert.equal((await get(first.turnsRevision)).turns[0].details[0],'test');
  for(const decision of ['edit','approve','discard'])assert.equal((await call(decision,{edit})).status,409);
  assert.equal(runs.length,0);
  const approve=()=>call('approve',{planRevision:1});
  await Promise.all([approve(),approve()]);
  assert.equal((await call('discard',{planRevision:1})).status,409);
  assert.equal(runs.length,1);
  const [x,y]=db.list()[0].tasks;
  assert.notEqual(x.agent,'agy');
  assert.equal(x.stage,'planned');
  assert.deepEqual(x.after,[]);
  assert.deepEqual(y.after,['x']);
});
test('unrelated refresh keeps a plan, goal change explains the conflict, cancelled cannot run',async t=>{
  const {db,p,get,call,runs}=setup(t);
  await call();
  const live=db.save({...p,termIds:['8']});
  assert.equal((await get()).turns[0].stale,false);
  db.save({...live,goal:'changed'});
  assert.deepEqual((await get()).turns[0].changes,['목표·설정']);
  await call('discard');
  assert.equal((await call('approve')).status,409);
  assert.equal(runs.length,0);
});
