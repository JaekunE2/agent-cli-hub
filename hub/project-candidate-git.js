'use strict';

const path = require('node:path');
const { addAll, checkedStaged, stagedNames, assertOutside } = require('./git-internal-paths');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);

async function git(cwd, ...args) {
  return (await exec('git', args, { cwd, windowsHide: true, timeout: 30000, maxBuffer: 2 * 1024 * 1024 })).stdout.trimEnd();
}

async function candidateBaseline(cwd) {
  const [root, commit, branch] = await Promise.all([
    git(cwd, 'rev-parse', '--show-toplevel'), git(cwd, 'rev-parse', 'HEAD'), git(cwd, 'symbolic-ref', 'HEAD'),
  ]);
  return { root: path.resolve(root), commit, branch };
}

async function candidateWorktree(root, dir, base) {
  assertOutside(root);
  await git(root, 'worktree', 'add', '--detach', dir, base);
  return dir;
}

async function commitCandidate(cwd, base) {
  const ancestor = await git(cwd, 'merge-base', base, 'HEAD');
  if (ancestor !== base) throw new Error('후보 작업의 기준 커밋이 바뀌었습니다.');
  if (await git(cwd, 'status', '--porcelain')) {
    await git(cwd, ...addAll);
    if (checkedStaged(await git(cwd, ...stagedNames)).length) await git(cwd, 'commit', '-m', 'Hub candidate');
  }
  const commit = await git(cwd, 'rev-parse', 'HEAD');
  const files = (await git(cwd, 'diff', '--name-only', '-z', base, commit)).split('\0').filter(Boolean);
  return { commit, files: files.slice(0, 100), fileCount: files.length };
}

async function applyCandidate(cwd, base, commit) {
  const current = await candidateBaseline(cwd);
  if (current.root === base.root && current.branch === base.branch && current.commit === commit) return;
  const status = await git(cwd, 'status', '--porcelain', '--untracked-files=normal');
  if (current.root !== base.root || current.branch !== base.branch || current.commit !== base.commit ||
      status.split(/\r?\n/).some(line => line && line !== '?? .hub-worktrees/')) {
    throw new Error('대상 브랜치 또는 작업 폴더가 바뀌었습니다. 현재 변경을 확인하세요.');
  }
  await git(cwd, 'merge', '--ff-only', '--no-overwrite-ignore', commit);
  if (await git(cwd, 'rev-parse', 'HEAD') !== commit) throw new Error('적용된 커밋을 확인하지 못했습니다.');
}

async function candidateDiff(root, base, commit) {
  const diff = await git(root, 'diff', '--no-color', '--no-ext-diff', '--no-textconv', base, commit);
  return { diff: diff.slice(0, 32000), truncated: diff.length > 32000 };
}

async function restoreFiles(tree,commit,files) {
  await git(tree,'--literal-pathspecs','restore','--source='+commit,'--staged','--worktree','--',...files);
}

module.exports = { restoreFiles, candidateBaseline, candidateWorktree, commitCandidate, applyCandidate, candidateDiff };
