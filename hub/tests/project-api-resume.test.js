'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { structuredReply } = require('../project-structured-reply');
const { settleProjectApiTask } = require('../project-api-task');
const { createStructuredChat } = require('../structured-chat');

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-wait-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const calls = [];
  const busy = { id: 'other', stage: 'doing' };
  let p = { id: 'p', cwd, maxConcurrent: 1, tasks: [busy] };
  const hub = { baseDir: cwd, projects: { list: () => [p], save: next => { p = next; } } };
  function restore() {
    hub.structuredChat = createStructuredChat(hub, {
      accounts: () => [{ id: 'test' }],
      async run(chat, text, control) { calls.push(text); control.finishText('done'); return 'done'; },
    });
  }
  restore();
  const sessionId = hub.structuredChat.create({ cwd, agent: 'local', account: 'test' }).id;
  const task = { stage: 'doing', id: 'a', reviewStatus: 'awaiting-input', lastRun: { apiChatId: sessionId, apiRevision: 0,
    apiWaitingForPrompt: true } };
  p.tasks.push(task);
  const poll = () => settleProjectApiTask(hub, p, p.tasks[1], () => {});
  const reply = input => structuredReply(hub, hub.structuredChat.load(sessionId),
    { projectId: p.id, taskId: 'a', requestId: 'a'.repeat(32), sessionId }, input);
  assert.equal(reply({ mode: 'now', text: 'continue' }).slotWait, true);
  poll();
  assert.equal(calls.length, 0);
  restore();
  busy.stage = 'done';
  return { task, calls, reply, poll, wait: () => hub.structuredChat.wait(sessionId) };
}

test('queued API card reply survives a restart, resumes once, and retains the receipt', async t => {
  const f = fixture(t);
  assert.equal(f.reply()[0].state, 'queued');
  f.poll(); f.poll();
  await f.wait();
  assert.deepEqual(f.calls, ['continue']);
  assert.equal(f.reply()[0].state, 'accepted');
});

test('queued API answers are not replayed into a replacement attempt', t => {
  const f = fixture(t);
  f.task.lastRun.apiAttemptId = 'replacement';
  f.poll(); f.poll();
  assert.equal(f.reply()[0].state, 'failed');
  assert.deepEqual(f.calls, []);
});

test('a changed writing scope rejects a queued reply without leaking into the next instruction', t => {
  const f = fixture(t);
  f.task.writePaths = ['new.js'];
  f.poll();
  assert.equal(f.reply()[0].state, 'failed');
  assert.deepEqual(f.calls, []);
});
