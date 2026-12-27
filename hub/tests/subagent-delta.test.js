'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createSessionRoutes}=require('../routes-sessions');
test('subagent detail skips an unchanged log and sends only new rows',async t=>{
  const tmp=fs.realpathSync(os.tmpdir());
  const root=fs.mkdtempSync(path.join(tmp,'sub-detail-'));
  t.after(()=>{assert.equal(path.dirname(fs.realpathSync(root)),tmp);fs.rmSync(root,{recursive:true,force:true})});
  const sessionId='session-a',file=path.join(root,sessionId+'.jsonl');
  const dir=path.join(root,sessionId,'subagents');
  const child=path.join(dir,'agent-child.jsonl');
  fs.mkdirSync(dir,{recursive:true});
  const row=(id,text)=>JSON.stringify({type:'assistant',message:{content:[{type:'tool_use',name:'Read',id,input:{prompt:text}}]}})+'\n';
  fs.writeFileSync(file,row('a','see').replace('"Read"','"Agent"'));
  fs.writeFileSync(child,'{"type":"user","message":{"content":"see"}}\n'+
    Array.from({length:100},(_,i)=>row('t'+i,'x'.repeat(3000))).join(''));
  const term={id:'1',startedAt:101,sessionId,meta:{},exited:null,status:'busy'};
  const hub={config:{},index:new Map([[sessionId,{file,agent:'claude'}]]),terms:new Map([['1',term]]),
    projects:{hidden:()=>new Set()},termSessionId:t=>t.sessionId,agentOf:()=> 'claude',validSessionId:()=>true};
  const {handleSessionRoutes}=createSessionRoutes(hub);
  const read=async(base={})=>{
    const url=new URL('http://localhost/api/session/subagent-detail?termId=1&id=a');
    url.searchParams.set('rows',base.rowRevision||'new');
    if(base.revision)url.searchParams.set('revision',base.revision);
    let data;
    await handleSessionRoutes(url.pathname,url,{method:'GET'},{},null,(_,code,body)=>{assert.equal(code,200);data=body},()=>true);
    return data;
  };
  const original=fs.readSync;
  let bytes=0;
  t.mock.method(fs,'readSync',(...args)=>{const n=original(...args);bytes+=n;return n});
  const first=await read();
  assert.equal(first.events.length,100);
  bytes=0;
  let reply=0;
  for(let i=0;i<10;i++){
    const data=await read(first);
    assert.equal(data.unchanged,true);
    assert.equal(data.events,undefined);
    reply+=JSON.stringify(data).length;
  }
  const reread=bytes;
  fs.appendFileSync(child,row('t100','y'));
  const next=await read(first);
  assert.equal(reread,0);
  assert.ok(reply<1000);
  assert.equal(next.rowBase,first.rowRevision);
  assert.equal(next.events[0],1);
  assert.equal(next.events[99].id,'t100');
  assert.ok(JSON.stringify(next).length<1000);
  fs.writeFileSync(child,row('changed','hello'));
  const replaced=await read(next);
  assert.equal(replaced.events.length,1);
  assert.equal(replaced.events[0].id,'changed');
});
