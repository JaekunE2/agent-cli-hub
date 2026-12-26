'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createTermEventStore} = require('../term-events');
const {createSessionRoutes} = require('../routes-sessions');

test('a transcript resolves only terminals with pending events, once per terminal', async () => {
  const events=createTermEventStore(null), calls=[];
  const terms=new Map(Array.from({length:150},(_,i)=>[String(i),{id:String(i)}]));
  const doc={agent:'claude',msgs:[]};
  let links=0, result;
  const hub={terms,termEvents:events,termSessionId:t=>{calls.push(t.id);return 's'+t.id},
    index:{get:()=>doc,updateFile:async()=>{}},sessionDisplayTitle:()=> 'Fixture',
    projects:{hidden:()=>new Set()}, validSessionId:v=>v==='s1',
    conversationBranches:{resolveLinks(){links++},getMsgEdits:()=>({}),rev:()=>0,lineageFor:()=>({})}};
  const {handleSessionRoutes}=createSessionRoutes(hub);
  const url=new URL('/api/transcript?id=s1','http://localhost');
  const read=()=>handleSessionRoutes(url.pathname,url,{method:'GET'},{},async()=>({}),
    (_,code,out)=>{assert.equal(code,200); result=out},()=>true);
  for(const [termId,text] of [['1','one'],['1','two'],['8','other']])events.record({termId,text});
  const rev=events.rev();
  await read();
  assert.deepEqual(result.messages.map(m=>m.text),['one','two']);
  assert.deepEqual(calls,['1','8']);
  assert.equal(events.rev(),rev+1);
  url.searchParams.set('ifTag',result.etag);
  await read();
  assert.equal(result.unchanged,true);
  assert.equal(links,2);
  assert.equal(calls.length,2);
  events.record({termId:'1',text:'new'});
  await read();
  assert.equal(result.total,3);
  assert.deepEqual(calls,['1','8','1']);
});

test('late event bindings preserve existing owners and exclude evicted records', () => {
  const events=createTermEventStore(null,{maxEvents:3});
  events.record({termId:7,text:'expired'});
  events.record({termId:7,sessionId:'old',text:'pinned'});
  assert.equal(events.bindPending(()=>null),0);
  events.record({termId:7,text:'late'});
  events.record({termId:8,text:'other'});
  assert.equal(events.bindSession(7,'new'),1);
  assert.equal(events.bindSession(7,'wrong'),0);
  assert.deepEqual(events.forSession('old').map(m=>m.text),['pinned']);
  assert.deepEqual(events.forSession('new').map(m=>m.text),['late']);
  assert.equal(events.bindPending(id=>id==='8' && 'second'),1);
  assert.equal(events.forSession('second')[0].text,'other');
});
