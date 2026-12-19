'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const watch=require('../plugins/mobile-web/push-terms');
function trace(agent='codex'){
  let at=100_000;
  const events=[];
  const t={id:'1',agent,startedAt:10,exited:null,status:'idle',lastInputAt:3000};
  const sample=watch((item,status)=>events.push(status));
  const tick=patch=>sample([Object.assign(t,patch)],at+=2500);
  return {events,tick};
}

test('no old events or flicker, short completed turns, late stops and rapid approval stay distinct',()=>{
  const {events,tick}=trace();
  tick({turnEndedAt:5000});
  tick(); tick();
  tick({status:'busy',turnEndedAt:0});
  tick({status:'idle'});
  tick({status:'busy'});
  assert.deepEqual(events,[]);
  tick({startupBlock:'permission',startupHandling:true});
  tick({startupHandling:false});
  tick();
  tick({startupBlock:null,status:'busy'});
  tick({status:'idle',turnEndedAt:127000});
  tick({turnStoppedAt:128000});
  tick(); tick();
  tick({lastInputAt:137000,turnEndedAt:139000,turnStoppedAt:0});
  tick(); tick();
  assert.deepEqual(events,['waiting','stopped','done']);
});

test('ignores initial redraw, restoring and internal sessions, but reports errors during work',()=>{
  const {events,tick}=trace('agy');
  tick({startedAt:100000,lastInputAt:100000,status:'busy'});
  tick({status:'idle'});tick();
  tick({restoring:true,status:'busy'});tick({restoring:false,status:'idle'});tick();
  tick({projectTask:{},status:'busy'});tick({status:'idle'});tick();
  tick({projectTask:null,lastResizeAt:124900,status:'busy'});tick({status:'idle'});tick();
  assert.deepEqual(events,[]);
  tick({status:'busy',lastInputAt:132000});
  tick({status:'exited',exited:1});tick();
  assert.deepEqual(events,['failed']);
});

test('Claude completion between samples only emits once for a fresh prompt',()=>{
  const {events,tick}=trace('claude');
  tick({reply:'old',replyAt:0});
  tick({reply:'other-old',replyAt:2000});tick();
  assert.deepEqual(events,[]);
  tick({reply:'new',replyAt:109000});tick();tick();
  assert.deepEqual(events,['done']);
});

test('an approval or selection pauses completion until work resumes, resize noise cannot complete twice',()=>{
  const {events,tick}=trace('claude');
  tick({status:'busy'});
  tick({status:'idle',responseKind:'approval'}); tick();
  tick({responseKind:''});tick();
  tick({status:'busy',lastInputAt:115000});tick({status:'idle'});tick();
  tick({status:'busy'});tick({status:'idle'});tick();
  assert.deepEqual(events,['waiting','done']);
});
