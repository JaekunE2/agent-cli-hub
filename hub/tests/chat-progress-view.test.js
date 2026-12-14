'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {runInNewContext} = require('node:vm');
const {newRequest, report, transition} = require('../chat-progress-state');
const summary = runInNewContext(readFileSync(require.resolve('../public/chat-progress-view.js'),'utf8')
  + '\nprogressSummary', {window:{}});

test('정상 최종 답변은 100% 보고가 없어도 응답 완료로 표시하고 원본 이력은 유지한다',()=>{
  const row=newRequest('codex','terminal');
  report(row,80,'확인 중');
  transition(row,'done',{final:true});
  const view=summary({currentId:row.requestId,recent:[row]},true);
  assert.equal(view.status,'answered');
  assert.equal(view.label,'응답 완료');
  assert.equal(view.row.message,'');
  assert.equal(view.row.percent,null);
  assert.equal(view.row.history[0].percent,80);
  assert.equal(row.percent,80);
  assert.equal(row.status,'unverified');
});

test('검증 누락, 최종 답변 누락, 실패, 중단과 명시적 완료를 구분한다',()=>{
  for(const [status,info,expected] of [
    ['done',{final:true,unresolved:true},'unverified'], ['done',{},'unverified'],
    ['failed',{},'failed'], ['stopped',{},'stopped'], ['done',{final:true},'done']
  ]){
    const row=newRequest('agy','structured');
    report(row,80,'확인 중');
    if(expected==='done')report(row,100,'완료');
    transition(row,status,info);
    const view=summary({currentId:row.requestId,recent:[row]});
    assert.equal(view.status,expected);
    assert.equal(view.row.percent,expected==='done'?100:80);
  }
});
