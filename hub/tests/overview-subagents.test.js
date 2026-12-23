'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createSubagentSummary}=require('../subagent-monitor');

test('overview defers and coalesces agent history reads, and isolates reused IDs',async t=>{
  const a={id:'7',exited:null}, b={id:'8',exited:null};
  const hub={terms:new Map([[a.id,a],[b.id,b]])};
  const calls=[];
  const summary=createSubagentSummary(hub,(_,q)=>{
    calls.push(q.termId);
    return [{status:'running'},{status:'done'}];
  });
  let now=50000;
  t.mock.method(Date,'now',()=>now);
  for(let i=0;i<50;i++)assert.equal(summary(a),undefined);
  summary(b);
  b.exited=0;
  assert.equal(calls.length,0);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,['7']);
  assert.deepEqual(summary(a),{running:1,total:2});
  await new Promise(resolve=>setTimeout(resolve,40));
  assert.deepEqual(calls,['7']);
  now+=3500;
  assert.deepEqual(summary(a,true),{running:1,total:2});
  const replacement={id:'7',exited:null};
  hub.terms.set('7',replacement);
  assert.equal(summary(replacement),undefined);
  await new Promise(resolve=>setImmediate(resolve));
  for(let i=0;i<20 && calls.length<2;i++)await new Promise(resolve=>setTimeout(resolve,15));
  assert.deepEqual(calls,['7','7']);
  assert.deepEqual(summary(replacement),{running:1,total:2});
});
