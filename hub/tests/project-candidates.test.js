'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { createProjectCandidates } = require('../project-candidates');
const { createProjectVerification } = require('../project-verification');
const { createVerificationRuns } = require('../verification-runs');

test('both candidates start at the same commit and only the tested passing candidate is applied', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-candidates-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const repo = path.join(dir, 'repo');
  fs.mkdirSync(repo);
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
  git(repo, 'init', '-q');
  git(repo, 'config', 'core.autocrlf', 'false');
  git(repo, 'config', 'user.email', 'fixture@localhost');
  git(repo, 'config', 'user.name', 'Fixture');
  fs.writeFileSync(path.join(repo, 'value.txt'), 'base');
  fs.writeFileSync(path.join(repo, 'value.test.cjs'),
    "require('node:test')('correct result',()=>require('node:assert/strict').equal(require('node:fs').readFileSync('value.txt','utf8'),'fixed'));\n");
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'base');
  const baseline = git(repo, 'rev-parse', 'HEAD'), starts = [];
  const fixtures = new Map();
  const runner = {
    start(spec) {
      starts.push(git(spec.cwd, 'rev-parse', 'HEAD'));
      fs.writeFileSync(path.join(spec.cwd, 'value.txt'), spec.cli === 'codex' ? 'fixed' : 'incorrect');
      fixtures.set(spec.runId, { state: 'finished', result: { outcome: 'succeeded' } });
    },
    recover: id => fixtures.get(id),
  };
  const store = createVerificationRuns(path.join(dir, 'checks.json'));
  const hub = { baseDir: dir, config: {}, verifyProjectBehavior: createProjectVerification(store, async () => {}) };
  const candidates = createProjectCandidates(hub, runner);
  const project = { id: 'proj', cwd: repo }, task = { id: 'task', title: 'Fix value', stage: 'planned' };
  await candidates.start(project, task, { candidates: ['codex', 'claude'], path: 'value.test.cjs' });
  let run;
  for (let i = 0; i < 120; i++) {
    run = candidates.view(project, task).run;
    if (run.state === 'done') break;
    await delay(40);
  }
  assert.equal(run.state, 'done');
  assert.deepEqual(starts, [baseline, baseline]);
  const [pass, fail] = run.candidates;
  assert.equal(pass.check, 'pass', pass.error);
  assert.equal(fail.check, 'fail', fail.error);
  assert.match((await candidates.diff(project, task, pass.id)).diff, /\+fixed/);
  assert.equal(git(repo, 'rev-parse', 'HEAD'), baseline);
  await assert.rejects(candidates.apply(project, task, { id: run.id, candidateId: fail.id }), /통과/);
  await candidates.apply(project, task, { id: run.id, candidateId: pass.id });
  assert.equal(git(repo, 'rev-parse', 'HEAD'), pass.commit);
  assert.equal(candidates.view(project, task).run.applied, pass.id);
});
