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
  const origin=()=>call('git',['config','--get','remote.origin.url']).catch(()=>'');
  const branch=()=>call('git',['branch','--show-current']).catch(()=>'');
  const [remote,ref]=await Promise.all([origin(),branch()]);
  let site;
  try { site=require('./forge').forge(remote,fetcher); }
  catch { return {state:'unavailable',reason:'지원하는 원격 저장소를 확인하세요.'}; }
  if(!ref)return {state:'unavailable',reason:'작업 브랜치를 먼저 선택하세요.'};
  const changed=async()=>await call('git',['rev-parse','--verify','HEAD']).catch(()=>'')!==head ||
    await branch()!==ref || await origin()!==remote;
  if (site.lab) {
    try {
      site.branch=ref;
      const result=await require('./forge-review').gitlabCi(site,head);
      if (await changed()) result.state='different-commit';
      return result;
    } catch { return {state:'unavailable',reason:'GitLab MR 조회 권한과 GITLAB_HOST를 확인하세요.'}; }
  }
  let pr;
  try {
    pr = JSON.parse(await call('gh', ['pr','view','--repo',site.repo,'--json','number,url,state,headRefName,headRefOid,isCrossRepository,isDraft,reviewDecision,mergeStateStatus,statusCheckRollup','--',ref]));
  } catch (error) {
    pr = await require('./project-ci-rest').readProjectCiRest(call, head, fetcher).catch(() => null);
    const reason = error.code === 'ENOENT' ? '이 커밋의 GitHub PR을 확인할 수 없습니다. 등록된 원격 저장소와 읽기 권한을 확인하세요.' :
      /no pull requests? found for branch/i.test(error.stderr || '') ? '현재 브랜치의 PR을 찾을 수 없습니다.' :
      'PR 상태를 읽지 못했습니다. GitHub CLI의 로그인과 저장소 접근 권한을 확인하세요.';
    if (!pr) return { state: 'unavailable', reason };
  }
  if (!githubPull.test(pr?.url) || pr.url.toLowerCase()!==(site.base+'/pull/'+pr.number).toLowerCase() || pr.isCrossRepository || pr.headRefName!==ref || !Number.isInteger(pr.number) || !/^[a-f\d]{40,64}$/.test(pr.headRefOid)) {
    return { state: 'unavailable', reason: 'GitHub PR과 커밋을 확인할 수 없습니다.' };
  }
  const checks = (Array.isArray(pr.statusCheckRollup) ? pr.statusCheckRollup : []).filter(Boolean).map(check => ({
    name: String(check.name || check.context || 'CI').slice(0, 140), status: classifyCheck(check),
  }));
  const state = head !== pr.headRefOid || await changed() ? 'different-commit' : !checks.length ? 'no-checks'
    : ['failed', 'pending', 'uncertain', 'passed'].find(status => checks.some(check => check.status === status));
  const review=pr.isDraft?'draft':pr.mergeStateStatus==='DIRTY'?'conflict':
    ({CHANGES_REQUESTED:'changes',APPROVED:'approved',REVIEW_REQUIRED:'required'})[pr.reviewDecision];
  return { state, checks: checks.slice(0, 100), pull: { review,number: pr.number, url: pr.url, commit: pr.headRefOid,
    state: ['OPEN', 'CLOSED', 'MERGED'].includes(pr.state) ? pr.state : '' } };
}

module.exports = { inspectProjectCi };
