'use strict';

// The board edits instructions, dependencies and stages. Launches, queued repairs
// and Git publication need a server record for this same task.
function boardTasks(tasks, previous) {
  const byId = new Map(previous?.tasks?.map(t => [t.id, t]));
  return tasks.map(t => {
    if (!t || typeof t !== 'object') return t;
    const prior = byId.get(t.id);
    const same = prior && t.stage === prior.stage;
    const next = { ...t };
    for (const key of ['worktreePath', 'retryCount', 'lastSessionId', 'lastOutput', 'mergeTermId',
      'mergeCommit', 'mergeTip', 'mergeApprovalNote']) next[key] = prior?.[key];
    for (const key of ['reviewStatus', 'reviewPaused', 'reviewNote']) next[key] = same ? prior[key] : undefined;
    if (prior?.stage === 'review' && t.stage === 'doing') next.reviewPaused = true;
    return next;
  });
}

module.exports = { boardTasks };
