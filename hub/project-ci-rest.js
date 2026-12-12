'use strict';

const remotePattern = /^(?:https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i;

async function readProjectCiRest(call, head, fetcher) {
  const branch = await call('git', ['branch', '--show-current']);
  const remote = (branch && await call('git', ['config', '--get', `branch.${branch}.remote`]).catch(() => '')) || 'origin';
  const url = await call('git', ['config', '--get', `remote.${remote}.url`]).catch(() => '');
  const match = remotePattern.exec(url);
  if (!match || !branch) return null;
  const [, owner, repo] = match;
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || process.env.CCD_GITHUB_TOKEN;
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'agent-cli-hub',
    ...(token && { Authorization: `Bearer ${token}` }) };
  const read = async (resource, query = '') => {
    const res = await fetcher(`https://api.github.com/repos/${owner}/${repo}/commits/${head}/${resource}${query}`, {
      headers, redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error('GitHub status unavailable');
    return res.json();
  };
  const pulls = await read('pulls', '?per_page=100');
  const candidates = pulls.filter(pull => pull.head?.sha === head && pull.head.ref === branch &&
    pull.head.repo?.full_name?.toLowerCase() === `${owner}/${repo}`.toLowerCase());
  const open = candidates.filter(pull => pull.state === 'open');
  const pr = open.length === 1 ? open[0] : candidates.length === 1 ? candidates[0] : null;
  if (!pr) return null;
  const [checks, combined] = await Promise.all([read('check-runs', '?per_page=100'), read('status', '?per_page=100')]);
  const statusCheckRollup = [...checks.check_runs, ...combined.statuses].map(check => ({
    ...check, status: check.status?.toUpperCase(), conclusion: check.conclusion?.toUpperCase(), state: check.state?.toUpperCase(),
  }));
  if (checks.total_count > checks.check_runs.length || combined.total_count > combined.statuses.length) {
    statusCheckRollup.unshift({ name: '추가 CI 검사', status: 'COMPLETED' });
  }
  return { number: pr.number, url: pr.html_url, state: pr.merged_at ? 'MERGED' : pr.state.toUpperCase(),
    isDraft:pr.draft, headRefOid: head, headRefName: branch, statusCheckRollup };
}

module.exports = { readProjectCiRest };
