'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isGitWorkspace } = require('../non-git-turn-snapshot');

test('background checks skip Git entirely outside a repository', async t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-nogit-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const run = t.mock.method(require('node:child_process'), 'execFile', () => {
    throw new Error('Unexpected Git subprocess');
  });
  const { inspectGit } = require('../git-inspector');
  const { createGitCheckpoints } = require('../git-checkpoints');
  const { isGit } = require('../project-file-runs');
  const checkpoints = createGitCheckpoints({ dataDir: cwd });
  assert.equal((await inspectGit(cwd)).notRepo, true);
  await assert.rejects(checkpoints.resolveRepoRoot(cwd), /Git 저장소/);
  assert.equal(await isGit(cwd), false);
  assert.equal(run.mock.callCount(), 0);

  const child = path.join(cwd, 'sub');
  fs.mkdirSync(child);
  assert.equal(isGitWorkspace(child), false);
  const marker = path.join(cwd, '.git');
  fs.writeFileSync(marker, 'gitdir: ../linked');
  assert.equal(isGitWorkspace(child), true);
  fs.unlinkSync(marker);
  fs.mkdirSync(marker);
  assert.equal(isGitWorkspace(child), true);
});
