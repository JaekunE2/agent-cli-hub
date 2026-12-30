'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const m={exports:{}};
process.dlopen(m,path.resolve(process.argv[2]||'dist/native-target/release/hub_core.dll'));
const {UsageClient}=m.exports;
require('./usage-fixture.cjs')(async(url,s)=>{
  const c=new UsageClient(url);
  assert(c.local());
  assert(!new UsageClient('disabled').local());
  const many=fn=>Promise.all(Array.from({length:16},fn));
  const report=async(force=false)=>JSON.parse(await c.report(force)).data;
  const check=async()=>JSON.parse(await c.check(false));
  assert((await many(check)).every(v=>v.ok));
  assert.equal(s.checks,1);
  s.invalid=true;
  assert.equal(JSON.parse(await c.check(true)).state,'unexpected');
  assert.equal(s.checks,3);
  assert((await many(()=>report(true))).every(v=>v.available));
  assert.equal(s.last,'/api/usage?force=1');
  const first=await report();
  assert.equal(first.accounts[0].meters[0].usedPercent,42);
  assert.doesNotMatch(JSON.stringify(first),/fake|private/);
  assert.equal(s.reports,1);
  s.bad=true;
  assert((await report(true)).stale);
  c.clear();
  assert.equal((await report()).available,false);
  s.bad=false;
  const accounts=async b=>JSON.parse(await c.accounts(JSON.stringify(b)));
  assert.doesNotMatch(JSON.stringify(await accounts()),/fake|private/);
  assert.equal((await accounts({action:'delete',id:'../'}))[0],400);
  let pending;
  const release=await new Promise(resolve=>{
    s.delay=resolve;
    pending=report(true);
  });
  s.delay=null;
  try{assert.deepEqual(await accounts({account:{id:'a'}}),[200,{ok:true}])}
  finally{release()}
  assert.equal((await pending).available,false);
  assert((await report()).available);
  assert.deepEqual(await accounts({action:'delete',id:'a'}),[200,{ok:true}]);
  assert((await report()).available);
  assert.equal(s.writes,2);
  assert.equal(s.reports,6);
  console.log('Native usage cache, concurrency, masking and account changes passed');
}).catch(e=>{console.error(e);process.exitCode=1});
