'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const watch = require('../plugins/mobile-web/push-terms');

function run() {
  let now = 20_000;
  const term = {id:'1', agent:'claude', sessionId:'a', startedAt:10, lastInputAt:100, status:'idle', exited:null};
  const sent = [];
  const sample = watch((t,status)=>sent.push([t.sessionId,status]));
  const tick = patch=>sample([Object.assign(term,patch)],now+=1000);
  tick();
  return {sent,tick};
}

test('an older pending completion cannot mark the next input as sent',()=>{
  const {tick,sent}=run();
  tick({status:'busy',lastInputAt:21500});
  tick({status:'idle'});
  tick({lastInputAt:23500});
  assert.deepEqual(sent,[]);
  tick({status:'busy'});
  tick({status:'idle'});
  tick();
  assert.deepEqual(sent,[['a','done']]);
});

test('a CLI conversation switch drops the pending reply even on the same PTY',()=>{
  const {tick,sent}=run();
  tick({status:'busy',lastInputAt:21500});
  tick({status:'idle'});
  tick({sessionId:'b',reply:'old',replyAt:20000});
  tick();
  assert.deepEqual(sent,[]);
  tick({reply:'fresh',replyAt:25500});
  tick();
  assert.deepEqual(sent,[['b','done']]);
});

test('a late transcript must not repeat a completion already detected on screen',()=>{
  const {tick,sent}=run();
  tick({status:'busy',lastInputAt:21500});
  tick({status:'idle'});
  tick();
  tick({reply:'late',replyAt:21700});
  tick();
  assert.deepEqual(sent,[['a','done']]);
  tick({reply:'another',replyAt:26500});
  tick();
  assert.equal(sent.length,2);
});

test('successive approval prompts separated by input each notify once',()=>{
  const {tick,sent}=run();
  tick({responseKind:'approval'});
  tick();
  tick({lastInputAt:23800});
  tick();
  assert.deepEqual(sent,[['a','waiting'],['a','waiting']]);
});

test('learning the session ID keeps the first turn, and its late end marker is quiet',()=>{
  const {tick,sent}=run();
  tick({agent:'codex',startedAt:21500,sessionId:null,lastInputAt:21700,status:'busy'});
  tick({status:'idle'});
  tick({sessionId:'new'});
  assert.deepEqual(sent,[['new','done']]);
  tick({turnEndedAt:22900});
  tick();
  assert.equal(sent.length,1);
  tick({lastInputAt:26500,turnEndedAt:26700});
  tick();
  assert.equal(sent.length,2);
});
