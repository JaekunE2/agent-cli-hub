'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const batch=require('../review-batch');
test('비교 결과는 요청 순서와 관계없이 원래 세션으로 한 번만 돌아간다',async()=>{
  const calls=[];
  const register=batch(async(t,q,r)=>{calls.push([t.term.id,q,r]);return 'queued'});
  const target={term:{id:'1'},binding:{startedAt:10}};
  const spec={compareId:'cmp-1',reviewCount:2,expectedStartedAt:10};
  const a=register(target,'question',spec),b=register(target,'question',spec);
  assert.equal(await b({id:'b',reply:'B'}),'collecting');
  assert.equal(calls.length,0);
  assert.equal(await a({id:'a',reply:'A'}),'queued');
  await a({id:'a',reply:'A'});
  assert.deepEqual(calls,[['1','question',[{id:'b',reply:'B'},{id:'a',reply:'A'}]]]);
  assert.equal(register(target,'question',{...spec,expectedStartedAt:9}),undefined);
});
test('취소된 결과를 제외하고 부분 성공만 반환',async()=>{
  const calls=[];
  const register=batch(async(t,q,rows)=>{calls.push(rows);return 'queued'});
  const spec={compareId:'cmp-2',reviewCount:2,expectedStartedAt:1};
  const req=()=>register({term:{id:'5'},binding:{startedAt:1}},'question',spec);
  const a=req(),b=req();
  await a({id:'a',reply:'one'});
  await b();
  assert.deepEqual(calls,[[{id:'a',reply:'one'}]]);
});
