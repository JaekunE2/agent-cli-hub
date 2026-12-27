'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {once}=require('node:events');
const {WebSocketServer}=require('ws');
const {createCHBookRelayClient}=require('../chbook-relay-client');

test('retiring a relay releases only its reads and lets accepted sends finish once',{timeout:7000},async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-drop-'));
  const lookups=['/api/term/delivery?poll=1','/api/term/launch','/api/console/delivery'];
  const commands=['/api/term/send','/api/term/new','/api/console/send','/api/term/chat-queue','/api/term/delivery-extra'];
  const pending=[],ready=Promise.withResolvers(),closed=Promise.withResolvers();
  let reads=0,released=0,sends=0,finished=0;
  const local=require('node:http').createServer((req,res)=>{
    req.resume();
    if(req.method==='POST' && !lookups.includes(req.url)){
      sends++;
      res.on('finish',()=>finished++);
    }else{
      reads++;
      res.on('close',()=>{if(++released===8+lookups.length)closed.resolve(true)});
      if(reads%2)res.write('part');
    }
    pending.push(res);
    if(pending.length===8+lookups.length+commands.length)ready.resolve();
  });
  local.listen(0,'127.0.0.1');
  await once(local,'listening');
  const tunnel=new WebSocketServer({host:'127.0.0.1',port:0});
  await once(tunnel,'listening');
  const client=createCHBookRelayClient({port:local.address().port,internalSecret:'test',
    hub:{chbook:{getConfig:()=>({hubId:'chb-test-local'})}},
    configFile:path.join(dir,'test.json'),fetcher:async()=>Response.json({online:true})});
  t.after(async()=>{
    client.stop();
    for(const res of pending)res.end();
    await Promise.all([local,tunnel].map(s=>new Promise(done=>s.close(done))));
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const connected=once(tunnel,'connection');
  await client.toggle({enabled:true,relayUrl:'http://127.0.0.1:'+tunnel.address().port});
  const [ws]=await connected;
  const send=data=>ws.send(JSON.stringify(data));
  await once(ws,'message');
  send({type:'auth_ok'});
  for(let i=0;i<8;i++)send({type:'http_req',reqId:String(i),method:i%3===1?'HEAD':'GET',path:'/api/transcript'});
  for(const path of [...lookups,...commands])send({type:'http_req',reqId:path,method:'POST',path});
  await ready.promise;
  ws.close();
  assert.ok(await Promise.race([closed.promise,new Promise(r=>setTimeout(r,800,false).unref())]));
  for (const path of commands) {
    const write=pending.find(res=>res.req.url===path);
    assert.equal(write.destroyed,false,path);
    const sent=once(write,'finish');
    write.end('ok');
    await sent;
  }
  assert.deepEqual([released,sends,finished],[8+lookups.length,commands.length,commands.length]);
});
