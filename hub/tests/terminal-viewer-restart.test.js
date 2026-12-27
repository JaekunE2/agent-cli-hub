'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSessionRoutes}=require('../routes-sessions');
const guard=require('../restart-guard');
const {PTY_KEYS}=require('../immediate-send');

function setup(){
 const t={id:'1',startedAt:33,exited:null,meta:{}};
 const hub={config:{},PTY_KEYS,terms:new Map([['1',t]]),writeInteractiveTerm:assert.fail};
 const {handleSessionRoutes}=createSessionRoutes(hub);
 async function request(path,body,afterRead){
  const url=new URL('http://localhost/api/'+path);
  let reply;
  await handleSessionRoutes(url.pathname,url,{method:'POST'}, {},async()=>{
   afterRead?.();
   return {id:'1',expectedStartedAt:33,...body};
  },(_,status,value)=>reply={status,...value},()=>true);
  return reply;
 }
 return {hub,t,request};
}

test('restart waits for keys with no message receipt, then releases the guard',async()=>{
 const {hub,t,request}=setup();
 const gate=Promise.withResolvers(),started=Promise.withResolvers();
 t.proc={async write(){started.resolve();return gate.promise}};
 const first=request('term/send',{keys:['enter']});
 try{
  await started.promise;
  assert.deepEqual(guard(hub).blockers,[{label:'터미널 요청',count:1}]);
 }finally{gate.resolve({ok:true})}
 assert.equal((await first).status,200);
 assert.ok(guard(hub).safeToRestart);
 hub.writeInteractiveTerm=async()=>{throw Error('denied')};
 await assert.rejects(hub.writeViewerInput(t,'x',{}),/denied/);
 assert.ok(guard(hub).safeToRestart);
});

test('shutdown between headers and dispatch blocks new inputs and launches',async()=>{
 const {hub,t,request}=setup();
 for(const [route,body] of [
  ['term/stream',{data:'x'}],['term/send',{keys:['enter']}],['term/new',{kind:'cmd'}],
  ['console/send',{pid:10}],['term/send',{deliveryId:'x'}],['console/send',{deliveryId:'y'}],
  ['term/new',{launchId:'z'}]
 ]){
  hub.stopping=false;
  const r=await request(route,body,()=>{hub.stopping=true});
  assert.equal(r.status,503,route);
  assert.equal(r.delivery,'not-sent');
 }
 assert.equal(await hub.writeViewerInput(t,'y',{}),false);
 assert.ok(guard(hub).safeToRestart);
});
