'use strict';

// Local, opt-in. Real scheduler and Git. No model, account, terminal or network access.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { setTimeout: wait } = require('node:timers/promises');
const { runProjectAutopilot, checkAutopilotCompletions } = require('../project-autopilot');
const fixture = require('./project-benchmark-fixture.cjs');
const timeline = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/project-timeline.js'), 'utf8'), timeline);

async function trial(mode, delay) {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, 'hub-trial-'));
  const grouped = mode === 'one' || mode === 'oneParallel';
  const slots = mode === 'parallel' ? 3 : 1;
  const { p, hub, current, confirm, jobs } = fixture(root, slots, grouped, delay, mode === 'oneParallel');
  const start = Date.now();
  await runProjectAutopilot(hub, p.id);
  let sweep = start;
  while (current().some(t => t.stage !== 'done')) {
    const now = Date.now();
    if (now - start > 60000 || current().some(t => t.reviewPaused)) {
      throw new Error(JSON.stringify(current().map(t => [t.stage, t.reviewStatus, t.dispatchWait?.type])));
    }
    if (now - sweep >= 3500) {
      sweep = now;
      const work = await checkAutopilotCompletions(hub);
      jobs.push(...work.map(t => t.promise));
    }
    await wait(25);
  }
  await Promise.all(jobs);
  const ms = Date.now() - start;
  const stats = timeline.projectParallelStats(current().map(t => ({ times: timeline.projectIntervals(t, Date.now()) })));
  const timelineMs = current().map(t => t.timeline.map(e => [e.phase, Math.max(0, e.at - start)]));
  const results = { mode, delay, ms, ...stats, ...confirm(), timelineMs };
  if (stats.peak !== slots || !results.tests) throw new Error(JSON.stringify(results));
  if (path.dirname(root) === parent && /^hub-trial-[\w-]{6}$/.test(path.basename(root))
    && fs.realpathSync(root) === root) fs.rmSync(root, { recursive: true, force: true });
  console.log(JSON.stringify(results));
}

(async () => {
  const modes = ['one', 'serial', 'parallel', 'oneParallel'];
  for (let i = 0; i < modes.length; i++) {
    for (const mode of modes) await trial(mode, 2000);
    modes.push(modes.shift());
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
