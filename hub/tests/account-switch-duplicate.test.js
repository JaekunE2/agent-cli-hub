'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAccountSwitchService } = require('../account-switch');
const { cliModelEffortArgs } = require('../project-plan');
const CA = require('../codex-accounts');

function makeSvc({ terms, launched, waitForImpl, updateFileImpl }) {
  return createAccountSwitchService({
    baseDir: __dirname,
    config: {},
    terms,
    accountPrefs: { getForAccount: () => ({}), save() {} },
    CA: {
      ...CA,
      accounts: () => [{ id: 'acc-1', label: 'acc-1', email: 'acc1@example.com' }],
      codexExe: () => 'mock-codex',
      envFor: () => ({}),
    },
    helperCall: async () => ({ consoles: [] }),
    cleanModelEffort: (model, effort) => ({ model: model || '', effort: effort || '' }),
    cliModelEffortArgs,
    index: {
      get: (sid) => (sid ? { id: sid, agent: 'codex', file: 'mock.jsonl' } : null),
      updateFile: updateFileImpl || (async () => {}),
    },
    liveSessions: () => [],
    isCodexTerm: () => true,
    isAgyTerm: () => false,
    termSessionId: (t) => t._sid || null,
    forgetTerm: (t) => terms.delete(t.id),
    waitFor: waitForImpl || (async (fn) => !!fn()),
    sleep: async () => {},
    SUBMIT_DELAY: 1,
    createTerm: (opts) => { launched.push(opts); return { id: 'new-1', ...opts }; },
    termInfo: (t) => t,
  });
}

test('switchAccount blocks duplicate launch when existing terminal fails to exit', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    accounts: [{ ok: true, id: 'acc-1', email: 'acc1@example.com', meters: [{ name: 'Codex 5시간 한도', usedPercent: 10 }] }],
  }));
  const launched = [];
  const stuckTerm = {
    id: '373',
    agent: 'codex',
    exited: null,
    _sid: '01a276b5-100f-7533-9b9c-bdac6a696a06',
    proc: { write: async () => ({}), kill: () => {} },
  };
  const terms = new Map([['373', stuckTerm]]);
  const svc = makeSvc({ terms, launched, waitForImpl: async () => false });

  const res = await svc.switchAccount({ sessionId: '01a276b5-100f-7533-9b9c-bdac6a696a06', account: 'acc-1' });
  assert.equal(res.ok, false);
  assert.match(res.error, /t:373/);
  assert.equal(launched.length, 0);
  assert.equal(terms.has('373'), true);
});

test('switchAccount rejects concurrent switch for the same session', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    accounts: [{ ok: true, id: 'acc-1', email: 'acc1@example.com', meters: [{ name: 'Codex 5시간 한도', usedPercent: 10 }] }],
  }));
  const launched = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const terms = new Map();
  const svc = makeSvc({
    terms,
    launched,
    updateFileImpl: async () => { await gate; },
  });

  const first = svc.switchAccount({ sessionId: '01a276b5-100f-7533-9b9c-bdac6a696a06', account: 'acc-1' });
  const second = await svc.switchAccount({ sessionId: '01a276b5-100f-7533-9b9c-bdac6a696a06', account: 'acc-1' });
  assert.equal(second.ok, false);
  assert.match(second.error, /진행 중/);
  release();
  const firstRes = await first;
  assert.equal(firstRes.ok, true);
  assert.equal(launched.length, 1);
});
