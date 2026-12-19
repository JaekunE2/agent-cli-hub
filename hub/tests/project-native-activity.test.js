'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { summary, observe } = require('../project-native-activity');

test('native counts exclude old, Hub, daemon and adjacent intervals', () => {
  const call = (startedAt, finishedAt, tool = 'spawn_agent') =>
    ({ tool, startedAt, finishedAt, status: finishedAt ? 'done' : 'running' });
  const rows = [call(1), call(5, 8), call(7, 10, 'Task'), call(8, 0, 'invoke_subagent'),
    call(7, 0, 'Hub'), { ...call(7), daemon: true }, call(22)];
  assert.deepEqual(summary(rows, 5, 12), { observed: 3, active: 1, done: 2, peak: 2 });
  assert.equal(summary(rows, 12, 21), undefined);
});

test('only the current worker transcript can persist native activity for one attempt', t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-native-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const projects = require('../projects')(path.join(dir, 'data.json'));
  const start = Date.now() - 5000;
  const p = projects.save({ name: 'p', cwd: dir, goal: '', nativeChecks: true, termIds: ['1'],
    tasks: [{ id: 'a', title: 'a', detail: '', stage: 'doing', after: [], termId: '1', nativeActivity: { active: 10 } }] },
  { taskRun: { taskId: 'a', run: { termId: '1', startedAt: start } } });
  const term = { id: '1', agent: 'claude', sessionId: 'sample', status: 'busy', exited: null,
    meta: { projectTask: { projectId: p.id, taskId: 'a' } } };
  const file = path.join(dir, 'sample.jsonl');
  const hub = { projects, terms: new Map([['1', term]]), index: new Map([['sample', { file, agent: 'claude' }]]),
    termSessionId: t => t.sessionId, agentOf: t => t.agent };
  fs.writeFileSync(file, JSON.stringify({ timestamp: new Date(start + 500).toISOString(), type: 'assistant',
    message: { content: [{ type: 'tool_use', name: 'Agent', id: 'call', input: {} }] } }) + '\n');
  const activity = () => projects.list()[0].tasks[0].nativeActivity;
  assert.equal(activity(), undefined);
  observe(hub, term);
  assert.deepEqual(activity(), { observed: 1, active: 1, done: 0, peak: 1 });
  projects.save(projects.list()[0], { taskRun: { taskId: 'a', run: { termId: '2', startedAt: start } } });
  observe(hub, term);
  assert.equal(activity(), undefined);
});
