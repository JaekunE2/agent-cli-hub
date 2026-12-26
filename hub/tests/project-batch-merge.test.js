'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { combined, mergeTogether } = require('../project-batch-merge');

test('a batch excludes stale, unscoped and overlapping writers', () => {
  const plan = { base: 'base', tree: 'tree', clean: ['a', 'b'] };
  const row = (file, commit = 'base') => ({ writePaths: file && [file], startBase: { commit } });
  const check = b => combined([row('lib'), b], plan);
  assert.deepEqual(check(row('test.js')), { base: 'base', tree: 'tree' });
  for (const b of [row('Lib/main.js'), row('other', 'stale'), row(null)]) assert.equal(check(b), undefined);
});

test('mismatched staged contents cannot become a merge commit', async () => {
  const args = [];
  await assert.rejects(mergeTogether({
    base: 'base', preview: { base: 'base', tree: 'expected' }, entries: [{ commit: 'a' }, { commit: 'b' }],
    current: () => true, git: async (_, argv) => ({ ok: argv[0] === 'merge' }),
    call: async (_, argv) => { args.push(argv[0]); return { 'rev-parse': 'base', 'write-tree': 'changed' }[argv[0]] || ''; },
  }), /사전 확인/);
  assert.equal(args.includes('commit'), false);
});

for (const count of [2, 3]) test(`a clean batch of ${count} is tested once and includes every parent`, async t => {
  const path = require('node:path');
  const fs = require('node:fs');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-batch-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { p, hub, current, confirm, jobs } = require('./project-benchmark-fixture.cjs')(root, count, false, 20, false, count);
  const { runProjectAutopilot } = require('../project-autopilot');
  // Start with a complete batch, independent of Git process startup times.
  // project-merge-window.test.js covers the live 750 ms batching deadline.
  const notices = [];
  const publish = hub.projectEvents.merge;
  hub.projectEvents.merge = (...args) => notices.push(args);
  const result = await runProjectAutopilot(hub, p.id);
  assert.equal(result.started.length, count);
  await Promise.all(jobs);
  hub.projectEvents.merge = publish;
  assert.equal(new Set(notices.map(([, id]) => id)).size, count);
  for (const args of notices) hub.projectEvents.merge(...args);
  const deadline = Date.now() + 30000;
  while (current().some(t => t.stage !== 'done' && !t.reviewPaused) && Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 50));
  }
  const tasks = current();
  for (const task of tasks) {
    assert.equal(task.stage, 'done', task.reviewNote);
    assert.equal(task.testTimes.integration.ok, true);
    assert.match(task.reviewNote, /일괄 반영/);
  }
  assert.deepEqual(confirm(), { tests: 1, commits: count + 1 });
  const parents = require('node:child_process').execFileSync('git', ['log', '-1', '--format=%P'],
    { cwd: p.cwd, windowsHide: true, encoding: 'utf8' }).trim().split(' ');
  assert.equal(new Set(parents).size, count);
});
