'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');

test('relay recovery requires consent, stable target and two confirmed offline checks',async t=>{
  const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'relay-watch-'));
  fs.mkdirSync(path.join(baseDir,'data'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const jobs=[],latest={actionId:'start',status:'ok',runId:'a'};
  const action={kind:'command',cmd:'node launch.js'},app={id:'dots-relay'};
  let key='a',busy=false;
  const hub={baseDir,dots:{relayTargetKey:()=>key},appsMod:()=>({
    latestRun:()=>latest,scheduleAction:()=>({action,app,busy}),
    appScheduleRunner:{start:async job=>jobs.push(job)}
  })};
  const setup=()=>{
    hub.dotsRecovery=require('../dots-recovery')(hub);
    return require('../chbook-monitor')(hub,{record(){}});
  };
  let monitor=setup();
  const tick=()=>monitor.inspectRelay(async()=>({offline:true}));
  await tick();await tick();
  assert.equal(jobs.length,0);
  hub.dotsRecovery.configure(true);
  monitor=setup();
  latest.actionId='stop';
  await tick();await tick();
  latest.actionId='start';
  key='b';
  await tick();await tick();
  assert.equal(hub.dotsRecovery.status().changed,true);
  key='a';
  busy=true;
  await tick();busy=false;
  await monitor.inspectRelay(async()=>({paused:true}));
  await tick();
  await monitor.inspectRelay(async()=>{throw Error('timeout');});
  await tick();
  assert.equal(jobs.length,0);
  await tick();
  assert.deepEqual(jobs[0].target,{appId:app.id,actionId:'start'});
  latest.runId='b';
  monitor=setup();
  await tick();await tick();
  assert.equal(jobs.length,1);
  action.cmd='changed';
  assert.equal(hub.dotsRecovery.status().changed,true);
  assert.throws(()=>hub.dotsRecovery.configure(true));
  assert.deepEqual(hub.dotsRecovery.configure(false),{enabled:false});
});
