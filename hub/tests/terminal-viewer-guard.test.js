'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const make=require('../pty-write-queue');
const {WorkspaceError}=require('../workspace-paths');

for(const change of ['generation','replace','exit','revoke','validate']){
  test('after a queued write, recheck the terminal before submitting · '+change,async()=>{
    const t={id:'3',exited:null,startedAt:200};
    const terms=new Map([[t.id,t]]),writes=[];
    const start=Promise.withResolvers(),release=Promise.withResolvers();
    let guard=0;
    const hub={workspaceExecution:{async guardTerm(){
      if(++guard!==1)return;
      start.resolve();
      await release.promise;
      if(change==='revoke')throw new WorkspaceError(403,'FOLDER_UNTRUSTED','changed');
    }}};
    const q=make(hub,terms,async (path,b)=>{writes.push(b.data||path);return {ok:true}});
    const viewer={revision:0};
    const check=()=>{if(change==='validate')throw new Error('target changed');return true};
    const first=q.write(t,'a',check,viewer);
    await start.promise;
    const submit=q.write(t,'\r',null,viewer);
    const metadata=q.ptyPost(t.id,'/meta',{});
    if(change==='generation')t.startedAt++;
    if(change==='replace')terms.set(t.id,{...t});
    if(change==='exit')t.exited=0;
    release.resolve();
    if(change==='validate')await assert.rejects(first,/target changed/);
    else if(change==='revoke')assert.equal((await first).guardError.code,'FOLDER_UNTRUSTED');
    else assert.equal((await first).cancelled,true);
    assert.equal((await submit).cancelled,true);
    assert.ok((await metadata).ok);
    assert.deepEqual(writes,['/meta']);
  });
}

test('a resize, a large paste or a control sequence must split the text buffer',async()=>{
  const t={id:'5',exited:null},v={revision:0},sent=[];
  const q=make({},new Map([[t.id,t]]),async (path,b)=>{sent.push(b.data||path);return {ok:true}});
  const type=s=>q.write(t,s,null,v);
  const big='x'.repeat(257);
  await Promise.all([type('a'),type('b'),q.ptyPost(t.id,'/resize',{}),type('c'),type(big),
    type('d'),type('\x1b'),type('e'),type('f'),type('\x7f')]);
  assert.deepEqual(sent,['ab','/resize','c',big,'d','\x1b','ef','\x7f']);
});
