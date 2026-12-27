'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validate } = require('../project-validation');
const { findReadyTasks, runProjectAutopilot, attachProjectEvents } = require('../project-autopilot');

const card = (id, parentId, ...after) => ({ id, parentId, title: id, detail: '', stage: 'planned', after, termId: '' });
const project = (...tasks) => ({ id: 'test', cwd: process.cwd(), name: 'sample', autopilot: true, goal: '', termIds: [], tasks });

test('a nested card inherits external inputs but never its own rollup edge', () => {
  const p = validate(project(card('input'), card('root', '', 'input', 'sub'), card('sub','root'), card('leaf','sub')));
  assert.deepEqual(p.tasks.at(-1).prerequisites, ['input']);
  assert.deepEqual(findReadyTasks(p).map(t => t.id), ['input']);
  p.tasks[0].stage = 'done';
  assert.deepEqual(findReadyTasks(p).map(t => t.id), ['leaf']);
  p.tasks[1].reviewPaused = true;
  assert.deepEqual(findReadyTasks(p), []);
});

test('automatic rollups cannot deadlock with direct or inherited prerequisites', () => {
  assert.throws(() => validate(project(card('top'), card('sub','top','top'))), /순환/);
  assert.throws(() => validate(project(card('input','','sub'),card('top','','input'),card('sub','top'))), /순환/);
  assert.doesNotThrow(() => validate({ ...project(card('top'), card('sub','top','top')), autopilot: false }));
});

test('finished children trigger one parent review without a polling cycle or a second writer', async t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-parent-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const projects = require('../projects')(path.join(cwd, 'p.json'));
  const p = projects.save({ ...project(card('top'), { ...card('sub','top'), stage: 'done' }), id: undefined, cwd });
  let reviews = 0;
  const hub = { projects, baseDir: cwd, terms: new Map(), reviewTask() { reviews++; return { verdict: 'APPROVE' }; } };
  attachProjectEvents(hub);
  await runProjectAutopilot(hub, p.id);
  await runProjectAutopilot(hub, p.id);
  const end = Date.now() + 2500;
  while (projects.list()[0].tasks[0].stage !== 'done' && Date.now() < end) await new Promise(r => setTimeout(r, 20));
  assert.equal(projects.list()[0].tasks[0].stage, 'done');
  assert.equal(reviews, 1);
});
