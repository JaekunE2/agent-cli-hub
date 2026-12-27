'use strict';

// Opt-in Windows smoke test. Uses the same Playwright environment as side-hub-restart.cjs.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const target = model => ({ agent: 'local', serverId: 'default', model, effort: 'auto' });

async function trial() {
  const { repo, api, call, until, close } = await require('./project-loopback-setup.cjs')();
  try {
    const start = Date.now();
    const body = { name: 'Loopback', cwd: repo, goal: 'Create files', taskSize: 'detailed', maxConcurrent: 3,
      agent: 'codex', termIds: [], earlyChecks: true, execution: { plan: target('plan'), card: target('write') },
      reviewSettings: { source: 'custom', target: target('check'), autoFallback: false, fallbacks: [] } };
    const plan = await call('projects/plan', body);
    assert.equal(plan.tasks.length, 3);
    const base = await call('projects', { ...body, tasks: [] });
    const number = '1.0.0';
    const { project } = await call('projects', { ...base.project, versions: [{ number, goal: 'Check' }],
      tasks: plan.tasks.map(t => ({ ...t, version: number })) });
    assert.ok(project.tasks.every(t => t.apiExecution?.model === 'write' && !t.agent));
    const active = await call('projects', { ...project, autopilot: true });
    assert.equal(active.autoStarted.length, 3);
    const writing = await until(tasks => api.held.length === 3 && tasks.every(t => t.earlyReview?.[0]?.ok));
    assert.equal(new Set(writing.tasks.map(t => t.worktreePath)).size, 3);
    assert.equal(api.seen.size, 3);
    assert.ok(writing.tasks.every(t => t.stage === 'doing'));
    const at = Date.now();
    api.finish();
    const done = await until(tasks => tasks.every(t => t.stage === 'done'));
    const end = Date.now();
    assert.ok(done.tasks.every(t => t.testTimes.before.ok && t.testTimes.integration.ok && t.checkResults[0].reused));
    for (const file of api.files) assert.equal(fs.readFileSync(path.join(repo, file), 'utf8'), 'verified-' + file);
    const query = '?projectId=' + project.id + '&version=' + number;
    const preview = await call('projects/version-summary' + query);
    assert.equal(preview.total, 3);
    assert.equal(preview.dirty, false);
    const saved = await call('projects', { id: project.id, revision: done.revision, finalizeVersion: number, expectedHead: preview.head });
    assert.equal(saved.project.versions[0].completedCommit, preview.head);
    assert.equal((await call('projects/version-results' + query)).results.tasks.length, 3);
    return { calls: api.calls.length, ms: end - start, afterWriter: end - at, finalize: Date.now() - end,
      integrations: new Set(done.tasks.map(t => t.testTimes.integration.startedAt)).size };
  } finally { await close(); }
}

trial().then(console.log, e => { console.error(e.message); process.exitCode = 1; });
