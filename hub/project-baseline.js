'use strict';

const { covers, overlap, paths } = require('./project-ownership');

async function changes(git, cwd, base) {
  const [status, committed] = await Promise.all([
    git(cwd, ['status', '--porcelain=v1', '-z', '--no-renames', '-uall',
      ...(base ? [] : ['--', '.', ':(exclude).hub-worktrees'])]),
    base && git(cwd, ['diff', '--no-renames', '--name-only', '-z', base, 'HEAD']),
  ]);
  if (!status.ok) throw new Error('작업 폴더 변경 내역을 확인하지 못했습니다.');
  if (base && !committed.ok) throw new Error('기준 커밋과 작업 변경을 비교하지 못했습니다.');
  const files = status.stdout.split('\0').filter(Boolean).map(s => s.slice(3));
  if (committed) files.push(...committed.stdout.split('\0').filter(Boolean));
  return [...new Set(files)];
}

async function baseline(git, cwd, head) {
  if (!head) return {};
  const prefix = await git(cwd, ['rev-parse', '--show-prefix']);
  if (!prefix.ok) return { error: '저장소 기준 폴더를 확인하지 못했습니다.' };
  try {
    const dir = prefix.stdout.trimEnd();
    return { head, prefix: dir, dirty: (await changes(git, cwd)).map(file => file.slice(dir.length)) };
  } catch (e) { return { error: e.message }; }
}

function startProblem(task, base) {
  if (base.error) return base.error;
  if (!base.dirty?.length) return;
  const file = overlap(task.writePaths, base.dirty);
  if (file || !task.writePaths?.length) return '로컬 변경 ' + base.dirty.length + '개 · '
    + (file ? file + ' 경로가 겹칩니다.' : '담당 경로를 확인할 수 없습니다.')
    + ' 작업 기준을 확인하고 변경을 정리하거나 담당 경로를 지정하세요.';
}

function checkPaths(task, files, relative = [], note) {
  const prefix = task.startBase?.prefix || '';
  for (const name of files) {
    if (!name.startsWith(prefix)) return '프로젝트 폴더 밖의 변경이 발견되어 자동 반영을 중지했습니다.';
    const file = name.slice(prefix.length);
    relative.push(file);
    try { paths([file]); } catch { return '보호 경로 또는 지원하지 않는 경로가 변경되어 자동 반영을 중지했습니다.'; }
    if (task.writePaths && !task.writePaths.some(owner => covers(owner, file))) {
      if (note) note.file = file;
      return '담당 범위 밖 변경 · ' + file + ' · 경로와 변경 내용을 확인하고 다시 검토하세요.';
    }
  }
}

async function scopeProblem(git, task, run) {
  if (!task.worktreePath) return;
  try {
    const relative = [];
    const error = checkPaths(task, await changes(git, task.worktreePath, task.startBase?.commit), relative);
    if (error) return error;
    if (run && task.startBase?.commit) {
      try {
        const digest = await require('./project-scope-digest').scopeDigest(task.worktreePath, relative);
        if (run.scopeDigest && run.scopeDigest !== digest) return '검토 중 작업 내용이 바뀌었습니다. 다시 검토하세요.';
        run.scopeDigest = digest;
      } catch { return '작업 파일의 검토 기준을 확인하지 못했습니다.'; }
    }
  } catch (e) { return e.message; }
}

module.exports = { baseline, startProblem, scopeProblem, changes, checkPaths };
