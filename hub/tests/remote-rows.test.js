'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');

test('only equal rows from the same scope survive reordering, changes, eviction and deletion',()=>{
  const pack=require('../remote-rows')();
  for(const field of ['messages','sessions','projects','terms']){
    const old=[{n:1},{n:2},{n:3}];
    const rows=(scope,previous,items=old)=>pack({[field]:items},scope,[field],previous);
    assert.deepEqual(rows('a',null),{[field]:old});
    const a=rows('a','new');
    assert.deepEqual(rows('a',a.rowRevision,[old[2],{n:4},old[0]])[field],[2,{n:4},0]);
    assert.deepEqual(rows('b',a.rowRevision)[field],old);
    for(let i=0;i<50;i++) rows('other'+i,'new');
    assert.deepEqual(rows('a',a.rowRevision)[field],old);
  }
});

test('terminal feed sends a suffix only within the same input and resends replacements',async()=>{
  const {EventEmitter}=require('node:events');
  const {once}=require('node:events');
  const ws=Object.assign(new EventEmitter(),{readyState:1,send:s=>ws.emit('sent',JSON.parse(s))});
  let parse,text='가';
  const term={id:'1',exited:null,lastInputAt:1,startedAt:42,vt:{
    onWriteParsed:fn=>{parse=fn;return {dispose(){parse=null;}}}
  }};
  const wait=async()=>{parse();return (await once(ws,'sent'))[0]};
  require('../terminal-answer').subscribe({
    terms:new Map([['1',term]]),agentOf:()=>'codex',readTerm:()=>['• '+text],
  },term,ws,new URL('http://localhost/?start=42&delta=1'));
  assert.equal((await wait()).text,'가');
  text+='나다';
  assert.deepEqual(await wait(),{type:'answer',at:1,offset:1,delta:'나다'});
  text='수정';
  assert.equal((await wait()).text,'수정');
  term.lastInputAt=2;
  text+='됨';
  assert.equal((await wait()).text,'수정됨');
  ws.emit('close');
  assert.equal(parse,null);
});
