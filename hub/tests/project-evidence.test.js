'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { completeAutopilotTask } = require('../project-autopilot');

test('file checks can finish during tests, only identical evidence is reused on repair', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-check-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'repo');
  fs.mkdirSync(cwd);
  const git = (...args) => require('node:child_process').execFileSync('git', args, { cwd });
  git('init', '-q');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'base', '--allow-empty');
  const writePaths = ['a.js', 'b.js', 'c.js'];
  writePaths.forEach(file => fs.writeFileSync(path.join(cwd, file), 'first'));
  const projects = require('../projects')(path.join(root, 'projects.json'));
  const p = projects.save({ cwd, name: 'test', termIds: [], autopilot: true, goal: '', tasks: [
    { id: 'test', title: 'test', detail: '', stage: 'doing', termId: '', after: [], writePaths,
      checks: ['[a.js] A', '[b.js] B', '[c.js] C', 'all'] },
  ] });
  const started = Promise.withResolvers(), held = Promise.withResolvers();
  const calls = [];
  let tests = 0;
  const hub = { projects, terms: new Map(), preReviewChecks: async () => {
      if (++tests === 1) await held.promise;
      return { ran: true, ok: true };
    },
    reviewTask: async (_, task, target, rows) => {
      calls.push(...rows.map(row => row.id));
      started.resolve();
      return { verdict: 'APPROVE', reason: 'ok', checks: rows.map(({ id }) =>
        ({ id, verdict: id === 2 && tests === 1 ? 'REJECT' : 'APPROVE', reason: 'read file' })) };
    },
    startProjectTaskById: async () => ({ id: 'again' }) };
  const first = completeAutopilotTask(hub, p.id, 'test');
  await started.promise;
  assert.ok(!calls.includes(4));
  held.resolve();
  assert.ok((await first).retried);
  fs.writeFileSync(path.join(cwd, 'c.js'), 'modified');
  calls.length = 0;
  assert.ok((await completeAutopilotTask(hub, p.id, 'test')).approved);
  assert.deepEqual(calls.sort(), [2, 3, 4]);
  assert.equal(tests, 2);
  assert.equal(projects.list()[0].tasks[0].checkResults[0].reused, true);
});
