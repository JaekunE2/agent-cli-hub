'use strict';

function windowParentOf(hub, input) {
  if (!input || typeof input !== 'object') return null;
  const termId = typeof input.termId === 'string' ? input.termId : '';
  const term = termId && hub.terms.get(termId);
  const sid = typeof input.sessionId === 'string' && input.sessionId.length <= 128 ? input.sessionId : '';
  const sessionId = term && hub.termSessionId?.(term) || sid;
  return term || sessionId ? { termId: term ? termId : '', sessionId } : null;
}

// A session can be open in several terminals. An explicit owner wins over the shared session ID.
function windowScope(hub, params, writing) {
  const id = params.get('id'), sid = params.get('sid'), expected = params.get('expectedStartedAt');
  const term = id && hub.terms.get(id);
  const started = t => t?.startedAt || t?.meta?.spawnedAt || 0;
  const bound = () => term && hub.termSessionId?.(term);
  const session = bound() || sid;
  if (id && (!term || (sid && sid !== session) || (expected && expected !== String(started(term))))) return;
  const pid = Number(params.get('pid'));
  const pids = new Set();
  const include = t => {
    if (t.pid) pids.add(t.pid);
    if (t.proc?.pid) pids.add(t.proc.pid);
  };
  if (term?.exited === null) include(term);
  if (!id && !writing && pid > 0) pids.add(pid);
  if (!id && session) {
    for (const live of hub.liveSessions?.() || []) {
      if (live.sessionId === session && live.pid) pids.add(live.pid);
    }
  }
  const children = [];
  for (const child of hub.terms.values()) {
    if (child === term || child.exited !== null || hub.agentOf?.(child)) continue;
    const owner = child.meta?.windowParent;
    const parent = owner?.termId || child.meta?.parentTermId;
    if (owner?.sessionId && session && owner.sessionId !== session) continue;
    if (id && parent ? String(parent) !== id : !session || owner?.sessionId !== session) continue;
    children.push(child);
    include(child);
  }
  const launch = started(term);
  const valid = () => !id || (hub.terms.get(id) === term && started(term) === launch && (bound() || sid) === session);
  return { pids, children, valid, scoped: !!(id || session || pid > 0) };
}

module.exports = { windowParentOf, windowScope };
