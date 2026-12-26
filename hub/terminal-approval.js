'use strict';

const { randomUUID } = require('node:crypto');

// A generic approval label does not say what Enter or Esc would actually do.
function quickApprovalId(t, screen, sessionId) {
  const lines = screen.trimEnd().split('\n').slice(-20).map(s => s.trim().replace(/^[│┃]\s*/, ''));
  const selected = lines.filter(s => /^[›❯>●]\s+/.test(s));
  if (selected.length !== 1 ||
      !/^[›❯>]\s+(?:1[.)]\s+)?(?:Yes,? proceed|Allow once)\s*[│┃]?$/i.test(selected[0]) ||
      !/^(?:press )?enter to confirm (?:or |[·•] )?esc to (?:cancel|deny|reject)\.?$/i.test(lines.at(-1))) {
    t._quickApproval = undefined;
    return;
  }
  const prev = t._quickApproval;
  const seq = t._interactiveInputSeq || 0;
  if (prev && prev.screen === screen && prev.sessionId === sessionId)
    return !prev.used && prev.seq === seq ? prev.id : undefined;
  t._quickApproval = { id:randomUUID(), screen, sessionId, seq };
  return t._quickApproval.id;
}

function changed() {
  throw Object.assign(new Error('승인 요청이 바뀌었습니다. 터미널에서 다시 확인하세요.'),{code:'APPROVAL_CHANGED'});
}

function claimApproval(hub, t, request, sessionId) {
  const entry = t._quickApproval;
  if (!entry || entry.used || entry.id !== request.expectedApprovalId || entry.sessionId !== sessionId ||
      entry.seq !== (t._interactiveInputSeq || 0) || request.keys?.length !== 1 ||
      !['enter','esc'].includes(request.keys[0]) || request.text || request.submit || request.immediate) changed();
  entry.used = true;
  t._promptStateCache = undefined;
  return currentSessionId => {
    if (currentSessionId !== entry.sessionId || t._quickApproval !== entry || entry.seq + 1 !== t._interactiveInputSeq ||
        hub.stripAnsi(hub.readTerm(t, 40, false, true).join('\n')) !== entry.screen) changed();
  };
}

module.exports = { quickApprovalId, claimApproval };
