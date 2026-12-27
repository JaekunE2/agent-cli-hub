'use strict';

const fs = require('fs');
const path = require('path');
const { canCloseDormantTerm, terminalActivityAt, dormantIdleMs } = require('./dormant-term-cleanup');
const { composerText, isPlaceholder } = require('./prompt-submission');
const { hasAgyCliConversation } = require('./agy-session');

const executables = {
  codex: /^codex(?:-x86_64-pc-windows-msvc)?\.exe$/i,
  claude: /^claude\.exe$/i,
  agy: /^agy\.exe$/i,
};

function hasNativeRecord(hub, agent, sessionId) {
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(sessionId || '')) return false;
  if (agent === 'agy') return hasAgyCliConversation(sessionId);
  const doc = hub.index.get(sessionId);
  return doc?.agent === agent && !doc.auto && fs.existsSync(doc.file || '');
}

function hasEmptyComposer(hub, term) {
  const rows = Math.max(40, term.rows);
  const draft = composerText(hub.stripAnsi(hub.readTermForInput(term, rows).join('\n')), hub.termCursorLine(term, rows));
  return draft === '' || (draft !== null && isPlaceholder(draft));
}

function canDeferTerminalRecovery(hub, term, info, sessionId) {
  const activity = terminalActivityAt(info);
  if (!activity || Date.now() - activity < dormantIdleMs(hub) || info.status !== 'idle' || info.exited !== null
    || info.restoring || info.startupBlock || info.needsInput || info.queuedChatCount || info.directBusy
    || term.meta.operator || term.meta.projectTask || term.meta.projectMerge || term.meta.remoteRun
    || term.research || term.meta.research || term._promptSubmission || term._queuedChatSubmitting) return false;
  if (!executables[info.agent] || !hasNativeRecord(hub, info.agent, sessionId)
    || hub.hasTerminalSchedule?.(term, sessionId)) return false;
  return hub.inputReady(term) && hasEmptyComposer(hub, term);
}

async function hibernateTerm(hub, term, startedAt) {
  const agent = term && hub.agentOf(term);
  const executable = executables[agent];
  const pid = term?.ptyPid;
  if (!executable || !pid || !term.ptyStartedAt || term._hibernating || term.exited !== null) return false;
  term._hibernating = true;
  try {
    const sessionId = hub.termSessionId(term);
    if (!hasNativeRecord(hub, agent, sessionId) || hub.hasTerminalSchedule?.(term, sessionId)) return false;
    const snapshot = await hub.ptyCall(`/buf?id=${encodeURIComponent(term.id)}`);
    if (!Number.isSafeInteger(snapshot?.revision) || !Number.isFinite(snapshot.lastWriteAt) || !snapshot.buf
      || Date.now() - snapshot.lastWriteAt < dormantIdleMs(hub)) return false;
    const sameInput = term._interactiveInputSeq;
    const allowed = await canCloseDormantTerm(hub, term, startedAt, (processes, owns) => {
      const root = processes.get(pid);
      if (root?.ppid !== hub.getPtyHostPid() || !executable.test(root.name)) return false;
      return ![...processes].some(([id, child]) => id !== pid && owns(id) && !/^conhost\.exe$/i.test(child.name));
    });
    if (!allowed || term._queuedChatSubmitting || term.restoring
      || term._interactiveInputSeq !== sameInput || term.pid !== pid || term.exited !== null
      || [...term.clients].some(ws => !ws.readOnlyTermViewer && !ws.hiddenTermViewer)
      || !snapshot.buf.endsWith(term.buf.slice(-4096)) || !term.buf
      || !hub.inputReady(term) || (agent === 'codex' && hub.codexTurnActive(term) !== false)) return false;
    if (!hasEmptyComposer(hub, term)) return false;
    await hub.workspaceExecution?.guardTerm(term);
    if (term._interactiveInputSeq !== sameInput || term._promptSubmission || term._queuedChatSubmitting
      || term.exited !== null || hub.terms.get(term.id) !== term || hub.hasTerminalSchedule?.(term, sessionId)) return false;
    const result = await hub.ptyPost(term.id, '/hibernate', {
      id: term.id, pid, startedAt: term.ptyStartedAt, revision: snapshot.revision, sessionId,
    });
    return !!result?.ok && await hub.waitFor(() => term.exited === 0 && !!term.meta.hibernation, 6200);
  } finally {
    term._hibernating = false;
  }
}

module.exports = { hibernateTerm, hasNativeRecord, canDeferTerminalRecovery };
