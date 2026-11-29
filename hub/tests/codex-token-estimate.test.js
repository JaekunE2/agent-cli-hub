'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { estimatesFor } = require('../codex-token-estimate');

test('weekly token estimates use weighted local tokens and observed changes during the same turn', () => {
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
  assert.deepEqual(pro.sample, { costUsd: 10, changePoints: 3 });
  assert.equal(pro.percent.toFixed(1), '4.5');
  assert.equal(plus.costUsd, 3);
  assert.equal(plus.percent, null);
  assert.equal(unsupported.costUsd, null);
});
