'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { completeAutopilotTask } = require('../project-autopilot');

function fixture(t, fallbacks) {
  const baseDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-review-selection-'));
  t.after(() => fs.rmSync(baseDir, { recursive: true, force: true }));
  const projects = require('../projects')(path.join(baseDir, 'board.json'));
  const { id } = projects.save({ name: 'review', goal: '', cwd: baseDir, termIds: [], autopilot: true, agent: 'cursor',
    reviewSettings: { source: 'task', autoFallback: false, fallbacks },
    tasks: [{ id: 'a', title: 'Build', detail: '', termId: '', after: [], kind: 'dev', stage: 'doing' }] });
  const calls = [];
  const hub = { projects, baseDir, terms: new Map(), preReviewChecks: () => ({ ran: false }),
    projectAccounts: { resolve(agent) { calls.push(agent); throw Error('No live CLI in tests'); } } };
  return { hub, calls, task: () => projects.list()[0].tasks[0], review: () => completeAutopilotTask(hub, id, 'a') };
}

test('an unsupported review selection never launches or looks up another provider', async t => {
  const { calls, task, review } = fixture(t, []);
  const result = await review();
  assert.match(result.error, /자동 검토를 지원하지 않습니다/);
  assert.equal(result.reReviewScheduled, false);
  assert.equal(task().reviewPaused, true);
  assert.equal(task().reviewExecution.agent, 'cursor');
  assert.deepEqual(calls, []);
});

test('an unsupported reviewer only falls back to the user-selected API', async t => {
  const api = { agent: 'local', model: 'local-model', serverId: 'test', effort: 'auto' };
  const { hub, calls, task, review } = fixture(t, [api]);
  hub.reviewRetryDelayMs = 0;
  hub.reviewTask = async (_project, _task, selected) => {
    calls.push(selected);
    return { verdict: 'APPROVE' };
  };
  assert.equal((await review()).reReviewScheduled, true);
  for (let i = 0; i < 100 && task().stage !== 'done'; i++) await new Promise(r => setTimeout(r, 20));
  assert.equal(task().stage, 'done');
  assert.deepEqual(calls, [api]);
});
