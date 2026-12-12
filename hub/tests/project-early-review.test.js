'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const fixture = require('./project-early-fixture');
const approved = rows => ({ verdict: 'APPROVE', reason: 'ok',
  checks: rows.map(({ id }) => ({ id, verdict: 'APPROVE', reason: 'read file' })) });

test('checks use private copies while writing, join live tests and invalidate only changed evidence',
  { timeout: 20000 }, async t => {
  const { hub, task, tree, put, poll, finish } = await fixture(t);
  const held = Promise.withResolvers(), gate = Promise.withResolvers();
  const started = Promise.withResolvers();
  const seen = [], copies = [];
  hub.reviewTask = async (_, card, target, rows) => {
    seen.push(...rows.map(r => r.id));
    if (card.worktreePath !== tree) {
      copies.push([card.worktreePath, fs.readdirSync(card.worktreePath).sort(), target.agent]);
      if (copies.length === 2) started.resolve();
      await held.promise;
    }
    return approved(rows);
  };
  hub.preReviewChecks = async () => { gate.resolve(); return { ran: true, ok: true }; };
  put('src/a.js'); put('b.js'); put('doc.txt');
  const checking = poll();
  await Promise.race([started.promise, checking]);
  assert.equal(task().stage, 'doing');
  assert.equal(task().earlyReview?.length, 2);
  assert.deepEqual(copies.map(c => c[1].join()).sort(), ['b.js', 'src']);
  assert.ok(copies.every(c => c[2] === 'codex'));
  put('b.js', 'updated');
  const completing = finish();
  await gate.promise;
  held.resolve();
  await checking;
  const result = await completing;
  assert.ok(result.mergePending, JSON.stringify(result));
  assert.deepEqual(seen.sort(), [1, 2, 2, 3]);
  assert.equal(task().checkResults[0].reused, true);
  await poll();
  assert.equal(task().stage, 'done');
  assert.ok(copies.every(c => !fs.existsSync(c[0])));
});

test('disabled checks and forged pre-approvals never run', async t => {
  const { hub, projects, task, put, poll } = await fixture(t);
  const p = projects.list()[0];
  projects.save({ ...p, earlyChecks: false, tasks: [{ ...task(), earlyReview: [{ ok: true }] }] });
  let calls = 0;
  hub.reviewTask = () => calls++;
  put('b.js');
  await poll();
  assert.equal(calls, 0);
  assert.equal(task().earlyReview, undefined);
});

test('a free slot checks later files only once', async t => {
  const { hub, projects, task, put, poll } = await fixture(t);
  projects.save({ ...projects.list()[0], maxConcurrent: 1 });
  const seen = [];
  hub.reviewTask = (_, card, target, rows) => {
    seen.push(...rows.map(row => row.id));
    return approved(rows);
  };
  put('src/a.js');
  await poll();
  assert.deepEqual(seen, [1]);
  put('b.js');
  await poll();
  await poll();
  assert.deepEqual(seen, [1, 2]);
  assert.equal(task().earlyReview.filter(group => group.ok).length, 2);
  assert.equal(task().stage, 'doing');
});
