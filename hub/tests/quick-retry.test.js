'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const create=require('../quick-tunnel');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function fixture(t,probe=async()=>'',minutes=10){
  t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.now()});
  const children=[];
  const tunnel=create(new EventEmitter(),()=>{
    const child=new EventEmitter();
    child.stderr=new EventEmitter();
    children.push(child);
    return child;
  },probe);
  t.after(()=>tunnel.stop());
  tunnel.start(minutes);
  await tick();
  function limit(){
    const child=children.at(-1);
    child.emit('exit',1);
    child.stderr.emit('data','quick tunnel provisioning failed with status 429: [10000] Tunnelstore request failed');
    child.emit('close',1);
  }
  return {children,tunnel,limit};
}
test('429 backs off, waits for registration, starts duration after successful retry',async t=>{
  const {children,tunnel,limit}=await fixture(t);
  limit();
  assert.equal(tunnel.status().retryAt,Date.now()+60000);
  t.mock.timers.tick(59999);
  assert.equal(children.length,1);
  t.mock.timers.tick(1);
  const stream=children[1].stderr;
  stream.emit('data','https://retry-test.trycloudflare.com ');
  assert.equal(tunnel.status().state,'starting');
  stream.emit('data','Registered tunnel connection');
  await tick();
  assert.equal(tunnel.status().expires,Date.now()+600000);
});
test('stop cancels pending retry',async t=>{
  const {children,tunnel,limit}=await fixture(t);
  limit();
  tunnel.stop();
  t.mock.timers.tick(600000);
  assert.equal(children.length,1);
  assert.equal(tunnel.status().state,'off');
});
test('DNS failure hides the link and code until the login page responds',async t=>{
  let attempts=0;
  const {children,tunnel}=await fixture(t,async()=>attempts++?'':'DNS 조회 실패');
  children[0].stderr.emit('data','https://retry-test.trycloudflare.com Registered tunnel connection');
  await tick();
  assert.match(tunnel.status().checking,/DNS/);
  assert.equal(tunnel.status().url,undefined);
  assert.equal(tunnel.status().code,undefined);
  t.mock.timers.tick(10000);
  await tick();
  assert.equal(tunnel.status().state,'ready');
  assert.equal(tunnel.status().expires,Date.now()+600000);
});
test('stop during check cancels future checks',async t=>{
  let count=0;
  const {children,tunnel}=await fixture(t,async()=>{count++;return 'DNS'});
  children[0].stderr.emit('data','https://retry-test.trycloudflare.com Registered tunnel connection');
  await tick();
  tunnel.stop();
  t.mock.timers.tick(200000);
  assert.equal(count,1);
  assert.equal(tunnel.status().state,'off');
});
test('delayed DNS preserves the same hostname and process past ten minutes in manual mode',async t=>{
  let count=0;
  const {children,tunnel}=await fixture(t,async()=>count++<30?'DNS 조회 실패':'',0);
  children[0].stderr.emit('data','https://retry-test.trycloudflare.com Registered tunnel connection');
  await tick();
  for(let i=0;i<30;i++){
    assert.equal(tunnel.status().state,'starting');
    t.mock.timers.tick(i<12?10000:i<28?30000:60000);
    await tick();
  }
  assert.equal(tunnel.status().url,'https://retry-test.trycloudflare.com');
  assert.equal(tunnel.status().expires,null);
  assert.equal(children.length,1);
});
test('persistent limits back off and stop after three retries',async t=>{
  const {children,tunnel,limit}=await fixture(t);
  for(const delay of [60000,120000,240000]){
    limit();
    assert.equal(tunnel.status().retryAt,Date.now()+delay);
    t.mock.timers.tick(delay);
  }
  limit();
  assert.equal(children.length,4);
  assert.match(tunnel.status().issue,/429/);
});
