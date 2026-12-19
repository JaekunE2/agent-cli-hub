'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const createRoutes = require('../gemini-chat-routes');

test('Gemini turns survive reload and transfer to the chosen CLI with the working folder', async t => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-gemini-'));
  let chatId;
  t.after(() => {
    if (chatId) {
      fs.unlinkSync(path.join(baseDir, 'data', 'gemini-chat', chatId + '.json'));
      fs.rmdirSync(path.join(baseDir, 'data', 'gemini-chat'));
      fs.rmdirSync(path.join(baseDir, 'data'));
    }
    fs.rmdirSync(baseDir);
  });
  const upstream = [];
  const part = { text: 'Keep the blue build', thoughtSignature: 'fixture-signature' };
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.match(url, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(request.headers['x-goog-api-key'], 'fixture-key');
    upstream.push(JSON.parse(request.body).contents);
    return Response.json({ candidates: [{ content: { role: 'model', parts: [part] } }] });
  });
  const hub = {
    baseDir, geminiAccounts: () => [{ id: 'google', label: 'Google', apiKey: () => 'fixture-key' }],
    switchAccount: t.mock.fn(async (options, source) => {
      assert.equal(source.cwd, fs.realpathSync(baseDir));
      assert.deepEqual(source.msgs.map(m => m.text), ['My project is blue', part.text, 'Which build?', part.text]);
      assert.equal(options.account, '__cli__:codex');
      assert.equal(options.followUp, 'Run its tests');
      assert.equal(options.skip, false);
      return { ok: true, term: { id: 8, startedAt: 111 }, account: { agent: 'codex' }, convertedSessionId: 'cli-session' };
    }),
  };
  let route = createRoutes(hub);
  const call = async (method, input, query = '') => new Promise((resolve, reject) => {
    route('/api/gemini-chat', new URL('http://localhost/api/gemini-chat' + query), { method }, null,
      async () => input, (_res, status, data) => resolve({ status, ...data })).catch(reject);
  });
  const setup = { action: 'start', account: 'google', cwd: baseDir };
  assert.equal((await call('POST', { ...setup, text: '' })).status, 400);
  assert.deepEqual((await call('GET')).chats, []);
  const created = await call('POST', { ...setup, text: 'My project is blue' });
  assert.equal(created.status, 201, created.error);
  chatId = created.id;
  const post = (action, revision, fields) => call('POST', { action, revision, id: chatId, ...fields });
  route = createRoutes(hub);
  assert.equal((await post('send', 0, { text: 'stale duplicate' })).status, 400);
  assert.equal((await post('send', 2, { text: 'Which build?' })).status, 200);
  assert.deepEqual(upstream[1][1], { role: 'model', parts: [part] });
  const result = await post('handoff', 4, { account: '__cli__:codex', followUp: 'Run its tests' });
  assert.equal(result.status, 200, result.error);
  assert.equal((await post('handoff', 4, { account: '__cli__:codex' })).status, 400);
  assert.equal(hub.switchAccount.mock.callCount(), 1);
  const view = await call('GET', null, '?id=' + chatId);
  assert.equal(view.cli.sessionId, 'cli-session');
  assert.doesNotMatch(JSON.stringify(view), /fixture-key|fixture-signature/);
  assert.equal((await call('GET', null, '?id=../outside')).status, 404);
});
