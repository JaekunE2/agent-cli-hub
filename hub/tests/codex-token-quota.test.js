'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { estimateQuota } = require('../codex-token-quota');
const { syncQuota } = require('../codex-token-quota-state');
const { effectiveBudget, calibrate } = require('../codex-token-calibration');
const { estimatesFor } = require('../codex-token-estimate');
const state = tier => ({ tier, hasAnchor: false, weightedBudgetSum: 0, weightPoints: 0,
  pendingCostUsd: 0, pendingPoints: 0 });
const row = (ts, weeklyUsed, costUsd) => ({ ts, weeklyUsed, costUsd });

test('flat micro-polls retain cost and accumulate ten points of calibration', () => {
  const s = state('plus');
  syncQuota(s, 2000, 0, 0);
  syncQuota(s, 2000, .30, 0);
  assert.equal(s.lastUiCostUsd, 0);
  syncQuota(s, 2000, .52, 1);
  assert.equal(s.pendingCostUsd, .52);
  for (let step = 2; step <= 10; step++) syncQuota(s, 2000, step * .52, step);
  assert.equal(effectiveBudget(s).toFixed(2), '50.57');
  assert.equal(s.weightPoints, 10);
});

test('an explicitly identified 10x quota retains the existing estimation behavior', () => {
  const first = estimateQuota([row(1, 50, 74.982)], 'pro_200_10x', null, 2000);
  assert.equal(first.priorUsd, 500);
  assert.equal(first.percent.toFixed(1), '15.0');
  assert.equal(first.externalPercent.toFixed(1), '35.0');
  const outside = estimateQuota([row(1, 50, 74.982), row(2, 60, 5)], 'pro_200_10x', first.tracker, 2000);
  assert.equal(outside.basisUsd, 500);
  assert.equal(outside.percent.toFixed(1), '16.0');
  assert.equal(outside.note, 'skipped_external_auto');
  const clean = estimateQuota([row(1, 50, 74.982), row(2, 60, 5), row(3, 70, 52)],
    'pro_200_10x', outside.tracker, 2000);
  assert.equal(clean.basisUsd.toFixed(2), '505.71');
  assert.equal(clean.percent.toFixed(1), '26.1');
});

test('monthly Pro 200 pricing and observed weekly percent do not imply a weekly USD basis', () => {
  const snapshots = new Map([
    ['pro@example.test', { ts: 1, reset: 2000, plan: 'pro', weeklyUsed: 66 }],
    ['plus@example.test', { ts: 1, reset: 2000, plan: 'plus', weeklyUsed: 56 }],
  ]);
  const [pro, plus] = estimatesFor([], new Map(), snapshots, {}, { 'pro@example.test': 'pro_200' });
  assert.deepEqual(pro.subscription, { plan: 'pro_200', monthlyListUsd: 200 });
  assert.equal(pro.accountUsed, 66);
  assert.equal(pro.percent, null);
  assert.equal(pro.basisUsd, undefined);
  assert.equal(estimateQuota([row(1, 66, 119.98)], 'pro', null, 2000).percent, null);
  assert.deepEqual(plus.subscription, { plan: 'plus', monthlyListUsd: 20 });
  assert.equal(plus.basisUsd, 50);
});

test('an account setting enables a Pro local estimate using a separate USD basis', () => {
  const account = 'pro@example.test';
  const rows = new Map([[account, [{ ...row(1, 66, 0), model: 'gpt-6.2-sol', tokens: [60_000_000, 0, 0, 0] }]]]);
  const snapshots = new Map([[account, { ts: 2, reset: 2000, plan: 'pro', weeklyUsed: 66 }]]);
  const [pro] = estimatesFor([], rows, snapshots, {}, { [account]: { plan: 'pro_200', weeklyBasisUsd: 300 } });
  assert.equal(pro.subscription.monthlyListUsd, 200);
  assert.equal(pro.percent, 40);
  assert.equal(pro.basisUsd, 300);
  assert.equal(pro.basisSource, 'configured-prior');
  assert.equal(pro.accountUsed, 66);
  assert.equal(pro.externalPercent, 26);
});

test('configured budgets are priors and retain learned calibration across resets', () => {
  const first = estimateQuota([row(1, 10, 30)], 'pro_200', null, 2000, 300);
  const learned = estimateQuota([row(1, 10, 30), row(2, 20, 36)],
    'pro_200', first.tracker, 2000, 300);
  assert.equal(learned.priorUsd, 300);
  assert.equal(learned.basisUsd.toFixed(2), '317.14');
  assert.equal(learned.calibrationPoints, 10);
  const reset = estimateQuota([row(3, 0, 1)], 'pro_200', learned.tracker, 3000, 300);
  assert.equal(reset.basisUsd, learned.basisUsd);
  assert.equal(reset.calibrationPoints, 10);
  assert.equal(reset.percent.toFixed(1), '0.3');
});

test('fresh flat readings update prediction while preserving the calibration cost buffer', () => {
  const first = estimateQuota([row(1, 5, 15)], 'pro_200', null, 2000, 300);
  const rows = [row(1, 5, 15), row(2, 5, 3)];
  const flat = estimateQuota(rows, 'pro_200', first.tracker, 2000, 300);
  assert.equal(flat.accountUsed, 5);
  assert.equal(flat.accountPercent, 5);
  assert.equal(flat.incrementUsd, 0);
  assert.equal(flat.rawLocalPercent, 6);
  assert.equal(flat.observedLocalPercent, 5);
  assert.equal(flat.observedCappedByAccount, true);
  assert.equal(flat.externalPercent, null);
  assert.equal(flat.tracker.lastUiCostUsd, 15);
  rows.push(row(3, 6, .6));
  const increase = estimateQuota(rows, 'pro_200', flat.tracker, 2000, 300);
  assert.equal(increase.tracker.pendingCostUsd.toFixed(1), '3.6');
});

test('late tokens covered by a cached reading do not inflate the account forecast', () => {
  const first = estimateQuota([row(1, 5, 15), row(3, 5, 0)], 'pro_200', null, 2000, 300);
  const late = estimateQuota([row(1, 5, 15), row(2, undefined, 3), row(3, 5, 0)],
    'pro_200', first.tracker, 2000, 300);
  assert.equal(late.accountPercent, 5);
  assert.equal(late.incrementUsd, 0);
  const reset = estimateQuota([row(4, undefined, 3)], 'pro_200', late.tracker, 3000, 300);
  assert.equal(reset.accountUsed, null);
  assert.equal(reset.accountPercent, 1);
});

test('external-only jumps, cached observations and repeated reads add no local usage', () => {
  const rows = [row(1, 10, 3)];
  const first = estimateQuota(rows, 'plus', null, 2000);
  rows.push(row(2, 50, 0));
  const next = estimateQuota(rows, 'plus', first.tracker, 2000);
  assert.equal(next.percent, first.percent);
  assert.equal(next.basisUsd, first.basisUsd);
  assert.equal(estimateQuota(rows, 'plus', next.tracker, 2000).percent, next.percent);
});

test('new cycles preserve calibration and zero-percent sub-point costs', () => {
  const first = estimateQuota([row(1, 10, 5)], 'plus', null, 2000);
  calibrate(first.tracker, 5.2, 10);
  const next = estimateQuota([row(2, 0, .25)], 'plus', first.tracker, 3000);
  assert.equal(next.basisUsd.toFixed(2), '50.57');
  assert.equal(next.percent.toFixed(1), '0.5');
  const changed = estimateQuota([row(3, 10, 5)], 'pro_100', next.tracker, 3000);
  assert.equal(changed.basisUsd, 250);
  assert.equal(changed.calibrationPoints, 0);
});

test('weight limits, outliers, decreases and flat-UI expiry follow the supplied gates', () => {
  const s = state('plus');
  calibrate(s, .1, 10);
  assert.equal(s.weightPoints, 0);
  calibrate(s, 100, 10);
  assert.equal(s.weightPoints, 0);
  for (let i = 0; i < 15; i++) calibrate(s, 5.2, 10);
  assert.equal(s.weightPoints, 100);
  calibrate(s, 520, 1000, true);
  assert.equal(s.weightPoints, 100);
  syncQuota(s, 2000, 0, 10);
  syncQuota(s, 2000, 2, 10);
  assert.equal(s.note, 'flat_ui_reanchored');
  syncQuota(s, 2000, 3, 5);
  assert.equal(s.pendingPoints, 0);
  assert.equal(s.weightPoints, 100);
  syncQuota(s, 2000, 4, 0);
  assert.equal(s.lastUiCostUsd, 4);
});
