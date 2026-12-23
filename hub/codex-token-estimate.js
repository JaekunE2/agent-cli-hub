'use strict';

const { estimateQuota } = require('./codex-token-quota');
const { monthlyFor } = require('./codex-token-calibration');

// USD per million [uncached input, cached input, output] at standard rates.
const rates = new Map([
  ['gpt-6.2-sol', [2, .1, 10]],
  ['gpt-6.1-sol', [2, .1, 10]],
  ['gpt-6.1-terra', [1, .05, 5]],
  ['gpt-6.2-astra', [8, .4, 40]],
  ['gpt-6-astra', [10, 1, 50]],
]);
const fallbackRate = [2, .1, 10];
function estimatesFor(groups, rows = new Map(), snapshots = new Map(), quotaStates = {}, plans = {}) {
  const totals = new Map([...snapshots.keys()].map(account => [account,
    { uncachedUsd: 0, cachedUsd: 0, outputUsd: 0 }]));
  for (const row of groups) {
    if (!row.account) continue;
    const rate = rates.get(row.model) || fallbackRate;
    const parts = totals.get(row.account) || { uncachedUsd: 0, cachedUsd: 0, outputUsd: 0 };
    parts.uncachedUsd += rate[0] * (row.uncached_input_tokens || 0) / 1e6;
    parts.cachedUsd += rate[1] * (row.cached_input_tokens || 0) / 1e6;
    parts.outputUsd += rate[2] * (row.output_tokens || 0) / 1e6;
    totals.set(row.account, parts);
  }
  return [...totals].map(([account, breakdown]) => {
    const costUsd = breakdown ? breakdown.uncachedUsd + breakdown.cachedUsd + breakdown.outputUsd : null;
    const samples = [...(rows.get(account) || [])].sort((a, b) => a.ts - b.ts);
    const snapshot = snapshots.get(account);
    const last = samples.at(-1);
    const reset = snapshot?.reset || last?.reset;
    const profile = Object.hasOwn(plans, account) ? plans[account] : null;
    const override = typeof profile === 'string' ? profile : profile?.plan;
    const plan = monthlyFor(override) != null ? override
      : snapshot?.plan || [...samples].reverse().find(r => r.plan)?.plan;
    const priced = samples.map(row => {
      const rate = rates.get(row.model) || fallbackRate;
      const [input, cached, , output] = row.tokens;
      return { ...row, costUsd: ((input - cached) * rate[0] + cached * rate[1] + output * rate[2]) / 1e6 };
    });
    if (snapshot) priced.push({ ...snapshot, costUsd: 0 });
    const { tracker, ...quota } = costUsd != null && reset
      ? estimateQuota(priced, plan, quotaStates[account], reset, profile?.weeklyBasisUsd) : { percent: null };
    if (tracker) quotaStates[account] = tracker;
    return { account, costUsd, breakdown, subscription: { plan: plan || null, monthlyListUsd: monthlyFor(plan) }, ...quota,
      fallbackModels: [...new Set(samples.filter(r => !rates.has(r.model)).map(r => r.model))] };
  });
}

// Never use the account-level fallback rate for a single request.
function requestCost(model, input, cached, output) {
  const rate = rates.get(model);
  if (rate) return (input * rate[0] + cached * rate[1] + output * rate[2]) / 1e6;
}
module.exports = { estimatesFor, requestCost };
