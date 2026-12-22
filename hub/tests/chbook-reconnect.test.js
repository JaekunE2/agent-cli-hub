'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {once}=require('node:events');
const {setTimeout:pause}=require('node:timers/promises');
const {WebSocketServer}=require('ws');
const {createCHBookRelayClient}=require('../chbook-relay-client');

test('a silent relay reconnects once, discards stale connections and honors disable',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-relay-'));
 const wss=new WebSocketServer({host:'127.0.0.1',port:0,autoPong:false});
 await once(wss,'listening');
 let connections=0,beat;
 const interval=global.setInterval;
 t.mock.method(global,'setInterval',(fn,ms,...args)=>{
   if(ms!==12000)return interval(fn,ms,...args);
   beat=fn;
   return {unref(){}};
 });
 wss.on('connection',ws=>{
   connections++;
   ws.once('message',()=>ws.send(JSON.stringify({type:'auth_ok'})));
 });
 const hub={chbook:{getConfig:()=>({hubId:'chb-test-local'})}};
 const client=createCHBookRelayClient({hub,configFile:path.join(dir,'test.json'),
   fetcher:async()=>Response.json({online:true})});
 t.after(async()=>{
   client.stop();
   await new Promise(resolve=>wss.close(resolve));
   fs.rmSync(dir,{recursive:true,force:true});
 });
 const wait=async n=>{
   for(let i=0;i<200&&(!client.isConnected()||connections<n);i++)await pause(25);
   assert.ok(client.isConnected());
   assert.equal(connections,n);
 };
 const cfg={enabled:true,relayUrl:'http://127.0.0.1:'+wss.address().port};
 await client.toggle(cfg);
 await wait(1);
 const original = [...wss.clients][0];
 assert.ok((await client.toggle(cfg)).connected);
 assert.equal(original.readyState,1);
 const closed=once([...wss.clients][0],'close');
 beat();beat();beat();
 await closed;
 await wait(2);
 assert.ok((await client.status()).connected);
 client.disconnect();
 await Promise.all([client.connect(),client.connect(),client.connect()]);
 await wait(3);
 assert.equal((await client.toggle({enabled:false})).connected,false);
 assert.equal(client.isConnected(),false);
});
