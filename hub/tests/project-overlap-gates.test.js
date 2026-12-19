'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fixture = require('./project-early-fixture');

for (const changed of [false, true]) test('runtime checks do not queue behind ' + (changed ? 'obsolete' : 'unfinished') + ' file checks',
  { timeout: 18000 }, async t => {
    const { hub, task, tree, put, poll, finish } = await fixture(t);
    const started = Promise.withResolvers(), hold = Promise.withResolvers();
    const dynamic = Promise.withResolvers(), fresh = Promise.withResolvers();
    const seen = [];
    hub.reviewTask = async (_, card, target, batch) => {
      seen.push(...batch.map(r => r.id));
      if (card.worktreePath !== tree) {
        started.resolve();
        await hold.promise;
      } else {
        if (batch.some(r => r.id === 3)) dynamic.resolve();
        if (batch.some(r => r.id === 1)) fresh.resolve();
      }
      return { verdict: 'APPROVE', reason: 'ok', checks: batch.map(({ id }) => ({ id, verdict: 'APPROVE', reason: 'ok' })) };
    };
    put('src/a.js');
    const pending = poll();
    await Promise.race([started.promise, pending]);
    assert.equal(task().earlyReview?.length, 1);
    if (changed) put('src/a.js', 'revised');
    put('b.js');
    const review = finish();
    const timeout = setTimeout(() => {
      hold.resolve();
      dynamic.reject(new Error('runtime review was serialized'));
      fresh.resolve();
    }, 7000);
    try {
      await dynamic.promise;
      if (changed) await fresh.promise;
      assert.ok(seen.includes(3));
      assert.deepEqual(seen.sort(), changed ? [1, 1, 2, 3] : [1, 2, 3]);
    } finally {
      clearTimeout(timeout);
      hold.resolve();
      await Promise.all([review, pending]);
    }
    assert.equal(!!task().checkResults[0].reused, !changed);
    await poll();
    assert.equal(task().stage, 'done');
  });
