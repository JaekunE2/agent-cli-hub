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

    const wf = await writeWorkspaceFile(dir, 'src/app.js', 'const greeting = "hello hub";\nconsole.log(greeting);\n', { expectedHash: rf.hash, expectedMtimeMs: rf.mtimeMs });
    assert.equal(wf.ok, true);
    assert.match(fs.readFileSync(path.join(sub, 'app.js'), 'utf8'), /hello hub/);

    // Bug 1a: immediate external edit (0ms delta) must be rejected with conflict
    fs.writeFileSync(path.join(sub, 'app.js'), 'const greeting = "external edit";\n');
    await assert.rejects(
      () => writeWorkspaceFile(dir, 'src/app.js', 'const greeting = "overwrite";\n', { expectedHash: wf.hash }),
      (e) => e.conflict === true && /외부에서 변경/.test(e.message)
    );

    // Bug 1b: external file deletion must be rejected with conflict instead of recreating
    fs.unlinkSync(path.join(sub, 'app.js'));
    await assert.rejects(
      () => writeWorkspaceFile(dir, 'src/app.js', 'const greeting = "recreate";\n', { expectedHash: wf.hash }),
      (e) => e.conflict === true && /외부에서 삭제/.test(e.message)
    );
    assert.equal(fs.existsSync(path.join(sub, 'app.js')), false);

    // Restore file for search & git tests
    await writeWorkspaceFile(dir, 'src/app.js', 'const greeting = "hello hub";\nconsole.log(greeting);\n', { force: true });

    // Non-git fs-scan search
    const s1 = await searchWorkspaceCode(dir, 'hello hub');
    assert.equal(s1.engine, 'fs-scan');
    assert.equal(s1.matches.length, 1);
    assert.equal(s1.matches[0].file, 'src/app.js');
    assert.equal(s1.matches[0].line, 1);

    // Git repo git-grep search + untracked file search + awaited pre-write backup checkpoint
    git(dir, ['init', '-b', 'main']);
    git(dir, ['config', 'core.autocrlf', 'false']);
    git(dir, ['config', 'user.email', 't@example.com']);
    git(dir, ['config', 'user.name', 'Test']);
    fs.writeFileSync(path.join(dir, '.gitignore'), 'ignored.txt\n');
    git(dir, ['add', 'src/app.js', '.gitignore']);
    git(dir, ['commit', '-m', 'init']);

    // Bug 4: newly created untracked file in a Git repo MUST be found (while .gitignore stays excluded)
    fs.writeFileSync(path.join(sub, 'brand-new.js'), 'const uniqueUntrackedToken = 42;\n');
    fs.writeFileSync(path.join(dir, 'ignored.txt'), 'uniqueUntrackedToken\n');
    const sNew = await searchWorkspaceCode(dir, 'uniqueUntrackedToken');
    assert.equal(sNew.engine, 'git-grep');
    const filtered=await searchWorkspaceCode(dir,'uniqueUntrackedToken',{matchFile:f=>f.endsWith('.txt')});
    assert.deepEqual(filtered.matches,[]);
    await assert.rejects(searchWorkspaceCode(dir,'hello',{signal:AbortSignal.abort()}),{name:'AbortError'});
    assert.equal(sNew.matches.length, 1);
    assert.equal(sNew.matches[0].file, 'src/brand-new.js');

    const s2 = await searchWorkspaceCode(dir, 'greeting', { regex: true });
    assert.equal(s2.engine, 'git-grep');
    assert.equal(s2.matches.length, 2);

    const name='src/한글 파일.js';
    fs.writeFileSync(path.join(dir,name),'one\ntwo:한글테스트\n');
    git(dir,['add','--',name]);
    for (const folder of ['.hub-worktrees/tmp','src/node_modules/lib']) {
      fs.mkdirSync(path.join(dir,folder),{recursive:true});
      fs.writeFileSync(path.join(dir,folder,'skip.js'),'한글테스트');
    }
    const hits=await searchWorkspaceCode(dir,'한글테스트');
    assert.deepEqual(hits.matches,[{file:name,line:2,text:'two:한글테스트'}]);

    // Bug 2: beforeWrite checkpoint MUST capture pre-edit content before write completes
    const gc = createGitCheckpoints({ dataDir: path.join(dir, '.data') });
    const beforeRead = readWorkspaceFile(dir, 'src/app.js');
    let backupId = '';
    await writeWorkspaceFile(dir, 'src/app.js', 'const greeting = "after save v2";\n', {
      expectedHash: beforeRead.hash,
      beforeWrite: async () => {
        const ck = await gc.createCheckpoint(dir, { label: 'pre-save', source: 'backup' });
        backupId = ck.checkpoint.id;
      },
    });
    assert.ok(backupId);
    assert.match(fs.readFileSync(path.join(sub, 'app.js'), 'utf8'), /after save v2/);
    await gc.restoreCheckpoint(dir, backupId);
    assert.match(fs.readFileSync(path.join(sub, 'app.js'), 'utf8'), /hello hub/);

    fs.writeFileSync(path.join(sub, 'app.js'), 'const greeting = "hello v2";\n');
    assert.equal(git(dir, ['diff','--cached','--name-only','-z']),name+'\0');
    assert.match((await gc.draftCommitMessage(dir)).message, /한글 파일\.js/);
    await gc.unstageFile(dir,name);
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
