'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { checkAutopilotCompletions } = require('../project-autopilot');
const { fingerprint } = require('../project-history');

async function sweep({ sessionId, aborted, missing, stale, answer = '작업을 완료했습니다.' } = {}) {
  const at = Date.now() - 1500;
  const task = { id: 'task', title: 'done', kind: 'dev', stage: 'doing', lastRun: { termId: 't' } };
  let p = { id: 'p', tasks: [task], autopilot: true }, reviews = 0;
  const term = { id: 't', exited: null, _projectDispatchedAt: at, _projectBusySeen: true, lastOutputAt: Date.now(),
    meta: { projectTask: { projectId: p.id, taskId: task.id }, projectDelivery: { at, digest: fingerprint('request') } } };
  const msgs = [{ role: 'user', ts: at + 10, text: 'request' }];
  if (!missing) msgs.push({ role: 'assistant', ts: at + 30, text: answer });
  const hub = { projects: { list: () => [p], save: next => p = next },
    terms: new Map([['t', term]]), index: new Map([['s', { msgs }]]),
    agentOf: () => 'codex', codexStatus: () => 'idle', termSessionId: () => 's',
    termInfo: () => ({ turnAborted: aborted, turnEndedAt: stale ? at - 1 : at + 50, turnActive: false }),
    reviewTask: async () => { reviews++; return { verdict: 'APPROVE' }; } };
  const work = await checkAutopilotCompletions(hub, sessionId);
  if (sessionId && !work.length) assert.equal(term._idleStreak, undefined);
  await Promise.all(work.map(w => w.promise));
  return [reviews, p.tasks[0].reviewStatus];
}

test('matching Codex turn completes on first poll while stale, partial and interrupted turns never fast-track', async () => {
  assert.deepEqual(await sweep(), [1, 'approved']);
  assert.deepEqual(await sweep({ stale: true }), [0, undefined]);
  assert.deepEqual(await sweep({ missing: true }), [0, undefined]);
  assert.deepEqual(await sweep({ aborted: true }), [0, 'error']);
  assert.deepEqual(await sweep({ answer: '승인해 주시면 시작하겠습니다.' }), [0, 'awaiting-input']);
});

test('transcript dispatch only completes a proven turn in that session and never counts idle polls', async () => {
  assert.deepEqual(await sweep({ sessionId: 's' }), [1, 'approved']);
  for (const fault of [{ sessionId: 'other' }, { aborted: true }, { stale: true }, { missing: true }]) {
    assert.deepEqual(await sweep({ sessionId: 's', ...fault }), [0, undefined]);
  }
});
