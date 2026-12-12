'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { completeAutopilotTask, ensureTaskWorktree } = require('../project-autopilot');

test('fast-forward preview requires a matching base', async () => {
  const head = '1'.repeat(40), first = '2'.repeat(40), second = '3'.repeat(40);
  for (const same of [true, false]) {
    const calls = [];
    const git = async (_, [cmd]) => {
      calls.push(cmd);
      return { ok: true, stdout: cmd === 'rev-parse' ? head : first };
    };
    const tasks = [{ id: 'a', mergeCommit: first, startBase: { commit: same ? head : '4'.repeat(40) } },
      { id: 'b', mergeCommit: second }];
    const plan = await require('../project-merge-preview').preview('.', tasks, git);
    assert.deepEqual(plan.clean, ['a', 'b']);
    assert.equal(calls.filter(cmd => cmd === 'merge-tree').length, same ? 1 : 2);
    assert.equal(calls.filter(cmd => cmd === 'commit-tree').length, same ? 0 : 1);
  }
});

test('conflicts free separate changes', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-forecast-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'repo');
  fs.mkdirSync(cwd);
  const git = require('./project-benchmark-repo.cjs')(cwd);
  const projects = require('../projects')(path.join(root, 'projects.json'));
  const tasks = [];
  for (const [id, file] of [['first', 'same.txt'], ['second', 'same.txt'], ['third', 'ok.txt']]) {
    const dir = await ensureTaskWorktree(cwd, id);
    fs.writeFileSync(path.join(dir, file), id);
    git(dir, 'add', file); git(dir, 'commit', '-qm', id);
    tasks.push({ id, termId: '', title: id, detail: '', after: [], worktreePath: dir, stage: 'merge',
      mergeCommit: git(dir, 'rev-parse', 'HEAD'), reviewStatus: 'merge-pending' });
  }
  tasks.push({ id: 'child', termId: '', title: 'later', detail: '', after: ['third'], stage: 'planned' });
  const p = projects.save({ name: 'test', cwd, termIds: [], goal: '', autopilot: true, tasks });
  const launched = [];
  let checks = 0, resolves = 0;
  const hub = { terms: new Map(), projects,
    validateIntegration: async dir => { checks++; assert.equal(fs.readFileSync(path.join(dir, 'ok.txt'), 'utf8'), 'third'); },
    resolveIntegrationConflict: async () => { resolves++; },
    startProjectTaskById: async (_, id) => { launched.push(id); return { id }; } };
  const result = await completeAutopilotTask(hub, p.id, 'first', { retryMerge: true, autoMerge: true });
  assert.ok(result.approved, result.reason);
  const saved = projects.list()[0].tasks;
  assert.deepEqual(saved.map(t => t.stage), ['done', 'merge', 'done', 'doing']);
  assert.deepEqual(saved[1].mergePreview.files, ['same.txt']);
  assert.equal(git(cwd, 'show', 'HEAD:same.txt'), 'first');
  assert.equal(checks, 1);
  assert.equal(resolves, 0);
  assert.deepEqual(launched, ['child']);
});
