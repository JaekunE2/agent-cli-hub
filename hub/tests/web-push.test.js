'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {subscription,fixture} = require('./web-push-fixture');

test('subscriptions survive restart and a device can only test or remove its own registration',async t=>{
  const a=subscription('a'), b=subscription('b');
  const messages=[];
  const box=fixture(async(url,req)=>{
    messages.push([url,req.redirect,req.headers['Content-Encoding'],(url===a.sub.endpoint?a:b).decrypt(req.body)]);
    return new Response('',{status:201});
  });
  t.after(box.close);
  const {call}=box;
  assert.equal(box.push.enabled,false);
  const {publicKey}=await call();
  assert.equal((await call('subscribe',a.sub,'wrong')).code,409);
  for (const device of [a,a,b]) assert.deepEqual(await call('subscribe',device.sub,publicKey),{code:200,enabled:true});
  const again=box.start();
  t.after(again.stop);
  assert.deepEqual(await call(null,null,null,again),{code:200,publicKey});
  const request=(action,sub)=>call(action,sub,publicKey,again);
  assert.equal((await request('test',{...a.sub,keys:b.sub.keys})).code,410);
  assert.equal((await request('test',a.sub)).code,200);
  assert.equal((await request('test',a.sub)).code,429);
  assert.deepEqual(messages,[[a.sub.endpoint,'error','aes128gcm',{status:'test'}]]);
  again.notify('term:8','done','codex');
  assert.equal(messages.length,3);
  assert.deepEqual(messages[2][3],{target:'term:8',status:'done',agent:'codex'});
  await request('unsubscribe',a.sub);
  assert.equal((await request('status',a.sub)).enabled,false);
  again.notify('term:8','stopped','codex');
  assert.equal(messages.length,4);
  assert.equal(messages[3][0],b.sub.endpoint);
  await request('unsubscribe',b.sub);
  assert.equal(again.enabled,false);
  assert.equal(box.start().enabled,false);
});

test('expired endpoints are pruned, transient failures and invalid requests are isolated',async t=>{
  let status=500;
  const box=fixture(async()=>new Response('',{status}));
  t.after(box.close);
  const {sub}=subscription();
  const {publicKey}=await box.call();
  assert.equal((await box.call('subscribe',{},publicKey)).code,400);
  await box.call('subscribe',sub,publicKey);
  assert.equal((await box.call('test',sub)).code,502);
  assert.equal(box.push.enabled,true);
  status=410;
  box.push.notify('term:12','failed');
  await new Promise(r=>setImmediate(r));
  assert.equal(box.start().enabled,false);
});
