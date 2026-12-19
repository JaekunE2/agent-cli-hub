'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { readTokens } = require('../codex-token-ledger');

test('Hub shares persist across concurrent readers, accounts and quota resets', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hub-quota-'));
  try {
    const file = path.join(dir, 'ledger.json');
    const account = 'a@example.test', other = 'b@example.test';
    const event = (ts, reset, weeklyUsed, plan = 'plus') =>
      ({ ts, reset, weeklyUsed, plan, model: 'gpt-6.2-sol', tokens: [1_000_000, 0, 0, 0, 0] });
    const state = { windows: { 2000: [{ account, plan: 'plus' }],
      3000: [{ account: other, plan: 'pro' }] },
      events: { first: event(1, 2000, 10), other: event(1, 3000, 50, 'pro') } };
    const options = (ts, used, reset = 2000) => ({ account, week: true, now: 1000,
      usage: { accounts: [{ email: account, ok: true, plan: 'Plus',
        fetchedAt: new Date(ts).toISOString(), meters: [{ name: 'Codex 주간 한도',
          resetsAt: new Date(reset * 1000).toISOString(), usedPercent: used }] }] } });
    await fs.writeFile(file, JSON.stringify(state));
    const first = (await readTokens(options(10, 10), file)).estimates[0];
    const outside = (await readTokens(options(20, 50), file)).estimates[0];
    assert.equal(outside.percent, first.percent);
    state.events.next = event(30, 2000, 50);
    await fs.writeFile(file, JSON.stringify(state));
    const reports = await Promise.all(Array.from({ length: 4 }, () => readTokens(options(40, 50), file)));
    const next = reports[0].estimates[0];
    assert.equal(next.percent, first.percent + 100 * 2 / first.basisUsd);
    assert.ok(reports.every(r => r.estimates[0].percent === next.percent));
    const optionsB = { account: other, week: true, now: 1000 };
    assert.equal((await readTokens(optionsB, file)).estimates[0].percent, null);
    await fs.writeFile(path.join(dir, 'codex-subscription-profiles.json'),
      JSON.stringify({ plans: { [other]: 'pro_200_10x' } }));
    const b = await readTokens(optionsB, file);
    assert.equal(b.estimates[0].percent, .4);
    state.events.reset = event(50, 4000, 10);
    await fs.writeFile(file, JSON.stringify(state));
    const reset = await readTokens(options(60, 10, 4000), file);
    assert.equal(reset.estimates[0].percent, first.percent);
    const empty = await readTokens(options(70, 30, 5000), file);
    assert.equal(empty.groups.length, 0);
    assert.equal(empty.estimates.length, 1);
    assert.equal(empty.estimates[0].percent, 0);
    assert.equal(empty.estimates[0].externalPercent, 30);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
