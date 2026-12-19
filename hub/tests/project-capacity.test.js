'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { checkAutopilotCompletions, completeAutopilotTask, runProjectAutopilot } = require('../project-autopilot');

test('two rejections while slots refill queue durably and resume only once per free slot', async t => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-cap-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const file = path.join(cwd, 'projects.json');
  const load = () => require('../projects')(file);
  const projects = load();
  const ids = ['one', 'two', 'three', 'four'];
  const p = projects.save({ name: 'test', cwd, termIds: [], goal: '', maxConcurrent: 2, autopilot: true,
    tasks: ids.map(id => ({ id, title: id, detail: '', termId: '', kind: 'dev', after: [], stage: 'doing' })) });
  const calls = [];
  const hub = { projects, terms: new Map(),
    startProjectTaskById: async (_, id, opts) => { assert.match(opts.rawPrompt, /fix/); calls.push(id); return { id }; },
    reviewTask: async () => ({ verdict: 'REJECT', reason: 'fix' }) };
  const tasks = () => hub.projects.list()[0].tasks;
  const count = () => tasks().filter(t => t.stage === 'doing').length;
  const pending = ids.slice(0, 2).map(id => completeAutopilotTask(hub, p.id, id));
  assert.equal(count(), 2);
  await Promise.all(pending);
  assert.equal(count(), 2);
  assert.deepEqual(calls, []);
  hub.projects = load();
  assert.ok(tasks().slice(0, 2).every(t => t.reviewStatus === 'retry-queued' && !t.retryCount));
  for (const id of ids.slice(2)) {
    hub.projects.save({ ...hub.projects.list()[0], tasks: tasks().map(t => t.id === id ? { ...t, stage: 'done' } : t) });
    const poll = await checkAutopilotCompletions(hub);
    await Promise.all([...poll.map(q => q.promise), runProjectAutopilot(hub, p.id)]);
    assert.equal(count(), 2);
  }
  assert.deepEqual(calls, ids.slice(0, 2));
  assert.ok(tasks().slice(0, 2).every(t => t.retryCount === 1 && t.stage === 'doing'));
});
