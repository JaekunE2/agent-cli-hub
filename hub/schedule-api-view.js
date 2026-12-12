'use strict';

const { error, UUID } = require('./schedule-fields');
const { publicCause } = require('./schedule-app-failure');

function appOutputView(outputs, id) {
  const detail = outputs.details?.get(id);
  return {
    ...(outputs.has(id) && { hasAppOutput: true }),
    ...(detail?.status && { appOutputStatus: detail.status }),
    ...(detail?.errorSummary && { errorSummary: detail.errorSummary }),
    ...(detail?.expiresAt && { appOutputExpiresAt: detail.expiresAt }),
    ...(detail?.skipped && { appOutputSkipped: detail.skipped }),
  };
}

function runView(run, local) {
  if (!run) return null;
  const { id, scheduleId, scheduleRevision, trigger, slotAt, createdAt, startedAt, finishedAt,
    durationMs, status, reason, exitCode, sessionId, missedFromAt, missedThroughAt, targetSnapshot } = run;
  let target = null;
  if (targetSnapshot?.appId) {
    const { appId, actionId, appName, actionLabel } = targetSnapshot;
    target = { appId, actionId, appName, actionLabel };
  } else if (targetSnapshot) {
    const { projectId, version, taskId, sessionId, termId, sessionLabel, cli, accountId, primaryCwd, referenceDirs } = targetSnapshot;
    target = {
      projectId, version, taskId,
      ...(sessionId ? { sessionId } : {}),
      ...(termId ? { termId } : {}),
      ...(sessionLabel ? { sessionLabel } : {}),
      cli, accountId, ...(targetSnapshot.usedFallback && {usedFallback:true}), canVerify: Boolean(primaryCwd), ...(local && { primaryCwd, referenceDirs }),
    };
  }
  return { id, scheduleId, scheduleRevision, trigger, slotAt, createdAt, startedAt, finishedAt,
    durationMs, status, reason, exitCode, sessionId, missedFromAt, missedThroughAt, targetSnapshot: target,
    ...(run.verificationStatus && { verificationStatus: run.verificationStatus }),
    ...(!local && publicCause(run) && { failureHint:publicCause(run) }),
    ...(run.status === 'queued' && run.recheckAt && { recheckAt:run.recheckAt }),
    ...(local && run.parentRunId && { parentScheduleId:run.parentScheduleId, parentRunId:run.parentRunId }),
    ...(local && run.retryOf && { retryOf:run.retryOf }),
    ...(local && run.retryable && { retryable:true }),
    ...(local && { outputSummary: run.outputSummary, errorSummary: run.errorSummary }) };
}

function scheduleView(item, local) {
  const { id, name, revision, state, trigger, target, prompt, overlap, misfire, timeoutSec,
    nextRunAt, createdAt, updatedAt } = item;
  const { projectId, version, taskId, cwd, sessionId, termId, sessionLabel, cli, accountId, model, effort, referenceDirs } = target;
  return { id, name, revision, state, trigger: !local && trigger.kind === 'event' ? { ...trigger, target:'' } : trigger,
    ...(item.eventError && { eventError:item.eventError }), overlap, misfire, timeoutSec, nextRunAt, createdAt, updatedAt,
    target: target.appId ? { appId: target.appId, actionId: target.actionId } : {
      projectId, version, taskId,
      ...(cwd ? { cwd } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(termId ? { termId } : {}),
      ...(sessionLabel ? { sessionLabel } : {}),
      cli, accountId, model, effort, ...(local && { referenceDirs, ...(target.fallbackAccountId && {fallbackAccountId:target.fallbackAccountId}) }),
    },
    ...(local && { prompt, ...(item.verification && { verification: item.verification }) }) };
}

const newestFirst = (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
const cursorFor = row => Buffer.from(JSON.stringify([row.createdAt, row.id])).toString('base64url');

function historyPage(query, rows, local) {
  const limit = query.get('limit') ?? '50';
  const cursor = query.get('before');
  if (!/^(?:[1-9][0-9]?|100)$/.test(limit)) throw error('INVALID_LIMIT', 'Limit must be 1 to 100');
  let before;
  if (cursor !== null) {
    try {
      if (cursor.length > 128 || !/^[\w-]+$/.test(cursor)) throw new Error();
      const [createdAt, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
      before = { createdAt, id };
      if (new Date(createdAt).toISOString() !== createdAt || !UUID.test(id) || cursorFor(before) !== cursor) throw new Error();
    } catch {
      throw error('INVALID_CURSOR', 'Invalid run history cursor');
    }
  }
  const page = rows.filter(row => !before || newestFirst(row, before) > 0).sort(newestFirst).slice(0, Number(limit) + 1);
  const hasMore = page.length > Number(limit);
  if (hasMore) page.pop();
  return { items: page.map(run => runView(run, local)), nextCursor: hasMore ? cursorFor(page.at(-1)) : null };
}

module.exports = { runView, scheduleView, newestFirst, historyPage, appOutputView };
