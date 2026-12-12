'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('execution times are server owned, associated with a run and not repeated on polling', t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-events-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = require('../projects')(path.join(dir, 'p.json'));
  const taskId = 'test';
  const task = { id: taskId, stage: 'doing', title: 'Run', detail: '', after: [], termId: '' };
  const p = store.save({ cwd: dir, name: 'test', goal: '', tasks: [task], termIds: [] },
    { taskRun: { taskId, run: { termId: 't1', agent: 'codex' } } });
  const target = { projectId: p.id, taskId };
  assert.equal(store.markExecution(target, 'other', 'writing'), false);
  assert.equal(store.markExecution(target, 't1', 'writing'), true);
  assert.equal(store.markExecution(target, 't1', 'writing'), false);
  const latest = () => store.list()[0];
  store.save({ ...latest(), tasks: [{ ...task, timeline: [], reviewStatus: 'awaiting-input' }] });
  const result = store.save({ ...latest(), tasks: [{ ...task, stage: 'done', timeline: [{ phase: 'fake', at: 1 }] }] });
  assert.deepEqual(result.tasks[0].timeline.map(e => e.phase), ['starting', 'writing', 'awaiting-input', 'done']);
  assert.equal(store.markExecution(target, 't1', 'writing'), false);
});

test('overlap excludes approval waits, counts triply overlapping time once and ignores touching edges', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/project-timeline.js'), 'utf8'), context);
  const row = (...entries) => ({ times: context.projectIntervals({
    timeline: entries.map(([phase, at]) => ({ phase, at })),
  }, 100) });
  const stats = context.projectParallelStats([
    row(['writing', 0], ['awaiting-input', 20], ['writing', 30], ['done', 45]),
    row(['writing', 10], ['done', 40]),
    row(['writing', 15], ['done', 20]),
    row(['writing', 45], ['done', 65]),
  ]);
  assert.equal(stats.overlap, 20);
  assert.equal(stats.peak, 3);
});
