'use strict';

const path = require('node:path');
const internal = name => /(^|[\\/])\.hub-worktrees([\\/]|$)/i.test(name);
const exclude = ':(top,glob,icase,exclude)**/.hub-worktrees/**';
const addAll = ['add', '-A', '--', ':/', exclude];
const stagedNames = ['diff', '--cached', '--no-renames', '--name-only', '-z'];
const stagedError = 'Hub 내부 작업 폴더가 스테이징되어 있습니다. 해당 경로를 스테이지에서 제외한 뒤 다시 시도하세요.';

function checkedStaged(output) {
  const names = output.split('\0').filter(Boolean);
  if (names.some(internal)) throw Error(stagedError);
  return names;
}

function assertOutside(root) {
  if (internal(path.resolve(root))) throw Error('이미 격리된 작업 폴더입니다. 현재 폴더를 사용하거나 원본 저장소에서 격리를 시작하세요.');
}

module.exports = { internal, exclude, addAll, stagedNames, checkedStaged, assertOutside };
