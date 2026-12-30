'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
module.exports=({completed,submit,account})=>{
  test('completed replies match original event source',()=>{
    const original=require('../hub/schedule-agent-event').completed;
    const chat='chat-'+require('node:crypto').randomUUID();
    for(const agent of ['codex','claude','agy','other']){
      for(const status of ['idle','waiting','busy']){
        for(const initial of [false,true]){
          const term={exited:null};
          const hub={terms:new Map([[1,term]]),termSessionId:()=>agent,
            termInfo:()=>({agent,status,turnEndedAt:100,turnAborted:status==='busy'}),
            index:{get:()=>({agent,completedReply:'result'})}};
          if(agent==='other')assert.throws(()=>completed(hub,agent,initial),/대화 기록/);
          else assert.deepEqual(completed(hub,agent,initial),original(hub,agent,initial));
        }
      }
    }
    for(const value of [null,'reply']){
      const hub={structuredChat:{completedReplyId:()=>value}};
      assert.deepEqual(completed(hub,chat),original(hub,chat));
    }
    assert.throws(()=>completed({},chat),/대화를 찾을/);
  });
  test('delivery never writes after cancellation, deadline or two missing receipts',async()=>{
    const calls=[];
    const api=async path=>{
      calls.push(path);
      throw Object.assign(Error('Lost'),{code:path.endsWith('delivery')?'DELIVERY_MISSING':'DELIVERY_UNKNOWN'});
    };
    const send=(cancelRequested=false,left=5000)=>submit(api,{}, {cancelRequested},Date.now()+left,()=>false);
    await assert.rejects(send(true),{code:'REPLACED'});
    await assert.rejects(send(false,-10),{code:'TIMEOUT'});
    assert.equal(calls.length,0);
    await assert.rejects(send(),{code:'DELIVERY_UNKNOWN'});
    assert.deepEqual(calls,['/api/term/send','/api/term/delivery','/api/term/send','/api/term/delivery']);
  });
  test('never attach a fallback account to a live session',async()=>{
    const target={cli:'codex',accountId:'default',fallbackAccountId:'b'};
    const hub={projectAccounts:{list:()=>[{id:'b'}]},codexCandidates:async id=>({
      usageAvailable:true,candidates:[{id,weekly:100},{id:'b',usable:true}]})};
    const run=account(hub,async()=>({accountId:'b',sessionId:'existing'}));
    await assert.rejects(run(target),{code:'ACCOUNT_UNAVAILABLE'});
    await assert.rejects(run({...target,termId:'1'}),{code:'ACCOUNT_UNAVAILABLE'});
  });
};
