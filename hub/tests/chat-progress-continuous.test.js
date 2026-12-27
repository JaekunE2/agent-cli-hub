'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {attach,record,start}=require('../chat-progress-activity');
const {goalTurn,goalEvent,goalRow}=require('../chat-progress-goal');
const {smartReading}=require('node:vm').runInNewContext(
  require('node:fs').readFileSync(require.resolve('../public/chat-progress-view.js'),'utf8')+
  '\n({smartReading})',{window:{}});

test('count native continuations once and reset when another goal starts',()=>{
  const doc={id:'test'};
  const event=status=>goalEvent(doc,{timestamp:new Date().toISOString(),
    payload:{type:'thread_goal_updated',goal:{status}}});
  const run=turn=>{
    doc._codexTurn=turn;
    goalTurn(doc,{ts:new Date().toISOString(),text:'<codex_internal_context source="goal">'});
    return goalRow(doc);
  };
  event('active');
  assert.equal(run('a').iteration,1);
  event('active');
  assert.equal(run('a').iteration,1);
  const row=run('b');
  assert.equal(row.iteration,2);
  row.activityAt=row.startedAt+60000;
  const ref={source:'reference',typicalMs:60000,sampleCount:3};
  assert.equal(smartReading(row,'running',ref).label,'2회차');
  assert.equal(smartReading(row,'running',ref).number,null);
  row.steps={done:2,total:5};
  assert.equal(smartReading(row,'running',ref).number,40);
  event('complete');
  event('active');
  assert.equal(run('c').iteration,1);
});

test('only count tools since the active prompt, even beyond a full mobile page',()=>{
  const item=i=>({ts:new Date(i*10000).toISOString(),role:'assistant',text:'⚙ exec private'});
  const user=id=>({role:'user',smartRequestId:id,ts:new Date(0).toISOString()});
  const doc={_smart:{id:'a',turn:'t'},_codexTurn:'t',msgs:[item(0),user('a')]};
  const read=requestId=>{
    const row={agent:'codex',channel:'terminal',requestId,status:'running',startedAt:0};
    attach(doc,row);
    return row.pageActivity;
  };
  for(let i=0;i<180;i++)doc.msgs.push(item(i));
  assert.equal(read('a').tools,180);
  const first=read('a');
  assert.equal(first.bins.length,24);
  assert.ok(!JSON.stringify(first).includes('private'));
  assert.ok(first.partialTools);
  assert.ok(record(doc,item(181).ts));
  assert.equal(read('a').tools,181);
  start(doc,user('b'));
  assert.equal(read('a'),undefined);
  doc._smart={id:'b',turn:'t'};
  start(doc,user('b'));
  record(doc,item(183).ts);
  assert.equal(read('b').tools,1);
  assert.ok(!read('b').partialTools);
  assert.equal(read('a'),undefined);
});
