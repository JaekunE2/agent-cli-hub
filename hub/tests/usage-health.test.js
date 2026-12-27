'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const monitor=require('../usage-health');

test('a 600ms response is healthy and concurrent probes share one request',async t=>{
  let requests=0;
  const server=require('node:http').createServer((req,res)=>{
    requests++;
    assert.equal(req.url,'/api/meta');
    setTimeout(()=>res.end(JSON.stringify({shareMode:false,readOnly:false})),600);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const health=monitor('http://127.0.0.1:'+server.address().port);
  assert.deepEqual(await Promise.all([health.check(),health.check(true)]),[true,true]);
  assert.equal(await health.check(),true);
  assert.equal(requests,1);
  assert.equal(health.current().state,'online');
});

test('only repeated connection refusals mark usage offline',async()=>{
  const replies=[], log=[];
  const health=monitor('http://127.0.0.1:4777',async()=>{
    const next=replies.shift();
    if(next==='timeout')throw Object.assign(Error(),{name:'TimeoutError'});
    if(next==='refused')throw Object.assign(Error(),{cause:{code:'ECONNREFUSED'}});
    return {ok:true,json:()=>next==='ok'?{shareMode:false,readOnly:false}:{}};
  },async()=>{},s=>log.push(s));
  for(const [a,b,expected] of [['timeout','ok','online'],['refused','ok','online'],
    ['timeout','timeout','delayed'],['refused','timeout','delayed'],
    ['timeout','refused','unknown'],['invalid','invalid','unexpected'],
    ['refused','refused','offline'],['refused','ok','online']]){
    replies.push(a,b);
    assert.equal(await health.check(true),expected==='online');
    assert.equal(health.current().state,expected);
    assert.ok(health.current().lastSuccess);
  }
  assert.equal(log.filter(s=>s.includes('status=offline')).length,1);
});
