'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { runProjectAutopilot, completeAutopilotTask } = require('../project-autopilot');

test('parallel work frees successors after a no-change plan or verified Git integration', async t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'project-parallel-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = path.join(dir, 'repo');
  fs.mkdirSync(cwd);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('commit', '--allow-empty', '-qm', 'base');
  const projects = require('../projects')(path.join(dir, 'data.json'));
  const task = (id, after = []) => ({ id, after, title: id, stage: 'planned', detail: '', termId: '' });
  const p = projects.save({ name: 'p', cwd, goal: '', termIds: [], autopilot: true, maxConcurrent: 3, tasks: [
    task('plan'), task('feature'), task('slow'), task('design2', ['plan']), task('check', ['feature']),
  ] });
  const checks = [];
  let sessions = 0, starting = 0, peak = 0;
  const hub = { projects, terms: new Map(), startProjectTaskById: async (_, id) => {
      peak = Math.max(peak, ++starting);
      await new Promise(setImmediate);
      starting--;
      return { id };
    },
    reviewTask: async () => ({ verdict: 'APPROVE' }),
    validateIntegration: async tree => checks.push(fs.readFileSync(path.join(tree, 'file.txt'), 'utf8').trim()),
    startProjectMergeSession: async () => { sessions++; return { id: 'extra' }; } };
  const start = await runProjectAutopilot(hub, p.id);
  assert.equal(start.started.length, 3);
  assert.equal(peak, 3);
  const tasks = () => projects.list()[0].tasks;
  const complete = (id, opts) => completeAutopilotTask(hub, p.id, id, opts);
  await complete('plan');
  assert.equal(tasks()[0].stage, 'done');
  assert.equal(tasks()[3].stage, 'doing');
  assert.deepEqual(checks, []);
  fs.writeFileSync(path.join(tasks()[1].worktreePath, 'file.txt'), 'changed\n');
  const blocked = { ...task('other'), stage: 'merge', reviewPaused: true, reviewStatus: 'merge-blocked',
    worktreePath: path.join(cwd, '.hub-worktrees', 'task-other') };
  projects.save({ ...projects.list()[0], tasks: [...tasks(), blocked] });
  await complete('feature');
  await complete('feature', { retryMerge: true, autoMerge: true });
  assert.deepEqual(checks, ['changed']);
  assert.equal(sessions, 0);
  assert.equal(git('show', 'HEAD:file.txt'), 'changed');
  assert.deepEqual(tasks().map(t => t.stage), ['done', 'done', 'doing', 'doing', 'doing', 'merge']);
  assert.equal(tasks().at(-1).reviewStatus, 'merge-blocked');
});
