'use strict';

const { UUID, error } = require('./schedule-fields');
const { ownsSlot } = require('./schedule-runs');

function confirmedFailure(run) {
  if (run.status !== 'failed' || run.verificationStatus) return false;
  // A failed terminal delivery or timeout does not prove the external action stopped.
  if (run.targetSnapshot?.appId && run.reason === 'APP_FAILED') {
    return Number.isInteger(run.exitCode) && run.exitCode !== 0;
  }
  return ['TARGET_MISSING', 'ACCOUNT_UNAVAILABLE', 'CAPABILITY_UNSUPPORTED'].includes(run.reason);
}

function candidates({ runs, schedules }) {
  const latest = new Map();
  const busy = new Set();
  for (const run of runs) {
    if (run.reason === 'WORKER_UNCERTAIN') return new Map();
    if (ownsSlot(run) || run.status === 'queued') busy.add(run.scheduleId);
    if (!latest.has(run.scheduleId)) latest.set(run.scheduleId, run);
  }
  const result = new Map();
  for (const item of schedules) {
    const run = latest.get(item.id);
    if (item.state === 'archived' || busy.has(item.id) || run?.scheduleRevision !== item.revision ||
        !confirmedFailure(run)) continue;
    if (run.parentRunId && latest.get(run.parentScheduleId)?.id !== run.parentRunId) continue;
    if (item.target.sessionId && schedules.some(s => s.state === 'active' &&
        s.trigger.event === 'agent' && s.trigger.target === item.target.sessionId)) continue;
    result.set(item.id, run);
  }
  return result;
}

function retrySource(data, id, retryRunId) {
  const source = candidates(data).get(id);
  if (typeof retryRunId !== 'string' || !UUID.test(retryRunId) || source?.id !== retryRunId) {
    throw error('SCHEDULE_CONFLICT', '실행 상태 또는 선행 작업이 변경되었습니다.');
  }
  return source;
}

module.exports = { candidates, retrySource };
