'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createVerification } = require('../project-check-review');
const { reviewGate } = require('../project-review-gate');

test('a failed project test overrides reviewer approval and records elapsed time', async () => {
  const run = {};
  const hub = { preReviewChecks: () => ({ ran: true, ok: false, command: 'fixture', exitCode: 1 }) };
  await assert.rejects(reviewGate({ hub, project: {}, task: {}, run, shared: {}, update() {},
    inspect: () => ({ verdict: 'APPROVE' }) }), { code: 'REVIEW_TEST_FAILED' });
  assert.equal(run.test.ok, false);
  assert.ok(run.test.finishedAt >= run.test.startedAt);
});

test('review invalidates a changed file even when the reviewer and the test passed', async t => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-gate-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const file = path.join(cwd, 'main.js');
  fs.writeFileSync(file, 'original');
  const project = { id: 'p', tasks: [] };
  const task = { checks: ['[main.js] Has original value'], writePaths: ['main.js'] };
  const run = { verification: createVerification(project, task) };
  const inspect = rows => {
    fs.writeFileSync(file, 'new');
    return { verdict: 'APPROVE', checks: rows.map(r => ({ id: r.id, verdict: 'APPROVE', reason: 'yes' })) };
  };
  await assert.rejects(reviewGate({ hub: {}, project, task, run, cwd, shared: {}, inspect,
    git: () => ({ ok: true, stdout: 'a'.repeat(40) }), update() {}, test: () => ({ ran: true, ok: true }),
  }), { code: 'REVIEW_WORKSPACE_CHANGED' });
});

test('test errors wait for all file readers before propagating', async () => {
  const project = { id: 'early-test' };
  const verification = { groups: 1, items: [{ id: 1, file: 'x', text: 'read' }] };
  let read = false;
  await assert.rejects(reviewGate({ hub: {}, project, task: {}, run: { verification }, shared: {}, update() {},
    test: async () => { throw new Error('test unavailable'); },
    inspect: async () => {
      await new Promise(r => setImmediate(r));
      read = true;
      return { verdict: 'APPROVE', checks: [{ id: 1, verdict: 'APPROVE', reason: 'checked' }] };
    },
  }), /test unavailable/);
  assert.equal(read, true);
});

test('a board edit cannot enqueue an arbitrary retry, replace its instructions or pick a Git worktree', () => {
  const { boardTasks } = require('../project-board-input');
  const submitted = { id: 'a', stage: 'review', reviewStatus: 'retry-queued', reviewNote: 'new', worktreePath: 'other' };
  assert.equal(boardTasks([submitted])[0].reviewStatus, undefined);
  const previous = { tasks: [{ ...submitted, reviewNote: 'original', worktreePath: 'saved' }] };
  const [task] = boardTasks([submitted], previous);
  assert.equal(task.reviewNote, 'original');
  assert.equal(task.worktreePath, 'saved');
});
