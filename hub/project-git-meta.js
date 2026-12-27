'use strict';

async function metadata(git, dir) {
  const info = await git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir', '--show-prefix',
    '--show-toplevel', 'HEAD', '--symbolic-full-name', 'HEAD']);
  const lines = info.stdout.trimEnd().split(/\r?\n/);
  const [repo, prefix, root, commit, ref] = lines;
  if (!info.ok || !repo || !root || lines.length !== 5 || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(commit)) return;
  return { repo, prefix, root, commit, ref };
}

async function branchHead(git, cwd) {
  const current = await metadata(git, cwd);
  if (!current?.ref.startsWith('refs/heads/')) throw new Error('대상 브랜치를 확인할 수 없습니다.');
  return current;
}

const taskBranchId = id => String(id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 8) || 'task';

module.exports = { metadata, branchHead, taskBranchId };
