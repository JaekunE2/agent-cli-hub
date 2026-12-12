'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('./schedule-link-fixture.cjs');

test('remote history and alerts share only recognized app failure categories', () => {
  const { runView }=require('../schedule-api-view');
  const { appFailure }=require('../schedule-app-failure');
  const row={id:'r',status:'failed',scheduleId:'s',reason:'APP_FAILED',targetSnapshot:{appId:'demo'},
    errorSummary:appFailure({stderr:'private detail: 429'}),createdAt:'1'};
  const alert=()=>require('../schedule-attention')({schedules:[{id:'s',state:'active'}],runs:[row]})[0];
  assert.match(alert().reason,/한도/);
  assert.equal(runView(row,false).failureHint,alert().reason);
  row.errorSummary='private detail: 429';
  assert.equal(runView(row,false).failureHint,undefined);
  assert.doesNotMatch(JSON.stringify([alert(),runView(row,false)]),/private detail/);
});

test('busy reservation persists through restart and launches once after release', async t => {
  let busy = true;
  const f = fixture(t, () => busy);
  await f.add('a');
  await f.tick(60000);
  const [pending] = f.runs();
  assert.equal(pending.status, 'queued');
  assert.equal(pending.reason, 'APP_BUSY');
  f.reopen();
  busy = false;
  await f.tick(4000);
  assert.deepEqual(f.starts, []);
  await f.tick(1000);
  await f.tick();
  assert.deepEqual(f.starts, ['a']);
  assert.equal(f.runs()[0].id, pending.id);
});

test('bounded wait does not retry a manual command or replay a stale slot', async t => {
  let busy = true;
  const f = fixture(t, () => busy);
  const a = await f.add('a');
  await f.run(a);
  assert.equal(f.runs()[0].status, 'skipped');
  for (const ms of [60000,5000,15000,25000]) await f.tick(ms);
  assert.equal(f.runs()[0].status, 'skipped');
  assert.equal(f.runs()[0].busyChecks, 3);
  await f.tick(15000);
  busy = false;
  await f.tick(56000);
  assert.equal(f.runs()[0].status, 'skipped');
  assert.deepEqual(f.starts, []);
});

test('only active current revisions count and a success resets the acknowledgement', () => {
  const attention = require('../schedule-attention');
  const input = {schedules:[{id:'s',revision:2,state:'active',name:'a'}],runs:[]};
  function push(id, status, revision=2) {
    input.runs.unshift({id,createdAt:id,scheduleId:'s',scheduleRevision:revision,status});
    return attention(input);
  }
  assert.equal(push('1','failed',1).length,0);
  assert.equal(push('2','failed')[0].event,'2');
  assert.match(push('3','failed')[0].reason,/2회/);
  assert.equal(push('4','skipped')[0].event,'2');
  assert.equal(push('5','succeeded').length,0);
  assert.equal(push('6','failed')[0].event,'6');
  input.schedules[0].state='paused';
  assert.deepEqual(attention(input),[]);
});
