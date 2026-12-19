'use strict';

const modes = ['solo', 'native', 'parallel'];
const suites = ['independent', 'shared', 'single'];

function duration(rows, key = 'ms') {
  if (!rows.length) return null;
  const ms = rows.map(r => r[key]).filter(Number.isFinite).sort((a, b) => a - b);
  if (!ms.length) return null;
  const i = Math.floor(ms.length / 2);
  return { min: ms[0], median: (ms[i] + ms[ms.length - i - 1]) / 2, max: ms.at(-1) };
}

function summary(records, suite) {
  const selected = records.filter(r => r.suite === suite);
  const rounds = [...new Set(selected.map(r => r.round))];
  const complete = rounds.filter(i => {
    const batch = selected.filter(r => r.round === i);
    return batch.length === modes.length && modes.every(m => batch.some(r => r.mode === m && r.live && r.eligible));
  });
  const metrics = {};
  for (const mode of modes) {
    const rows = selected.filter(r => r.mode === mode);
    const paired = rows.filter(r => complete.includes(r.round));
    const calls = rows.flatMap(r => r.runs);
    const usage = calls.filter(c => c.tokens);
    const sum = key => usage.reduce((a, c) => a + c.tokens[key], 0);
    metrics[mode] = {
      attempts: rows.length, passed: rows.reduce((s, r) => s + r.passed, 0), checks: 3 * rows.length,
      valid: rows.filter(r => r.eligible).length, calls: calls.length,
      reportedUsage: usage.length ? { calls: usage.length, input: sum('input'), cached: sum('cached'), output: sum('output') } : null,
      firstPassedMs: duration(paired, 'firstPassedMs'), allPassedMs: duration(paired, 'allPassedMs'),
      pairedMs: duration(paired), failed: rows.filter(r => r.failed || r.runs.some(c => c.error)).length,
    };
  }
  const data = { suite, rounds: rounds.length, paired: complete.length, metrics };
  if (!complete.length) return data;
  const saved = base => Math.round(1000 * (1 - metrics.parallel.pairedMs.median / metrics[base].pairedMs.median)) / 10;
  return { ...data, savedVsSolo: saved('solo'), savedVsNative: saved('native') };
}

function checked(runs, start) {
  const passed = runs.reduce((n, r) => n + r.passed, 0);
  const times = runs.filter(r => r.passed).map(r => r.checkedAt - start);
  return { passed, missed: 3 - passed, firstPassedMs: times.length ? Math.min(...times) : null,
    allPassedMs: passed === 3 ? Math.max(...times) : null };
}

module.exports = { modes, suites, summary, checked };
