'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cliFailure } = require('../cli-failure');
const { reviewTarget, nextReviewTarget } = require('../project-review-target');
const { validate } = require('../project-validation');
const { completeAutopilotTask } = require('../project-autopilot');

test('CLI errors distinguish quota, throttling, authentication, and unrelated output', () => {
  assert.equal(cliFailure('error: Individual quota reached. Resets in 50h.', '', 1).code, 'CLI_QUOTA_EXHAUSTED');
  assert.equal(cliFailure('error: HTTP 429 Too many requests', '', 1).code, 'CLI_RATE_LIMIT');
  assert.equal(cliFailure('error: invalid api key sk-12345678901234567890', '', 1).code, 'CLI_AUTH');
  assert.doesNotMatch(cliFailure('error: invalid api key sk-12345678901234567890', '', 1).message, /sk-123/);
  assert.equal(cliFailure('error: ENOENT', 'The source text contains quota and 429.', 1).code, 'CLI_FAILED');
});

const target = (agent, account = '', model = '') => ({ agent, account, model, effort: '' });
const reviewSettings = { source: 'task', autoFallback: false,
  fallbacks: [target('codex', 'api-token', 'gpt-other'), { agent: 'local', serverId: 'test', model: 'local-model', effort: 'auto' }] };

test('card execution overrides the common reviewer and ordered targets retain accounts and models', () => {
  const hub = { projectHarness: { get: () => ({ roles: { review: target('agy', '', 'gemini') } }) } };
  const project = { agent: 'codex', account: 'primary', model: 'gpt-primary', reviewSettings };
  const primary = reviewTarget(hub, project, {});
  assert.equal(primary.agent, 'codex');
  assert.equal(primary.account, 'primary');
  assert.equal(reviewTarget(hub, project, { agent: 'claude', account: 'custom', model: 'opus' }).model, 'opus');
  const second = nextReviewTarget(hub, project, {}, { target: primary });
  assert.deepEqual(second, reviewSettings.fallbacks[0]);
  const third = nextReviewTarget(hub, project, {}, { target: second, failedTargets: [primary] });
  assert.deepEqual(third, reviewSettings.fallbacks[1]);
  assert.equal(nextReviewTarget(hub, project, {}, { target: third, failedTargets: [primary, second] }), null);
});

test('validation preserves review order and rejects malformed execution settings', () => {
  const project = { name: 'Fixture', cwd: process.cwd(), goal: '', tasks: [], termIds: [], reviewSettings };
  assert.deepEqual(validate(project).reviewSettings, reviewSettings);
  assert.throws(() => validate({ ...project, reviewSettings: { ...reviewSettings, fallbacks: [{ agent: 'shell' }] } }));
});

test('a failed reviewer continues with the next configured account and approves without redoing development', async () => {
  let project = { id: 'fallback-policy', cwd: process.cwd(), agent: 'codex', model: 'gpt-primary', autopilot: true,
    reviewSettings, tasks: [{ id: 'task', title: 'Finished work', detail: '', stage: 'doing', kind: 'dev', after: [], lastOutput: 'Done' }] };
  const calls = [];
  const hub = { reviewRetryDelayMs: 0, terms: new Map(),
    projects: { list: () => [project], save: next => { project = next; return project; } },
    reviewTask: async (_p, _task, selected) => {
      calls.push(selected);
      if (calls.length === 1) throw cliFailure('error: Individual quota reached.', '', 1);
      return { verdict: 'APPROVE', reason: 'Independent review passed' };
    },
  };
  await completeAutopilotTask(hub, project.id, 'task');
  assert.equal(project.tasks[0].stage, 'review');
  for (let i = 0; i < 100 && project.tasks[0].stage !== 'done'; i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(project.tasks[0].stage, 'done');
  assert.equal(calls[0].agent, 'codex');
  assert.deepEqual(calls[1], reviewSettings.fallbacks[0]);
});

test('unavailable review infrastructure leaves finished development in the review stage', async () => {
  let project = { id: 'blocked-review', cwd: process.cwd(), agent: 'codex', autopilot: true,
    reviewSettings: { source: 'task', autoFallback: false, fallbacks: [] },
    tasks: [{ id: 'task', title: 'Done', stage: 'doing', kind: 'dev' }] };
  await completeAutopilotTask({
    terms: new Map(), projects: { list: () => [project], save: next => { project = next; } },
    reviewTask: async () => { throw cliFailure('error: Individual quota reached.', '', 1); },
  }, project.id, 'task');
  assert.equal(project.tasks[0].stage, 'review');
  assert.equal(project.tasks[0].reviewStatus, 'error');
  assert.equal(project.tasks[0].reviewPaused, true);
});

test('a reviewer unable to inspect uses the configured fallback without rejecting development', async () => {
  let project = { id: 'unverified-review', cwd: process.cwd(), agent: 'codex', autopilot: true,
    reviewSettings: { source: 'task', autoFallback: false, fallbacks: [reviewSettings.fallbacks[1]] },
    tasks: [{ id: 'task', title: 'Finished work', stage: 'doing', kind: 'dev' }] };
  const calls = [], stages = [];
  await completeAutopilotTask({ reviewRetryDelayMs: 0, terms: new Map(),
    projects: { list: () => [project], save: next => { project = next; stages.push(next.tasks[0].stage); } },
    reviewTask: async (_project, _task, selected) => {
      calls.push(selected);
      return calls.length === 1 ? { verdict: 'UNVERIFIED', reason: 'Reviewer shell unavailable' }
        : { verdict: 'APPROVE', reason: 'Inspected with alternate reviewer' };
    },
  }, project.id, 'task');
  for (let i = 0; i < 100 && project.tasks[0].stage !== 'done'; i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(project.tasks[0].stage, 'done');
  assert.deepEqual(calls.map(call => call.agent), ['codex', 'local']);
  assert.equal(stages.includes('doing'), false);
});
