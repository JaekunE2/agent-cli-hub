'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { summary, modes, suites } = require('./project-ai-results.cjs');
const { names, expected, score } = require('./project-ai-cases.cjs');

test('first and all correct answer times are measured independently of output order and failed answers', () => {
  const { checked } = require('./project-ai-results.cjs');
  const rows = [{ passed: 1, checkedAt: 21 }, { passed: 1, checkedAt: 15 }];
  assert.deepEqual(checked([...rows, { passed: 0, checkedAt: 12 }], 10),
    { passed: 2, missed: 1, firstPassedMs: 5, allPassedMs: null });
  assert.deepEqual(checked([...rows, { passed: 1, checkedAt: 33 }], 10),
    { passed: 3, missed: 0, firstPassedMs: 5, allPassedMs: 23 });
  assert.equal(checked([], 10).firstPassedMs, null);
});

test('failed or incomplete rounds stay in check and usage counts but do not bias paired times', () => {
  const all = [1, 2, 3].flatMap(round => modes.map((mode, index) => ({
    mode, round, suite: 'single', live: true, eligible: true, runs: [{ tokens: { input: 7, cached: 3, output: 4 } }],
    ms: (3 - index) * round * 100, passed: 3,
  })));
  all[4].eligible = false;
  all[4].passed = 2;
  const result = summary(all, 'single');
  assert.equal(result.paired, 2);
  assert.equal(result.metrics.native.passed, 8);
  assert.equal(result.metrics.native.reportedUsage.input, 21);
  assert.deepEqual(result.metrics.parallel.pairedMs, { min: 100, median: 200, max: 300 });
  assert.equal(result.savedVsNative, 50);
  assert.equal(result.savedVsSolo, 66.7);
  assert.equal(summary(all.slice(0, 2), 'single').savedVsNative, undefined);
  assert.equal(summary(all.map(r => ({ ...r, live: false })), 'single').paired, 0);
});

test('all three workloads use strict per-field answer keys across modes', () => {
  for (const suite of suites) {
    const keys = Object.fromEntries(names.map(n => [n, JSON.parse(expected(n, suite))]));
    assert.equal(Object.keys(score(JSON.stringify(keys), names, suite)).length, 3);
    keys[names[1]].push('bogus');
    const result = score(JSON.stringify(keys), names, suite);
    assert.deepEqual(Object.keys(result), [names[0], names[2]]);
  }
});
