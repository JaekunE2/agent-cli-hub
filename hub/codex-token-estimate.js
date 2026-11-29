'use strict';

// USD per million [uncached input, cached input, output] at standard rates.
const rates = new Map([
  ['gpt-6.2-sol', [2, .1, 10]],
  ['gpt-6.1-sol', [2, .1, 10]],
  ['gpt-6.1-terra', [1, .05, 5]],
  ['gpt-6.2-astra', [8, .4, 40]],
  ['gpt-6-astra', [10, 1, 50]],
]);
// Only adjacent readings in a short, continuous part of the same CLI turn
// contribute to calibration. An idle gap can contain hours of other-device use.
function activeSample(rows) {
  let costUsd = 0, changePoints = 0, high = -1;
  rows.sort((a, b) => a.ts - b.ts);
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1], row = rows[i];
    high = Math.max(high, prev.weeklyUsed ?? -1);
    if (!row.turn || row.turn !== prev.turn || row.reset !== prev.reset ||
        row.ts <= prev.ts || row.ts - prev.ts > 120_000 ||
        !Number.isFinite(prev.weeklyUsed) || !Number.isFinite(row.weeklyUsed) ||
        prev.weeklyUsed < high || row.weeklyUsed < prev.weeklyUsed) continue;
    const rate = rates.get(row.model);
    if (!rate) continue;
    const [input, cached, , output] = row.tokens;
    costUsd += ((input - cached) * rate[0] + cached * rate[1] + output * rate[2]) / 1e6;
    changePoints += row.weeklyUsed - prev.weeklyUsed;
  }
  return { costUsd, changePoints };
}

function estimatesFor(groups, samples = new Map()) {
  const totals = new Map();
  for (const row of groups) {
    if (!row.account) continue;
    const rate = rates.get(row.model);
    if (!rate) { totals.set(row.account, null); continue; }
    if (totals.get(row.account) === null) continue;
    const parts = totals.get(row.account) || { uncachedUsd: 0, cachedUsd: 0, outputUsd: 0 };
    parts.uncachedUsd += rate[0] * row.uncached_input_tokens / 1e6;
    parts.cachedUsd += rate[1] * row.cached_input_tokens / 1e6;
    parts.outputUsd += rate[2] * row.output_tokens / 1e6;
    totals.set(row.account, parts);
  }
  return [...totals].map(([account, breakdown]) => {
    const sample = activeSample(samples.get(account) || []);
    const costUsd = breakdown ? breakdown.uncachedUsd + breakdown.cachedUsd + breakdown.outputUsd : null;
    // Integer readings are coarse. Wait for multiple points and coverage of at
    // least half the local weighted cost before extrapolating to the week.
    const calibrated = costUsd > 0 && sample.changePoints >= 3 && sample.costUsd >= costUsd / 2;
    return { account, costUsd, breakdown, sample,
      percent: calibrated ? costUsd * sample.changePoints / sample.costUsd : null };
  });
}

module.exports = { estimatesFor };
