'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const diagnose=require('../dots-diagnostics');

test('one transient connection error is quiet but persistent failure and recovery are recorded',async()=>{
  const records=[];
  const monitor=require('../chbook-monitor')({appsMod:()=>({})},{record:r=>records.push(r)});
  const tick=error=>monitor.inspectRelay(async()=>({connection:{at:Date.now(),error}}));
  await tick('startup');
  assert.equal(records.length,0);
  await tick('');
  await tick('failed');
  assert.equal(records.some(r=>r.failed),false);
  await tick('failed');
  await tick('failed');
  await tick('');
  assert.deepEqual(records.map(r=>r.failed),[false,true,false]);
  await monitor.inspectRelay(async()=>({connection:{at:Date.now(),error:'failed'},threads:[{state:'paused_delivery'}]}));
  assert.equal(records.at(-1).failed,true);
});

test('relay monitor detects a vanished process after two checks and respects stop',async()=>{
  const run={runId:'a',status:'ok',actionId:'start'};
  const records=[];
  const monitor=require('../chbook-monitor')({appsMod:()=>({latestRun:()=>run})},{record:r=>records.push(r)});
  const down=async()=>({offline:true});
  await monitor.inspectRelay(down);
  assert.equal(records.length,0);
  await monitor.inspectRelay(down);
  await monitor.inspectRelay(down);
  assert.equal(records.length,1);
  assert.equal(records[0].code,'RELAY_OFFLINE');
  await monitor.inspectRelay(async()=>({connection:{at:Date.now()}}));
  assert.equal(records[1].failed,false);
  run.actionId='stop';
  await monitor.inspectRelay(down);
  await monitor.inspectRelay(down);
  assert.equal(records.length,2);
});

test('read-only diagnostic returns counts without content even while relay is offline',async()=>{
  const hub={port:5555,token:'fixture',dots:{getMessages:async()=>({ok:true,messages:['sensitive']})},
    appsMod:()=>({loadStore:()=>({apps:[{id:'dots-relay'}]})})};
  const requests=[];
  const report=await diagnose(hub,async(url,options)=>{
    requests.push([url,options]);
    if(url.endsWith('/health'))throw Error('offline',{cause:{code:'ECONNREFUSED'}});
    return {ok:true,json:async()=>({items:[{text:'sensitive'}],loginUrl:'sensitive',listening:false})};
  });
  assert.ok(requests.every(([,o])=>!o.body && o.redirect==='error'));
  assert.equal(requests.filter(([,o])=>o.headers?.['x-token']).length,1);
  assert.doesNotMatch(JSON.stringify(report),/sensitive/);
  assert.match(report.pickle,/1건 조회 · 외부 수신 꺼짐/);
  assert.equal(report.relay,'꺼짐');
});
