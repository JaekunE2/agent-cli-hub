'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const sha = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;

// Simulate cumulative merges in a temporary object store. No index, refs or working files change.
async function preview(cwd, tasks, git) {
  if (tasks.length < 2 || tasks.some(t => !sha.test(t.mergeCommit))) return;
  const first = tasks[0];
  const base = first.startBase?.commit;
  const [head, objects, direct] = await Promise.all([
    git(cwd, ['rev-parse', 'HEAD']),
    git(cwd, ['rev-parse', '--path-format=absolute', '--git-path', 'objects']),
    sha.test(base) && git(cwd, ['merge-base', '--is-ancestor', base, first.mergeCommit]),
  ]);
  if (!head.ok || !objects.ok) return;
  let tip = head.stdout.trim();
  const tmp = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(tmp, 'hub-preview-'));
  const env = { GIT_OBJECT_DIRECTORY: dir, GIT_ALTERNATE_OBJECT_DIRECTORIES: objects.stdout.trim() };
  const call = args => git(cwd, args, 12000, env);
  const clean = [], blocked = new Map();
  let cleanTree;
  try {
    for (const task of tasks) {
      // A verified descendant already is the result of the first fast-forward.
      if (task === first && direct?.ok && tip === base) {
        tip = task.mergeCommit;
        clean.push(task.id);
        continue;
      }
      const dep = task.after?.find(id => blocked.has(id));
      if (dep) {
        blocked.set(task.id, { dependency: dep });
        continue;
      }
      const res = await call(['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', tip, task.mergeCommit]);
      const [tree, ...names] = res.stdout.split('\0');
      if (!sha.test(tree)) return;
      if (!res.ok) {
        if (res.code !== 1) return;
        const files = names.filter(Boolean);
        blocked.set(task.id, { count: files.length, files: files.slice(0, 5).map(s => s.slice(0, 170)) });
        continue;
      }
      clean.push(task.id);
      cleanTree = tree;
      if (task !== tasks.at(-1) && tip !== task.mergeCommit) {
        const next = await call(['commit-tree', tree, '-p', tip, '-p', task.mergeCommit, '-m', 'Hub integration preview']);
        if (!next.ok || !sha.test(next.stdout.trim())) return;
        tip = next.stdout.trim();
      }
    }
    const current = await git(cwd, ['rev-parse', 'HEAD']);
    if (!current.ok || head.stdout !== current.stdout) return { stale: true };
    return { base: head.stdout.trim(), clean, blocked, tree: cleanTree };
  } finally {
    if (path.dirname(dir) === tmp && /^hub-preview-[\w-]{6}$/.test(path.basename(dir))) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

module.exports = { preview };
