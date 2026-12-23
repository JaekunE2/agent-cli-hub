'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {progressWindow,progressEtaText}=runInNewContext(
  readFileSync(require.resolve('../public/chat-progress-view.js'),'utf8')+
  '\n({progressWindow,progressEtaText})',{window:{},document:{documentElement:{lang:'ko'}}});
const start=+new Date(2026,11,23,15,0);
const row={agent:'codex',channel:'terminal',startedAt:start};
const past=(minutes,extra={})=>({...row,status:'done',startedAt:start-minutes*60000,endedAt:start,...extra});
const forecast=(history,recent=[])=>progressWindow({...row,history:history.map(
  ([seconds,percent])=>({at:start+seconds*1000,percent}))},'running',recent);

test('initial range uses only completed matching requests and resists outliers',()=>{
  const recent=[past(2),past(20),past(4),past(50,{agent:'agy'}),past(60,{channel:'chat'}),
    past(60,{previousAttempts:[{}]}),past(60,{status:'failed'})];
  const initial=forecast([],recent);
  assert.equal(initial.source,'history');
  assert.equal(progressEtaText(initial,start),'예상 완료 15:02~15:06');
  const held=forecast([[10,20],[20,40]],recent);
  assert.equal(held.finish,initial.finish);
  assert.equal(progressEtaText(held,start+150000),'시각 재산정 중');
  for(const state of ['approval','waiting','reconnecting','done','failed','stopped'])
    assert.equal(progressWindow(row,state,recent),undefined);
  assert.equal(progressWindow({...row,confirming:true},'running',recent),undefined);
});

test('without history use the first timed report and discard invalid or stale pace',()=>{
  assert.equal(forecast([]),undefined);
  assert.equal(forecast([[0,10]]),undefined);
  const first=forecast([[10,10]]);
  assert.equal(first.source,'pace');
  assert.equal(progressEtaText(first,start+10000),'예상 완료 15:00~15:03');
  assert.equal(progressEtaText(first,start+70000),'예상 완료 15:03까지');
  for(const next of [[15,5],[20,null],[200,40],[30,100]])
    assert.equal(forecast([[10,10],next]),undefined);
  assert.equal(forecast([[10,10],[15,5],[45,15]]).source,'pace');
});
