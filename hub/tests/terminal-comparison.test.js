'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createSessionRoutes}=require('../routes-sessions');

test('scoped monitor reads reject replaced terminals and conversations before reading output', async()=>{
 const t={id:'72',startedAt:21,meta:{sessionId:'beta'}};
 let reads=0;
 const hub={
  terms:new Map([[t.id,t]]),termInfo:()=>({id:t.id,startedAt:t.startedAt}),
  readTerm:()=>{reads++;return ['output']}
 };
 const {handleSessionRoutes}=createSessionRoutes(hub);
 async function read(query) {
  const url=new URL('http://localhost/api/term/read?id=72'+query);
  let result;
  await handleSessionRoutes(url.pathname,url,{method:'GET'},null,null,(_,status,data)=>{result={status,...data}},()=>true);
  return result;
 }
 for(const query of ['&expectedStartedAt=20','&expectedSessionId=alpha','&expectedSessionId=']){
  const failure=await read(query);
  assert.equal(failure.status,409);
  assert.equal(failure.ok,false);
  assert.equal(failure.lines,undefined);
 }
 assert.equal(reads,0);
 const live=await read('&expectedStartedAt=21&expectedSessionId=beta');
 assert.equal(live.sessionId,'beta');
 assert.deepEqual(live.lines,['output']);
 assert.equal((await read('')).status,200);
 assert.equal(reads,2);
});
