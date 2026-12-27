'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {createChatProgress}=require('../chat-progress');
const {progressStore}=require('../chat-progress-store');

function setup(t){
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'smart-limit-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  return {baseDir,index:{get:()=>({})}};
}
const key=sessionId=>({sessionId});
const run=(p,id)=>p.start({sessionId:id,channel:'direct',agent:'codex'});

test('세션 수 제한 없이 여러 세션에서 SMART를 동시에 활성화하고 재시작 후에도 유지한다',t=>{
  const hub=setup(t),p=createChatProgress(hub);
  p.view(key('a'),true);
  const job=run(p,'a');
  for(const id of ['b','c','d'])p.view(key(id),true);
  assert.equal(p.view(key('d')).enabled,true);
  assert.equal(p.view(key('b')).enabled,true);
  job.report(40,'진행');job.state('failed');
  const again=createChatProgress(hub);
  assert.equal(again.view(key('a')).recent[0].percent,40);
  assert.deepEqual(['a','b','c','d'].map(id=>again.view(key(id)).enabled),[true,true,true,true]);
});
test('진행 중인 세션이 3개를 초과해도 네 번째 세션에서 SMART를 켤 수 있다',t=>{
  const p=createChatProgress(setup(t));
  ['a','b','c'].forEach(id=>{p.view(key(id),true);run(p,id);});
  const fourth=p.view(key('d'),true);
  assert.equal(fourth.enabled,true);
  assert.equal(Boolean(fourth.replaced),false);
  assert.deepEqual(['a','b','c','d'].map(id=>p.view(key(id)).enabled),[true,true,true,true]);
});
test('재시작 시 활성화된 모든 SMART 세션을 유지한다',t=>{
  const hub=setup(t),dir=path.join(hub.baseDir,'data','chat-progress');
  fs.mkdirSync(dir,{recursive:true});
  for(let i=0;i<10;i++){
    const key=String(i),file=createHash('sha256').update(key).digest('hex');
    fs.writeFileSync(path.join(dir,file+'.json'),JSON.stringify({key,enabled:true,updatedAt:i,
      recent:[{requestId:'r'+key,channel:'terminal',status:'running',history:[]}]}));
  }
  const s=progressStore(hub);
  for(let i=0;i<10;i++)assert.equal(s.get(String(i)).enabled,true);
  assert.equal(s.memory.size,10);
  assert.equal(fs.readdirSync(dir).length,10);
});

test('retain three SMART groups on disk including steering and clean old disabled sessions',t=>{
  const hub=setup(t),dir=path.join(hub.baseDir,'data','chat-progress');
  fs.mkdirSync(dir,{recursive:true});
  const file=id=>path.join(dir,createHash('sha256').update(id).digest('hex')+'.json');
  const rows=()=>[6,5,4,3,2,1].map(n=>({
    requestId:String(n),startedAt:n*10,endedAt:n===5?61:n*10+5,channel:'terminal',
    status:n===4?'unverified':'done',reason:'report',percent:n===4?80:100,history:[{percent:10},{percent:80}]
  }));
  for(const id of ['active','disabled']){
    fs.writeFileSync(file(id),JSON.stringify({key:id,enabled:id==='active',recent:rows(),currentId:'6'}));
  }
  const store=progressStore(hub),book=store.get('active');
  for(const id of ['active','disabled']){
    const saved=JSON.parse(fs.readFileSync(file(id),'utf8'));
    assert.deepEqual(saved.recent.map(r=>r.requestId),['6','5','4','3']);
    assert.equal(saved.recent[1].history.length,2);
  }
  book.recent.unshift({requestId:'7',startedAt:70,status:'running',channel:'terminal'});
  book.currentId='7';
  store.save(book,true);
  const again=progressStore(hub).get('active');
  assert.deepEqual(again.recent.map(r=>r.requestId),['7','6','5','4']);
});
