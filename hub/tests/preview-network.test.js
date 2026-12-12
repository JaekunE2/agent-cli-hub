'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const watch=require('../preview-network');
const origin='http://127.0.0.1:11000';
const request=(method='POST',url=origin+'/hidden?private')=>({url:()=>url,method:()=>method,resourceType:()=>'fetch'});
test('request traces exclude other origins and data, match each action and reset at a device boundary',()=>{
  const page=new EventEmitter(),net=watch(page,{origin});
  const old=request();
  page.emit('request',old);
  net.reset();
  page.emit('requestfailed',old);
  page.emit('request',request('GET','https://elsewhere.invalid'));
  assert.deepEqual(net.snapshot(),[]);
  net.step(2);
  const post=request();
  page.emit('request',post);
  const before=net.snapshot();
  page.emit('response',{request:()=>post,status:()=>503});
  page.emit('requestfinished',post);
  const [row]=net.snapshot();
  assert.equal(before[0].status,'pending');
  assert.equal(row.status,503);
  assert.equal(row.step,2);
  assert.equal(row.method,'POST');
  assert.ok(row.ms>=0);
  for(let i=0;i<40;i++){
    const r=request('PRIVATE');
    page.emit('request',r);
    page.emit('requestfailed',r);
  }
  assert.equal(net.snapshot().length,32);
  assert.doesNotMatch(JSON.stringify(net.snapshot()),/hidden|private/i);
  assert.equal(net.snapshot()[0].status,'failed');
});
test('waits through chained requests',async()=>{
  const page=new EventEmitter(),net=watch(page,{origin});
  const a=request(),b=request();
  page.emit('request',a);
  setTimeout(()=>{
    page.emit('requestfailed',a);
    page.emit('request',b);
    setTimeout(()=>page.emit('requestfailed',b),160);
  },30);
  await net.settle();
  assert.deepEqual(net.snapshot().map(r=>r.status),['failed','failed']);
});
