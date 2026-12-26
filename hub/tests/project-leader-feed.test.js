'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
test('closed summary, delta, full fallback, live changes without a revision and deleted turns',async()=>{
  const p={id:'p',agent:'codex',revision:1,tasks:['x','y'].map(id=>({id,title:id,stage:'doing'}))};
  let history=p.tasks.map(t=>({id:t.id,prompt:'keep private',reply:'answer',state:'delegated',taskIds:[t.id]}));
  const store={list:()=>[p],leaderTurns:()=>history,leaderSettings:()=>null};
  let current='first';
  const start=()=>require('../project-leader')(store,null,null,null,null,null,(_,t)=>({
    messages:[{role:'assistant',text:t.id==='x'?current:'unchanged'}]
  }));
  let run=start();
  const read=(since,compact=false)=>run('GET',{projectId:'p',since,compact,delta:true});
  const s=await read('',true);
  assert.equal(s.summary.count,2);
  assert.equal(s.turns,undefined);
  assert.ok(!JSON.stringify(s).includes('keep private'));
  const base=await read(s.turnsRevision);
  assert.equal(base.turns.length,2);
  assert.deepEqual(base.replyKeys,s.replyKeys);
  assert.equal((await read(base.turnsRevision)).unchanged,true);
  current='second';
  const patch=await read(base.turnsRevision);
  assert.equal(patch.delta,true);
  assert.deepEqual(patch.order,['x','y']);
  assert.deepEqual(patch.turns.map(t=>t.id),['x']);
  assert.equal(patch.turns[0].cards[0].activity.messages[0].text,'second');
  assert.notDeepEqual((await read(s.turnsRevision,true)).replyKeys,s.replyKeys);
  history=history.slice(1);
  const drop=await read(patch.turnsRevision);
  assert.deepEqual(drop.order,['y']);
  assert.deepEqual(drop.turns,[]);
  run=start();
  const restored=await read(drop.turnsRevision);
  assert.equal(restored.delta,undefined);
  assert.equal(restored.turns.length,1);
});
