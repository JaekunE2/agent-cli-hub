'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createSessionRoutes}=require('../routes-sessions');
const crypto=require('node:crypto');

test('launch receipt survives failure to persist CLI defaults without a second spawn',async()=>{
 let saves=0;
 const terms=new Map(),cwd=process.cwd();
 const hub={
  baseDir:cwd,config:{codexAutoPick:false},terms,index:new Map(),
  accountPrefs:{save(){saves++;throw Error('write failed')}},
  cleanModelEffort:()=>({model:'demo',effort:'low'}),
  cliModelEffortArgs:()=>[],codexLaunch:args=>({cmd:'codex.exe',args}),
  createTerm(meta){
   const term={id:String(terms.size+1),meta,exited:null,spawnResult:Promise.resolve({ok:true}),startupResult:Promise.resolve()};
   terms.set(term.id,term);
   return term;
  },
  termInfo:t=>({id:t.id}),termSessionId:()=>null,
 };
 const {handleSessionRoutes}=createSessionRoutes(hub);
 const body={kind:'codex',model:'demo',cwd,launchId:crypto.randomUUID()};
 const request=async path=>{
  let response;
  await handleSessionRoutes(path,new URL(path,'http://test'),{method:'POST'},null,async()=>body,
   (_,status,value)=>{response={status,...value}},()=>true);
  return response;
 };
 const first=await request('/api/term/new');
 assert.equal(first.status,200,first.error);
 assert.equal(first.id,'1');
 const receipt=await request('/api/term/launch');
 assert.equal(receipt.replayed,true);
 assert.equal(receipt.id,first.id);
 assert.equal((await request('/api/term/new')).id,first.id);
 assert.equal(terms.size,1);
 assert.equal(saves,1);
});
