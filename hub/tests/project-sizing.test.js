'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPlanPrompt, readPlan, readLeaderPlan } = require('../project-plan');
const { findReadyTasks } = require('../project-autopilot');
const { validate } = require('../project-validation');

const project = { name: 'search', cwd: process.cwd(), goal: 'filters', agent: 'claude', termIds: [], tasks: [] };
const task = (id, after = []) => ({ id, title: id, stage: 'planned', detail: 'check ' + id, after, termId: '', kind: 'dev' });

test('planning accepts one outcome, honours single mode and preserves genuine dependencies in parallel mode', () => {
  const one = { ...project, taskSize: 'single' };
  const parallel = { ...project, taskSize: 'parallel' };
  const tasks = [task('filters'), task('csv'), task('verify', [1, 2])];
  const raw = JSON.stringify({ intent: 'run', reply: 'ready', tasks });
  assert.equal(readPlan(JSON.stringify({ tasks: tasks.slice(0, 1) }), project).length, 1);
  assert.throws(() => readLeaderPlan(raw, one), /한 카드/);
  const cards = readPlan(raw, parallel);
  assert.deepEqual(cards[2].after, cards.slice(0, 2).map(t => t.id));
  assert.match(buildPlanPrompt(one, {}), /exactly one card/);
  assert.match(buildPlanPrompt(parallel, {}), /distinct write targets/);
  assert.deepEqual(cards.map(t => t.agent), ['', '', '']);
});

test('a split parent is not launched alongside children and its prerequisites are respected', () => {
  const tasks = [task('spec'), task('parent', ['spec']), ...['a', 'b'].map(id => ({ ...task(id), parentId: 'parent' }))];
  const ready = () => findReadyTasks({ tasks, autopilot: true }).map(t => t.id);
  assert.deepEqual(ready(), ['spec']);
  tasks[0].stage = 'done';
  assert.deepEqual(ready(), ['a', 'b']);
});

test('the concurrency limit is bounded and independent of the selected CLI', () => {
  for (const maxConcurrent of [0, 7, 1.5, '2']) assert.throws(() => validate({ ...project, maxConcurrent }));
  const settings = validate({ ...project, maxConcurrent: 4 });
  assert.equal(settings.maxConcurrent, 4);
  assert.equal(settings.agent, 'claude');
});
