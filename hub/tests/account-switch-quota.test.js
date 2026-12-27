'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { createAccountSwitchService } = require('../account-switch');
const { cliModelEffortArgs } = require('../project-plan');
const CA = require('../codex-accounts');

test('switch candidates use AGY model groups and allow manual Codex credit use', async (t) => {
  t.mock.method(os, 'homedir', () => path.join(__dirname, 'mock-home'));
  const full = { ok: true, meters: [{ name: 'Codex 5시간 한도', usedPercent: 100 }] };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ accounts: [
    { ...full, id: 'paid', codexHasCredits: true },
    { ...full, id: 'legacy', notes: ['남은 크레딧: 1,200'] },
    { ...full, id: 'empty', codexHasCredits: false, notes: ['남은 크레딧: 0'] },
    { ...full, id: 'failed', ok: false, codexHasCredits: true },
  ] }));
  const launched = [];
  const svc = createAccountSwitchService({
    baseDir: __dirname, config: {}, terms: new Map(),
    accountPrefs: { getForAccount: () => ({}), save() {} },
    CA: { ...CA, accounts: () => ['paid', 'legacy', 'empty', 'failed'].map(id => ({ id, label: id })), codexExe: () => 'mock-codex' },
    helperCall: async () => ({ consoles: [] }),
    cleanModelEffort: (model, effort) => ({ model: model || '', effort: effort || '' }),
    cliModelEffortArgs,
    index: { get: () => ({ agent: 'codex' }) }, liveSessions: () => [],
    createTerm: (options) => { launched.push(options); return { id: launched.length }; },
    termInfo: (term) => term,
  });
  const groups = [
    { name: 'Gemini Models', fiveH: 100, weekly: 10 },
    { name: 'Claude and GPT models', fiveH: 15, weekly: 20 },
  ];
  const managed = { id: 'agyswap:test@example.com', email: 'test@example.com', groups };
  svc.agySwap.getFast = () => ({ accounts: [managed] });
  svc.agySwap.switchTo = async () => {};
  svc.agyQuota.refresh = async () => {};

  const { candidates } = await svc.allSwitchCandidates({ sessionId: 'source' });
  const candidate = (id) => candidates.find(c => c.id === id);
  assert.equal(candidate(managed.id).fiveH, 15);
  assert.equal(candidate('paid').usable, true);
  assert.equal(candidate('legacy').usable, true);
  assert.equal(candidate('empty').usable, false);
  assert.equal(candidate('failed').usable, false);
  assert.equal(candidates.some(c => c.best), false);

  assert.equal((await svc.switchAccount({ account: managed.id, model: 'gemini-4-neon-high' })).ok, false);
  assert.equal((await svc.switchAccount({ account: managed.id, model: 'gpt-oss-120b-medium' })).ok, true);
  assert.equal(launched[0].args[launched[0].args.indexOf('--model') + 1], 'gpt-oss-120b-medium');
  assert.equal((await svc.switchAccount({ account: 'paid' })).ok, true);
  assert.equal(launched[1].account.id, 'paid');
  assert.equal((await svc.switchAccount({ account: managed.id })).ok, true);
  assert.match(launched[2].model, /^claude-/);

  groups[1].weekly = 100;
  assert.equal((await svc.switchAccount({ account: managed.id, model: 'gpt-oss-120b-medium' })).ok, false);
});
