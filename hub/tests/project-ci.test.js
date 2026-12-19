'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspectProjectCi } = require('../project-ci');
const { createCiWatch } = require('../project-ci-watch');

const commit = '1'.repeat(40);
const pull = { url: 'https://github.com/fixture/project/pull/1', commit, state: 'OPEN' };

test('PR check result is bound to the checked-out SHA and retains each check status', async () => {
  let local = commit;
  const run = async (cmd,args) => ({ stdout: cmd === 'git' ? args[0]==='config'?'https://github.com/fixture/project':args[0]==='branch'?'work':local : JSON.stringify({
    url: pull.url, number: 1, state: 'OPEN', headRefName:'work', headRefOid: commit, reviewDecision:'CHANGES_REQUESTED',
    statusCheckRollup: [{ name: 'build', conclusion: 'FAILURE' }, { context: 'test', state: 'PENDING' }],
  }) });
  const result = await inspectProjectCi('fixture', run);
  assert.equal(result.state, 'failed');
  assert.equal(result.pull.review,'changes');
  assert.deepEqual(result.checks, [{ name: 'build', status: 'failed' }, { name: 'test', status: 'pending' }]);
  local = '2'.repeat(40);
  assert.equal((await inspectProjectCi('fixture', run)).state, 'different-commit');
});

test('without gh the PR lookup reads checks and commit statuses for the exact GitHub commit', async () => {
  const calls = [];
  const run = async (cmd, args) => {
    if (cmd === 'gh') throw Object.assign(new Error('gh unavailable'), { code: 'ENOENT' });
    if (args[0] === 'config') return { stdout: args[2].startsWith('branch.') ? 'origin' : 'git@github.com:fixture/project.git' };
    return { stdout: args[0] === 'branch' ? 'feature' : commit };
  };
  const fetcher = async url => {
    const request = new URL(url);
    assert.equal(request.hostname, 'api.github.com');
    assert.ok(request.pathname.startsWith(`/repos/fixture/project/commits/${commit}/`));
    const operation = request.pathname.split('/').at(-1);
    calls.push(operation);
    const data = {
      pulls: [{ number: 1, html_url: pull.url, state: 'open',
        head: { sha: commit, ref: 'feature', repo: { full_name: 'fixture/project' } } }],
      'check-runs': { total_count: 1, check_runs: [{ name: 'Build', conclusion: 'success' }] },
      status: { total_count: 1, statuses: [{ context: 'Lint', state: 'failure' }] },
    }[operation];
    return { ok: true, json: async () => data };
  };
  const result = await inspectProjectCi('fixture', run, fetcher);
  assert.deepEqual(calls, ['pulls', 'check-runs', 'status']);
  assert.equal(result.state, 'failed');
  assert.equal(result.pull.commit, commit);
});

test('the CI watcher records the repair claim before dispatch and never repeats it after reopening', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-ci-watch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'watch.json');
  const task = { id: 'task', stage: 'doing', version: '1', worktreePath: dir };
  const project = { id: 'project', tasks: [task] };
  const inspect = async () => ({ state: 'failed', pull });
  const clean = async () => commit;
  const requests = [];
  const hub = { projects: { list: () => [project] }, submitProjectImprovement: async request => {
    requests.push(request);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8'))[0].state, 'claimed');
    return { result: { state: 'sent' } };
  } };
  const watch = createCiWatch(hub, file, inspect, clean);
  await watch.configure(project, task, commit, true);
  await Promise.all([watch.tick(), watch.tick()]);
  const restored = createCiWatch(hub, file, inspect, clean);
  await restored.tick();
  assert.equal((await restored.configure(project, task, commit, true)).state, 'sent');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].taskId, task.id);
});
