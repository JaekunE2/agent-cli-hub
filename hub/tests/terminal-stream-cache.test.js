'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSessionRoutes}=require('../routes-sessions');

test('screen resize and plain keys reuse session summaries, submission invalidates once',async()=>{
 const term={id:'2',startedAt:9,exited:null,meta:{}};
 let builds=0;
 const hub={
  baseDir:__dirname,config:{},terms:new Map([['2',term]]),claudeDir:__dirname+'/fixtures/missing',
  checkUsageServer:async()=>true,helperCall:async()=>({consoles:[]}),consoleInputAt:new Map(),
  isMatchBusy:()=>true,setConsoleTitleCache(){},getPtyHostPid(){},getHelperMissing(){},
  liveFavs:()=>[],agyEnabled:false,accountPrefs:{get:()=>({})},isAgyTerm:()=>false,
  termInfo:()=>{builds++;return {id:'2',exited:null}},termDocOf(){},resizeTerm(){},
  conversationBranches:{resolveLinks(){},branchMetaFor(){}},writeInteractiveTerm:async()=>true,
  projects:{hidden:()=>new Set(),sessionOwners:()=>new Map(),remember(){},list:()=>[]}
 };
 const routes=createSessionRoutes(hub);
 const u=new URL('http://localhost/api/term/stream');
 const submit=async body=>{
  await routes.handleSessionRoutes(u.pathname,u,{method:'POST'},{},
   async()=>({id:'2',expectedStartedAt:9,...body}),(_,s)=>assert.equal(s,200),()=>true);
  await routes.overviewSnapshot();
 };
 const snapshot=await routes.overviewSnapshot();
 assert.equal(snapshot.features.streamReceipts,true);
 await submit({cols:81,rows:26});
 for(const data of [...'abcdefghij','\x1b[A','\x1b[D'])await submit({data});
 assert.equal(builds,1);
 const inputId='c'.repeat(32);
 await submit({data:'\r',inputId});
 await submit({data:'\r',inputId});
 assert.equal(builds,2);
});

test('busy terminals bound their receipt count without evicting pending keys',async()=>{
 const send=require('../terminal-stream-receipts')(),term={};
 const gate=Promise.withResolvers(),id=i=>i.toString(16).padStart(32,'0');
 const writes=Array.from({length:128},(_,i)=>send(term,()=>gate.promise,id(i),1,'x'));
 let calls=0;
 const next=()=>send(term,()=>{calls++;return true},id(128),1,'y');
 assert.equal((await next())[0],409);
 assert.equal(calls,0);
 assert.equal((await send(term,null,id(0),1))[0],202);
 gate.resolve(true);
 await Promise.all(writes);
 assert.equal((await next())[0],200);
 assert.equal((await send(term,null,id(0),1))[1].code,'DELIVERY_MISSING');
 assert.equal((await send(term,null,id(1),1))[0],200);
});
