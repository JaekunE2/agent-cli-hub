'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { runProjectAutopilot } = require('../project-autopilot');

test('three selected API models all receive their independent requests before any response', { timeout: 45000 }, async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-concurrent-'));
  const { hub, current, p, confirm } = require('./project-benchmark-fixture.cjs')(root, 3, false, 0);
  const models = ['first', 'second', 'third'];
  const api = await require('./project-loopback-provider.cjs')(models);
  t.after(() => api.close());
  hub.config = { llm: { url: api.url,
    agentModel: models[0], model: models[1], fastModel: models[2] } };
  hub.deletingProjects = new Set();
  hub.structuredChat = require('../structured-chat').createStructuredChat(hub);
  require('../routes-sessions').createSessionRoutes(hub);
  const tasks = p.tasks.map((t, i) => ({ ...t, apiExecution: {
    agent: 'local', serverId: 'default', model: models[i], effort: 'auto' } }));
  hub.projects.save({ ...p, tasks });
  const result = await runProjectAutopilot(hub, p.id);
  const deadline = Date.now() + 5000;
  while (api.held.length < 3 && Date.now() < deadline) await wait(20);
  const started = current();
  assert.equal(api.held.length, 3);
  assert.deepEqual(api.calls.slice(0, 3).map(c => c[0]).sort(), models);
  for (const card of started) {
    const [file] = card.writePaths;
    assert.equal(fs.readFileSync(path.join(card.worktreePath, file), 'utf8'), file);
  }
  api.finish();
  assert.equal(result.started.length, 3, JSON.stringify(started.map(t => t.launchBlock?.message)));
  assert.equal(new Set(started.map(t => t.worktreePath)).size, 3);
  assert.deepEqual(started.map(t => t.lastRun.model), models);
  // Use the same integration budget as project-batch-merge after the concurrency assertions.
  const until = Date.now() + 30000;
  while (current().some(t => t.stage !== 'done' && !t.reviewPaused) && Date.now() < until) await wait(50);
  assert.ok(current().every(t => t.stage === 'done'), JSON.stringify(current().map(t => [t.stage, t.reviewStatus])));
  assert.ok(confirm().tests);
  fs.rmSync(root, { recursive: true, force: true });
});
