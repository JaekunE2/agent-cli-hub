'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { ensureTaskWorktree } = require('../project-autopilot');
const { versionDirty } = require('../project-version-status');

for (const nested of [false, true]) test('version excludes only clean, published task checkouts, nested=' + nested, async t => {
  const repo = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-version-tree-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const git = require('./project-benchmark-repo.cjs')(repo);
  const cwd = nested ? path.join(repo, '앱 경로') : repo;
  if (nested) fs.mkdirSync(cwd);
  const project = { cwd, tasks: [{ id: 'known-1234', stage: 'done' }] };
  const dirty = () => versionDirty(project, git(repo, 'rev-parse', 'HEAD'));
  const old = git(repo, 'rev-parse', 'HEAD');
  const tree = await ensureTaskWorktree(cwd, project.tasks[0].id);
  assert.ok(tree);
  assert.equal(await dirty(), false);
  project.tasks[0].stage = 'doing';
  assert.equal(await dirty(), true);
  project.tasks[0].stage = 'done';
  fs.writeFileSync(path.join(tree, 'inside.txt'), 'not reviewed');
  assert.equal(await dirty(), true);
  git(tree, 'add', 'inside.txt');
  git(tree, 'commit', '-qm', 'change');
  assert.equal(await dirty(), true);
  git(repo, 'merge', '--ff-only', git(tree, 'rev-parse', 'HEAD'));
  assert.equal(await dirty(), false);
  assert.equal(await versionDirty(project, old), true);
  for (const location of [path.dirname(tree), repo]) {
    const user = path.join(location, 'user.txt');
    fs.writeFileSync(user, 'user');
    assert.equal(await dirty(), true);
    fs.unlinkSync(user);
    assert.equal(await dirty(), false);
  }
  fs.writeFileSync(path.join(repo, 'inside.txt'), 'user modified');
  assert.equal(await dirty(), true);
  assert.equal(fs.readFileSync(path.join(tree, 'inside.txt'), 'utf8'), 'not reviewed');
});
