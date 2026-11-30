'use strict';

function windowParentOf(hub, input) {
  if (!input || typeof input !== 'object') return null;
  const termId = typeof input.termId === 'string' ? input.termId : '';
  const term = termId && hub.terms.get(termId);
  const sid = typeof input.sessionId === 'string' && input.sessionId.length <= 128 ? input.sessionId : '';
  const sessionId = term && hub.termSessionId?.(term) || sid;
  return term || sessionId ? { termId: term ? termId : '', sessionId } : null;
}

module.exports = { windowParentOf };
