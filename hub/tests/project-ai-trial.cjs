'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { comparable } = require('./project-ai-events.cjs');
const prepare = require('./project-ai-experiment.cjs');
const chart = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/project-timeline.js'), 'utf8'), chart);

async function trial(mode, invoke, live = false, suite = 'independent') {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, 'hub-ai-trial-'));
  const runs = [], windows = [];
  const experiment = prepare(mode, suite, invoke, runs, windows);
  const parallel = mode === 'parallel';
  const fixture = require('./project-benchmark-fixture.cjs')(root, parallel ? 3 : 1, !parallel, 0, false, 3, experiment);
  const start = Date.now();
  let failed = false, proof = {};
  try {
    await require('./project-ai-schedule.cjs')(fixture, experiment);
    proof = fixture.confirm();
  } catch {
    failed = true;
    experiment.stop();
    await Promise.allSettled(fixture.jobs);
  }
  const end = Date.now();
  const stats = chart.projectParallelStats(fixture.current().map(t => ({ times: chart.projectIntervals(t, end) })));
  const scores = require('./project-ai-results.cjs').checked(runs, start);
  const requests = chart.projectParallelStats([{ times: windows }]);
  const eligible = live && !failed && scores.passed === 3 && comparable(mode, runs)
    && (!parallel || (requests.peak === (suite === 'shared' ? 2 : 3) && requests.overlap > 0
      && stats.peak === requests.peak && stats.overlap > 0));
  const record = { suite, mode, live, eligible, failed, ...scores,
    concurrentRequestsMs: requests.overlap, requestPeak: requests.peak,
    ms: end - start, ...stats, ...proof, runs: runs.map(({ checkedAt, ...r }) => ({ ...r, checkedMs: checkedAt - start })) };
  if (path.dirname(root) === parent && /^hub-ai-trial-[\w-]{6}$/.test(path.basename(root))
    && fs.realpathSync(root) === root) fs.rmSync(root, { recursive: true, force: true });
  return record;
}

module.exports = { trial };
