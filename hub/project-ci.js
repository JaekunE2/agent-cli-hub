'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execute = promisify(execFile);
const githubPull = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/i;
const failure = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE']);
const success = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL']);

function classifyCheck(check) {
  const result = check.conclusion || check.state || '';
  if (failure.has(result)) return 'failed';
  if (success.has(result)) return 'passed';
  if (result === 'CANCELLED' || result === 'STALE') return 'uncertain';
  return check.status === 'COMPLETED' ? 'uncertain' : 'pending';
}

async function inspectProjectCi(cwd, run = execute, fetcher = fetch) {
  const call = (cmd, args) => run(cmd, args, {
    cwd, windowsHide: true, timeout: 12000, maxBuffer: 512 * 1024,
    env: { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
  }).then(result => result.stdout.trim());
  const head = await call('git', ['rev-parse', '--verify', 'HEAD']).catch(() => '');
  if (!/^[a-f\d]{40,64}$/.test(head)) return { state: 'unavailable', reason: '작업 폴더에서 Git 커밋을 찾을 수 없습니다.' };
  let pr;
  try {
    pr = JSON.parse(await call('gh', ['pr', 'view', '--json', 'number,url,state,headRefOid,statusCheckRollup']));
  } catch (error) {
    pr = await require('./project-ci-rest').readProjectCiRest(call, head, fetcher).catch(() => null);
    const reason = error.code === 'ENOENT' ? '이 커밋의 GitHub PR을 확인할 수 없습니다. 등록된 원격 저장소와 읽기 권한을 확인하세요.' :
      /no pull requests? found for branch/i.test(error.stderr || '') ? '현재 브랜치의 PR을 찾을 수 없습니다.' :
      'PR 상태를 읽지 못했습니다. GitHub CLI의 로그인과 저장소 접근 권한을 확인하세요.';
    if (!pr) return { state: 'unavailable', reason };
  }
  if (!githubPull.test(pr?.url) || !Number.isInteger(pr.number) || !/^[a-f\d]{40,64}$/.test(pr.headRefOid)) {
    return { state: 'unavailable', reason: 'GitHub PR과 커밋을 확인할 수 없습니다.' };
  }
  const current = await call('git', ['rev-parse', '--verify', 'HEAD']).catch(() => '');
  const checks = (Array.isArray(pr.statusCheckRollup) ? pr.statusCheckRollup : []).filter(Boolean).map(check => ({
    name: String(check.name || check.context || 'CI').slice(0, 140), status: classifyCheck(check),
  }));
  const state = head !== current || current !== pr.headRefOid ? 'different-commit' : !checks.length ? 'no-checks'
    : ['failed', 'pending', 'uncertain', 'passed'].find(status => checks.some(check => check.status === status));
  return { state, checks: checks.slice(0, 100), pull: { number: pr.number, url: pr.url, commit: pr.headRefOid,
    state: ['OPEN', 'CLOSED', 'MERGED'].includes(pr.state) ? pr.state : '' } };
}

module.exports = { inspectProjectCi };
