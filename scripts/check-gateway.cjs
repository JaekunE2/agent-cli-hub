'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {once}=require('node:events');
const pkg=require('node:module').createRequire(path.resolve(process.argv[2],'payload/hub/server.js'));
const WS=pkg('ws');
const {Gateway}=pkg('../runtime/hub-native.node');
const token=require('node:crypto').randomUUID();
let calls=0;
const gateway=Gateway.open(0,token,(error,msg)=>{
  assert.ifError(error);
  assert.equal(msg,'/events');
  calls++;
  // The first event is already in the snapshot. Only the second must be forwarded.
  gateway.emit(1,'prior');
  gateway.emit(2,'live');
  return '1\nsnapshot\nready';
});
const route='ws://127.0.0.1:'+gateway.port+'/events';
async function rejected(opts) {
  const client=new WS(route,opts);
  const [,res]=await once(client,'unexpected-response');
  assert.equal(res.statusCode,401);
  res.resume();
}
async function main(){
  await rejected({headers:{'x-token':'invalid'}});
  await rejected({headers:{'x-token':token},origin:'https://example.invalid'});
  assert.equal(calls,0);
  const ws=new WS(route+'?snapshot=1&t='+token);
  const frames=[];
  try {
    const received=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Missing event or snapshot')),3000);
      ws.on('message',data=>{
        frames.push(data.toString());
        if(data.toString()==='live'){clearTimeout(timer);resolve();}
      });
      ws.on('error',reject);
    });
    await received;
    assert.deepEqual(frames,['snapshot','ready','live']);
    assert.equal(calls,1);
    console.log('WebSocket authentication and snapshot ordering passed');
  } finally {ws.close();}
}
main().finally(()=>gateway.close());
