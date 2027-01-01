'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {smartReading,progressWindow}=require('node:vm').runInNewContext(
  require('node:fs').readFileSync(require.resolve('../public/chat-progress-view.js'),'utf8')+
  '\n({smartReading,progressWindow})',{window:{}});
const start=10_000_000;
const goal={agent:'codex',channel:'goal',startedAt:start,activityAt:start+120000};
const prior=(minutes,extra={})=>({agent:'codex',channel:'terminal',status:'done',
  startedAt:start-minutes*60000,endedAt:start,...extra});
const past=[prior(1),prior(2),prior(5)];
const ref=progressWindow(goal,'running',past);
const read=(extra={},status='running')=>smartReading({...goal,...extra},status,ref);

test('goal estimate is scoped to past completed CLI work and the last observed activity',()=>{
  const mismatched=[prior(1),prior(2,{agent:'agy'}),prior(4,{status:'failed'}),prior(9,{endedAt:start+1})];
  assert.equal(progressWindow(goal,'running',mismatched),undefined);
  assert.equal(smartReading(goal,'running').number,null);
  assert.equal(read({activityAt:null}).number,null);
  assert.equal(read().label,'시간 추정 50%');
  assert.equal(read({tools:900}).number,50);
  assert.equal(read({activityAt:start+360000}).number,75);
  // A time estimate stops at 95. Explicit progress can still supersede it.
  assert.equal(read({activityAt:start+1e9}).number,95);
  assert.equal(read({activityAt:start+1e9,percent:99}).number,99);
  assert.equal(read({endedAt:start+1}).number,null);
  for(const status of ['stopped','failed','reconnecting','answered','waiting'])
    assert.equal(read({},status).number,null);
  assert.equal(read({},'done').number,100);
});
test('a plan or an AI report replaces the estimate without rewriting goal data',()=>{
  const steps={done:1,total:4};
  assert.equal(read({steps}).label,'계획 1/4 · 25%');
  assert.equal(read({activity:{plan:steps}}).number,25);
  assert.equal(read({steps,percent:0}).number,0);
  assert.equal(read({steps,percent:73}).label,'AI 추정 73%');
  assert.equal(read({channel:'terminal'}).number,null);
  assert.equal(goal.percent,undefined);
});
