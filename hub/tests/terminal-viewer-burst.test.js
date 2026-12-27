'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events'),{setImmediate:tick}=require('node:timers/promises');
const attach=require('../terminal-viewer');
const {writeInteractiveTerm}=require('../interactive-term-input');
const {createSessionRoutes}=require('../routes-sessions');
const guard=require('../restart-guard');
test('four active viewers keep all typed characters and Enter in order with bounded traffic',async()=>{
 const terms=new Map(),queue=[],writes=[],acks=[],number=4;
 const hub={terms,config:{},baseDir:__dirname,resizeTerm:()=>false,touchUserInput(){},
  writeInteractiveTerm:(...args)=>writeInteractiveTerm(hub,...args)};
 createSessionRoutes(hub);
 const q=require('../pty-write-queue')(hub,terms,async(_,item)=>{await tick();writes.push(item);return {ok:true}});
 const payload='가나다abc12'.repeat(12)+'\r';
 for(let j=1;j<=number;j++){
  const t={id:String(j),startedAt:j,meta:{},buf:'',clients:new Set(),exited:null};
  t.proc={write:(...args)=>q.write(t,...args)};
  terms.set(t.id,t);
  const frames=[],ws=new EventEmitter();
  acks.push(frames);
  ws.send=raw=>{const m=JSON.parse(raw);if(m.type==='input-ack')frames.push(m)};
  attach(hub,t,ws,new URL('http://localhost/?start='+j),{inputError:assert.fail});
  queue.push(ws);
 }
 let seq=0;
 for(let i=0;i<10;i++){
   for (const data of payload){
     seq++;
     for(const ws of queue)ws.emit('message',JSON.stringify({type:'input',seq,data}));
   }
   await tick();
 }
 let rounds=0;
 while(!guard(hub).safeToRestart&&rounds++<500)await tick();
 await tick();await tick();
 for(let j=0;j<number;j++){
   const typed=writes.filter(x=>x.id===String(j+1)).map(x=>x.data).join('');
   assert.equal(typed,payload.repeat(10));
   assert.ok(acks[j].every((frame,i)=>frame.ok&&frame.seq>(acks[j][i-1]?.seq||0)));
   assert.equal(acks[j].at(-1).seq,seq);
   queue[j].emit('close');
 }
 assert.ok([...terms.values()].every(t=>!t.clients.size));
 assert.equal(hub.terminalRequestCount(),0);
 assert.ok(writes.length<seq);
 assert.ok(acks.flat().length<=writes.length);
});
