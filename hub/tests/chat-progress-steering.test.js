'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createChatProgress}=require('../chat-progress');
const {progressTranscript}=require('../chat-progress-transcript');

function setup(t){
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-steer-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const term={id:'1',startedAt:1,meta:{sessionId:'a'}};
  const hub={baseDir,terms:new Map([['1',term]]),agentOf:()=>'codex'};
  const p=createChatProgress(hub),key={termId:'1'};
  p.view(key,true);
  const doc={id:'a',agent:'codex',_codexTurn:'turn'};
  const stream=progressTranscript(doc,p.change);
  const send=()=>{
    const req=p.prepare(term,'질문','codex');
    assert.equal(stream.user(req.text),'질문');
    return req.id;
  };
  const view=()=>p.view(key);
  hub.index={get:()=>doc};
  return {stream,send,view,term,p,doc};
}
const signal=(id,n)=>'[[HUB_PROGRESS|'+id+'|'+n+'|검사]]';
test('같은 Codex 실행에서 추가 질문 뒤 도착하는 이전 요청의 보고를 분리한다',t=>{
  const {stream:s,send,view}=setup(t);
  const a=send();
  s.assistant(signal(a,89));
  const b=send();
  s.assistant(signal(b,85));
  s.assistant(signal(b,100));
  assert.equal(view().recent[1].status,'running');
  assert.equal(s.assistant(signal(a,96)+'\n'+signal('f'.repeat(24),65)),'');
  const c=send();
  s.assistant(signal(c,45));
  s.assistant(signal(a,99));
  assert.equal(view().currentId,c);
  assert.deepEqual(view().recent.map(r=>r.percent),[45,85,99]);
  s.assistant(signal(a,100));
  s.finish('done',true);
  assert.deepEqual(view().recent.map(r=>r.status),['unverified','done','done']);
  assert.deepEqual(view().recent[2].history.map(h=>h.percent),[89,96,99,100]);
});
test('같은 실행의 실제 중단은 모두 중단으로 남고 새 요청에 섞이지 않는다',t=>{
  const {stream:s,send,view}=setup(t);
  const a=send();
  s.assistant(signal(a,60));
  const b=send();
  s.assistant(signal(b,100));
  s.finish('stopped');
  send();
  s.assistant(signal(a,81));
  assert.deepEqual(view().recent.map(r=>[r.status,r.percent]),[['running',null],['stopped',null],['stopped',60]]);
});
test('터미널에서 중단을 확인하면 아직 열린 동일 실행 요청들을 함께 닫는다',t=>{
  const {stream,send,view,p,term}=setup(t);
  stream.assistant(signal(send(),60));
  stream.assistant(signal(send(),100));
  p.observe(term,{sessionId:'a',status:'idle',turnStoppedAt:Date.now()});
  assert.deepEqual(view().recent.map(r=>r.status),['stopped','stopped']);
});
