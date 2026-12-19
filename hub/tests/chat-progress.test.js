'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createChatProgress } = require('../chat-progress');

function setup(t) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(),'hub-progress-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const term = {id:'1',startedAt:100,meta:{}};
  const hub = { baseDir, index:{get:sid=>['a','b','project'].includes(sid) && {}}, agentOf:()=> 'codex',
    projects:{sessionOwners:()=>new Map([['project',{}]])}, terms:new Map([['1',term]]) };
  return {hub,term,progress:createChatProgress(hub)};
}
test('기본 OFF, 동시 요청 분리, OFF 후에도 기존 신호를 제거, 재접속 복원',t=>{
  const {hub,progress:p} = setup(t), a = {sessionId:'a'}, b = {sessionId:'b'};
  const run = { ...a,agent:'local',channel:'structured' };
  assert.equal(p.start(run),undefined);
  assert.equal(p.view(a).enabled,false);
  assert.equal(p.view(a,true).enabled,true);
  assert.equal(p.view(b).enabled,false);
  assert.equal(p.view({sessionId:'project'},true).available,false);
  assert.equal(p.view({sessionId:'../other'},true).available,false);
  const one = p.start(run), two = p.start({...run,channel:'direct'});
  one.report(75,'정리');
  two.report(35,'별도 요청');
  one.state('done',{final:true});
  assert.deepEqual(p.view(a).recent.map(r=>r.percent),[35,75]);
  assert.equal(p.view(a,false).recent.length,0);
  assert.equal(p.start(run),undefined);
  assert.equal(two.clean(`[[HUB_PROGRESS|${two.id}|45|계속]]`),'');
  two.state('failed');
  const restored = createChatProgress(hub);
  assert.equal(restored.view(a).enabled,false);
  assert.equal(restored.view(a,true).recent[0].percent,45);
  assert.equal(restored.start(run).id===one.id,false);
  assert.equal(restored.view(a).recent[0].percent,null);
});
test('터미널에 뒤늦게 세션 번호가 생겨도 연결되고 다른 세션에서 변경 못 한다',t=>{
  const {term,progress:p} = setup(t), a={sessionId:'a'};
  const q = {termId:'1',startedAt:100};
  p.view(q,true);
  const job=p.prepare(term,'hello','codex');
  term.meta.sessionId='a';
  p.observe(term,{sessionId:'a',status:'busy'});
  p.change('b',job.id,'report',{percent:90,message:'오류'});
  p.change('a',job.id,'report',{percent:55,message:'정상'});
  p.observe(term,{sessionId:'a',status:'idle'});
  assert.equal(p.view(a).recent[0].status,'running');
  assert.equal(p.view(a).recent[0].percent,55);
  assert.equal(p.view({...q,startedAt:200}).available,false);
  assert.equal(p.view({...q,sessionId:'b'}).available,false);
});
test('OFF일 때 시작한 질문은 중간에 켜도 다음 신규 요청까지 지침을 추가하지 않는다',t=>{
  const {progress:p}=setup(t);
  const key={sessionId:'a'}, run={...key,agent:'codex',channel:'structured'};
  assert.equal(p.start(run),undefined);
  p.view(key,true);
  assert.equal(p.start({...run,continuation:true}),undefined);
  assert.equal(p.view(key).recent.length,0);
  const first=p.start(run);
  first.report(45,'승인 전 검토');
  first.state('waiting');
  const next=p.start({...run,continuation:true});
  assert.equal(next.id,first.id);
  assert.equal(p.view(key).recent[0].percent,45);
  next.state('done',{final:true});
  assert.equal(p.start({...run,continuation:true}),undefined);
});
