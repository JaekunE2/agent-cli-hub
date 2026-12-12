'use strict';

const { priorFor, effectiveBudget } = require('./codex-token-calibration');
const { syncQuota } = require('./codex-token-quota-state');

function estimateQuota(rows, tier, previous, reset, weeklyBasisUsd) {
  const configured = Number.isFinite(weeklyBasisUsd) && weeklyBasisUsd > 0;
  const priorUsd = configured ? weeklyBasisUsd : priorFor(tier);
  if (!priorUsd) {
    const observation = rows.reduce((newest, row) =>
      Number.isFinite(row.weeklyUsed) && row.weeklyUsed >= 0 && row.weeklyUsed <= 100
        && (!newest || row.ts >= newest.ts) ? row : newest, null);
    return { reset, tier, percent: null, accountUsed: observation?.weeklyUsed ?? null,
      anchorAt: observation?.ts ?? null };
  }
  const state = previous?.version === 2 ? { ...previous } : {
    version: 2, hasAnchor: false, cycleCostUsd: 0, pendingCostUsd: 0,
    pendingPoints: 0, weightedBudgetSum: 0, weightPoints: 0, note: 'init',
  };
  if (state.tier && (state.tier !== tier || (state.priorUsd ?? priorFor(state.tier)) !== priorUsd)) {
    Object.assign(state, { weightedBudgetSum: 0, weightPoints: 0,
      pendingCostUsd: 0, pendingPoints: 0, hasAnchor: false,
      localAt: 0, lastObservationAt: 0, predictionAt: null, predictionPercent: null,
      predictionCostUsd: null, observedCostUsd: null, note: 'tier_changed' });
  }
  state.tier = tier;
  state.priorUsd = priorUsd;
  const timeline = [...rows].sort((a, b) => a.ts - b.ts);
  let cost = 0, observation, localAt = 0;
  for (const row of timeline) {
    cost += row.costUsd;
    if (row.costUsd > 0) localAt = row.ts;
    if (Number.isFinite(row.weeklyUsed)) observation = { ...row, cost };
  }
  const sameCycle = state.reset === reset;
  if (!sameCycle) Object.assign(state, { lastObservationAt: 0, predictionAt: null,
    predictionPercent: null, predictionCostUsd: null, observedCostUsd: null });
  // Cached UI readings must never rewind a newer processed token snapshot.
  if (observation && (!sameCycle ||
      (observation.ts > (state.lastObservationAt || 0) && observation.ts >= (state.localAt || 0)))) {
    syncQuota(state, reset, observation.cost, observation.weeklyUsed);
    state.lastObservationAt = observation.ts;
  }
  // Prediction follows every fresh reading. Calibration keeps its independent
  // cost anchor through flat readings so sub-point costs remain in its buffer.
  if (observation && (!sameCycle || observation.ts >= (state.predictionAt || 0))) {
    state.predictionAt = observation.ts;
    state.predictionPercent = observation.weeklyUsed;
    state.observedCostUsd = observation.cost;
    state.predictionCostUsd = observation.weeklyUsed === 0
      ? Math.min(observation.cost, state.lastUiCostUsd ?? 0) : observation.cost;
  }
  syncQuota(state, reset, cost);
  state.localAt = localAt;
  const basisUsd = effectiveBudget(state);
  const incrementUsd = state.hasAnchor ? Math.max(0, cost - (state.predictionCostUsd ?? state.lastUiCostUsd)) : cost;
  const accountPercent = state.hasAnchor
    ? Math.min(100, (state.predictionPercent ?? state.lastUiPercent) + 100 * incrementUsd / basisUsd) : null;
  const rawLocal = 100 * cost / basisUsd;
  const cappedByAccount = accountPercent != null && rawLocal > accountPercent + 1e-9;
  const observedRaw = state.observedCostUsd == null ? null : 100 * state.observedCostUsd / basisUsd;
  const observedLocalPercent = observedRaw == null ? null : Math.min(observedRaw, state.predictionPercent);
  const observedCappedByAccount = observedRaw != null && observedRaw > state.predictionPercent + 1e-9;
  const percent = accountPercent == null ? Math.min(100, rawLocal) : Math.min(rawLocal, accountPercent);
  return { reset, scope: 'hub-collected-cli', tier, priorUsd, basisUsd,
    ...(configured ? { basisSource: 'configured-prior' } : {}),
    percent, rawLocalPercent: rawLocal, cappedByAccount, accountPercent,
    observedLocalPercent, observedCappedByAccount,
    externalPercent: accountPercent == null || cappedByAccount ? null : Math.max(0, accountPercent - percent),
    accountUsed: state.predictionPercent ?? (state.lastObservationAt ? state.lastUiPercent : null),
    remainingPercent: accountPercent == null ? null : 100 - accountPercent,
    remainingUsd: accountPercent == null ? null : basisUsd * (100 - accountPercent) / 100,
    calibrationPoints: state.weightPoints, pendingPoints: state.pendingPoints,
    confidence: state.weightPoints >= 40 ? 'high' : state.weightPoints >= 10 ? 'medium' : 'prior_only',
    anchorAt: state.predictionAt ?? state.lastObservationAt ?? null, incrementUsd, note: state.note, tracker: state };
}

module.exports = { estimateQuota };
