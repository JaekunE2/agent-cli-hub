'use strict';

// A waiting card keeps its checkout and write scope. Only its execution slot is lent.
function waitingState(hub, task) {
  const { termId, apiChatId } = task.lastRun || {};
  if (apiChatId) {
    const state = hub.structuredChat?.activeStates?.()[apiChatId];
    if (state) return state === 'waiting' ? hub.structuredChat.pendingAnswerAt?.(apiChatId) : true;
    const reply = hub.structuredChat?.load?.(apiChatId)?.pendingProjectReply;
    return !reply?.error && reply?.at;
  }
  const term = termId && hub.terms?.get(termId);
  if (!term || term.exited !== null) return;
  if (term._projectSlot || term._promptSubmission || term._projectDispatchPending) return true;
  const info = !term._pendingPrompt && hub.termInfo?.(term);
  if (info?.status === 'busy' && !info.needsInput && !info.startupBlock) return true;
  const next = term.meta?.queuedChat?.[0];
  if (next?.projectFollowup && !next.state && !next.sending && term._slotReadyUntil > Date.now()) return next.at;
}

function freeSlots(hub, project, exceptId, fallback = 2) {
  const cap = Math.max(1, Number(project.maxConcurrent || fallback) || 2);
  const queue = [];
  let busy = 0;
  for (const t of project.tasks) {
    const starting = hub.isProjectTaskStarting?.(project.id, t.id);
    if (!starting && (t.stage !== 'doing' || t.reviewPaused || (t.autoExclude && !t.lastRun))) continue;
    const state = starting || t.reviewStatus !== 'awaiting-input' || waitingState(hub, t);
    if (state === true) busy += Number(t.id !== exceptId);
    else if (state) queue.push({ id: t.id, at: state });
  }
  // Admit ready human replies before retries and new cards, oldest first.
  const rank = queue.sort((a, b) => a.at - b.at).findIndex(t => t.id === exceptId);
  return Math.max(0, cap - busy - (rank < 0 ? queue.length : rank));
}

function noteReply(hub, link, run, waiting) {
  try {
    if (hub.projects?.markExecution?.(link, run, waiting ? 'reply-queued' : 'awaiting-input')) hub.overviewStale?.();
  } catch (e) { console.warn('[project-reply-timeline]', e.code || e.name); }
}

const queuedRetry = t => t.stage === 'review' && t.reviewStatus === 'retry-queued' && !t.reviewPaused && !t.autoExclude;
module.exports = { freeSlots, queuedRetry, noteReply };
