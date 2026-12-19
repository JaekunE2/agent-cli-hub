'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSessionRoutes } = require('../routes-sessions');
const { PTY_KEYS } = require('../immediate-send');

test('chat keys do not target a replaced terminal or race a prompt, and report the actual PTY write', async () => {
  const inputs = [];
  const term = { id: '7', startedAt: 310, exited: null, meta: {}, proc: { async write(text) { inputs.push(text); return { ok: true }; } } };
  const handle = createSessionRoutes({ config: {}, PTY_KEYS, terms: new Map([['7', term]]) }).handleSessionRoutes;
  async function request(url, payload, auth = true) {
    const route = new URL(url, 'http://localhost');
    let response;
    await handle(route.pathname, route, { method: payload ? 'POST' : 'GET' }, {}, async () => payload,
      (_res, status, result) => { response = { status, result }; }, () => auth);
    return response;
  }
  assert.equal((await request('/api/term/send', { id: 7, keys: ['enter'], expectedStartedAt: 309 })).result.code, 'TERMINAL_CHANGED');
  assert.equal((await request('/api/term/send', { id: 7, keys: ['up', 'not-a-key'] })).status, 400);
  term._promptSubmission = true;
  assert.equal((await request('/api/term/send', { id: 7, keys: ['enter'] })).status, 409);
  assert.equal(inputs.length, 0);
  assert.equal((await request('/api/term/send', { id: 7, keys: ['esc'] })).result.ok, true);
  term._promptSubmission = false;
  assert.equal((await request('/api/term/send', { id: 7, keys: ['up', 'enter'], expectedStartedAt: 310 })).result.ok, true);
  assert.deepEqual(inputs, [PTY_KEYS.esc, PTY_KEYS.up, PTY_KEYS.enter]);
  const { rows } = (await request('/api/term/send-trace?id=7')).result;
  assert.deepEqual(rows[0].steps.map(({ step }) => step), ['received', 'terminal-found', 'workspace-ok', 'pty-write', 'pty-write', 'accepted']);
  assert.equal(rows[0].outputObserved, false);
  assert.equal((await request('/api/term/send-trace?id=7', undefined, false)).status, 401);
});
