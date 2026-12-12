'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fixture = require('./project-early-fixture');
const { watch } = require('../project-scope-watch');

test('the board reports out-of-scope edits during writing even without prechecks, and clears after correction', async t => {
  const { hub, task, projects, put, tree, poll } = await fixture(t);
  const project = () => projects.list()[0];
  projects.save({ ...project(), earlyChecks: false, tasks: [{ ...task(), scopeAlert: { file: 'fake' } }] });
  assert.equal(task().scopeAlert, undefined);
  put('outside.js');
  await poll();
  assert.equal(task().stage, 'doing');
  assert.deepEqual(task().scopeAlert, { file: 'outside.js' });
  const git = async (cwd, args) => {
    assert.equal(args[0], '--no-optional-locks');
    const stdout = require('node:child_process').execFileSync('git', args, { cwd, encoding: 'utf8' });
    return { ok: true, stdout };
  };
  assert.equal(watch(hub, project(), task(), git), undefined);
  const now = Date.now();
  await watch(hub, project(), task(), async () => ({ ok: false }), now + 15000);
  assert.ok(task().scopeAlert);
  fs.unlinkSync(path.join(tree, 'outside.js'));
  await watch(hub, project(), task(), git, now + 30000);
  assert.equal(task().scopeAlert, undefined);
  put('.env');
  await watch(hub, project(), task(), git, now + 45000);
  assert.deepEqual(task().scopeAlert, {});
});

test('a slow Git read cannot mark the replacement attempt', async t => {
  const { hub, projects, task } = await fixture(t);
  const p = projects.list()[0];
  const changed = watch(hub, p, task(), async () => ({ ok: true, stdout: '?? other.js\0' }));
  projects.save(p, { taskRun: { taskId: task().id, run: { termId: 'new', startedAt: Date.now() } } });
  await changed;
  assert.equal(task().scopeAlert, undefined);
});
