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

test('approval and response waits do not inflate either historical or live estimates',()=>{
  const waits=[{start:start-3600000,end:start},{start:start-1800000,end:start}];
  const estimate=forecast([],[past(62,{waits}),past(150,{partialWaits:true}),past(80)]);
  assert.equal(estimate.sampleCount,1);
  assert.equal(estimate.lowConfidence,true);
  assert.equal(estimate.finish,forecast([],[past(2)]).finish);
  const then=start-3720000;
  const live=progressWindow({...row,startedAt:then,waits,endedAt:null,
    history:[{at:start,percent:50}]},'running');
  assert.equal(live.finish,start+180000);
});
test('short visible history still has private, bounded timing samples after trimming',()=>{
  const {trimHistory}=require('../chat-progress-limit');
  const book={recent:[{...row,status:'running'},...Array.from({length:30},(_,i)=>past(2,{
    percent:100,waits:[],source:'private',message:'private',history:[{message:'[Build] private'}],
    startedAt:start-(i+1)*120000,endedAt:start-i*120000}))]};
  trimHistory(book);
  assert.equal(book.recent.length,3);
  assert.equal(book.timings.length,21);
  assert.equal(JSON.stringify(book.timings).includes('private'),false);
  const e=progressWindow(row,'running',book.recent,book.timings);
  assert.equal(e.sampleCount,7);
  assert.equal(e.lowConfidence,false);
});
