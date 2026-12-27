const test = require('node:test');
const assert = require('node:assert/strict');
const { behaviorStatus } = require('../project-release');
const code = require('node:fs').readFileSync(require.resolve('../public/project-git.js'), 'utf8');
const commit = 'a'.repeat(40);
const version = { number: '1.0.0', baseCommit: commit };
const p = { id: 'demo', revision: 1, scope: { number: version.number, version }, tasks: [{ id: 't', stage: 'done' }] };
const data = { revision: 1, local: true, checks: [{ id: 't', status: 'unknown' }] };

test('only current behavior evidence, newest per group, counts', () => {
  const run = { kind: 'behavior', group: 'x', createdAt: 8, status: 'pass', commit };
  const check = (...runs) => behaviorStatus(runs, { lastRun: { startedAt: 6 } }, { completedCommit: commit });
  assert.equal(check(run, { ...run, status: 'running' }), 'pass');
  assert.equal(check({ ...run, createdAt: 4 }), 'unknown');
  assert.equal(check({ ...run, kind: 'html' }), 'unknown');
  assert.equal(check({ ...run, commit: '' }, run), 'unknown');
  assert.equal(check(run, { ...run, group: 'y', status: 'fail' }), 'fail');
  assert.equal(check({ ...run, status: 'running' }, run), 'running');
});

test('done cards open the existing preview without a write or deployment claim', async () => {
  const area = {}, state = { sel: { id: p.id, version: version.number } };
  const preview = { focus() {}, click() { this.clicked = true; } };
  const ui = { state, projectTab: 'versions', esc: String, URLSearchParams,
    openDrawer: () => ({ isConnected: true, close() {} }),
    api: async (_, options) => { assert.equal(options.method, undefined); return data; },
    openProject: async (...args) => { ui.navigation = args; },
    $: selector => selector === 'section' ? area : selector.includes('data-finalize-version') ? preview : {} };
  require('node:vm').runInNewContext(code, ui);
  await ui.openProjectRelease(p);
  assert.match(area.innerHTML, /미확정/);
  assert.match(area.innerHTML, /미확인<\/span> 1/);
  assert.doesNotMatch(area.innerHTML, /data-release="record"/);
  await area.onclick({ target: { closest: () => ({ dataset: { release: 'finalize' } }) } });
  assert.deepEqual(ui.navigation, ['demo', 'versions', '1.0.0']);
  assert.equal(preview.clicked, true);
  const render = extra => ui.projectReleaseHTML({ ...p, scope: { version: { ...version, ...extra } } }, data);
  assert.doesNotMatch(render({ snapshotId: 'snapshot' }), /data-release="finalize"/);
  assert.match(render({ completedCommit: commit }), /배포 확인 기록/);
  data.local = false;
  assert.doesNotMatch(render({ completedCommit: commit }), /data-release="record"/);
});
