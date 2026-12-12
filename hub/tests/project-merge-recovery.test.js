'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { checkAutopilotCompletions } = require('../project-autopilot');
const { fingerprint } = require('../project-history');

test('recovery refuses a failed or missing test even with a clean merged commit and a success report', async t => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-recovery-check-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '--allow-empty', '-qm', 'initial');
  const mergeCommit = git('rev-parse', 'HEAD');
  for (const result of [false, { ran: false }, { ran: true, ok: false }, { ran: true, ok: true }]) {
    let project = { id: 'p', cwd, tasks: [
      { id: 'a', stage: 'merge', reviewStatus: 'merge-session', mergeTermId: 'm', mergeCommit },
    ] };
    const at = Date.now() - 30000;
    const msgs = [{ role: 'user', text: 'Verify', ts: at }, { role: 'assistant', text: 'Success', ts: at + 5 }];
    const term = { id: 'm', exited: 0, meta: { projectDelivery: { at, digest: fingerprint('Verify') },
      projectMerge: { projectId: 'p', taskIds: ['a'], tip: mergeCommit } } };
    let tests = 0;
    const hub = { terms: new Map([['m', term]]), termSessionId: () => 's', index: { get: () => ({ msgs }) },
      validateIntegration: () => { tests++; return result; },
      projects: { list: () => [project], save: p => project = p } };
    const jobs = await checkAutopilotCompletions(hub);
    await Promise.all(jobs.map(job => job.promise));
    assert.equal(tests, 1);
    assert.equal(project.tasks[0].reviewStatus, result.ok ? 'approved' : 'merge-blocked');
    assert.equal(project.tasks[0].stage, result.ok ? 'done' : 'merge');
  }
});
