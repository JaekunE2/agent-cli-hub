'use strict';

const multipliers = { plus: 1, pro_100: 5, pro_200_10x: 10, pro_200_20x: 20 };
const monthly = { plus: 20, pro_100: 100, pro_200: 200, pro_200_10x: 200, pro_200_20x: 200, pro_500: 500 };
const priorFor = tier => multipliers[tier] ? 50 * multipliers[tier] : null;
const monthlyFor = tier => Object.hasOwn(monthly, tier) ? monthly[tier] : null;
const statePrior = state => state.priorUsd ?? priorFor(state.tier);

function effectiveBudget(state) {
  const prior = statePrior(state);
  if (!state.weightPoints) return prior;
  const estimate = (25 * prior + state.weightedBudgetSum) / (25 + state.weightPoints);
  return Math.max(prior * .4, Math.min(prior * 2.5, estimate));
}

function calibrate(state, cost, points, clean = false) {
  const observed = 100 * cost / points;
  const prior = statePrior(state);
  if (!clean && observed < prior * .6) { state.note = 'rejected_external'; return; }
  if (!clean && observed > prior * 1.65) { state.note = 'rejected_rolling'; return; }
  // Bound old and incoming weights, including a single unusually large interval.
  const weight = Math.min(points, 100);
  if (state.weightPoints + weight > 100) {
    const scale = (100 - weight) / Math.max(state.weightPoints, 1e-9);
    state.weightedBudgetSum *= scale;
    state.weightPoints *= scale;
  }
  state.weightedBudgetSum += weight * observed;
  state.weightPoints += weight;
  state.note = 'calibrated';
}

module.exports = { priorFor, monthlyFor, effectiveBudget, calibrate };
