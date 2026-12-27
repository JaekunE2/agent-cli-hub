'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {WebSocketServer}=require('ws');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createCHBookRelayClient}=require('../chbook-relay-client');

test('relay keeps serving HTTP and terminal traffic after a partial upstream response', {timeout:8000}, async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-forward-'));
 const local=require('node:http').createServer((req,res)=>{
   if(req.url==='/slow'){
     res.writeHead(200,{'content-length':'120'});
     res.write('unfinished');
     setTimeout(()=>res.destroy(),40);
   } else res.end('online');
 });
 const terminals=new WebSocketServer({server:local,verifyClient:(_,accept)=>setTimeout(()=>accept(true),150)});
 terminals.on('connection',ws=>ws.on('message',x=>ws.send('echo-'+x)));
 local.listen(0,'127.0.0.1');
 await once(local,'listening');
 const tunnel=new WebSocketServer({host:'127.0.0.1',port:0});
 await once(tunnel,'listening');
 const client=createCHBookRelayClient({port:local.address().port,internalSecret:'fixture',
   hub:{chbook:{getConfig:()=>({hubId:'chb-test-local'})}},
   configFile:path.join(dir,'test.json'),fetcher:async()=>Response.json({online:true})});
 t.after(async()=>{
   client.stop();
   await Promise.all([tunnel,terminals,local].map(s=>new Promise(r=>s.close(r))));
   fs.rmSync(dir,{recursive:true,force:true});
 });
 const ready=once(tunnel,'connection');
 await client.toggle({enabled:true,relayUrl:'http://127.0.0.1:'+tunnel.address().port});
 const [ws]=await ready;
 const send=data=>ws.send(JSON.stringify(data));
 const next=async()=>JSON.parse(String((await once(ws,'message'))[0]));
 assert.equal((await next()).type,'auth');
 send({type:'auth_ok'});
 send({type:'http_req',reqId:'one',path:'/slow'});
 assert.equal((await next()).status,502);
 send({type:'http_req',reqId:'two',path:'/status'});
 const res=await next();
 assert.equal(res.reqId,'two');
 assert.equal(Buffer.from(res.body,'base64').toString(),'online');
 send({type:'ws_open',sockId:'one',path:'/ws/term'});
 const received=[];
 const complete=new Promise(resolve=>ws.on('message',raw=>{
   const event=JSON.parse(raw);
   if(event.type==='ws_msg')received.push(event.data);
   if(received.length===100)resolve();
 }));
 for(let i=0;i<100;i++)send({type:'ws_msg',sockId:'one',data:'키'+i});
 await complete;
 assert.deepEqual(received,Array.from({length:100},(_,i)=>'echo-키'+i));
 send({type:'ws_open',sockId:'two',path:'/ws/term'});
 send({type:'ws_msg',sockId:'two',data:'a'.repeat(2*1024*1024+1)});
 const rejected=await next();
 assert.equal(rejected.type,'ws_close');
 assert.equal(rejected.reason,'INPUT_QUEUE_FULL');
});
