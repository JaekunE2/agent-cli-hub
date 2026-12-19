'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pollEvents } = require('../schedule-events');
const { fixture } = require('./schedule-link-fixture.cjs');

test('old and uncertain results ignored, backlog processes one per parent across reload', async () => {
  const item = { id:'s', trigger:{ kind:'event', event:'failed', target:'p' }, overlap:'skip', revision:1 };
  const row = (id, reason = 'APP_FAILED') => ({ id, scheduleId:'p', status:'failed', reason });
  const data = { schedules:[item, { id:'p', trigger:{ kind:'event', event:'file' } }], runs:[row('old')] };
  const poll = initial => pollEvents(data.schedules[0], data, 1000, null, initial);
  await poll(true);
  data.runs.unshift(row('uncertain','TIMEOUT'), { ...row('retry'), retryOf:'old' }, row('second'), row('first'));
  await poll();
  data.schedules = structuredClone(data.schedules);
  await poll();
  assert.equal(data.runs[0].parentRunId, 'first');
  data.runs[0].status = 'succeeded';
  await poll();
  await poll();
  assert.deepEqual(data.runs.filter(r => r.scheduleId === 's').map(r => r.parentRunId), ['second','first']);
});

test('newer input invalidates a previously eligible failed step', async t => {
  const f = fixture(t);
  const a = await f.add('collect'), b = await f.add('summary', a);
  await f.run(a);
  await f.finish(f.runs()[0]);
  await f.finish(f.runs()[0], 'APP_FAILED');
  const [failed] = f.runs();
  assert.equal(failed.retryable, true);
  await f.run(a);
  await assert.rejects(f.run(b, failed), { code:'SCHEDULE_CONFLICT' });
});

test('failure cannot automatically repeat the same task even after an edit', async t => {
  const f = fixture(t);
  const a = await f.add('collect');
  const b = await f.add('notify', a, 'failed');
  await assert.rejects(f.engine.update(a.id, 1, { target:b.target }), { code:'INVALID_TRIGGER' });
});
