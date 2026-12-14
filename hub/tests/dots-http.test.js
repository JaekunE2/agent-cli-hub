'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {once}=require('node:events');
const proxy=require('../dots-relay-proxy');

test('relay with occupied gateway and real Pickle storage exchanges messages via Hub HTTP',async t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'relay-http-'));
  const store=require('../plugins/pickle/server').createStore(dir);
  const received=[],messages=[];
  const hub=http.createServer(async(req,res)=>{
    if(req.headers['x-token']!=='fixture')return res.writeHead(401).end();
    let raw='';
    for await(const b of req) raw+=b;
    const data=JSON.parse(raw||'{}');
    const send=o=>res.end(JSON.stringify(o));
    if(req.url==='/api/plugins/pickle')return send(store.fresh());
    if(req.url.endsWith('/messages'))return send({ok:true,messages,relayKey:'test'});
    if(req.url.endsWith('/send'))received.push(data);
    if(req.url.endsWith('/say'))store.say(data.id,data.text,data.by);
    send({ok:true});
  });
  hub.listen(0,'127.0.0.1');
  await once(hub,'listening');
  const port=hub.address().port;
  Object.assign(process.env,{HUB_BASE_URL:'http://127.0.0.1:'+port,HUB_TOKEN:'fixture',
    DOTS_RELAY_ROOT:dir,DOTS_POLL_INTERVAL_MS:'1500'});
  const server=require('../../apps/ai-relay/background/server').listen(0,port);
  t.after(async()=>{
    for(const s of [server,hub])await new Promise(r=>s.close(r));
    fs.rmSync(dir,{recursive:true,force:true});
  });
  await once(server,'listening');
  const env={DOTS_RELAY_PORT:server.address().port};
  const fake={appsMod:()=>({loadStore:()=>({apps:[{id:'ai-relay',env}]})})};
  const status=()=>proxy(fake,'/status','GET',{});
  const wait=async fn=>{
    for(let i=0;i<55;i++){
      if(await fn())return;
      await new Promise(r=>setTimeout(r,100));
    }
    assert.fail('relay timeout');
  };
  assert.equal((await status()).paused,true);
  await proxy(fake,'/config','POST',{paused:false});
  await wait(async()=>!!(await status()).connection.at);
  const item=store.add({text:'@dots test',by:'web'});
  await wait(()=>received.length);
  assert.equal(received[0].relayKey,'test');
  messages.push({id:'1',from:'dot',createdAt:new Date().toISOString(),text:'reply'});
  await wait(()=>store.find(item.id).messages.length);
  assert.match(store.find(item.id).messages[0].text,/reply/);
  assert.equal(received.length,1);
  assert.equal((await proxy(fake,'/config','POST',{paused:true})).paused,true);
});
