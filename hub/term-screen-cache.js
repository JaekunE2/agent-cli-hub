'use strict';

const ACTIVE_SCROLLBACK = 3000;
const QUIET_SCROLLBACK = 512;
const QUIET_MS = 120_000;

function useTermScreen(term, now = Date.now()) {
  term.lastScreenUseAt = now;
  if (term.vt?.options.scrollback === QUIET_SCROLLBACK) term.vt.options.scrollback = ACTIVE_SCROLLBACK;
}

function trimIdleTermScreens(terms, now = Date.now()) {
  for (const term of terms) {
    if (!term.vt || term.vt.options.scrollback !== ACTIVE_SCROLLBACK || term.restoring
        || term._promptSubmission || term._projectDispatchPending || term._queuedChatSubmitting) continue;
    const lastActivity = Math.max(term.startedAt || 0, term.lastInputAt || 0, term.lastOutputAt || 0,
      term.lastScreenUseAt || 0, term.lastHttpViewerAt || 0, term.lastResizeAt || 0, term.exitedAt || 0);
    if (now - lastActivity < QUIET_MS) continue;
    if ([...term.clients].some(ws => !ws.hiddenTermViewer && !ws.readOnlyTermViewer)) continue;
    // Shrink the emulator replica. The PTY and its raw replay buffer remain available.
    term.vt.options.scrollback = QUIET_SCROLLBACK;
  }
}

module.exports = { ACTIVE_SCROLLBACK, useTermScreen, trimIdleTermScreens };
