'use strict';

const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { completeAutopilotTask } = require('../project-autopilot');

test('one test gate feeds two independent checks and persists only verified results', async t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-check-run-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = path.join(dir, 'repo');
  fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ scripts: { test: 'node test.js' } }));
  fs.writeFileSync(path.join(cwd, 'test.js'), "require('fs').appendFileSync('tests.txt','x')");
  const projects = require('../projects')(path.join(dir, 'projects.json'));
  const task = { id: 'abc', title: 'Filter', detail: 'Verify filter', stage: 'doing', termId: '', after: [],
    checks: ['search', 'reset', 'page', 'error', 'empty', 'loading'] };
  const p = projects.save({ cwd, name: 'demo', agent: 'codex', autopilot: true, termIds: [], tasks: [task], goal: '' });
  const batches = [];
  const hub = { projects, baseDir: dir, terms: new Map(), codexLaunch(args) {
    const schema = JSON.parse(fs.readFileSync(args[args.indexOf('--output-schema') + 1]));
    const ids = schema.properties.checks.items.properties.id.enum;
    batches.push(ids);
    const response = { verdict: 'APPROVE', reason: 'verified', checks: ids.map(id => ({ id, verdict: 'APPROVE', reason: 'reason ' + id })) };
    return { cmd: process.execPath, args: ['-e',
      "require('fs').writeFileSync(process.argv[1],process.argv[2])",
      args[args.indexOf('--output-last-message') + 1], JSON.stringify(response)] };
  } };
  const result = await completeAutopilotTask(hub, p.id, task.id);
  assert.equal(result.approved, true, result.error);
  assert.equal(batches.length, 2);
  assert.equal(fs.readFileSync(path.join(cwd, 'tests.txt'), 'utf8'), 'x');
  const latest = projects.list()[0];
  const saved = latest.tasks[0];
  assert.equal(saved.stage, 'done');
  assert.deepEqual(saved.checkResults.map(c => c.reason), [1,2,3,4,5,6].map(id => 'reason ' + id));
  const reset = projects.save({ ...latest, tasks: [{ ...saved, stage: 'planned' }] });
  assert.equal(reset.tasks[0].checkResults, undefined);
});
