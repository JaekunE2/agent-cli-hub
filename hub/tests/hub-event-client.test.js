'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../public/hub-event-client.js'),'utf8');
const test=require('node:test');

for(const QUICK_TUNNEL of [true,false]) test((QUICK_TUNNEL?'WebSocket':'SSE')+' keeps the fast reconnect when the old stream closes on wake',async()=>{
  let drop,online=0,offline=0;
  const timers=new Map(),window=new EventTarget();
  const frame='event: ready\ndata: {"transcript":true}\n\n';
  Object.assign(window,{HUB_RELAY:true,QUICK_TUNNEL});
  vm.runInNewContext(src,{
    window,document:new EventTarget(),TOKEN:'fixture',AbortController,TextDecoder,
    location:{protocol:'http:',host:'test.invalid'},
    setTimeout(fn,delay){timers.set(fn,delay);return fn},clearTimeout:fn=>timers.delete(fn),
    WebSocket:class {constructor(){drop=()=>this.onclose();queueMicrotask(()=>this.onmessage({data:frame}))}},
    fetch:async()=>new Response(new ReadableStream({start(c){
      c.enqueue(new TextEncoder().encode(frame));drop=()=>c.close()
    }}),{headers:{'content-type':'text/event-stream'}})
  });
  const connected=window.startHubEvents({ready(){online++},disconnected(){offline++}});
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  await settle();
  assert(connected());
  window.dispatchEvent(new Event('online'));
  drop();
  await settle();
  assert.equal(connected(),false);
  assert.equal(offline,1);
  assert.equal(timers.size,1);
  const [[retry,delay]]=timers;
  assert(delay<=120);
  timers.delete(retry);
  retry();
  await settle();
  assert(connected());
  assert.equal(online,2);
  drop();
  await settle();
  assert.equal(timers.size,1);
  assert([...timers.values()][0]>=1000,'a regular drop still backs off');
  window.dispatchEvent(new Event('online'));
  assert.equal(timers.size,1);
  assert([...timers.values()][0]<=120);
});
