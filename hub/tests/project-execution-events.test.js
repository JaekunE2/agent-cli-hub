'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { executionEvents } = require('../project-execution-events');

const tick = () => new Promise(resolve => setImmediate(resolve));

test('capacity events coalesce, survive active dispatch and ignore stale API results', async () => {
  const launching = new Set(['p']);
  const launches = [];
  const theTask = { stage: 'doing', id: 't', lastRun: { apiChatId: 'c', apiAttemptId: 'new' } };
  let pending = Promise.resolve();
  const hub = { projects: { list: () => [{ id: 'p', tasks: [theTask] }] }, structuredChat: { wait: () => pending } };
  const events = executionEvents(hub, { launching, start: (_, id) => launches.push(id), busy: () => false,
    complete: () => assert.fail('stale completion') });
  events.watch('p', 't', { apiChatId: 'c', apiAttemptId: 'old' });
  pending = null;
  events.release('p'); events.release('p');
  await tick();
  assert.deepEqual(launches, []);
  launching.clear();
  events.launched('p'); events.launched('p');
  await tick();
  assert.deepEqual(launches, ['p']);
});

test('API completion starts one review without waiting for a polling cycle', async t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-evt-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const projects = require('../projects')(path.join(dir, 'p.json'));
  const apiExecution = { agent: 'local', serverId: 'default', model: 'fixture', effort: 'auto' };
  const p = projects.save({ name: 'Demo', cwd: dir, goal: '', termIds: [], autopilot: true,
    tasks: [{ id: 'a', title: 'inspect', stage: 'planned', after: [], termId: '', detail: '', apiExecution }] });
  let reviews = 0;
  const hub = { projects, terms: new Map(), baseDir: dir, reviewTask() {
    reviews++;
    return { verdict: 'APPROVE', reason: 'ok' };
  }, config: { llm: { url: 'http://127.0.0.1:1', model: 'fixture' } } };
  hub.structuredChat = require('../structured-chat').createStructuredChat(hub, {
    accounts: () => [{ id: 'fixture' }],
    async run(chat, text, control) { control.finishText('Verified all settings.'); return 'done'; },
  });
  require('../project-autopilot').attachProjectEvents(hub);
  await require('../project-api-task').startProjectApiTask(hub, p, p.tasks[0], {});
  const start = Date.now();
  while (projects.list()[0].tasks[0].stage !== 'done' && Date.now() - start < 3000) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.equal(projects.list()[0].tasks[0].stage, 'done');
  assert.equal(reviews, 1);
});
