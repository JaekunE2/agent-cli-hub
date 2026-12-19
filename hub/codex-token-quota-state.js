'use strict';

const { effectiveBudget, calibrate } = require('./codex-token-calibration');

function clearPending(state) { state.pendingCostUsd = 0; state.pendingPoints = 0; }

function setAnchor(state, reset, cost, used) {
  Object.assign(state, { reset, cycleCostUsd: cost, lastUiPercent: used,
    lastUiCostUsd: used === 0 ? 0 : cost, hasAnchor: true });
  clearPending(state);
}

function syncQuota(state, reset, cost, used = null, clean) {
  if (!Number.isFinite(cost) || cost < 0 ||
      (used != null && (!Number.isFinite(used) || used < 0 || used > 100))) {
    throw new Error('Invalid Codex quota snapshot');
  }
  if (state.hasAnchor && (state.reset !== reset || cost < state.cycleCostUsd - 1e-6)) {
    setAnchor(state, reset, cost, used ?? 0);
    state.note = 'new_cycle_started';
    return;
  }
  state.reset = reset;
  state.cycleCostUsd = cost;
  if (used == null) return;
  if (!state.hasAnchor) {
    setAnchor(state, reset, cost, used);
    state.note = 'initial_anchor_set';
    if (clean === true && used >= 10 && cost > 0) calibrate(state, cost, used, true);
    return;
  }
  const points = used - state.lastUiPercent;
  const delta = cost - state.lastUiCostUsd;
  const basis = effectiveBudget(state);
  if (points < 0) {
    setAnchor(state, reset, cost, used);
    // A decrease within the same cycle must not replay all earlier costs at 0%.
    state.lastUiCostUsd = cost;
    state.note = 'ui_decreased_reanchored';
    return;
  }
  if (points === 0) {
    if (100 * delta / basis >= 3) {
      state.lastUiCostUsd = cost;
      clearPending(state);
      state.note = 'flat_ui_reanchored';
    }
    return;
  }
  if (used < 100) {
    if (clean === false || delta <= 0) {
      clearPending(state);
      state.note = 'skipped_external';
    } else if (points >= 3 && 100 * delta / points < basis * .6 && clean !== true) {
      clearPending(state);
      state.note = 'skipped_external_auto';
    } else {
      state.pendingCostUsd += delta;
      state.pendingPoints += points;
      if (state.pendingPoints >= 10) {
        calibrate(state, state.pendingCostUsd, state.pendingPoints, clean === true);
        clearPending(state);
      }
    }
  }
  state.lastUiPercent = used;
  state.lastUiCostUsd = cost;
}

module.exports = { syncQuota };
