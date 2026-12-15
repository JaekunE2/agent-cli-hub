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

test('네 번째 활성화는 진행 중인 작업을 보호하고 재시작 후에도 세 곳만 유지',t=>{
  const hub=setup(t),p=createChatProgress(hub);
  p.view(key('a'),true);
  const job=run(p,'a');
  for(const id of ['b','c'])p.view(key(id),true);
  assert.equal(p.view(key('d'),true).replaced,true);
  assert.equal(p.view(key('b')).enabled,false);
  job.report(40,'진행');job.state('failed');
  const again=createChatProgress(hub);
  assert.equal(again.view(key('a')).recent[0].percent,40);
  assert.deepEqual(['a','b','c','d'].map(id=>again.view(key(id)).enabled),[true,false,true,true]);
});
test('진행 중인 세 곳을 자동으로 끄지 않는다',t=>{
  const p=createChatProgress(setup(t));
  const jobs=['a','b','c'].map(id=>{p.view(key(id),true);return run(p,id)});
  assert.throws(()=>p.view(key('d'),true),{code:'SMART_LIMIT'});
  jobs[1].state('done',{final:true});
  assert.equal(p.view(key('d'),true).replaced,true);
  assert.equal(p.view(key('b')).enabled,false);
});
test('예전 설정의 비활성 기록을 다시 읽어도 메모리가 늘지 않는다',t=>{
  const hub=setup(t),dir=path.join(hub.baseDir,'data','chat-progress');
  fs.mkdirSync(dir,{recursive:true});
  for(let i=0;i<10;i++){
    const key=String(i),file=createHash('sha256').update(key).digest('hex');
    fs.writeFileSync(path.join(dir,file+'.json'),JSON.stringify({key,enabled:true,updatedAt:i,
      recent:[{requestId:'r'+key,channel:'terminal',status:'running',history:[]}]}));
  }
  const s=progressStore(hub);
  for(let i=0;i<10;i++)assert.equal(s.get(String(i)).enabled,i>=7);
  assert.equal(s.memory.size,3);
  assert.equal(fs.readdirSync(dir).length,10);
});
