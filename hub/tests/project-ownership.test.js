'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { paths, overlap } = require('../project-ownership');
const { readLeaderPlan, buildSubtaskPrompt } = require('../project-plan');
const { select } = require('../project-dispatch');

test('declared writers only queue conflicting scopes and can refill the spare slot', () => {
  const draft = { name: 'demo', goal: 'filters', cwd: process.cwd(), taskSize: 'detailed', existingPlan: { tasks: [] } };
  const row = (title, file) => ({ title, kind: 'dev', detail: 'change', after: [], writePaths: [file], checks: ['test'] });
  const tasks = [row('A', 'app/src'), row('B', 'App/src/main.ts'), row('C', 'app/src-new/ui.ts')];
  const p = readLeaderPlan(JSON.stringify({ intent: 'run', reply: 'go', tasks }), draft);
  const { candidates, waits } = select({ ...draft, tasks: p.tasks }, p.tasks, 2, {}, true);
  assert.deepEqual(candidates.map(t => t.title), ['A', 'C']);
  assert.equal(waits.get(p.tasks[1].id).taskId, p.tasks[0].id);
  assert.match(buildSubtaskPrompt(draft, p.tasks[0], {}), /app\/src/);
  assert.deepEqual(paths(['./app\\src/', 'app/src']), ['app/src']);
  assert.ok(!overlap(['app/src'], ['app/src2']));
  for (const file of ['../x', '/tmp/t', 'C:\\tmp', 'a/.git/config', '**', '.token', '.hub-worktrees/file']) {
    assert.throws(() => paths([file]), /담당/);
  }
  assert.throws(() => paths(['x\ny']), /담당/);
});
