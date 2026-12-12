'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { newRequest, report, transition, unresolved } = require('../chat-progress-state');

test('수치는 보고에서만 갱신하며, 재산정과 중복을 구분한다', () => {
  const r = newRequest('codex','terminal');
  transition(r,'running');
  assert.equal(r.percent,null);
  assert.ok(report(r,75,'통합 시험'));
  assert.ok(!report(r,75,'통합 시험'));
  for(const p of [-1,101,55.5,'1',NaN,undefined]) assert.equal(report(r,p,'무시'),false);
  report(r,45,'범위 변경');
  assert.equal(r.percent,45);
  for(const s of ['approval','running','waiting','reconnecting','running']) {
    transition(r,s);
    assert.equal(r.percent,45);
  }
  report(r,null,'시간 추정 불가');
  assert.equal(r.percent,null);
  assert.equal(r.history.length,3);
});
test('100%는 최종 응답, 정상 종료와 검증까지 보류하고 실패·중단·질문을 먼저 반영한다', () => {
  for (const [status, info, expected] of [
    ['done',{final:true},'done'], ['done',{},'unverified'], ['done',{wait:'waiting'},'waiting'],
    ['failed',{},'failed'], ['done',{final:true,unresolved:true},'unverified'], ['stopped',{},'stopped']
  ]) {
    const r = newRequest('codex','terminal');
    report(r,65,'검토');
    report(r,100,'완료');
    assert.equal(r.history.length,1);
    assert.equal(r.percent,65);
    transition(r,status,info);
    assert.equal(r.status,expected);
    assert.equal(r.percent,expected==='done'?100:65);
    if (expected!=='waiting') assert.equal(report(r,1,'늦은 보고'),false);
  }
  assert.ok(!unresolved([{command:'test',failed:true},{command:'test',failed:false}]));
  assert.ok(unresolved([{name:'write',outcome:'failed'},{name:'read',outcome:'done'}]));
});
test('모델이 보고하지 않으면 완료 수치를 만들지 않는다', () => {
  const r = newRequest('agy','structured');
  transition(r,'done',{final:true});
  assert.equal(r.status,'no-report');
  assert.equal(r.percent,null);
});
test('최종 확인도 이력 상한에 포함한다',()=>{
  const r=newRequest('agy','terminal');
  for(let n=0;n<102;n++)report(r,Math.min(n,99),'단계 '+n);
  report(r,100,'검증 완료');
  transition(r,'done',{final:true});
  assert.equal(r.history.length,100);
  assert.equal(r.history.at(-1).percent,100);
  assert.equal(r.history[0].message,'단계 3');
});
