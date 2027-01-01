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

// Hub smoke tests also produce real CLI transcripts. Match the disposable workspace
// and the probe together so that normal conversations in temporary folders survive.
function internalHubConversation(s) {
  if (!s) return false;
  if (s.internalSession || s.research || ((s.appSession || s.appId) && s.appPinned !== true)) return true;
  const cwd = String(s.cwd || '').replace(/\\/g,'/');
  const text = String(s.firstPrompt || s.title || '').trim();
  if (/(?:^|\/)hub-(?:(?:real-)?card-(?:native|retry)|reply-native|live-chat-qa)-[\w-]+(?:\/|$)/i.test(cwd)
      && /^(?:Reply with exactly [\w-]+(?:\. Use no tools\.)?|Do not use tools or read or write files\. Reply only with: CARD_NATIVE_[\w-]+|\[Hub live QA\].*)$/i.test(text)) return true;
  if (s.agent === 'agy' && !cwd && !s.title && /^(?:Reply only OK\.?|Reply with only: AGY_OK\.?)$/i.test(text)) return true;
  if (s.structured && !s.firstPrompt && (!text || text === '새 대화')
      && /\/hub-gptoss-maintenance-v[\w-]+\/workspace\/?$/i.test(cwd)) return true;
  return false;
}

if (typeof module !== 'undefined') module.exports = { projectRunVisibility, internalHubConversation };
