'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createWorkspacePrefs}=require('../routes-workspace-prefs');
function fixture(baseDir){
  const events=[];
  const active=id=>({id,sessionId:'session-'+id,agent:'codex',exited:null,status:'idle',
    startedAt:10,lastInputAt:20,turnEndedAt:30});
  const hub={terms:new Map(['1','2'].map(id=>[id,active(id)])),termInfo:t=>t,
    publishEvent:(_,data)=>events.push(data)};
  const prefs=createWorkspacePrefs({hub,baseDir,overviewStale(){},validSessionId:()=>true,parentSession:(_,t)=>t.sessionId});
  const post=async(body,action='seen')=>{
    let status;
    await prefs.handle('/api/term/'+action,null,{method:'POST'},null,async()=>body,(_,code)=>{status=code});
    return status;
  };
  return {events,post,read:prefs.loadTermSeen};
}
const item=id=>({id,sessionId:'session-'+id,startedAt:10,doneAt:30});
test('batch keeps other unread flags',async()=>{
  const {events,post,read}=fixture();
  assert.equal(await post(item('2'),'unread'),200);
  assert.equal(await post({items:[item('1')]}),200);
  assert.equal(read().get('term:1'),30);
  assert.equal(read().get('sid:session-1'),30);
  assert.equal(read().has('term:2'),false);
  assert.equal(read().get('unread:sid:session-2'),30);
  assert.deepEqual(events.at(-1).items,[{...item('1'),at:30}]);
});
test('stale batch is atomic',async()=>{
  const {events,post,read}=fixture();
  for(const change of [{startedAt:7},{sessionId:'different'},{doneAt:29}]){
    const old={...item('2'),...change};
    assert.equal(await post(old),409);
    assert.equal(await post({all:true,items:[item('1'),old]}),409);
  }
  assert.equal(await post({all:true,items:[]}),400);
  assert.equal(read().size,0);
  assert.equal(events.length,0);
});
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-read-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('failed write keeps cache and events unchanged',async t=>{
  const dir=temp(t);
  fs.writeFileSync(path.join(dir,'data'),'blocked');
  const {events,post,read}=fixture(dir);
  for(const action of ['seen','unread'])assert.equal(await post(item('1'),action),500);
  assert.equal(read().size,0);
  assert.equal(events.length,0);
});
test('legacy reads respect cutoffs',async()=>{
  const {post,read}=fixture();
  assert.equal(await post(item('2'),'unread'),200);
  await post({all:true,at:29});
  assert.equal(read().get('unread:sid:session-2'),30);
  await post({id:'1',at:Date.now()+60000});
  assert.ok(read().get('term:1')<=Date.now());
});
test('old task read survives a full cache and reload',async t=>{
  const dir=temp(t),{post,read}=fixture(dir);
  for(let i=0;i<400;i++)read().set('term:'+(i+100),40+i);
  assert.equal(await post(item('1')),200);
  const saved=fixture(dir).read();
  assert.equal(saved.get('sid:session-1'),30);
  assert.equal(saved.size,400);
});
