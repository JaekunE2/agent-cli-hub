'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {setImmediate:tick}=require('node:timers/promises');
const attach=require('../terminal-viewer');

function connect(readOnly=false) {
 const t={id:'2',startedAt:10,clients:new Set(),exited:null,buf:''};
 const ws=new EventEmitter(),frames=[],jobs=[],errors=[];
 ws.send=s=>frames.push(JSON.parse(s));
 ws.close=()=>ws.emit('close');
 const hub={config:{},baseDir:__dirname,terms:new Map([['2',t]]),writeInteractiveTerm(){
  const job=Promise.withResolvers();
  jobs.push(job);
  return job.promise;
 }};
 require('../routes-sessions').createSessionRoutes(hub);
 attach(hub,t,ws,new URL('http://localhost/?start=10'),{readOnly,inputError:e=>errors.push(e)});
 const send=seq=>ws.emit('message',JSON.stringify({type:'input',data:'x',seq}));
 return {t,ws,frames,jobs,hub,errors,send};
}

test('ordered cumulative results, duplicate suppression and restart guard',async()=>{
 const {frames,jobs,hub,errors,send}=connect();
 assert.ok(frames[0].inputAck);
 frames.length=0;
 send(1);send(1);send(0);send(2);send(3);
 assert.equal(hub.terminalRequestCount(),3);
 jobs[1].resolve(true);
 await tick();
 assert.deepEqual(frames,[]);
 jobs[0].resolve(true);
 await tick();await tick();
 assert.deepEqual(frames.splice(0),[{type:'input-ack',seq:2,ok:true}]);
 assert.equal(hub.terminalRequestCount(),1);
 jobs[2].reject(new Error('blocked'));
 await tick();await tick();
 assert.deepEqual(frames.splice(0),[{type:'input-ack',seq:3,ok:false}]);
 assert.equal(errors.length,1);
 assert.equal(hub.terminalRequestCount(),0);
 for(let i=4;i<=95;i++)send(i);
 jobs.slice(3).forEach(job=>job.resolve(true));
 await tick();await tick();
 assert.deepEqual(frames,[{type:'input-ack',seq:95,ok:true}]);
});

test('no acknowledgements to legacy, replaced, closed or read-only viewers',async()=>{
 for(const change of ['legacy','replace','close','guest']){
  const {t,ws,frames,jobs,hub,send}=connect(change==='guest');
  send(change==='legacy'?undefined:1);
  if(change==='guest'){
   assert.equal(jobs.length,0);
   assert.equal(frames[0].inputAck,undefined);
   continue;
  }
  if(change==='replace')hub.terms.set(t.id,{...t});
  if(change==='close')ws.close();
  jobs[0].resolve(true);
  await tick();await tick();
  assert.equal(frames.length,2);
  assert.equal(hub.terminalRequestCount(),0);
 }
});
