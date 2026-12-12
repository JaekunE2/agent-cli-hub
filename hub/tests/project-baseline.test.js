'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runProjectAutopilot, completeAutopilotTask } = require('../project-autopilot');

test('dirty tracked and new files block only affected writers and unrelated edits never auto-commit', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-baseline-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'repo');
  fs.mkdirSync(cwd);
  const git = (...args) => require('node:child_process').execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  const put = (name, contents) => fs.writeFileSync(path.join(cwd, name), contents);
  put('old.js', 'saved');
  git('add', '.'); git('commit', '-qm', 'base');
  put('old.js', 'changed'); put('새 파일.js', 'draft');
  const projects = require('../projects')(path.join(root, 'projects.json'));
  const tasks = ['old.js', '새 파일.js', 'ui.js', 'other.js'].map((file, i) => ({
    id: 't' + i, title: file, detail: '', kind: 'dev', stage: 'planned', termId: '', after: [], writePaths: [file],
  }));
  const p = projects.save({ name: 'p', cwd, goal: '', termIds: [], autopilot: true, maxConcurrent: 2, tasks });
  const hub = { projects, terms: new Map(), startProjectTaskById: async (_, id) => ({ id }),
    reviewTask: () => assert.fail('outside scope cannot be reviewed') };
  const result = await runProjectAutopilot(hub, p.id);
  assert.equal(result.started.length, 2);
  const [tracked, added, safe, other] = projects.list()[0].tasks;
  for (const task of [tracked, added]) assert.equal(task.dispatchWait.type, 'local');
  for (const task of [safe, other]) {
    assert.equal(task.startBase.commit, git('rev-parse', 'HEAD'));
    assert.equal(task.startBase.localChanges, 2);
  }
  fs.writeFileSync(path.join(safe.worktreePath, 'unexpected.js'), 'x');
  const check = await completeAutopilotTask(hub, p.id, safe.id);
  assert.match(check.error, /unexpected.js/);
  assert.equal(git('-C', safe.worktreePath, 'rev-parse', 'HEAD'), safe.startBase.commit);
  assert.equal(fs.readFileSync(path.join(cwd, 'old.js'), 'utf8'), 'changed');
  assert.equal(fs.readFileSync(path.join(cwd, '새 파일.js'), 'utf8'), 'draft');
});
