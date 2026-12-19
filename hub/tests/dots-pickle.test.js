'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createStore}=require('../plugins/pickle/server');
const {RelayEngine}=require('../../apps/ai-relay/background/relay-core');

test('Pickle store → Dot → Pickle → final status, no repeats or paused side effects',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-store-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const store=createStore(dir);
  const dots=[],sent=[];
  let now=Date.now()-2000;
  const engine=new RelayEngine({nowFn:()=>now,debounceMs:500,hubCall:async(p,{body})=>{
    if(p.endsWith('messages'))return {ok:true,messages:dots};
    if(p.endsWith('/pickle'))return store.fresh();
    if(p.endsWith('/say'))return {ok:true,item:store.say(body.id,body.text,body.by)};
    assert.equal(p,'/api/dots/send');
    sent.push(body.message);return {ok:true};
  }});
  const item=store.add({text:'@dots test',by:'web'});
  await engine.tick();
  assert.equal(sent.length,1);
  dots.push({id:'a',createdAt:new Date().toISOString(),text:'response',from:'dot'});
  await engine.tick();
  assert.match(store.find(item.id).messages[0].text,/response/);
  await new Promise(r=>setTimeout(r,15));
  store.pickleReply(item.id,'result','doing');
  await engine.tick();
  store.setStatus(item.id,'done');
  now+=600;
  await engine.tick();await engine.tick();
  assert.equal(sent.length,2);
  assert.equal(engine.status().threads[0].state,'finished');
  engine.toggleThread(item.id,true);
  dots.push({id:'b',createdAt:new Date().toISOString(),from:'dot',
    text:'```hub-pickle\naction: done\ntask: P1\nprompt: blocked\n```'});
  await engine.tick();
  assert.equal(store.find(item.id).status,'done');
  assert.equal(engine.status().threads[0].state,'paused_manual');
});

test('a pause during reads invalidates the poll even after immediate resume',async()=>{
  const engine=new RelayEngine({hubCall:async p=>{
    if(p.endsWith('messages'))return {ok:true,messages:[]};
    assert.ok(p.endsWith('pickle'));
    return {items:[{id:'P1',text:'@dots hi',createdAt:new Date(Date.now()+1000).toISOString()}]};
  }});
  const pending=engine.tick();
  engine.setConfig({paused:true});engine.setConfig({paused:false});
  await pending;
  assert.equal(engine.status().threads.length,0);
});
