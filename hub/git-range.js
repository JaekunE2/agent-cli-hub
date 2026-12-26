'use strict';
const { execFile } = require('node:child_process');
const { inspectGit } = require('./git-inspector');

function selectPatch(diff, start, end, reverse) {
  const lines = diff.split('\n');
  const h = lines.slice(0, start + 1).findLastIndex(l => l.startsWith('@@ '));
  const header = lines.slice(0, lines.findIndex(l => l.startsWith('@@ ')));
  if (h < 0 || !Number.isInteger(start) || !Number.isInteger(end) || end < start || end >= lines.length ||
    !/^--- a\/|^--- "a\//m.test(header.join('\n')) || /^((new|deleted|old) |diff --cc|\\ )/m.test(diff) ||
    diff.includes('\uFFFD') || (diff.match(/^diff --git /gm) || []).length !== 1) throw Error('일반 텍스트 파일의 변경 줄만 선택하세요.');
  const body = [];
  for (let i = h + 1; i < lines.length; i++) {
    const l = lines[i];
    if (!l || l.startsWith('@@ ')) {
      if (i <= end) throw Error('한 변경 구간 안에서만 선택하세요.');
      break;
    }
    if (l.startsWith(' ') || (i >= start && i <= end)) body.push(l);
    else if (l.startsWith(reverse ? '+' : '-')) body.push(' ' + l.slice(1));
  }
  if (!body.some(l => /^[+-]/.test(l))) throw Error('추가하거나 삭제한 줄을 포함하세요.');
  return [...header, lines[h], ...body, ''].join('\n');
}

async function applyRange(cwd, input, store) {
  const root = await store.resolveRepoRoot(cwd);
  const { file, action, version, start, end } = input;
  if (!['stage','unstage','revert'].includes(action) || !file || typeof file !== 'string') throw Error('선택한 동작을 확인하세요.');
  const row = await inspectGit(root, { file, staged: action === 'unstage' });
  if (!version || row.version !== version) throw Error('변경 내용이 달라졌습니다. 다시 확인하세요.');
  const patch = selectPatch(row.diff, start, end, action !== 'stage');
  const args = ['apply','--recount','--whitespace=nowarn'];
  if (action !== 'revert') args.push('--cached');
  if (action !== 'stage') args.push('--reverse');
  const apply = flags => new Promise((resolve,reject) => {
    const git = execFile('git', [...args, ...flags, '-'], { cwd:root, windowsHide:true, timeout:10000 },
      err => err ? reject(Error('선택한 변경을 적용할 수 없습니다. 변경 범위를 확인하세요.')) : resolve());
    git.stdin.on('error', reject);
    git.stdin.end(patch);
  });
  await apply(['--check']);
  if (action === 'revert') await store.createCheckpoint(root, { label:'선택 변경 되돌리기 전', source:'backup' });
  const latest = await inspectGit(root, { file, staged: action === 'unstage' });
  if (latest.version !== version) throw Error('변경 내용이 달라졌습니다. 다시 확인하세요.');
  await apply([]);
  return { ok:true };
}
module.exports = { applyRange };
