'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCodeOperations } = require('../code-workspace-operations');
const { findFiles } = require('../code-workspace-file-search');
const { snapshotTurn } = require('../non-git-turn-snapshot');
const { writeWorkspaceFile, readWorkspaceFile } = require('../code-workspace');

test('non-Git file operations preserve older content, trash safely, and find fuzzy matches', async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-versions-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const cwd = path.join(temp, 'project');
  fs.mkdirSync(cwd);
  const ops = createCodeOperations(path.join(temp, 'data'));
  ops.mutate(cwd, { action: 'folder', path: 'src' });
  ops.mutate(cwd, { action: 'file', path: 'src/app-tools.js' });
  assert.throws(() => ops.mutate(cwd, { action: 'file', path: 'src/app-tools.js' }), /EEXIST/);
  assert.throws(() => ops.mutate(cwd, { action: 'folder', path: '../elsewhere' }));
  await writeWorkspaceFile(cwd, 'src/app-tools.js', 'const app = 1;\r\n');
  await snapshotTurn(cwd, ops.backup);
  await writeWorkspaceFile(cwd, 'src/app-tools.js', 'const app = 2;\r\n', {
    beforeWrite: ({ root, rel, full }) => ops.backup(root, rel, full),
  });
  const { ids } = ops.history(cwd, 'src/app-tools.js');
  assert.equal(ids.length, 1);
  assert.equal(ops.history(cwd, 'src/app-tools.js', ids[0]).content, 'const app = 1;\r\n');
  ops.mutate(cwd, { action: 'restore', path: 'src/app-tools.js', id: ids[0] });
  assert.equal(readWorkspaceFile(cwd, 'src/app-tools.js').content, 'const app = 1;\r\n');
  const renamed = ops.mutate(cwd, { action: 'rename', path: 'src/app-tools.js', destination: 'src/my-app-tools.js' });
  assert.deepEqual(await findFiles(cwd, 'matjs'), [renamed.path]);
  const trashed = ops.mutate(cwd, { action: 'trash', path: 'src' });
  assert.equal(fs.existsSync(path.join(cwd, renamed.path)), false);
  assert.equal(fs.existsSync(path.join(trashed.backup, 'item', 'my-app-tools.js')), true);
  ops.mutate(cwd, { action: 'untrash', path: 'src', id: trashed.id });
  assert.equal(readWorkspaceFile(cwd, renamed.path).content, 'const app = 1;\r\n');
});
