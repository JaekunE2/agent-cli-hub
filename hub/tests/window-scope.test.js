'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createSessionRoutes} = require('../routes-sessions');

function setup() {
  const terms = new Map(), calls = [];
  for (const id of ['1','2','3','4']) terms.set(id, {
    id, startedAt:100+Number(id), exited:null, pid:500+Number(id),
    meta:Number(id)>2 ? {windowParent:{termId:String(Number(id)-2), sessionId:'same'}} : {sid:'same'}
  });
  const hub = {baseDir:__dirname, config:{}, terms, termSessionId:t=>t.meta.sid, termInfo:t=>t.id,
    liveSessions:()=>[{sessionId:'same',pid:502}], forgetTerm:()=>assert.fail('unexpected close'),
    helperCall:async args=>{calls.push(args);return {ok:false}}};
  const {handleSessionRoutes} = createSessionRoutes(hub);
  async function request(path,input) {
    let data;
    const u = new URL(path,'http://localhost');
    await handleSessionRoutes(u.pathname,u,{method:input?'POST':'GET'},{},async()=>input,
      (_,status,body)=>{data={status,body}},()=>true);
    return data;
  }
  return {hub,terms,request,calls};
}

test('term owner wins over shared session when listing and closing windows',async()=>{
  const {request,calls,hub}=setup();
  hub.helperCall=async args=>{calls.push(args);return {ok:true}};
  const path='/api/term/windows?id=1&sid=same&expectedStartedAt=101';
  assert.deepEqual((await request(path)).body.terminals,['3']);
  assert.deepEqual(calls[0].term_pids,[501,503]);
  assert.equal((await request(path,{termId:'4'})).status,404);
  assert.equal((await request(path,{termId:'3',expectedStartedAt:90})).status,409);
  assert.equal((await request(path.replace('same','other'))).status,409);
  assert.equal((await request(path.replace('101','99'))).status,409);
  assert.deepEqual((await request('/api/term/windows?sid=same')).body.terminals,['3','4']);
});

test('stale owner or shell while listing invalidates a result',async()=>{
  for(const id of ['1','3']) {
    const {hub,terms,request}=setup();
    hub.helperCall=async()=>{terms.set(id,{...terms.get(id)});return {ok:true}};
    assert.equal((await request('/api/term/windows?id=1')).status,409);
  }
});

test('capture and focus carry a validated expected PID',async()=>{
  const {request,calls}=setup();
  await request('/api/window/shot?hwnd=15&pid=12');
  await request('/api/window/focus',{hwnd:15,pid:12});
  assert.equal((await request('/api/window/shot?hwnd=15&pid=bad')).status,400);
  assert.equal((await request('/api/window/focus',{hwnd:15,pid:-1})).status,400);
  assert.deepEqual(calls.map(c=>c.pid),[12,12]);
});
