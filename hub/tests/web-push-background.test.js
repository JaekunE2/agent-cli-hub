'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {fixture,subscription}=require('./web-push-fixture');
const {watchHubEvents}=require('../hub-event-sampling');

test('without any open pages, subscribed devices get only new terminal changes without GPU polling',async t=>{
  let sample;
  t.mock.method(global,'setInterval',fn=>{sample=fn;return {unref(){}};});
  const terminal={agent:'codex',id:'4',startedAt:500,status:'idle',lastInputAt:510,turnEndedAt:550,exited:null};
  const internal={...terminal,id:'6',meta:{appId:'internal'}};
  let reads=0;
  const hub={terms:new Map([['4',terminal],['6',internal]]),
    termInfo:t=>{reads++;return {...t};},termSessionId:t=>'demo-'+t.id};
  const device=subscription(),messages=[];
  const box=fixture(async(_,req)=>{
    messages.push(device.decrypt(req.body));
    return new Response('',{status:201});
  },hub);
  t.after(box.close);
  watchHubEvents({events:{hasClients:()=>false},notify:{enabled:false},push:box.push,
    overview:assert.fail,gpu:assert.fail,recent:assert.fail});
  await sample();
  assert.equal(reads,0);
  const {publicKey}=await box.call();
  await box.call('subscribe',device.sub,publicKey);
  await sample();
  assert.equal(reads,2);
  assert.deepEqual(messages,[]);
  terminal.status=internal.status='busy';
  await sample();
  terminal.status=internal.status='idle';
  await sample();await sample();
  assert.deepEqual(messages,[{agent:'codex',target:'term:4',status:'done'}]);
  await box.call('unsubscribe',device.sub);
  const before=reads;
  await sample();assert.equal(reads,before);
});

test('new terminal born and finished between ticks is detected, old history stays quiet',()=>{
  const seen=[];
  const sample=require('../plugins/mobile-web/push-terms')((t,outcome)=>seen.push([t.id,outcome]));
  sample([],10000);
  const terms=[1,2].map(id=>({id,agent:'codex',startedAt:id*6000,turnEndedAt:id*6100,status:'idle',exited:null}));
  sample(terms,12500);
  sample(terms,15000);
  sample(terms,17500);
  assert.deepEqual(seen,[[2,'done']]);
});
