'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter,once}=require('node:events'),http=require('node:http');
const {WebSocketServer,WebSocket}=require('ws');
const {isGuest}=require('../quick-gate');
const host='mock-test.trycloudflare.com',origin='https://'+host;
async function setup(t,minutes=10){
  const hub=http.createServer((req,res)=>res.end(String(isGuest(req)&&!req.headers.cookie)));
  const ws=new WebSocketServer({server:hub});
  ws.on('connection',socket=>socket.on('message',m=>socket.send(m)));
  const child=new EventEmitter();
  child.stderr=new EventEmitter();
  let url;
  const tunnel=require('../quick-tunnel')(hub,(_,args)=>{
    url=new URL(args.at(-1));
    process.nextTick(()=>child.stderr.emit('data',origin+' Registered tunnel connection'));
    return child;
  },async()=>'');
  t.after(()=>{tunnel.stop();ws.close()});
  assert.throws(()=>tunnel.start(-1));
  tunnel.start(minutes);
  assert.throws(()=>tunnel.start(10));
  await new Promise(r=>setImmediate(r));
  assert.equal(tunnel.status().url,origin);
  function call(path,body,headers={}){
    return new Promise((resolve,reject)=>{
      http.request(new URL(path,url),{method:body?'POST':'GET',headers:{host,origin,...headers}},res=>{
        let text='';
        res.on('data',part=>text+=part);
        res.on('end',()=>resolve({text,status:res.statusCode,policy:res.headers['referrer-policy'],cookie:res.headers['set-cookie']?.[0].split(';')[0]}));
      }).on('error',reject).end(body);
    });
  }
  return {call,tunnel,url,child};
}
test('login form preserves its origin and still rejects null origins',async t=>{
  const {call,tunnel}=await setup(t);
  assert.equal((await call('/')).policy,'same-origin');
  const code='code='+tunnel.status().code;
  assert.equal((await call('/unlock',code,{origin:'null'})).status,403);
  assert.equal((await call('/unlock',code)).status,303);
});
test('event upgrades require the authenticated browser and matching origin',async t=>{
  const {call,tunnel,url}=await setup(t);
  const open=headers=>new WebSocket('ws://127.0.0.1:'+url.port+'/ws/events',{headers:{host,origin,...headers}});
  await assert.rejects(once(open({}),'open'));
  const {cookie}=await call('/unlock','code='+tunnel.status().code);
  await assert.rejects(once(open({cookie,origin:'https://wrong.example'}),'open'));
  const socket=open({cookie});
  await once(socket,'open');
  socket.close();
  await once(socket,'close');
});
test('single redemption, authenticated HTTP and terminal, immediate stop',async t=>{
  const {call,tunnel,url}=await setup(t);
  const code='code='+tunnel.status().code;
  assert.equal((await call('/api/overview')).status,403);
  assert.equal((await call('/unlock',code,{origin:'https://wrong.example'})).status,403);
  const {cookie}=await call('/unlock',code);
  assert.ok(cookie);
  assert.equal((await call('/unlock',code)).status,403);
  assert.equal((await call('/api/remote',null,{cookie})).status,403);
  assert.equal((await call('/api/overview',null,{cookie})).text,'true');
  const socket=new WebSocket('ws://127.0.0.1:'+url.port+'/ws/term',{headers:{host,origin,cookie}});
  await once(socket,'open');
  socket.send('ping');
  assert.equal(String((await once(socket,'message'))[0]),'ping');
  const closed=once(socket,'close');
  tunnel.stop();
  await closed;
  await assert.rejects(call('/'));
});
test('fail closed on five guesses or tunnel exit',async t=>{
  const {call,tunnel,child}=await setup(t);
  for(let i=0;i<5;i++)assert.equal((await call('/unlock','code=00000000')).status,403);
  assert.equal(tunnel.status().state,'off');
  tunnel.start(30);
  await new Promise(r=>setImmediate(r));
  child.emit('close',1);
  assert.equal(tunnel.status().state,'off');
});
test('manual mode stays authenticated after 24 hours until stopped',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:Date.now()});
  const {call,tunnel}=await setup(t,0);
  assert.equal(tunnel.status().expires,null);
  const {cookie}=await call('/unlock','code='+tunnel.status().code);
  t.mock.timers.tick(86400000);
  assert.equal((await call('/api/overview',null,{cookie})).text,'true');
  tunnel.stop();
  await assert.rejects(call('/'));
});
test('reconnect rejects stale requests and invalidates the previous cookie',async t=>{
  const {call,tunnel}=await setup(t,0);
  const {cookie}=await call('/unlock','code='+tunnel.status().code);
  assert.throws(()=>tunnel.reconnect('stale'));
  assert.equal((await call('/api/overview',null,{cookie})).status,200);
  tunnel.reconnect(origin);
  await new Promise(r=>setImmediate(r));
  assert.equal(tunnel.status().minutes,0);
  assert.ok(tunnel.status().code);
  assert.equal((await call('/api/overview',null,{cookie})).status,403);
});
test('expiry closes the gate',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {call,tunnel}=await setup(t);
  t.mock.timers.tick(600000);
  assert.equal(tunnel.status().state,'off');
  await assert.rejects(call('/'));
});
