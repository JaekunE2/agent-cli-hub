'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { createGitCheckpoints } = require('../git-checkpoints');

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function makeTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ach-ckpt-test-'));
  const dataDir = path.join(dir, '.hub-data');
  const repo = path.join(dir, 'repo');
  fs.mkdirSync(repo, { recursive: true });
  git(repo, ['init', '-b', 'main']);
  git(repo, ['config', 'core.autocrlf', 'false']);
  git(repo, ['config', 'user.email', 'test@example.com']);
  git(repo, ['config', 'user.name', 'Test']);
  fs.writeFileSync(path.join(repo, 'a.txt'), 'hello v1\n');
  fs.writeFileSync(path.join(repo, 'b.txt'), 'keep me\n');
  fs.writeFileSync(path.join(repo, '.gitignore'), 'ignored.log\n');
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-m', 'init']);
  return { dir, repo, dataDir };
}

test('createCheckpoint snapshots without touching index/stash and restoreCheckpoint rolls back cleanly with backup', async () => {
  const { dir, repo, dataDir } = makeTempRepo();
  try {
    const gc = createGitCheckpoints({ dataDir });
    fs.writeFileSync(path.join(repo, 'a.txt'), 'hello v2\n');
    fs.writeFileSync(path.join(repo, 'ignored.log'), 'stay untouched\n');

    const c1 = await gc.createCheckpoint(repo, { label: 'turn 1', source: 'turn', termId: '1' });
    assert.equal(c1.ok, true);
    assert.equal(git(repo, ['stash', 'list']), '');
    // Verify real index was NOT staged by createCheckpoint
    assert.equal(git(repo, ['diff', '--cached', '--name-only']), '');

    // Simulate agent making unwanted edits, deleting b.txt, and creating stray c.txt
    fs.writeFileSync(path.join(repo, 'a.txt'), 'broken v3\n');
    fs.unlinkSync(path.join(repo, 'b.txt'));
    fs.writeFileSync(path.join(repo, 'c.txt'), 'unwanted new file\n');

    const res = await gc.restoreCheckpoint(repo, c1.checkpoint.id);
    assert.equal(res.ok, true);
    assert.ok(res.backup && res.backup.source === 'backup');
    assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'hello v2\n');
    assert.equal(fs.readFileSync(path.join(repo, 'b.txt'), 'utf8'), 'keep me\n');
    assert.equal(fs.existsSync(path.join(repo, 'c.txt')), false);
    assert.equal(fs.readFileSync(path.join(repo, 'ignored.log'), 'utf8'), 'stay untouched\n');

    // Undo the rollback by restoring the auto-created backup checkpoint!
    await gc.restoreCheckpoint(repo, res.backup.id);
    assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'broken v3\n');
    assert.equal(fs.existsSync(path.join(repo, 'c.txt')), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('range staging, unstaging and checkpointed revert preserve adjacent lines', async t => {
  const { dir, repo, dataDir } = makeTempRepo();
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const { applyRange } = require('../git-range');
  const { inspectGit } = require('../git-inspector');
  const store = createGitCheckpoints({ dataDir });
  const file = 'a.txt', full = path.join(repo,file);
  fs.writeFileSync(full, 'hello v1\nfirst\nsecond\n');
  const select = async (action, line) => {
    const { version, diff } = await inspectGit(repo, { file, staged:action === 'unstage' });
    const start = diff.split('\n').indexOf('+' + line);
    return { file, version, action, start, end:start };
  };
  const first = await select('stage','first');
  await applyRange(repo, first, store);
  assert.equal(git(repo, ['show', ':a.txt']), 'hello v1\nfirst');
  await assert.rejects(applyRange(repo, first, store), /달라졌/);
  await applyRange(repo, await select('unstage','first'), store);
  assert.equal(git(repo, ['show', ':a.txt']), 'hello v1');
  await applyRange(repo, await select('revert','second'), store);
  assert.equal(fs.readFileSync(full,'utf8'), 'hello v1\nfirst\n');
  assert.ok((await store.listCheckpoints(repo)).checkpoints.length);
});

test('stageFile, unstageFile, and revertFile enforce safe paths and create backup before revert', async () => {
  const { dir, repo, dataDir } = makeTempRepo();
  try {
    const gc = createGitCheckpoints({ dataDir });
    fs.writeFileSync(path.join(repo, 'a.txt'), 'edited\n');
    fs.writeFileSync(path.join(repo, 'extra.txt'), 'temp\n');

    await gc.stageFile(repo, 'a.txt');
    assert.equal(git(repo, ['diff', '--cached', '--name-only']), 'a.txt');

    await gc.unstageFile(repo, 'a.txt');
    assert.equal(git(repo, ['diff', '--cached', '--name-only']), '');

    const rev = await gc.revertFile(repo, 'a.txt');
    assert.equal(rev.ok, true);
    assert.ok(rev.backup);
    assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'hello v1\n');

    await gc.revertFile(repo, 'extra.txt', { untracked: true });
    assert.equal(fs.existsSync(path.join(repo, 'extra.txt')), false);

    await assert.rejects(() => gc.revertFile(repo, '../outside.txt'), /저장소 밖/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('inspectWorktrees classifies safe vs protected/referenced and pruneSafeWorktrees only removes safe orphans', async () => {
  const { dir, repo, dataDir } = makeTempRepo();
  try {
    const gc = createGitCheckpoints({ dataDir });
    const wtSafe = path.join(dir, 'wt-safe');
    const wtDirty = path.join(dir, 'wt-dirty');
    const wtAhead = path.join(dir, 'wt-ahead');
    const wtRef = path.join(dir, 'wt-ref');

    git(repo, ['worktree', 'add', '-b', 'br-safe', wtSafe]);
    git(repo, ['worktree', 'add', '-b', 'br-dirty', wtDirty]);
    git(repo, ['worktree', 'add', '-b', 'br-ahead', wtAhead]);
    git(repo, ['worktree', 'add', '-b', 'br-ref', wtRef]);

    fs.writeFileSync(path.join(wtDirty, 'a.txt'), 'uncommitted change\n');
    fs.writeFileSync(path.join(wtAhead, 'ahead.txt'), 'new commit\n');
    git(wtAhead, ['add', 'ahead.txt']);
    git(wtAhead, ['commit', '-m', 'ahead commit']);

    const info = await gc.inspectWorktrees(repo, { referencedNames: ['wt-ref'] });
    assert.equal(info.counts.safe, 1);
    assert.equal(info.counts.referenced, 1);
    assert.equal(info.counts.protected, 2);

    const active = await gc.inspectWorktrees(repo, { activeCwds: [path.join(wtSafe, 'source')], referencedNames: [path.join(wtRef, 'sub')] });
    assert.equal(active.counts.safe, 0);
    assert.equal(active.counts.referenced, 1);
    await assert.rejects(() => gc.removeWorktree(repo, wtSafe, { activeCwds: [path.join(wtSafe, 'source')], force: true }), /터미널/);
    await assert.rejects(gc.removeWorktree(wtSafe, wtSafe, {force:true}), /현재 Git/);
    const ignored = path.join(wtSafe,'ignored.log');
    fs.writeFileSync(ignored,'keep');
    assert.equal((await gc.pruneSafeWorktrees(repo,{paths:[wtSafe]})).removedCount,0);
    assert.equal(fs.readFileSync(ignored,'utf8'),'keep');
    fs.unlinkSync(ignored);
    const none = await gc.pruneSafeWorktrees(repo, { paths: [wtDirty] });
    assert.equal(none.removedCount, 0);
    const pruned = await gc.pruneSafeWorktrees(repo, { referencedNames: ['wt-ref'] });
    assert.equal(pruned.removedCount, 1);
    assert.equal(fs.existsSync(wtSafe), false);
    assert.equal(fs.existsSync(wtDirty), true);
    assert.equal(fs.existsSync(wtAhead), true);
    assert.equal(fs.existsSync(wtRef), true);

    // Protected worktree cannot be removed without force
    await assert.rejects(() => gc.removeWorktree(repo, wtDirty, { force: false }), /보호된 워크트리/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
