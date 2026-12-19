'use strict';
// Compare the same saved checks with and without overlap, alternating order. No model calls.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const fixture = require('./project-early-fixture');

async function trial(earlyChecks) {
  const cleanup = [];
  const { hub, task, tree, projects, poll, finish } = await fixture({ after: f => cleanup.push(f) });
  const p = projects.save({ ...projects.list()[0], earlyChecks });
  const verify = (dir, file) => assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), file);
  const calls = [];
  const start = Date.now();
  hub.reviewTask = async (_, card, target, batch) => {
    const staticFile = batch[0].file;
    calls.push({ id: batch[0].id, at: Date.now() - start });
    if (staticFile) verify(card.worktreePath, staticFile);
    await wait(staticFile ? 1500 : 400);
    return { verdict: 'APPROVE', reason: 'ok', checks: batch.map(({ id }) => ({ id, verdict: 'APPROVE', reason: 'ok' })) };
  };
  hub.preReviewChecks = async () => { await wait(250); return { ran: true, ok: true }; };
  let integration = 0;
  hub.validateIntegration = dir => {
    for (const file of task().writePaths) verify(dir, file);
    integration++;
  };
  for (const file of ['src/a.js', 'b.js']) fs.writeFileSync(path.join(tree, file), file);
  await wait(3500);
  const checking = poll();
  await wait(2000);
  fs.writeFileSync(path.join(tree, 'doc.txt'), 'doc.txt');
  projects.markExecution({ projectId: p.id, taskId: task().id }, 'term', 'received');
  const submitted = Date.now();
  await Promise.all([finish(), checking]);
  await poll();
  const end = Date.now();
  assert.equal(task().stage, 'done');
  for (const file of task().writePaths) verify(p.cwd, file);
  const reused = task().checkResults.filter(c => c.reused).length;
  assert.equal(reused, earlyChecks ? 2 : 0);
  assert.equal(integration, 1);
  assert.equal(calls.length, 3);
  console.log(JSON.stringify({ earlyChecks, ms: end - start, afterWriter: end - submitted, reused, calls, integration }));
  cleanup.reverse().forEach(fn => fn());
}

(async () => {
  for (let i = 0; i < 3; i++) {
    await trial(i % 2 !== 0);
    await trial(i % 2 === 0);
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
