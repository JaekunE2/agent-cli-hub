'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {goalRow,goalEvent,goalTurn}=require('../chat-progress-goal');
const {progressSummary,smartReading}=require('node:vm').runInNewContext(
  require('node:fs').readFileSync(require.resolve('../public/chat-progress-view.js'),'utf8')+
  '\n({progressSummary,smartReading})',{window:{}});
test('a native turn ending is distinct from an active goal ending',()=>{
  const doc={id:'example'};
  let t=100;
  const ts=()=>new Date(t+=1000).toISOString();
  const emit=payload=>goalEvent(doc,{timestamp:ts(),payload});
  const status=status=>emit({type:'thread_goal_updated',goal:{status}});
  const turn=name=>{
    doc._codexTurn=name;
    goalTurn(doc,{ts:ts(),text:'<codex_internal_context source="goal">'});
  };
  function read(){
    const row=goalRow(doc);
    const {status,label}=progressSummary({currentId:row.requestId,recent:[row]},false);
    const value=smartReading(row,status);
    return [status,label,value.number,value.label];
  }
  status('active');
  turn('one');
  emit({type:'task_complete',turn_id:'one'});
  assert.deepEqual(read(),['continuing','다음 회차 대기',null,'1회차']);
  turn('two');
  assert.equal(read()[3],'2회차');
  emit({type:'turn_complete',turn_id:'two'});
  assert.equal(read()[0],'continuing');
  status('paused');
  assert.equal(read()[0],'paused');
  status('active');
  assert.equal(read()[0],'continuing');
  turn('three');
  assert.equal(read()[3],'3회차');
  goalEvent(doc,{timestamp:new Date(100).toISOString(),
    payload:{type:'thread_goal_updated',goal:{status:'complete'}}});
  assert.equal(read()[0],'running');
  status('blocked');
  assert.equal(read()[0],'blocked');
  status('active');
  turn('four');
  status('complete');
  assert.deepEqual(read(),['done','작업 완료',100,'100%']);
  status('active');
  assert.equal(goalRow(doc),undefined);
  turn('fresh');
  assert.equal(goalRow(doc).iteration,1);
  emit({type:'thread_goal_cleared'});
  assert.equal(read()[0],'stopped');
});
