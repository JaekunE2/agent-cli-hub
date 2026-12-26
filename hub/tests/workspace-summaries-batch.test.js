'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createWorkspaceContexts}=require('../workspace-contexts');
const {createWorkspaceSessions}=require('../workspace-sessions');

function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-folder-list-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return createWorkspaceContexts(path.join(root,'settings.json'));
}

test('folder lists yield to input between slices, keeping order and a consistent revision',async t=>{
  const store=fixture(t);
  const sessions=Array.from({length:50},(_,id)=>({termKey:'term:'+id,sessionKey:'term:'+id,generation:1}));
  const save=revision=>store.rememberLaunch(sessions[49],{row:{revision,primary:null,refs:[]}});
  save(1);
  let time=0;
  t.mock.method(performance,'now',()=>time+=2);
  let yielded=false;
  setImmediate(()=>{save(2);yielded=true});
  const summaries=await store.getFolderSummaries(sessions,{});
  assert.equal(yielded,true);
  assert.deepEqual(summaries.map(s=>s.sessionKey),sessions.map(s=>s.sessionKey));
  assert.equal(summaries[49].revision,1);
  assert.equal((await store.getFolderSummaries(sessions,{}))[49].revision,2);
});

test('periodic folder linking skips settled, unrelated and recycled terms but keeps ambiguity checks',t=>{
  const store=fixture(t);
  let scans=0;
  const entries=new Map([['1',{meta:{spawnedAt:2},exited:null}]]);
  const hub={terms:entries,projects:{hidden:()=>new Set()},validSessionId:Boolean,
    termSessionId:()=>{scans++;return 'native-001'},agentOf:()=>'codex'};
  const {sessionLinks}=createWorkspaceSessions(hub,()=>[]);
  const link=()=>store.linkTerms(sessionLinks);
  const save=generation=>store.rememberLaunch({termKey:'term:1',generation},{row:{revision:1,primary:null,refs:[]}});
  link();
  save(1);
  link();
  assert.equal(scans,0);
  save(2);
  entries.set('2',{meta:{spawnedAt:3},exited:null});
  link();
  assert.equal(scans,2);
  const native={nativeKey:'session:codex:native-001'};
  assert.equal(store.hasContext(native),false);
  entries.delete('2');
  link();
  assert.equal(store.hasContext(native),true);
  for(let i=0;i<10;i++)link();
  assert.equal(scans,3);
});
