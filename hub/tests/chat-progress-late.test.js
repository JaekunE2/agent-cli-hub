'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createChatProgress}=require('../chat-progress');

function setup(t){
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'late-smart-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const term={id:'1',meta:{sessionId:'a'}};
  const p=createChatProgress({baseDir,terms:new Map([['1',term]]),agentOf:()=>'codex'});
  const ref={termId:'1'};
  p.view(ref,true);
  const send=source=>p.prepare(term,'질문','codex',{source});
  const report=(job,at=Date.now())=>p.change('a',job.id,'report',{percent:50,message:'진행',at});
  return {p,term,send,report,view:()=>p.view(ref)};
}
for(const early of [true,false])test('건너뛴 대기 요청과 늦은 수신 확인 순서 '+early,t=>{
  const {term,p,send,report,view}=setup(t);
  const first=send('direct');
  first.state('failed');
  const next=send('queued');
  next.state('failed');
  if(early)report(first);
  term.meta.queuedChatReceipt={state:'skipped',id:'queued'};
  p.skipped(term,'queued');
  if(!early)report(first);
  assert.equal(view().currentId,first.id);
  assert.equal(view().recent[1].percent,50);
  assert.equal(view().recent[1].endedAt,undefined);
  assert.equal(view().recent[0].status,'failed');
  first.state('failed',{deliveryFailed:true});
  assert.equal(view().recent[1].status,'running');
});
test('오래된 신호, CLI 실패 및 다른 활성 요청 보호',t=>{
  const {p,send,report,view}=setup(t);
  const first=send('a');
  first.state('failed');
  report(first,1);
  assert.equal(view().recent[0].status,'failed');
  const second=send('b');
  report(first);
  assert.equal(view().currentId,second.id);
  p.change('a',second.id,'failed');
  report(second);
  assert.equal(view().recent[0].status,'failed');
});
test('전송 실패 후 새 보고가 확인된 작업만 표시하고 재시도와 실패 기록을 유지한다',t=>{
  let now=100000;
  t.mock.method(Date,'now',()=>now);
  const {p,send,report,view}=setup(t);
  const active=send('active');
  report(active);
  now+=2000;
  const later=send('later');
  later.state('failed',{deliveryFailed:true});
  assert.equal(view().currentId,later.id);
  now+=1000;
  p.change('a',active.id,'report',{percent:72,message:'확인 중',at:now});
  assert.equal(view().currentId,active.id);
  assert.equal(view().recent[0].reason,'delivery');
  assert.equal(view().recent[0].requestId,later.id);
  report(later);
  assert.equal(view().currentId,later.id);
  assert.equal(view().recent[0].status,'running');
  p.change('a',later.id,'failed');
  now+=1000;
  p.change('a',active.id,'report',{percent:81,message:'검증',at:now});
  assert.equal(view().currentId,later.id);
});
