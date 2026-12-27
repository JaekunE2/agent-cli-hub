'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {progressSummary,progressEtaText}=runInNewContext(
  readFileSync(require.resolve('../public/chat-progress-view.js'),'utf8')+
  '\n({progressSummary,progressEtaText})',{window:{},document:{documentElement:{lang:'en'}}});
function estimate(history,extra={},offline=false,plan=[]){
  const row={requestId:'now',status:'running',startedAt:0,
    history:history.map(([seconds,percent,message='[Build]'])=>({at:seconds*1000,percent,message})),
    percent:history.at(-1)?.[1],...extra};
  return progressSummary({currentId:'now',recent:[row]},offline,plan).estimate;
}

const rows=[[0,20],[90,35],[180,50]];
test('First ETA needs sustained progress beyond planning',()=>{
  for(const h of [[],[[0,10]],[[0,10],[100,50]],[[0,5],[10,15],[20,25]],
    [[0,5],[60,10],[120,20]],[[0,10],[60,55],[120,56]],[[0,10],[60,10],[120,20]],
    rows.map(([t,p])=>[t,p,'[Analysis]']),[...rows,[200,30]],
    [...rows,[200,null]],[...rows,[200,100]],[...rows,[350,60]]])
    assert.equal(estimate(h,{previousAttempts:[{history:rows}]}),undefined);
  assert.equal(estimate(rows).finish,480000);
  for(const status of ['waiting','approval','done','failed','stopped'])
    assert.equal(estimate(rows,{status}),undefined);
  assert.equal(estimate(rows,{},true),undefined);
  assert.equal(estimate(rows,{confirming:true}),undefined);
});

test('Wait for planned verification and sustained changes, then show the difference',()=>{
  const testRows=[...rows,[240,55,'[Test]'],[300,60,'[Test]']];
  assert.equal(estimate(rows,{},false,['test']),undefined);
  assert.equal(estimate(testRows,{},false,['test']).finish,720000);
  assert.equal(estimate(testRows,{},false,['test','post']),undefined);
  assert.equal(estimate(testRows).finish,480000);
  const later=estimate([...testRows,[360,65,'[Test]']]);
  assert.equal(later.change,4);
  assert.match(progressEtaText(later,360000),/\(\+4m\)/);
  assert.doesNotMatch(progressEtaText(later,420000),/\+/);
  assert.equal(progressEtaText(later,480000),'Updating ETA');
  const faster=estimate([[0,15],[60,20],[120,25],[180,50],[240,65]]);
  assert.ok(faster.change<0);
  assert.equal(progressEtaText(faster,faster.finish),'Updating ETA');
});
