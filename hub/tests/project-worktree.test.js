'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ensureTaskWorktree, runProjectAutopilot } = require('../project-autopilot');
const { prepareAll } = require('../project-worktree');

test('reuse only clean registered worktrees and start the next ready owner in the same pass', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-worktree-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'repo');
  fs.mkdirSync(cwd);
  const git = (...args) => require('node:child_process').execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '--allow-empty', '-qm', 'base');
  const folder = await ensureTaskWorktree(cwd, 'one');
  assert.ok(folder);
  assert.equal(await ensureTaskWorktree(cwd, 'one'), folder);
  const draft = path.join(folder, 'draft.md');
  fs.writeFileSync(draft, 'unrelated');
  assert.equal(await ensureTaskWorktree(cwd, 'one'), '');
  const projects = require('../projects')(path.join(root, 'p.json'));
  const tasks = ['one', 'two', 'three'].map(id => ({ id, title: id, detail: '', writePaths: [id],
    stage: 'planned', after: [], termId: '' }));
  const p = projects.save({ name: 'p', cwd, goal: '', tasks, termIds: [], autopilot: true, maxConcurrent: 1 });
  const hub = { projects, terms: new Map(), startProjectTaskById: async (_, id) => ({ id }) };
  assert.deepEqual((await runProjectAutopilot(hub, p.id)).started.map(o => o.taskId), ['two']);
  const [one, two, three] = projects.list()[0].tasks;
  assert.equal(one.dispatchWait.type, 'worktree');
  assert.equal(two.stage, 'doing');
  assert.equal(three.dispatchWait.type, 'limit');
  assert.equal(fs.readFileSync(draft, 'utf8'), 'unrelated');
});

test('bounded parallel preflight preserves publication order', async () => {
  const tasks = Array.from({ length: 7 }, (_, id) => ({ id }));
  let active = 0, peak = 0;
  const { entries } = await prepareAll(tasks, async task => {
    peak = Math.max(peak, ++active);
    await new Promise(r => setImmediate(r));
    --active;
    return { ok: true, commit: String(task.id) };
  });
  assert.equal(peak, 3);
  assert.deepEqual(entries.map(t => t.id), tasks.map(t => t.id));
});
