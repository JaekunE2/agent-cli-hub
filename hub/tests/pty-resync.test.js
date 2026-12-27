'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const sync=require('../pty-resync');
test('reconnected PTY sends only the delta and records missed exit once',()=>{
  const frames=[],writes=[];
  const t={buf:'abc',outputEnd:45,meta:{},exited:null,lastInputAt:10,
    clients:new Set([{send(){throw Error('closed');}},{send:s=>frames.push(JSON.parse(s))}]),
    vt:{write(s,done){writes.push(s);done();},resize(){}}};
  let exits=0;
  for(let i=0;i<2;i++)sync(t,{exited:0},'abcdef',()=>exits++);
  assert.deepEqual(writes,['def']);
  assert.deepEqual(frames.map(x=>x.type),['data','exit']);
  assert.equal(t.outputEnd,48);
  assert.equal(exits,1);
  assert.equal(t.lastInputAt,10);
  sync(t,{cols:80,rows:40},'new',()=>exits++);
  assert.ok(t.outputEnd-t.buf.length>48);
  assert.equal(writes[1],'\x1bcnew');
  assert.equal(t.cols,80);
});
