'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStructuredChat } = require('../structured-chat');
const { runCodex } = require('../structured-codex');
const { runAcp } = require('../structured-acp');
const { runClaude } = require('../structured-claude');
const { runScheduledChat } = require('../schedule-chat-runner');

test('structured chat persists account, workspace, input and results, scopes approvals and rejects duplicate turns', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-structured-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const service = { accounts: () => [{ id: 'work', label: 'Work' }], async run(chat, text, control) {
    assert.equal(chat.account, 'work');
    assert.equal(chat.cwd, fs.realpathSync(dir));
    control.nativeId('provider-chat');
    const decision = await control.ask('테스트 도구', [{ value: 'allow', label: '허용' }], 'deny');
    control.delta(decision + ': ' + text);
    return 'done';
  } };
  const hub = { baseDir: dir };
  const chats = createStructuredChat(hub, service);
  const { id } = chats.create({ agent: 'codex', account: 'work', cwd: dir, group: 'group-1' });
  const chat = chats.load(id);
  chats.send(chat, { revision: 0, text: '첫 메시지' }, 'dot');
  assert.throws(() => chats.send(chat, { revision: 0, text: '중복' }), /이미 작업/);
  await Promise.resolve();
  const prompt = chats.view(chat).prompt;
  assert.equal(chats.view(chat).status, 'waiting');
  assert.throws(() => chats.answer(chat, { promptId: 'other', value: 'allow' }), /이미 처리/);
  chats.answer(chat, { promptId: prompt.id, value: 'allow' });
  await chats.wait(id);
  const reopened = createStructuredChat(hub, service);
  const saved = reopened.load(id);
  assert.equal(saved.nativeId, 'provider-chat');
  assert.equal(reopened.list('codex', 'group-1')[0].id, id);
  assert.deepEqual(reopened.view(saved).messages, [
    { role: 'user', text: '첫 메시지', origin: 'dot' }, { role: 'assistant', text: 'allow: 첫 메시지' },
  ]);
});

test('Codex turn state comes from App Server events and preserves the native thread ID', async () => {
  const calls = [], events = [];
  const control = { stopped: () => false, nativeId: id => events.push(id), delta: text => events.push(text), onStop() {} };
  const connect = (_, receive) => ({
    notify: method => calls.push(method), close() {},
    async request(method, params) {
      calls.push(method);
      if (method === 'thread/resume') {
        assert.equal(params.threadId, 'previous');
        return { thread: { id: 'previous' } };
      }
      if (method === 'turn/start') {
        assert.equal(params.input[0].text, '입력');
        await receive({ method: 'item/agentMessage/delta', params: { threadId: 'other', delta: 'ignore' } });
        await receive({ method: 'item/agentMessage/delta', params: { threadId: 'previous', delta: '응답' } });
        await receive({ method: 'turn/completed', params: { threadId: 'previous', turn: { id: 'turn', status: 'completed' } } });
        return { turn: { id: 'turn' } };
      }
    },
    disconnected: new Promise(() => {}),
  });
  assert.equal(await runCodex({}, { nativeId: 'previous', cwd: '/workspace' }, '입력', control, connect), 'done');
  assert.deepEqual(calls, ['initialize', 'initialized', 'thread/resume', 'turn/start']);
  assert.deepEqual(events, ['previous', '응답']);
});

test('AGY and Cursor ACP suppress replay, stream this turn and answer permission by request ID', async () => {
  for (const agent of ['agy', 'cursor']) {
    const output = [], replies = [], calls = [];
    const control = { stopped: () => false, delta: text => output.push(text), async ask() { return 'reject'; }, onStop() {} };
    const connect = (_, receive) => ({
      close() {},
      async request(method, params) {
        calls.push(method);
        const update = async text => receive({ method: 'session/update', params: { sessionId: 'native',
          update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });
        if (method === 'initialize') return { protocolVersion: 1, agentCapabilities: { loadSession: true } };
        if (method === 'session/load') return update('이전 대화');
        assert.equal(params.prompt[0].text, '입력');
        await receive({ id: 7, method: 'session/request_permission', params: { sessionId: 'native',
          options: [{ optionId: 'reject', name: '거부' }] } }, result => replies.push(result));
        await update('새 응답');
        return { stopReason: 'end_turn' };
      },
    });
    assert.equal(await runAcp({}, { agent, nativeId: 'native', cwd: '/workspace' }, '입력', control, connect), 'done');
    assert.deepEqual(output, ['새 응답']);
    assert.deepEqual(replies, [{ id: 7, result: { outcome: { outcome: 'selected', optionId: 'reject' } } }]);
    assert.deepEqual(calls, ['initialize', 'session/load', 'session/prompt']);
  }
});

test('Claude SDK reuses the saved session and gives a final response if the stream has no deltas', async () => {
  const output = [];
  const control = { stopped: () => false, nativeId() {}, onStop() {}, fallbackText: text => output.push(text) };
  const loadSdk = async () => ({ query({ options }) {
    assert.equal(options.resume, 'saved');
    return { close() {}, async *[Symbol.asyncIterator]() {
      yield { type: 'result', subtype: 'success', session_id: 'saved', result: 'Claude 응답' };
    } };
  } });
  assert.equal(await runClaude({ ANTHROPIC_API_KEY: 'fixture' }, { nativeId: 'saved' }, '입력', control, loadSdk), 'done');
  assert.deepEqual(output, ['Claude 응답']);
});

test('a scheduled chat uses the stored conversation and labels its prompt as automation', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-scheduled-chat-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const hub = { baseDir: dir };
  hub.structuredChat = createStructuredChat(hub, { accounts: () => [{ id: 'profile' }], async run(chat, text, control) {
    assert.equal(chat.account, 'profile');
    control.delta('예약 결과');
    return 'done';
  } });
  const { id } = hub.structuredChat.create({ agent: 'cursor', account: 'profile', cwd: dir });
  assert.equal(await runScheduledChat(hub, { sessionId: id }, '예약 입력', Date.now() + 500, 10), '예약 결과');
  assert.equal(hub.structuredChat.load(id).messages[0].origin, 'schedule');
});
