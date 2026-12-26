'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const terminal=require('../chat-progress-terminal');
const sid='s', id='a'.repeat(24);
function setup() {
  const ago=Date.now()-30000;
  const row={requestId:id,agent:'agy',channel:'terminal',startedAt:ago,status:'running',
    percent:35,history:[{at:ago+1000,percent:35}]};
  const term={id:'7',exited:null,meta:{sessionId:sid}};
  const book={enabled:true,termId:term.id,key:sid,currentId:id,recent:[row]};
  const info={sessionId:sid,agent:'agy',status:'idle',lastOutputAt:ago+2000};
  const doc={_smart:{id}};
  require('../chat-progress-transcript').progressTranscript(doc).agy({status:'DONE'},
    '[[HUB_PROGRESS|'+id+'|35|working]]');
  const writes=[];
  let screen='> ';
  const write=async data=>{
    data=data.replace(/^\x1b\[200~|\x1b\[201~$/g,'');
    writes.push(data);
    screen=data==='\r'?'esc to cancel':'> '+data;
  };
  const hub={index:{get:()=>doc},terms:new Map([[term.id,term]]),
    waitFor:async fn=>fn(),sleep:async()=>{},readTerm:()=>[screen],termInfo:()=>info,
    ptyPost:async (i,op,{data})=>{await write(data);return {ok:true};},
    writeInteractiveTerm:()=>assert.fail('raw input')};
  const p=terminal(hub,{memory:new Map([[sid,book]]),save(){}});
  return {term,book,row,doc,hub,info,writes,run:async()=>{p.observe(term,info);await new Promise(r=>setImmediate(r));}};
}

test('only an interrupted AGY report resumes and submits once',async()=>{
  const a=setup();
  await Promise.all([a.run(),a.run()]);
  await a.run();
  assert.equal(a.writes.length,2);
  assert.ok(a.writes[0].endsWith('[Hub SMART '+id+']'));
  assert.equal(a.writes[1],'\r');
  assert.equal(a.term._promptSubmission,false);
});
test('queue, draft, active tool, prompt or unrelated session prevent auto-resume',async()=>{
  for(const change of [
    a=>a.term.meta.queuedChat=[{}], a=>a.hub.readTerm=()=>['> typing'],
    a=>a.doc._work={calls:[{}]}, a=>a.info.responseKind='permission',
    a=>a.doc._smart.id='other', a=>a.doc._smart.agyReportOnly=false,
    a=>a.term.meta.sessionId='other', a=>a.book.enabled=false,
    a=>a.info.lastInputAt=Date.now(), a=>a.info.queuedChatCount=1,
  ]){
    const a=setup(); change(a); await a.run();
    assert.equal(a.writes.length,0);
  }
});
test('never press Enter after the user or the session changes',async()=>{
  for(const change of [
    a=>a.term._interactiveInputSeq=1, a=>a.book.currentId='new',
    a=>a.term.meta.queuedChat=[{}], a=>a.info.responseKind='approval',
    a=>a.term.meta.sessionId='new', a=>a.doc._smart.agyReportOnly=false,
  ]){
    const a=setup();
    a.hub.workspaceExecution={guardTerm:async()=>{if(a.writes.length)change(a);}};
    await a.run();
    assert.equal(a.writes.length,1);
    assert.equal(a.term._promptSubmission,false);
  }
});
