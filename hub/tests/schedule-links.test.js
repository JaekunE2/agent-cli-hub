'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fixture, after } = require('./schedule-link-fixture.cjs');

test('timer → summary → verification, one run per parent across restart', async t => {
  const f = fixture(t);
  const collect = await f.add('collect');
  const summary = await f.add('summary', collect);
  const check = await f.add('check', summary);
  await f.add('alert', summary, 'failed');
  await f.tick(60000);
  const [first] = f.runs();
  await f.finish(first);
  f.reopen();
  await f.tick();
  const [second] = f.runs();
  assert.equal(second.parentScheduleId, collect.id);
  assert.equal(second.parentRunId, first.id);
  assert.deepEqual(second.eventData.entries, [first.id]);
  await f.finish(second);
  const [third] = f.runs();
  assert.equal(third.scheduleId, check.id);
  assert.equal(third.parentRunId, second.id);
  await f.finish(third);
  f.reopen();
  await f.tick();
  assert.deepEqual(f.starts, ['collect','summary','check']);
});

test('edits reject self, indirect loops, duplicate subscriptions and missing sources', async t => {
  const f = fixture(t), e = f.engine;
  const a = await f.add('collect'), b = await f.add('summary', a);
  const c = await f.add('check', b);
  const invalid = { code:'INVALID_TRIGGER' };
  await assert.rejects(f.add('summary', a), invalid);
  await assert.rejects(f.add('summary', b, 'failed'), invalid);
  for (const parent of [a, c, { id:'missing' }]) {
    await assert.rejects(e.update(a.id, 1, { trigger:after(parent, 'failed') }), invalid);
  }
  await e.update(c.id, 1, { trigger:after(b,'failed') });
  await f.run(b);
  await f.finish(f.runs()[0], 'APP_FAILED');
  assert.deepEqual(f.starts, ['summary', 'check']);
  await e.archive(a.id, 1);
  await assert.rejects(f.add('other', a), invalid);
});

test('agent replies cannot loop through success or failure links', async t => {
  const e = fixture(t).engine;
  const save = (sessionId, trigger) => e.create({ name:'chat', activate:true, target:{ sessionId }, prompt:'test', trigger });
  const { item } = await save('b', { kind:'event', event:'agent', target:'a' });
  await assert.rejects(save('a', after(item)), { code:'INVALID_TRIGGER' });
});
