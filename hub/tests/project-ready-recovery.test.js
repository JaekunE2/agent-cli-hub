'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { checkAutopilotCompletions } = require('../project-autopilot');

test('watcher picks up a persisted ready root and blocks a failed launch until explicit retry', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-ready-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = path.join(root, 'projects.json');
  const tasks = ['active', 'manual', 'paused'].map(id => ({ id, title: id, detail: '', stage: 'planned',
    after: [], termId: '', autoExclude: id === 'manual', reviewPaused: id === 'paused' }));
  const project = require('../projects')(store).save({ name: 'watch', cwd: root, termIds: [], goal: '', autopilot: true, tasks });
  assert.equal(project.tasks[0].timeline.at(-1).phase, 'ready');
  const calls = [];
  const hub = { terms: new Map(), projects: require('../projects')(store), startProjectTaskById(pid, id) {
    calls.push(id);
    return { error: 'Missing selected model' };
  } };
  for (let i = 0; i < 3; i++) await Promise.all((await checkAutopilotCompletions(hub)).map(j => j.promise));
  assert.deepEqual(calls, ['active']);
  const [active] = hub.projects.list()[0].tasks;
  assert.equal(active.launchBlock.message, 'Missing selected model');
  assert.equal(active.timeline.at(-1).phase, 'paused');
});

test('answer admission records a separate interval and late receipts cannot reopen a writer', t => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-reply-time-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const projects = require('../projects')(path.join(cwd, 'data.json'));
  const task = { id: 'a', title: 'a', detail: '', stage: 'doing', after: [], termId: '', reviewStatus: 'awaiting-input' };
  const p = projects.save({ name: 'p', cwd, goal: '', termIds: [], tasks: [task] },
    { taskRun: { taskId: 'a', run: { termId: 'term' } } });
  const mark = () => projects.markExecution({ projectId: p.id, taskId: 'a' }, 'term', 'reply-queued');
  assert.ok(mark());
  const saved = projects.save(projects.list()[0]);
  assert.equal(saved.tasks[0].timeline.at(-1).phase, 'reply-queued');
  require('../project-response').setWaiting({ projects }, saved, saved.tasks[0], '');
  assert.equal(mark(), false);
});
