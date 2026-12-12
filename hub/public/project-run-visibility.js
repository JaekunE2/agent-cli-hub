function projectRunVisibility(projects, terms) {
  const previousTerms = new Set(), previousSessions = new Set();
  for (const project of projects || []) for (const task of project.tasks || []) {
    const members = (terms || []).filter(term => term.projectTask?.projectId === project.id
      && term.projectTask.taskId === task.id && !term.branch?.parentSessionId);
    const live = members.filter(term => term.exited === null);
    const current = live.find(term => String(term.id) === String(task.lastRun?.termId))
      || live.slice().sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0) || Number(b.id) - Number(a.id))[0];
    const runs = (project.sessionRuns || []).filter(run => run.taskId === task.id);
    const sid = task.lastRun?.apiChatId || current?.sessionId || (!current && (task.lastSessionId
      || runs.at(-1)?.sessionId));
    for (const term of members) {
      if (task.lastRun?.apiChatId || term !== current) {
        previousTerms.add(String(term.id));
        if (term.sessionId && term.sessionId !== sid) previousSessions.add(term.sessionId);
      }
    }
    for (const run of runs) if (run.sessionId !== sid) previousSessions.add(run.sessionId);
  }
  return { previousTerms, previousSessions };
}
if (typeof module !== 'undefined') module.exports = { projectRunVisibility };
