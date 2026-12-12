'use strict';
const { setTimeout: wait } = require('node:timers/promises');
const { runProjectAutopilot, checkAutopilotCompletions } = require('../project-autopilot');

module.exports = async ({ hub, p, jobs, current }, experiment) => {
  const result = await runProjectAutopilot(hub, p.id);
  if (experiment.groups && result.started.length !== current().length) throw new Error('NOT_ALL_STARTED');
  let handled = 0, submitted = Date.now();
  while (current().some(t => t.stage !== 'done')) {
    if (jobs.length > handled) {
      const active = jobs.slice(handled);
      handled = jobs.length;
      await Promise.all(active);
      submitted = Date.now();
      continue;
    }
    if (Date.now() - submitted > 60000 || current().some(t => t.reviewPaused || t.launchBlock)) {
      throw new Error('GIT_CHECK_FAILED');
    }
    if (!current().some(t => t.stage === 'doing')) {
      await Promise.all((await checkAutopilotCompletions(hub)).map(j => j.promise));
    }
    await wait(30);
  }
  await Promise.all(jobs);
};
