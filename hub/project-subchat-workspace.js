'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const run = require('node:util').promisify(execFile);

async function git(cwd, ...args) {
  return (await run('git', args, { cwd, timeout: 30000, windowsHide: true })).stdout.trim();
}

async function createSubChatWorkspace(source, root, id, applySource = source) {
  const sourceRoot = await git(source, 'rev-parse', '--show-toplevel').catch(() => '');
  if (!sourceRoot) throw new Error('격리 분기는 Git 작업 폴더에서 사용할 수 있습니다.');
  const targetRoot = await git(applySource, 'rev-parse', '--show-toplevel');
  const common = cwd => git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  if (path.relative(await common(sourceRoot), await common(targetRoot))) throw new Error('같은 Git 저장소의 작업 폴더에서만 분기할 수 있습니다.');
  const relative = path.relative(await fs.promises.realpath(sourceRoot), await fs.promises.realpath(source));
  if (path.isAbsolute(relative) || relative.split(path.sep).includes('..')) throw new Error('Git 작업 폴더의 경로를 확인하세요.');
  const base = await git(sourceRoot, 'rev-parse', 'HEAD');
  const sourceRef = await git(targetRoot, 'symbolic-ref', '-q', 'HEAD').catch(() => '');
  const workspace = path.join(root, id);
  await fs.promises.mkdir(root, { recursive: true });
  await git(sourceRoot, 'worktree', 'add', '--detach', workspace, base);
  return { cwd: path.join(workspace, relative), isolation: { sourceRoot: targetRoot, sourceRef, workspace, base } };
}

async function applySubChatWorkspace(isolation, currentSource) {
  const { sourceRoot, workspace, base } = isolation;
  const root = await git(currentSource, 'rev-parse', '--show-toplevel').catch(() => '');
  if (!root || path.relative(root, sourceRoot)) throw new Error('분기를 만든 원래 Git 작업 폴더에서 적용하세요.');
  const currentRef = await git(sourceRoot, 'symbolic-ref', '-q', 'HEAD').catch(() => '');
  if (currentRef !== isolation.sourceRef) throw new Error('원래 Git 브랜치로 돌아간 뒤 적용하세요.');
  if (await git(workspace, 'status', '--porcelain') || await git(sourceRoot, 'status', '--porcelain')) {
    throw new Error('원본과 분기 작업 폴더의 변경을 먼저 커밋하세요.');
  }
  const head = await git(workspace, 'rev-parse', 'HEAD');
  const sourceHead = await git(sourceRoot, 'rev-parse', 'HEAD');
  const includes = (older, newer) => git(sourceRoot, 'merge-base', '--is-ancestor', older, newer).then(() => true, () => false);
  if (!await includes(base, head) || !await includes(sourceHead, head)) {
    throw new Error('원본과 분기의 커밋이 갈라졌습니다. Git에서 검토 후 병합하세요.');
  }
  if (head !== sourceHead) await git(sourceRoot, 'merge', '--ff-only', head);
  return head;
}

module.exports = { createSubChatWorkspace, applySubChatWorkspace };
