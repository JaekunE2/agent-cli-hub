'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {RelayEngine} = require('../../apps/ai-relay/background/relay-core');
const relay = require('../dots-relay-proxy');
function fixture() {
  let now=Date.now();
  const item={id:'P9',text:'@dots hello',createdAt:new Date(now+100).toISOString(),messages:[],status:'open'};
  const dots={ok:true,messages:[]}, pickle={items:[item]}, sent=[];
  const hubCall=async (p,options)=>{
    if(p.endsWith('messages'))return dots;
    if(p.endsWith('pickle'))return pickle;
    sent.push(options.body);
    return {ok:!dots.fail};
  };
  const engine=new RelayEngine({hubCall,debounceMs:0,nowFn:()=>now});
  const tick=()=>{now+=200;return engine.tick();};
  return {item,dots,pickle,sent,tick,engine,stamp:()=>new Date(now+100).toISOString()};
}
test('Pickle first text and final done reply delivered once; no echo on status change',async()=>{
  const {item,sent,tick,stamp,engine}=fixture();
  await tick(); await tick();
  assert.equal(sent.length,1);
  item.status='done';
  item.messages.push({at:stamp(),from:'pickle',text:'last result'});
  await tick(); await tick();
  assert.equal(sent.length,2);
  assert.match(sent[1].message,/last result/);
  assert.equal(engine.status().threads[0].state,'finished');
});
test('poll failure blocks writes, recovery resumes, ambiguous send pauses only that task',async()=>{
  const {dots,sent,tick,engine}=fixture();
  dots.ok=false;
  await tick();
  assert.match(engine.status().connection.error,/Dots/);
  assert.equal(sent.length,0);
  dots.ok=true; dots.fail=true;
  await tick(); await tick();
  assert.equal(sent.length,1);
  assert.equal(engine.status().threads[0].state,'paused_delivery');
  assert.equal(engine.status().events[0].type,'delivery');
  assert.equal(engine.toggleThread('P9').state,'waiting_pickle');
});
test('changing the default Dot pauses existing work before any transfer',async()=>{
  const {item,dots,tick,engine,sent,stamp}=fixture();
  dots.relayKey='first';
  await tick();
  assert.equal(sent[0].relayKey,'first');
  dots.relayKey='second';
  item.messages.push({from:'pickle',at:stamp(),text:'previous account'});
  await tick(); await tick();
  assert.equal(sent.length,1);
  assert.equal(engine.status().threads[0].state,'paused_target');
  item.messages.push({from:'me',at:stamp(),text:'@dots previous thread'});
  await tick();
  assert.equal(sent.length,1);
  assert.equal(engine.toggleThread('P9',false).state,'waiting_pickle');
});
test('authenticated proxy uses configured loopback, rejects unrelated paths and detects offline',async()=>{
  const hub={appsMod:()=>({loadStore:()=>({apps:[{id:'dots-relay',env:{DOTS_RELAY_PORT:5678}}]})})};
  const mock=async (url,opts)=>{
    assert.ok(url.startsWith('http://127.0.0.1:5678/'));
    assert.equal(opts.headers?.['x-token'],undefined);
    return {ok:true,json:async()=>url.endsWith('/health')?{app:'dots-relay'}:JSON.parse(opts.body)};
  };
  assert.deepEqual(await relay(hub,'/config','POST',{paused:true,secret:'x'},mock),{paused:true});
  await assert.rejects(relay(hub,'/internal/stop','POST',{},mock));
  const down=async()=>{throw Error('offline',{cause:{code:'ECONNREFUSED'}});};
  assert.equal((await relay(hub,'/status','GET',{},down)).offline,true);
});
