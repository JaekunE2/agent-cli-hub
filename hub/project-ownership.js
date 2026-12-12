'use strict';

const schema = { type: 'array', maxItems: 24, items: { type: 'string', minLength: 1, maxLength: 240 } };
const key = s => s.replace(/\\/g, '/').normalize('NFC').toLowerCase();

function paths(list) {
  const fail = () => { throw new Error('담당 파일은 프로젝트 안의 상대 경로로 최대 24개까지 지정하세요.'); };
  if (!Array.isArray(list) || list.length > schema.maxItems) fail();
  const unique = new Map();
  for (const item of list) {
    if (typeof item !== 'string') fail();
    const path = item.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
    if (!path || path.length > 240 || /[\x00-\x1f:*?"<>|]/.test(path)
      || path.split('/').some(p => !p || /[. ]$/.test(p) || /^(\.git|\.hub-worktrees|\.token|\.env(?:\..+)?|\.ssh)$/i.test(p))) fail();
    unique.set(key(path), path);
  }
  return [...unique.values()];
}

function covers(boundary, file) {
  return key(file) === key(boundary) || key(file).startsWith(key(boundary) + '/');
}

function overlap(a, b) {
  return a?.find(x => b?.some(y => covers(x, y) || covers(y, x)));
}

const planRule = [
  'Set writePaths on each card to the exact relative files it may change (max 24, no globs). Use [] only for read-only work. Include new files and tests. Prefer files to entire folders.',
  'Give each shared entry point, interface, schema or new scaffold one owner. If consumers need that contract, create it once first and put only those consumers after it. Split clients using mock responses from final integration checks. Do not chain unrelated work.',
  'For a check verifiable by reading only one file, prefix its text with [relative/path] from writePaths. Keep runtime, regression and combined checks unprefixed.',
].join('\n');

function instructions(task, project) {
  return [
    task.writePaths && (task.writePaths.length
      ? '수정 담당 경로(하위 파일 포함): ' + task.writePaths.join(', ') + '. 다른 파일 변경이 필요하면 수정 전에 요청하세요.'
      : '읽기 전용 작업입니다. 파일을 수정하지 마세요.'),
    project.nativeChecks && !task.apiExecution && '현재 CLI가 자체 하위 에이전트를 지원하면 독립적인 조사·검증만 읽기 전용으로 병렬 분담하세요. 파일 수정은 본인이 담당하고 결과와 근거를 정리하세요. 다른 CLI·API는 호출하지 마세요.',
  ].filter(Boolean).join('\n');
}

module.exports = { schema, paths, covers, overlap, planRule, instructions };
