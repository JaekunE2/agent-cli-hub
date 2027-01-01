'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {progressSummary,smartReading}=require('node:vm').runInNewContext(
  require('node:fs').readFileSync(require.resolve('../public/chat-progress-view.js'),'utf8')+
  '\n({progressSummary,smartReading})',{window:{}});

test('native goal rounds survive pauses and reset on completion, clearing and replacement',async t=>{
  const {goal,turn,emit,read,row}=await require('./native-goal-fixture.cjs')(t);
  async function view(){
    const {row,status,label}=progressSummary(await read(),false);
    const value=smartReading(row,status);
    return [status,label,value.number,value.label];
  }
  goal('active','first');
  turn('one');
  emit({type:'task_complete',turn_id:'one'});
  assert.deepEqual(await view(),['continuing','다음 회차 대기',null,'1회차']);
  turn('two');
  assert.equal((await row()).iteration,2);
  emit({type:'turn_complete',turn_id:'two'});
  assert.equal((await view())[0],'continuing');
  goal('paused');
  assert.equal((await view())[0],'paused');
  goal('active');
  assert.equal((await view())[0],'continuing');
  turn('three');
  assert.equal((await row()).iteration,3);
  emit({type:'thread_goal_updated',goal:{status:'complete'}},100);
  assert.equal((await view())[0],'running');
  goal('blocked');
  assert.equal((await view())[0],'blocked');
  goal('active');
  turn('four');
  goal('complete');
  assert.deepEqual(await view(),['done','작업 완료',100,'4회차 · 100%']);
  goal('active','second');
  turn('fresh');
  assert.equal((await row()).iteration,1);
  emit({type:'thread_goal_cleared'});
  assert.equal((await view())[0],'stopped');
  goal('active','third');
  turn('reset');
  assert.equal((await row()).iteration,1);
  emit({type:'task_complete',turn_id:'reset'});
  goal('active','replacement');
  turn('new');
  assert.equal((await row()).iteration,1);
  assert.deepEqual((await row()).roundTimes,[]);
});
