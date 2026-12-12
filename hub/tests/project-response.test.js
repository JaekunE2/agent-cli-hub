'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { checkAutopilotCompletions } = require('../project-autopilot');
const { settleProjectApiTask } = require('../project-api-task');
const { inputReason } = require('../project-response');

test('CLI waits for approval and reviews the latest reply once', async () => {
  const at = Date.now() - 18000;
  const task = { id: 'c', kind: 'dev', stage: 'doing', lastRun: { termId: 't' } };
  let p = { id: 'w', tasks: [task], autopilot: true }, reviews = 0, writes = 0;
  const term = { id: 't', exited: null, _projectDispatchedAt: at, _projectBusySeen: true,
    meta: { projectTask: { projectId: p.id, taskId: task.id }, sessionId: 's' } };
  const msgs = [{ role: 'assistant', ts: at + 10, text: '계획입니다. 승인해 주시면 구현하겠습니다.' }];
  const hub = { projects: { list: () => [p], save: next => { writes++; return p = next; } },
    terms: new Map([['t', term]]), index: new Map([['s', { msgs }]]),
    agentOf: () => 'codex', codexStatus: () => 'idle',
    reviewTask: async () => { reviews++; return { verdict: 'APPROVE' }; } };
  const poll = async () => Promise.all((await checkAutopilotCompletions(hub)).map(i => i.promise));
  await poll(); await poll(); await poll();
  assert.equal(p.tasks[0].reviewStatus, 'awaiting-input');
  assert.equal(writes, 1);
  msgs.push({ role: 'user', ts: at + 20, text: 'continue' });
  await poll();
  assert.equal(reviews, 0);
  msgs.push({ role: 'assistant', ts: at + 30, text: '구현과 검증을 완료했습니다.' });
  await poll(); await poll();
  assert.equal(reviews, 1);
  assert.equal(p.tasks[0].stage, 'done');
});

test('plans and passing inspections depend on the task', () => {
  assert.equal(inputReason({ kind: 'plan' }, '계획만 제시합니다.'), '');
  assert.equal(inputReason({ kind: 'test' }, 'No changes made. Tests passed.'), '');
  assert.ok(inputReason({ kind: 'dev' }, '❓옵션 선택'));
  assert.ok(inputReason({ kind: 'test' }, 'HUB_NEEDS_INPUT: allow test?'));
  const dev = { kind: 'dev' };
  for (const title of ['## 구현 계획', '계획입니다.', '## Plan']) {
    const plan = title + '\n1. 입력 상태 조사\n2. 동작 수정';
    assert.ok(inputReason(dev, plan));
    assert.equal(inputReason({ kind: 'plan' }, plan), '');
  }
  assert.equal(inputReason(dev, '구현 계획입니다.\n테스트까지 완료했습니다.'), '');
  assert.equal(inputReason(dev, '수정했습니다. 별도 승인이 필요하지 않습니다.'), '');
  assert.equal(inputReason(dev, "Tests passed. We don't need approval."), '');
  assert.ok(inputReason(dev, '수정했습니다. 다음 작업은 승인이 필요합니다.'));
});

test('API idle question does not finish the run', () => {
  const view = { status: 'done', messages: [{ role: 'user' }, { role: 'assistant', text: 'Waiting for your approval.' }] };
  const hub = { structuredChat: { load: () => view, view: v => v }, projects: { save: p => assert.equal(p.tasks[0].reviewStatus, 'awaiting-input') } };
  const task = { stage: 'doing', lastRun: { apiRevision: 0 } };
  settleProjectApiTask(hub, { tasks: [task] }, task, () => assert.fail('reviewed before approval'));
});
