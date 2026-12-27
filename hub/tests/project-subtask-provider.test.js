'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readSubtasks } = require('../project-plan');
const { settings, parent, plan } = require('./project-subtask-cases.cjs');

test('children inherit CLI and scope', () => {
  const task = { ...parent, agent: 'claude', account: 'abc', model: 'opus', effort: 'high' };
  const data = plan();
  const read = () => readSubtasks(JSON.stringify(data), { name: 'Demo', cwd: '.', goal: '', tasks: [task] }, task);
  const [child] = read();
  for (const key of ['agent', 'account', 'model', 'effort']) assert.equal(child[key], task[key]);
  data.tasks[0].writePaths = ['outside.js'];
  assert.throws(read, /담당/);
});

test('children of a project CLI card stay on CLI when the new card default is an API', () => {
  const p = { name: 'demo', cwd: '.', goal: '', tasks: [parent], execution: { card: settings } };
  const [child] = readSubtasks(JSON.stringify(plan()), p, parent);
  assert.equal(child.apiExecution, null);
});
