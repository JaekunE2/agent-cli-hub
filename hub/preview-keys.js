'use strict';

// New previews follow a conversation across terminal restarts. Read old
// terminal records only while the Hub can identify the owning session.
function previewKeys(hub, history, root, scope) {
  const key = history.key(root, scope);
  if (scope.appId || scope.project || scope.task || scope.candidate || scope.scheduleRunId ||
      !hub.termSessionId || !hub.terms) return [key];
  if (scope.term) {
    const term = hub.terms.get(String(scope.term));
    if (!term || String(term.startedAt) !== String(scope.startedAt)) return [key];
    const sid = hub.termSessionId(term);
    return sid && !hub.projects.hidden().has(sid) ? [history.key(root, { sid }), key] : [key];
  }
  const keys = [key];
  if (scope.sid) for (const term of hub.terms.values()) {
    if (term.exited !== null || term.meta?.remoteRun || !term.startedAt || hub.termSessionId(term) !== scope.sid) continue;
    keys.push(history.key(root, { term: term.id, startedAt: term.startedAt }));
  }
  return keys;
}

module.exports = previewKeys;
