'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { runProjectAutopilot } = require('../project-autopilot');

test('published child output starts its own consumer while a sibling still writes', { timeout: 50000 }, async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-child-handoff-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const release = Promise.withResolvers();
  const files = new Map();
  let snapshot;
  const { hub, p, current, jobs, confirm } = require('./project-benchmark-fixture.cjs')(root, 2, false, 0, false, 3, {
    files, async run(cwd, [name]) {
      if (name === 'beta.txt') await release.promise;
      if (name === 'gamma.txt') {
        snapshot = { stages: current().map(t => t.stage), version: fs.readFileSync(path.join(cwd, 'alpha.txt'), 'utf8') };
      }
      files.set(name, 'data ' + name);
      return [files.get(name)];
    },
  });
  const verify = hub.reviewTask;
  hub.reviewTask = (p, task) => task.id === 'whole' ? { verdict: 'APPROVE', reason: 'checked children' } : verify(p, task);
  const tasks = p.tasks.map((t, i) => i === 2 ? { ...t, after: ['t0'] } : { ...t, parentId: 'whole' });
  tasks.push({ id: 'whole', title: 'Parent', detail: '', after: [], stage: 'planned', termId: '' });
  hub.projects.save({ ...p, tasks });
  async function until(check, timeout = 14000) {
    const deadline = Date.now() + timeout;
    while (!check() && Date.now() < deadline) await wait(40);
    assert.ok(check(), JSON.stringify(current().map(t => [t.stage, t.reviewStatus, t.dispatchWait?.type])));
  }
  try {
    await runProjectAutopilot(hub, p.id);
    await until(() => snapshot);
    assert.deepEqual(snapshot, { stages: ['done', 'doing', 'doing', 'planned'], version: 'data alpha.txt' });
  } finally { release.resolve(); }
  // The handoff is already proven. Allow the same integration budget as the batch test.
  await until(() => current().every(t => t.stage === 'done'), 30000);
  await Promise.all(jobs);
  assert.equal(jobs.length, 3);
  assert.ok(confirm().tests >= 2);
});
