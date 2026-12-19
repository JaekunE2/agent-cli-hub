'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const choose=require('../schedule-account');
const {fields}=require('../schedule-fields');
const target={cli:'codex',cwd:'work',accountId:'a',fallbackAccountId:'b'};
const spec={name:'fixture',trigger:{kind:'interval',everyMinutes:5},prompt:'check'};
function setup(){
  const calls=[];
  const snapshot={usageAvailable:true,candidates:[{id:'a',fiveH:100},{id:'b',usable:true,weekly:20}]};
  const read=async()=>snapshot;
  const hub={codexCandidates:read,switchCandidates:read,projectAccounts:{list:()=>[{id:'a'},{id:'b'}]}};
  const run=choose(hub,async item=>{calls.push(item.accountId);return {accountId:item.accountId};});
  return {calls,snapshot,run};
}

test('one pre-launch choice, no account change during save or when disabled',async()=>{
  for(const cli of ['claude','codex']){
    const {calls,snapshot,run}=setup();
    const input=fields({...spec,target:{...target,cli}},null,Date.now()).target;
    await run(input,{validating:true});
    assert.equal((await run(input)).usedFallback,true);
    await run({...input,fallbackAccountId:undefined});
    snapshot.stale=true;
    await run(input);
    snapshot.stale=false;
    snapshot.candidates[0].fiveH=20;
    await run(input);
    assert.deepEqual(calls,['a','b','a','a','a']);
  }
});
test('never reroute live sessions, switch CLI, or start an unavailable backup',async()=>{
  for(const extra of [{sessionId:'s'},{termId:'1'},{cli:'agy'},{cli:'local'},{fallbackAccountId:'a'}]){
    assert.throws(()=>fields({...spec,target:{...target,...extra}},null,Date.now()));
  }
  for(const extra of [{sameAccount:true},{creditOnly:true},{weekly:100},{usable:false}]){
    const {calls,snapshot,run}=setup();
    Object.assign(snapshot.candidates[1],extra);
    await assert.rejects(run(target),{code:'ACCOUNT_UNAVAILABLE'});
    assert.equal(calls.length,0);
  }
});
