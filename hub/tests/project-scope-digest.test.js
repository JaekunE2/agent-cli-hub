'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runProjectAutopilot, completeAutopilotTask } = require('../project-autopilot');

test('project under a Git subdirectory rejects a changed, otherwise permitted file before commit', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-scope-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'repo', 'app');
  fs.mkdirSync(cwd, { recursive: true });
  const git = (dir, ...args) => require('node:child_process').execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git(path.dirname(cwd), 'init', '-q');
  fs.writeFileSync(path.join(cwd, 'main.js'), 'base');
  git(cwd, 'add', '.');
  git(cwd, 'config', 'user.name', 'Fixture');
  git(cwd, 'config', 'user.email', 'fixture@example.invalid');
  git(cwd, 'commit', '-qm', 'base');
  const projects = require('../projects')(path.join(root, 'p.json'));
  const [task] = [{ title: 'Edit', id: 'a', detail: '', stage: 'planned', after: [], termId: '', writePaths: ['main.js'] }];
  const p = projects.save({ name: 'P', cwd, goal: 'x', autopilot: true, termIds: [], tasks: [task] });
  const get = () => projects.list()[0].tasks[0];
  let edit = true;
  const hub = { projects, terms: new Map(), startProjectTaskById: async () => ({ id: 't' }),
    reviewTask: async (_, card) => {
      if (edit) fs.writeFileSync(path.join(card.worktreePath, 'main.js'), 'different');
      return { verdict: 'APPROVE' };
    }, validateIntegration: async dir => assert.equal(fs.readFileSync(path.join(dir, 'main.js'), 'utf8'), 'different') };
  const started = await runProjectAutopilot(hub, p.id);
  assert.equal(started.started.length, 1);
  const dir = get().worktreePath;
  assert.equal(get().startBase.prefix, 'app/');
  fs.writeFileSync(path.join(dir, 'main.js'), 'candidate');
  const complete = opts => completeAutopilotTask(hub, p.id, task.id, opts);
  assert.match((await complete()).error, /검토 중 작업 내용/);
  assert.equal(get().reviewPaused, true);
  assert.equal(git(dir, 'rev-parse', 'HEAD'), git(cwd, 'rev-parse', 'HEAD'));
  edit = false;
  assert.ok((await complete({ force: true })).mergePending);
  assert.ok((await complete({ retryMerge: true, autoMerge: true })).approved);
  assert.equal(git(cwd, 'show', 'HEAD:app/main.js'), 'different');
});
