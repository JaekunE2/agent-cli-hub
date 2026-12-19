'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { readState, saveState, stateSignature, shardDirFor, SHARD_THRESHOLD } = require('../codex-token-storage');

test('codex-token-storage keeps small files inline and shards large ledgers by UTC month', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hub-shard-test-'));
  try {
    const file = path.join(dir, 'codex-cli-tokens.json');

    // Small state stays inline
    const small = { files: {}, windows: {}, collectedAt: 1, events: { e1: { ts: Date.UTC(2026, 10, 5), tokens: [10, 0, 0, 2, 0] } } };
    const rSmall = await saveState(file, small);
    assert.equal(rSmall.sharded, false);
    const rawSmall = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(rawSmall.sharded, undefined);
    assert.ok(rawSmall.events.e1);

    // Large state (> SHARD_THRESHOLD) shards cleanly across months
    const events = {};
    for (let i = 0; i < SHARD_THRESHOLD + 20; i++) {
      const month = i % 2 === 0 ? 10 : 11; // Nov & Dec 2026
      events[`k${i}`] = { ts: Date.UTC(2026, month, 10) + i, tokens: [i, 0, 0, 1, 0] };
    }
    const large = { files: { a: { offset: 1 } }, windows: {}, collectedAt: 99, events };
    const rLarge = await saveState(file, large);
    assert.equal(rLarge.sharded, true);
    assert.deepEqual(rLarge.shards, ['2026-11', '2026-12']);

    const indexRaw = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(indexRaw.sharded, true);
    assert.deepEqual(Object.keys(indexRaw.events), []);

    const shardDir = shardDirFor(file);
    const nov = JSON.parse(await fs.readFile(path.join(shardDir, '2026-11.json'), 'utf8'));
    const dec = JSON.parse(await fs.readFile(path.join(shardDir, '2026-12.json'), 'utf8'));
    assert.equal(Object.keys(nov).length + Object.keys(dec).length, SHARD_THRESHOLD + 20);

    // Round-trip readState merges shards transparently
    const loaded = await readState(file);
    assert.equal(Object.keys(loaded.events).length, SHARD_THRESHOLD + 20);
    assert.equal(loaded.collectedAt, 99);
    assert.deepEqual(loaded.events.k0, events.k0);

    // Signature changes when a shard file is touched/modified
    const sig1 = await stateSignature(file);
    assert.ok(sig1 && sig1.includes('2026-11.json'));
    const decPath = path.join(shardDir, '2026-12.json');
    const decObj = JSON.parse(await fs.readFile(decPath, 'utf8'));
    decObj.extra = { ts: Date.UTC(2026, 11, 20), tokens: [1, 0, 0, 1, 0] };
    await fs.writeFile(decPath, JSON.stringify(decObj), 'utf8');
    const sig2 = await stateSignature(file);
    assert.notEqual(sig1, sig2);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
