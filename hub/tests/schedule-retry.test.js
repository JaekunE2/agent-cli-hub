'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { fixture } = require('./schedule-link-fixture.cjs');
const conflict = { code:'SCHEDULE_CONFLICT' };

test('retry preserves provenance, replays once and triggers neither branch', async t => {
  const f = fixture(t);
  const a = await f.add('collect'), b = await f.add('summary', a);
  await f.add('check', b);
  await f.add('alert', b, 'failed');
  const { run } = await f.run(a);
  await f.finish(run);
  await f.finish(f.runs()[0], 'APP_FAILED');
  const [alert, failed] = f.runs();
  await f.finish(alert);
  assert.equal(failed.retryable, true);
  await assert.rejects(f.run(a, failed), conflict);
  const key = randomUUID();
  const [first, replay] = await Promise.all([f.run(b, failed, key), f.run(b, failed, key)]);
  assert.equal(replay.run.id, first.run.id);
  assert.equal(first.run.retryOf, failed.id);
  assert.equal(first.run.parentRunId, run.id);
  assert.deepEqual(first.run.eventData, failed.eventData);
  await assert.rejects(f.run(b, failed), conflict);
  await f.finish(first.run);
  f.reopen();
  assert.equal((await f.run(b, failed, key)).replayed, true);
  await assert.rejects(f.run(b, failed), conflict);
  await f.tick();
  assert.deepEqual(f.starts, ['collect','summary','alert','summary']);
});

test('unknown, timeout, verification-only and interrupted results are not retryable', async t => {
  const f = fixture(t), a = await f.add('collect');
  for (const reason of ['APP_FAILED','TIMEOUT','VERIFICATION_FAILED','VERIFICATION_UNCONFIRMED','CLI_FAILED','APP_INTERRUPTED']) {
    const { run } = await f.run(a);
    await f.finish(run, reason, { exitCode:null });
    assert.equal(f.runs()[0].retryable, undefined);
    await assert.rejects(f.run(a, run), conflict);
  }
  const { run } = await f.run(a);
  f.evidence.set(run.id, { state:'uncertain' });
  await f.tick();
  await assert.rejects(f.run(a, run), conflict);
  assert.equal(f.runs()[0].status, 'interrupted');
});
