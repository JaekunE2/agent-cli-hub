'use strict';

async function measure(run, update, check) {
  const timing = { startedAt: Date.now() };
  run.test = timing;
  update();
  try {
    const result = await check();
    timing.ran = result?.ran !== false;
    if (timing.ran) timing.ok = result?.ok !== false;
    return result;
  } catch (e) {
    timing.ran = true;
    timing.ok = false;
    throw e;
  } finally {
    timing.finishedAt = Date.now();
    update(timing);
  }
}

// Only timestamps and outcomes are public. An integration test belongs to every
// member of the tested batch, including cards other than the queue leader.
function record(task, prior, newRun, reviewRun, mergeRun) {
  if (newRun || task.stage === 'planned') return;
  const before = (reviewRun?.taskId === task.id && reviewRun.run?.test) || prior?.testTimes?.before;
  const integration = (mergeRun?.run?.ids?.includes(task.id) && mergeRun.run.test)
    || (['merge', 'done'].includes(task.stage) && prior?.testTimes?.integration);
  if (before || integration) task.testTimes = { ...(before && { before }), ...(integration && { integration }) };
}

module.exports = { measure, record };
