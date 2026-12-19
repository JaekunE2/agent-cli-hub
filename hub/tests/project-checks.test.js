'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readLeaderPlan } = require('../project-plan');
const { createVerification, reviewChecks } = require('../project-check-review');
const project = { id: 'checks', name: 'Filter', cwd: process.cwd(), goal: 'test', taskSize: 'detailed', existingPlan: { tasks: [] } };
const task = { title: 'Search', detail: 'filter', after: [], kind: 'dev', checks: ['empty', 'edge', 'reset', 'page'] };
const reply = checks => ({ verdict: 'APPROVE', reason: 'ok', checks: checks.map(({ id }) => ({ id, verdict: 'APPROVE', reason: 'proof ' + id })) });

test('detailed plans preserve atomic checks and dependencies beyond twelve cards', () => {
  const cards = Array.from({ length: 19 }, (_, i) => ({ ...task, title: 'task' + i, after: i > 1 ? [1] : [] }));
  const read = () => readLeaderPlan(JSON.stringify({ intent: 'run', reply: 'start', tasks: cards }), project);
  const { tasks } = read();
  assert.equal(tasks.length, 19);
  assert.deepEqual(tasks[18].checks, task.checks);
  assert.deepEqual(tasks[18].after, [tasks[0].id]);
  for (const bad of [undefined, [], [' ', 'abc'], ['same', 'same'], ['a\nb'], ['x'.repeat(241)]]) {
    cards[1].checks = bad;
    assert.throws(read, /검증/);
  }
});

test('parallel reviewers share a cap and one rejected check prevents approval', async () => {
  let busy = 0, peak = 0;
  const inspect = async list => {
    peak = Math.max(peak, ++busy);
    await new Promise(setImmediate);
    busy--;
    const result = reply(list);
    if (list[0].id === 2) result.checks[0].verdict = 'REJECT';
    return result;
  };
  const results = await Promise.all([1, 2, 3].map(() =>
    reviewChecks(project, createVerification(project, task), inspect, () => {})));
  assert.equal(peak, 2);
  assert.ok(results.every(r => r.verdict === 'REJECT' && r.reason.includes('#2 edge')));
  assert.equal(createVerification({ maxConcurrent: 1 }, task).groups, 1);
});

test('incomplete evidence and repeated IDs cannot be treated as approval', async () => {
  for (const mutate of [r => r.checks.pop(), r => r.checks[1].id = r.checks[0].id, r => r.checks[0].reason = '']) {
    await assert.rejects(reviewChecks(project, createVerification(project, task), async batch => {
      const result = reply(batch);
      mutate(result);
      return result;
    }, () => {}), { code: 'REVIEW_INVALID_RESULT' });
  }
});
