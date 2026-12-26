'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const consoleCaller = require('../console-folder-guard');

test('do not submit or request a paste retry if the same console switches conversation after paste', async () => {
  const term = { id: '3', pid: 30, exited: null, meta: { spawnedAt: 1, workspaceFolders: {} } };
  let session = 'first-id', sent = 0;
  const hub = {
    terms: new Map([['3', term]]), termSessionId: () => session,
    workspaceExecution: { contextMatcher: () => null, guardTerm: async () => {} },
    async helperCall({ op }) {
      if (op === 'list') return { consoles: [{ id: 300, pids: [30] }] };
      sent++;
      session = 'second-id';
      return { ok: true };
    },
  };
  const call = consoleCaller(hub, 300);
  await call({ op: 'send', text: 'paste' });
  await assert.rejects(call({ op: 'send', keys: ['enter'] }), {
    status: 409, code: 'SESSION_CHANGED', delivery: 'unconfirmed',
  });
  assert.equal(sent, 1);
});

test('a live Claude folder is checked even if its transcript has no indexed row', async () => {
  const key = 'session:claude:session-1';
  const checked = [];
  const hub = {
    terms: new Map(),
    workspaceExecution: {
      contextMatcher: () => session => session.nativeKey === key,
      guardNative: async id => checked.push(id),
    },
    async helperCall({ op }) { return op === 'list' ? { consoles: [{ id: 8, pids: [9] }] } : { ok: true }; },
  };
  const sessions = () => [{ pid: 9, sessionId: 'session-1' }, { pid: 10, sessionId: 'session-2' }];
  const call = consoleCaller(hub, 8, sessions, keys => keys.map(() => null));
  await call({ op: 'send', text: 'x' });
  assert.deepEqual(checked, [key]);
});

test('missing console process list cancels input before delivery', async () => {
  const hub = {
    terms: new Map(),
    workspaceExecution: { contextMatcher: () => () => true },
    async helperCall({ op }) { assert.equal(op, 'list'); },
  };
  const call = consoleCaller(hub, 1, () => [{ pid: 5, sessionId: 'session-1' }], () => [null]);
  await assert.rejects(call({ op: 'send', text: 'x' }), {
    status: 503, code: 'WORKSPACE_UNAVAILABLE', delivery: 'not-sent',
  });
});
