'use strict';

const { priorFor, effectiveBudget } = require('./codex-token-calibration');
const { syncQuota } = require('./codex-token-quota-state');

function estimateQuota(rows, tier, previous, reset, weeklyBasisUsd) {
  const fixedBasis = Number.isFinite(weeklyBasisUsd) && weeklyBasisUsd > 0;
  if (fixedBasis || !priorFor(tier)) {
    const observation = rows.reduce((newest, row) =>
      Number.isFinite(row.weeklyUsed) && row.weeklyUsed >= 0 && row.weeklyUsed <= 100
        && (!newest || row.ts >= newest.ts) ? row : newest, null);
    const cost = rows.reduce((sum, row) => sum + row.costUsd, 0);
    const percent = fixedBasis ? Math.min(100, 100 * cost / weeklyBasisUsd) : null;
    return { reset, tier, percent, accountUsed: observation?.weeklyUsed ?? null,
      ...(fixedBasis ? { scope: 'hub-collected-cli', basisUsd: weeklyBasisUsd, basisSource: 'configured' } : {}),
      anchorAt: observation?.ts ?? null };
  }
  const state = previous?.version === 2 ? { ...previous } : {
    version: 2, hasAnchor: false, cycleCostUsd: 0, pendingCostUsd: 0,
    pendingPoints: 0, weightedBudgetSum: 0, weightPoints: 0, note: 'init',
  };
  if (state.tier && state.tier !== tier) {
    Object.assign(state, { weightedBudgetSum: 0, weightPoints: 0,
      pendingCostUsd: 0, pendingPoints: 0, hasAnchor: false,
      localAt: 0, lastObservationAt: 0, note: 'tier_changed' });
  }
  state.tier = tier;
  const timeline = [...rows].sort((a, b) => a.ts - b.ts);
  let cost = 0, observation, localAt = 0;
  for (const row of timeline) {
    cost += row.costUsd;
    if (row.costUsd > 0) localAt = row.ts;
    if (Number.isFinite(row.weeklyUsed)) observation = { ...row, cost };
  }
  const sameCycle = state.reset === reset;
  // Cached UI readings must never rewind a newer processed token snapshot.
  if (observation && (!sameCycle ||
      (observation.ts > (state.lastObservationAt || 0) && observation.ts >= (state.localAt || 0)))) {
    syncQuota(state, reset, observation.cost, observation.weeklyUsed);
    state.lastObservationAt = observation.ts;
  }
  syncQuota(state, reset, cost);
  state.localAt = localAt;
  const basisUsd = effectiveBudget(state);
  const incrementUsd = state.hasAnchor ? Math.max(0, cost - state.lastUiCostUsd) : cost;
  const accountPercent = state.hasAnchor
    ? Math.min(100, state.lastUiPercent + 100 * incrementUsd / basisUsd) : null;
  const rawLocal = 100 * cost / basisUsd;
  const percent = accountPercent == null ? Math.min(100, rawLocal) : Math.min(rawLocal, accountPercent);
  return { reset, scope: 'hub-collected-cli', tier, priorUsd: priorFor(tier), basisUsd,
    percent, accountPercent, externalPercent: accountPercent == null ? null : Math.max(0, accountPercent - percent),
    accountUsed: state.hasAnchor ? state.lastUiPercent : null,
    remainingPercent: accountPercent == null ? null : 100 - accountPercent,
    remainingUsd: accountPercent == null ? null : basisUsd * (100 - accountPercent) / 100,
    calibrationPoints: state.weightPoints, pendingPoints: state.pendingPoints,
    confidence: state.weightPoints >= 40 ? 'high' : state.weightPoints >= 10 ? 'medium' : 'prior_only',
    anchorAt: state.lastObservationAt ?? null, incrementUsd, note: state.note, tracker: state };
}

module.exports = { estimateQuota };
