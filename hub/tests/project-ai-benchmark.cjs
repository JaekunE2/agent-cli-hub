'use strict';

// node tests/project-ai-benchmark.cjs                 (offline checks only)
// --matrix repeats 3 scenarios in 3 rotating rounds. No paid requests by default.
// --check <id> checks the selected Codex setup without starting it.
// --live <id> explicitly starts paid requests. With --matrix this can launch up to 45 top-level CLI calls.
const { trial } = require('./project-ai-trial.cjs');
const provider = require('./project-ai-provider.cjs');

const { modes, suites, summary } = require('./project-ai-results.cjs');

async function main(args) {
  if (args[0] === '--check' && args.length === 2) {
    provider.live(args[1]);
    return console.log(JSON.stringify({ configured: true, invoked: false }));
  }
  const matrix = args.includes('--matrix');
  const opts = args.filter(a => a !== '--matrix');
  const live = opts[0] === '--live' && opts.length === 2;
  if (opts.length && !live || args.length > opts.length + 1) throw new Error('INVALID_ARGUMENTS');
  const invoke = live ? provider.live(opts[1]) : provider.offline;
  const scenarios = matrix ? suites : [suites[0]];
  const order = [...modes], records = [];
  for (let round = 1; round <= (matrix ? 3 : 1); round++) {
    for (const suite of scenarios) {
      for (const mode of order) {
        const result = { round, ...await trial(mode, invoke, live, suite) };
        records.push(result);
        console.log(JSON.stringify(result));
        if (result.failed) throw new Error('GIT_CHECK_FAILED');
        if (result.runs.some(r => r.error)) throw new Error('PROVIDER_FAILED');
      }
    }
    order.push(order.shift());
  }
  const complete = records.every(r => r.eligible);
  const comparison = !live ? 'offline only' : complete ? 'verified' : 'partial or insufficient evidence';
  console.log(JSON.stringify({ comparison, results: scenarios.map(s => summary(records, s)) }));
  if (live && !complete) process.exitCode = 2;
}

main(process.argv.slice(2)).catch(error => {
  console.error('Comparison incomplete', /^[A-Z_]+$/.test(error.message) ? error.message : error.code || error.name);
  process.exitCode = 1;
});
