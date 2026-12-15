'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { runCodex } = require('../structured-codex');

function fail(error, event) {
  const connect = (_, receive) => ({
    notify() {}, close() {}, disconnected: new Promise(() => {}),
    async request(method) {
      if (method === 'thread/resume') return { thread: { id: 'thread' } };
      if (method !== 'turn/start') return;
      if (event) await receive({ method: 'error', params: { threadId: 'thread', ...event } });
      const turn = { id: 'turn', status: 'failed', error };
      await receive({ method: 'turn/completed', params: { threadId: 'thread', turn } });
      return { turn };
    },
  });
  return runCodex({}, { nativeId: 'thread' }, 'test', { nativeId() {}, stopped: () => false, onStop() {} }, connect);
}

test('Codex quota failure shows retry time without forwarding raw provider details', async () => {
  const error = { message: 'You’ve hit your usage limit. private detail or try again at 12:38 PM.', codexErrorInfo: 'usageLimitExceeded' };
  await assert.rejects(fail(error), e => /사용량 한도.*오후 12:38/.test(e.message) && !e.message.includes('private'));
  await assert.rejects(fail(null, { turnId: 'turn', error: { codex_error_info: 'usage_limit_exceeded' } }), /사용량 한도/);
  await assert.rejects(fail(null, { turnId: 'other', error }), /완료하지 못했습니다/);
  await assert.rejects(fail(null, { turnId: 'turn', error, willRetry: true }), /완료하지 못했습니다/);
  await assert.rejects(fail({ message: 'HTTP 429' }), /요청이 많습니다/);
});
