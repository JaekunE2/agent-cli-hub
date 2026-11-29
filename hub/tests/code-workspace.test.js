'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { listTree, readWorkspaceFile, writeWorkspaceFile, searchWorkspaceCode } = require('../code-workspace');
const { createGitCheckpoints } = require('../git-checkpoints');

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

test('code-workspace lists tree, reads/writes safely, blocks traversal & binary, and searches via git-grep + fs-scan', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ach-code-ws-'));
  try {
    const sub = path.join(dir, 'src');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, 'app.js'), 'const greeting = "hello world";\nconsole.log(greeting);\n');
    fs.writeFileSync(path.join(dir, 'bin.dat'), Buffer.from([0, 1, 2, 0, 255]));

    const tree = listTree(dir, '');
    assert.equal(tree.ok, true);
    assert.equal(tree.items[0].name, 'src');
    assert.equal(tree.items[0].kind, 'dir');

    const rf = readWorkspaceFile(dir, 'src/app.js');
    assert.equal(rf.lineCount, 3);
    assert.match(rf.content, /hello world/);

    assert.throws(() => readWorkspaceFile(dir, '../escape.txt'), /밖의 파일/);
    assert.throws(() => readWorkspaceFile(dir, 'bin.dat'), /바이너리/);

    const wf = writeWorkspaceFile(dir, 'src/app.js', 'const greeting = "hello hub";\nconsole.log(greeting);\n', { expectedMtimeMs: rf.mtimeMs });
    assert.equal(wf.ok, true);
    assert.match(fs.readFileSync(path.join(sub, 'app.js'), 'utf8'), /hello hub/);

    // Non-git fs-scan search
    const s1 = await searchWorkspaceCode(dir, 'hello hub');
    assert.equal(s1.engine, 'fs-scan');
    assert.equal(s1.matches.length, 1);
    assert.equal(s1.matches[0].file, 'src/app.js');
    assert.equal(s1.matches[0].line, 1);

    // Git repo git-grep search + draftCommitMessage + commitChanges
    git(dir, ['init', '-b', 'main']);
    git(dir, ['config', 'user.email', 't@example.com']);
    git(dir, ['config', 'user.name', 'Test']);
    git(dir, ['add', 'src/app.js']);
    git(dir, ['commit', '-m', 'init']);

    const s2 = await searchWorkspaceCode(dir, 'greeting', { regex: true });
    assert.equal(s2.engine, 'git-grep');
    assert.equal(s2.matches.length, 2);

    fs.writeFileSync(path.join(sub, 'app.js'), 'const greeting = "hello v2";\n');
    const gc = createGitCheckpoints({ dataDir: path.join(dir, '.data') });
    const draft = await gc.draftCommitMessage(dir);
    assert.match(draft.message, /app\.js/);
    const committed = await gc.commitChanges(dir, 'feat: update app', { stageAll: true });
    assert.equal(committed.ok, true);
    assert.ok(committed.hash.length >= 7);
    assert.equal(git(dir, ['status', '--porcelain', 'src/app.js']), '');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
