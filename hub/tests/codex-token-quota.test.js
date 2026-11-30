'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { estimateQuota } = require('../codex-token-quota');
const { syncQuota } = require('../codex-token-quota-state');
const { effectiveBudget, calibrate } = require('../codex-token-calibration');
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

test('Pro mid-cycle attachment separates local and external usage', () => {
  const first = estimateQuota([row(1, 50, 74.982)], 'pro', null, 2000);
  assert.equal(first.priorUsd, 500);
  assert.equal(first.percent.toFixed(1), '15.0');
  assert.equal(first.externalPercent.toFixed(1), '35.0');
  const outside = estimateQuota([row(1, 50, 74.982), row(2, 60, 5)], 'pro', first.tracker, 2000);
  assert.equal(outside.basisUsd, 500);
  assert.equal(outside.percent.toFixed(1), '16.0');
  assert.equal(outside.note, 'skipped_external_auto');
  const clean = estimateQuota([row(1, 50, 74.982), row(2, 60, 5), row(3, 70, 52)],
    'pro', outside.tracker, 2000);
  assert.equal(clean.basisUsd.toFixed(2), '505.71');
  assert.equal(clean.percent.toFixed(1), '26.1');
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
