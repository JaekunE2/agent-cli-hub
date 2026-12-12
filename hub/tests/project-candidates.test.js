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

for (const [agents,repair] of [[['codex','claude'],false],[['codex','claude','agy'],false],[['codex','claude','agy'],true]]) test(agents.length + (repair?' with repair':'') + ' candidates start at the same commit and only the tested passing candidate is applied', async t => {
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
      fs.writeFileSync(path.join(spec.cwd, 'value.txt'), spec.cli === 'codex' || spec.cli==='claude' && spec.stdinText.includes('이전 시안') ? 'fixed' :
        spec.stdinText.includes('이전 시안') ? 'still wrong' : 'incorrect');
      fixtures.set(spec.runId, { state: 'finished', result: { outcome: 'succeeded' } });
    },
    recover: id => fixtures.get(id),
  };
  const store = createVerificationRuns(path.join(dir, 'checks.json'));
  const hub = { agyEnabled:true, baseDir: dir, config: {}, verifyProjectBehavior: createProjectVerification(store, async () => {}) };
  const candidates = createProjectCandidates(hub, runner);
  const project = { id: 'proj', cwd: repo }, task = { id: 'task', title: 'Fix value', stage: 'planned' };
  await candidates.start(project, task, { candidates: agents, repair, path: 'value.test.cjs' });
  let run;
  for (let i = 0; i < 400; i++) {
    run = candidates.view(project, task).run;
    if (run.state === 'done') break;
    await delay(40);
  }
  assert.equal(run.state, 'done');
  assert.deepEqual(starts.slice(0,agents.length), agents.map(()=>baseline));
  assert.equal(starts.length,repair?5:agents.length);
  if(repair){
    const retries=run.candidates.filter(c=>c.repairOf);
    assert.deepEqual(retries.map(c=>c.check).sort(),['fail','pass']);
    for(const row of retries){
      const original=run.candidates.find(c=>c.id===row.repairOf);
      assert.equal(original.check,'fail');
      assert.ok(starts.slice(3).includes(original.commit));
      assert.notEqual(row.commit,original.commit);
    }
  }
  const [pass, fail] = run.candidates;
  assert.equal(pass.check, 'pass', pass.error);
  assert.equal(fail.check, 'fail', fail.error);
  assert.match((await candidates.diff(project, task, pass.id)).diff, /\+fixed/);
  assert.equal(git(repo, 'rev-parse', 'HEAD'), baseline);
  await assert.rejects(candidates.apply(project, task, { id: run.id, candidateId: fail.id }), /통과/);
  const draft = path.join(await candidates.directory(project,task,pass.id),'value.txt');
  fs.writeFileSync(draft,'unverified');
  await assert.rejects(candidates.directory(project,task,pass.id), /후보 폴더/);
  await assert.rejects(candidates.apply(project,task,{id:run.id,candidateId:pass.id}), /후보 폴더/);
  fs.writeFileSync(draft,'fixed');
  await candidates.apply(project, task, { id: run.id, candidateId: pass.id });
  assert.equal(git(repo, 'rev-parse', 'HEAD'), pass.commit);
  assert.equal(candidates.view(project, task).run.applied, pass.id);
});
