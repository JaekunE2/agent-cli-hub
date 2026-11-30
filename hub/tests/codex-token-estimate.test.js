'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { estimatesFor } = require('../codex-token-estimate');

test('API equivalents weight cache separately without inferring subscription quota', () => {
  const account = 'pro@example.test';
  const other = 'plus@example.test';
  const unknown = 'unknown@example.test';
  const groups = [
    { account, model: 'gpt-6.2-sol', uncached_input_tokens: 1_383_875,
      cached_input_tokens: 97_616_128, output_tokens: 234_806 },
    { account: other, model: 'gpt-6.2-sol', uncached_input_tokens: 1_000_000,
      cached_input_tokens: 0, output_tokens: 100_000 },
    { account: unknown, model: 'unpublished', uncached_input_tokens: 1 },
  ];
  const reading = (ts, turn, weeklyUsed) => ({ ts, turn, reset: 20, weeklyUsed,
    model: 'gpt-6.2-sol', tokens: [1_000_000, 0, 0, 800_000, 0] });
  const samples = new Map([[account, [reading(1, 'a', 5), reading(2, 'a', 8),
    reading(3, 'b', 25), reading(200_000, 'b', 35)]]]);
  const [pro, plus, unsupported] = estimatesFor(groups, samples);
  assert.equal(pro.costUsd.toFixed(2), '14.88');
  assert.deepEqual(Object.values(pro.breakdown).map(v => v.toFixed(2)), ['2.77', '9.76', '2.35']);
  assert.equal(pro.percent, null);
  assert.equal(pro.sample, undefined);
  assert.equal(plus.costUsd, 3);
  assert.equal(plus.percent, null);
  assert.equal(unsupported.costUsd, .000002);
});

test('different quota readings cannot change the token equivalent or infer a device quota', () => {
  const account = 'a@example.test';
  const group = { account, model: 'gpt-6.2-sol', uncached_input_tokens: 5_000_000,
    cached_input_tokens: 0, output_tokens: 0 };
  const reading = (ts, weeklyUsed) => ({ ts, turn: 'turn', reset: 2000,
    weeklyUsed, model: group.model, tokens: [1_000_000, 0, 0, 0, 0] });
  const rows = [reading(1, 5), reading(2, 6), reading(3, 7), reading(4, 8)];
  const first = estimatesFor([group], new Map([[account, rows]]))[0];
  assert.equal(first.costUsd, 10);
  assert.equal(first.percent, null);
  rows.push(reading(5, 42));
  assert.deepEqual(estimatesFor([group], new Map([[account, rows]]))[0],
    { ...first, accountUsed: 42, anchorAt: 5 });
  const next = estimatesFor([{ ...group, uncached_input_tokens: 10_000_000 }])[0];
  assert.equal(next.costUsd, 20);
  assert.equal(next.percent, null);
});
