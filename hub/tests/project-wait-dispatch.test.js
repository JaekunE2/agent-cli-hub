'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runProjectAutopilot } = require('../project-autopilot');
const { setWaiting } = require('../project-response');

test('a question lends one slot without lending the path, folder or dependency', async t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-loan-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = path.join(dir, 'repo');
  fs.mkdirSync(cwd);
  const projects = require('../projects')(path.join(dir, 'data.json'));
  const tasks = ['first', 'same', 'child', 'other'].map((id, i) => ({
    id, title: id, detail: '', termId: '', stage: i ? 'planned' : 'doing',
    after: i === 2 ? ['first'] : [], writePaths: [i < 2 ? 'shared.txt' : id + '.txt'],
  }));
  let released;
  const started = [];
  const hub = { projects, terms: new Map(),
    projectEvents: { release: id => { released = runProjectAutopilot(hub, id); }, launched() {} },
    startProjectTaskById: async (_, id) => { started.push(id); return { id }; } };
  const p = projects.save({ name: 'p', cwd, termIds: [], goal: '', autopilot: true, maxConcurrent: 1, tasks });
  setWaiting(hub, p, p.tasks[0], '질문');
  await released;
  assert.deepEqual(started, []);
  assert.equal(projects.list()[0].tasks[3].dispatchWait.type, 'workspace');

  const git = (...args) => require('node:child_process').execFileSync('git', args, { cwd });
  git('init', '-q');
  git('-c', 'user.email=test@example.com', '-c', 'user.name=Test', 'commit', '--allow-empty', '-qm', 'base');
  await runProjectAutopilot(hub, p.id);
  const [first, same, child, other] = projects.list()[0].tasks;
  assert.deepEqual(started, ['other']);
  assert.equal(first.reviewStatus, 'awaiting-input');
  assert.equal(same.dispatchWait.type, 'owner');
  assert.equal(child.stage, 'planned');
  assert.ok(other.worktreePath && other.worktreePath !== cwd);
});
