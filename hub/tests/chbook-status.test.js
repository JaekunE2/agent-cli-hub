'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {once}=require('node:events');
const {WebSocketServer}=require('ws');
const {createCHBookRelayClient}=require('../chbook-relay-client');
const {createRelayRoutes}=require('../routes-relay');

test('fallback is local and a failed remote check cannot confirm a live tunnel',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-status-'));
  const server=new WebSocketServer({host:'127.0.0.1',port:0});
  await once(server,'listening');
  const hub={chbook:{getConfig:()=>({hubId:'chb-test-local'})}};
  let reads=0,fail=false;
  const client=hub.chbookRelay=createCHBookRelayClient({hub,configFile:path.join(dir,'test.json'),
    fetcher:async url=>{
      if(url.includes('/status/'))reads++;
      if(fail===true)throw Error('offline');
      if(fail)return Response.json(fail);
      return Response.json({online:true,devices:[{id:'stub'}]});
    }});
  t.after(async()=>{
    client.stop();
    await new Promise(done=>server.close(done));
    fs.rmSync(dir,{recursive:true,force:true});
  });
  server.on('connection',ws=>ws.once('message',()=>ws.send('{"type":"auth_ok"}')));
  const relayUrl='http://127.0.0.1:'+server.address().port;
  await client.toggle({enabled:true,relayUrl});
  for(let i=0;i<100&&!client.isConnected();i++)await new Promise(r=>setTimeout(r,15));
  assert.ok(client.isConnected());
  let reply;
  const routes=createRelayRoutes({hub,authed:()=>true,local:r=>r.local,send:(_,code,data)=>{reply=data}});
  reads=0;
  await routes.handle('/api/relay/status',new URL(relayUrl+'/?view=fallback'),{method:'GET'},{});
  assert.equal(reads,0);
  assert.deepEqual(Object.keys(reply).sort(),['enabled','fixedUrl','ok']);
  assert.equal(reply.fixedUrl,relayUrl+'/h/chb-test-local/');
  assert.equal(reply.enabled,true);
  for(const local of [true,false]){
    await routes.handle('/api/relay/status',new URL(relayUrl),{method:'GET',local},{});
    assert.equal(reply.canManage,local);
  }
  fail=true;
  const unavailable=await client.status();
  assert.equal(unavailable.connected,false);
  assert.equal(unavailable.remoteVerified,false);
  assert.equal(client.isConnected(),true);
  fail={online:'yes'};
  assert.equal((await client.status()).remoteVerified,false);
  fail={online:true};
  assert.equal((await client.status()).devicesVerified,false);
  fail=false;
  const live=await client.status();
  assert.equal(live.connected,true);
  assert.equal(live.remoteVerified,true);
  assert.equal(live.devicesVerified,true);
  assert.equal(live.devices.length,1);
  await client.toggle({enabled:false});
  assert.equal(client.getFixedUrlSync({enabledOnly:true}),'');
});
