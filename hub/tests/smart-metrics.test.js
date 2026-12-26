'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {workState,codexEvidence}=require('../chat-work-result');
const {newRequest,transition,unresolved}=require('../chat-progress-state');
const {observeUsage}=require('../smart-usage');

test('approval and reply waits survive resume without resetting delivery',()=>{
  const row=newRequest('codex','terminal');
  transition(row,'running');
  const delivered=row.deliveredAt;
  for(const kind of ['approval','waiting']){
    transition(row,kind);
    row.waitingSince-=1000;
    transition(row,'running');
    assert.equal(row.waits.at(-1).kind,kind);
    assert.equal(row.deliveredAt,delivered);
    assert.ok(row.waits.at(-1).end-row.waits.at(-1).start>=1000);
  }
  assert.equal(row.waits.length,2);
  assert.equal(row.waitingSince,undefined);
});
test('do not infer wait from test output and do not resolve a failure with a different target',()=>{
  const state=workState();
  function event(type,at,p={}){
    codexEvidence(state,{timestamp:new Date(at).toISOString(),payload:{call_id:'t',type,...p}});
  }
  function check(file,exit_code,begin){
    event('function_call',1000,{name:'exec_command',arguments:JSON.stringify({cmd:'node --test '+file})});
    if(begin)event('exec_command_begin',1250);
    event('exec_command_end',3250,{exit_code,output:'# duration_ms 100.12'});
  }
  check('private.js',1,true);
  check('other.js',0,false);
  const [a,b]=state.checks;
  assert.deepEqual([a.waitMs,a.runMs,a.durationMs],[250,2000,100]);
  assert.equal(b.waitMs,undefined);
  assert.equal(b.runMs,undefined);
  assert.ok(!JSON.stringify(a).includes('private'));
  assert.ok(unresolved(state.checks));
  check('private.js',0,true);
  assert.ok(!unresolved(state.checks));
  const row=newRequest('codex','terminal');
  transition(row,'done',{final:true,checks:state.checks});
  assert.equal(row.activity.checks[0].waitMs,250);
  assert.equal(row.activity.checks[0].command,undefined);
  for(let i=0;i<13;i++)check(i+'.js',0,true);
  check('later.js',1,true);
  for(let i=0;i<15;i++)check(i+'.js',0,true);
  assert.equal(state.moreChecks,true);
  assert.equal(state.checks.length,12);
  assert.ok(unresolved(state.checks));
  check('later.js',0,true);
  assert.ok(!unresolved(state.checks));
});
test('incremental usage counts only observed increases and never guesses unknown rates',()=>{
  const doc={agent:'other',_tokMap:{}};
  for(const output of [1,5,2,5])doc.tokens=observeUsage(doc,'x',{input:20,output},'a');
  doc.tokens=observeUsage(doc,'y',{input:10,output:5},'b');
  assert.equal(doc.tokens.total,40);
  assert.deepEqual(doc._smartUsage,[{id:'b',tokens:15,usd:null},{id:'a',tokens:25,usd:null}]);
});
