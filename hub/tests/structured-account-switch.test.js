'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createStructuredChat } = require('../structured-chat');

test('Codex account change preserves failed thread and requires a fresh explicit send', async t => {
  const baseDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'chat-account-'));
  t.after(() => fs.rmSync(baseDir, { recursive: true, force: true }));
  const calls = [];
  const chats = createStructuredChat({ baseDir }, {
    accounts: () => [{ id: 'a' }, { id: 'b' }],
    async run(chat, text, control) {
      calls.push([chat.account, chat.nativeId, chat.agent, text]);
      if (chat.account === 'a') {
        control.nativeId('thread');
        throw Error('사용량 한도');
      }
      control.finishText('done');
    },
  });
  const route = require('../structured-chat-routes')(chats, { baseDir });
  const { id } = chats.create({ cwd: baseDir, agent: 'codex', account: 'a' });
  async function post(input) {
    let result;
    await route('/api/structured-chat', new URL('http://localhost/api/structured-chat'),
      { method: 'POST' }, {}, async () => ({ id, ...input }),
      (_, status, data) => { result = { status, data }; });
    return result;
  }
  const change = { action: 'configure', agent: 'codex', previousAccount: 'a', account: 'b', revision: 1 };
  chats.send(chats.load(id), { text: 'hello', revision: 0 });
  assert.throws(() => chats.configure(id, change), /진행 중/);
  await chats.wait(id);
  const failed = chats.load(id);
  assert.equal(failed.status, 'failed');
  assert.equal((await post({ ...change, account: 'invalid' })).status, 400);
  assert.equal((await post({ ...change, revision: 0 })).status, 409);
  const switched = await post(change);
  assert.equal(switched.status, 200);
  assert.deepEqual(switched.data.messages, failed.messages);
  assert.equal(switched.data.settingsRevision, 1);
  assert.equal(calls.length, 1);
  const next = { action: 'send', revision: 1, text: 'retry' };
  assert.equal((await post(next)).status, 409);
  assert.equal((await post({ ...next, settingsRevision: 1 })).status, 202);
  await chats.wait(id);
  assert.deepEqual(calls[1], ['b', 'thread', 'codex', 'retry']);
  assert.equal(chats.load(id).status, 'done');
  const cursor = await post({ ...change, agent: 'cursor', previousAccount: 'b', revision: 3, settingsRevision: 1 });
  assert.equal(cursor.status, 200);
  assert.equal(cursor.data.id, id);
  assert.equal(cursor.data.messages[2].agent, 'codex');
  assert.equal(calls.length, 2);
  assert.equal((await post({ ...next, revision: 3, settingsRevision: 2 })).status, 202);
  await chats.wait(id);
  assert.deepEqual(calls[2].slice(0, 3), ['b', undefined, 'cursor']);
  assert.match(calls[2][3], /user: hello[\s\S]*assistant: done/);
});
