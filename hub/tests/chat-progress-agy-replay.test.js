'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { appendProgress } = require('../chat-progress-prompt');
const { progressTranscript } = require('../chat-progress-transcript');
const terminal = require('../chat-progress-terminal');

function replay() {
  const doc = {agent:'agy',id:'session'}, term = {id:'7',exited:null};
  const row = (digit,startedAt)=>({agent:'agy',channel:'terminal',requestId:digit.repeat(24),
    startedAt,history:[],percent:null,status:'running'});
  const current = row('a',8000);
  const old = {...row('b',1000),status:'unverified',endedAt:8001};
  const book = {termId:term.id,recent:[current,old]};
  const store = {memory:new Map([[doc.id,book]]),get:()=>book,save(){}};
  const p = terminal({index:{get:()=>doc}},store);
  const s = progressTranscript(doc,p.change);
  const send = r=>s.user(appendProgress('요청',r.requestId,'tag'));
  const reply = (r,at=6000)=>s.agy({status:'DONE',created_at:new Date(at).toISOString()},
    '[[HUB_PROGRESS|'+r.requestId+'|100|검증]]\n답변');
  const observe = status=>p.observe(term,{sessionId:doc.id,status,lastOutputAt:10000});
  return {current,old,send,reply,observe};
}

test('AGY · 다음 요청에 닫힌 이력은 같은 요청의 최종 근거로 한 번만 복원한다',()=>{
  const {old,send,reply}=replay();
  for(let i=0;i<2;i++){
    send(old);
    reply(old);
  }
  assert.equal(old.status,'done');
  assert.equal(old.endedAt,6000);
  assert.deepEqual(old.history.map(r=>r.percent),[100]);
  for (const patch of [{reason:'checks'},{status:'stopped'},{endedAt:7000},{startedAt:7500}]) {
    const r=replay();
    Object.assign(r.old,patch);
    r.send(r.old);
    r.reply(r.old);
    assert.equal(r.old.percent,null);
  }
});

test('AGY · 잘못된 ID는 수치 없이 실제 답변과 유휴 상태 확인 후 종료한다',()=>{
  const {old,current,send,reply,observe}=replay();
  send(current);
  observe('idle');
  assert.equal(current.status,'running');
  reply(old,10000);
  observe('busy');
  assert.equal(current.status,'running');
  observe('idle');
  assert.equal(current.status,'no-report');
  assert.equal(current.percent,null);
  assert.equal(old.percent,null);
});
