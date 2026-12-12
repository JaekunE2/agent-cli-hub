'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const { createChatProgress } = require('../chat-progress');

function setup(t) {
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-smart-term-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const term={id:'1',startedAt:97,meta:{}};
  const hub={baseDir, terms:new Map([['1',term]]),index:{get:()=>({})},agentOf:()=>'codex'};
  const p=createChatProgress(hub), a={sessionId:'a'}, ref={termId:'1'};
  return {p,term,a,ref,hub};
}
test('미확정 입력만 같은 요청 ID로 재시도하며, 완료된 요청과 새 요청을 분리한다',t=>{
  const {p,term,a,ref}=setup(t);
  term.meta.sessionId='a';
  p.view(ref,true);
  const one=p.prepare(term,'요약','codex');
  term._pendingPromptDraft={text:one.text};
  one.state('reconnecting');
  const next=p.prepare(term,'요약','codex');
  assert.equal(next.text,one.text);
  next.state('running');
  next.state('done',{final:true});
  const two=p.prepare(term,'요약','codex');
  assert.notEqual(two.text,one.text);
  term._lastSubmittedPrompt=two.text;
  assert.equal(p.prepare(term,'요약','codex',{resend:true}).text,two.text);
  assert.equal(p.view(a).recent.length,2);
  assert.equal(p.view(a).recent[1].status,'no-report');
});
test('늦게 확인한 세션에 기존 진행 기록이 있을 때 첫 보고와 과거 기록을 모두 복원한다',t=>{
  const {p,term,a,ref,hub}=setup(t);
  p.view(a,true);
  p.start({...a,channel:'terminal',agent:'codex'}).state('stopped');
  p.view(a,false);
  p.view(ref,true);
  const job=p.prepare(term,'조사','codex');
  term.meta.sessionId='a';
  p.change('a',job.id,'report',{percent:41,message:'진행 중'});
  job.state('reconnecting');
  assert.equal(p.view(ref).currentId,job.id);
  const copy=createChatProgress(hub).view(a);
  assert.deepEqual(copy.recent.map(x=>x.status),['reconnecting','stopped']);
  assert.equal(copy.recent[0].percent,41);
});
test('동시 직접 호출은 종료 전까지 보존하고 모두 끝나면 최근 15개만 남긴다',t=>{
  const {p,a}=setup(t);
  p.view(a,true);
  const jobs=Array.from({length:20},()=>p.start({...a,channel:'direct',agent:'codex'}));
  assert.equal(p.view(a).recent.length,20);
  jobs.forEach(job=>job.state('failed'));
  assert.equal(p.view(a).recent.length,15);
});
test('중단 요청 뒤 늦은 최종 응답이 와도 이전 진척도로 돌아가고 새 요청은 보존한다', t=>{
  const {p,term,ref}=setup(t);
  term.meta.sessionId='a';
  p.view(ref,true);
  const run=p.prepare(term,'test','codex');
  run.state('running');
  const row=p.view(ref).recent[0];
  p.change('a',row.requestId,'report',{percent:55,message:'진행 중'});
  p.change('a',row.requestId,'report',{percent:100,message:'확인'});
  p.change('a',row.requestId,'done',{final:true});
  const before=p.view(ref).recent[0];
  assert.equal(before.percent,100);
  const event={sessionId:'a',turnStoppedAt:before.startedAt,status:'idle'};
  p.observe(term,event);
  const stopped=p.view(ref).recent[0];
  assert.equal(stopped.status,'stopped');
  assert.equal(stopped.percent,55);
  assert.deepEqual(stopped.history.map(r=>r.percent),[55]);
  p.prepare(term,'next','codex').state('running');
  p.observe(term,{...event,turnStoppedAt:before.startedAt-1});
  assert.equal(p.view(ref).recent[0].status,'running');
});
