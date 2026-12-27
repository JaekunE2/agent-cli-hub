'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createSessionRoutes} = require('../routes-sessions');

function fixture() {
  const term = {id:'2',startedAt:12,exited:null,buf:'private'};
  const hub = {baseDir:__dirname,config:{},terms:new Map([['2',term]])};
  const {handleSessionRoutes} = createSessionRoutes(hub);
  const inputId = 'a'.repeat(32);
  const request = async (data,extra={}) => {
    const body = {id:'2',expectedStartedAt:12,inputId,...extra};
    const url = new URL('http://localhost/api/term/stream');
    if (!data) url.search = new URLSearchParams(body);
    let response;
    await handleSessionRoutes(url.pathname,url,{method:data?'POST':'GET'}, {},
      async()=>({...body,data}), (_,status,result)=>response={status,...result},()=>true);
    return response;
  };
  return {hub,term,inputId,request};
}

test('stream acknowledgements are scoped, private and do not count as viewers',async()=>{
  const {hub,term,inputId,request} = fixture();
  const gate = Promise.withResolvers(), begun = Promise.withResolvers();
  let calls = 0;
  hub.writeInteractiveTerm = () => { calls++; begun.resolve(); return gate.promise; };
  const original = request('a');
  await begun.promise;
  assert.equal((await request()).code,'DELIVERY_PENDING');
  assert.equal((await request('a')).status,202);
  assert.equal((await request('b')).code,'DELIVERY_CONFLICT');
  assert.equal(hub.terminalRequestCount(),1);
  gate.resolve(true);
  const ok = {status:200,ok:true,inputId};
  assert.deepEqual(await original,ok);
  assert.deepEqual(await request(),ok);
  assert.deepEqual(await request('a'),ok);
  assert.equal(calls,1);
  assert.equal(term.lastHttpViewerAt,undefined);
  assert.equal(hub.terminalRequestCount(),0);
  hub.terms.set('2',{...term});
  assert.equal((await request()).code,'DELIVERY_MISSING');
  term.startedAt++;
  hub.terms.set('2',term);
  assert.equal((await request()).code,'TERMINAL_CHANGED');
  assert.equal((await request(null,{expectedStartedAt:13})).code,'DELIVERY_MISSING');
});

test('invalid or rejected keystrokes cannot turn into successful receipts',async()=>{
  const {hub,request} = fixture();
  let calls = 0;
  hub.writeInteractiveTerm = () => { calls++; return false; };
  for (const extra of [{expectedStartedAt:null},{inputId:'bad'},{rows:24,cols:80}])
    assert.equal((await request('x',extra)).ok,false);
  assert.equal((await request('x')).code,'INPUT_FAILED');
  assert.equal((await request()).code,'INPUT_FAILED');
  assert.equal((await request('x')).ok,false);
  assert.equal(calls,1);
});
