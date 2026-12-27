'use strict';

const { useTermScreen } = require('./term-screen-cache');
const isTerminalReport = require('./public/terminal-chat-controls');

function matchesLaunch(term, start) {
  return start == null || String(start) === String(term.startedAt || term.meta?.spawnedAt || 0);
}

async function writeInteractiveTerm(hub, term, data, viewer, matchesSession) {
  const current = () => term?.exited === null && (!hub.terms || hub.terms.get(term.id) === term) &&
    (!matchesSession || matchesSession());
  if (!current() || typeof data !== 'string' || !data || data.length > 400_000) return false;
  const userInput = !isTerminalReport(data);
  if (userInput) {
    useTermScreen(term);
    term._interactiveInputSeq = (term._interactiveInputSeq || 0) + 1;
    hub.termMonitor?.onInput(term, data);
    if (term.meta?.projectAutoClose && term.lastInputAt === term.meta.spawnedAt) hub.touchUserInput(term);
  }
  const interrupted = require('./term-interruption').interruptWrite(hub,term,data);
  const result = await term.proc.write(data, current, viewer);
  if (result?.guardError) throw result.guardError;
  if (result?.ok && userInput) {
    interrupted?.();
    if (data.includes('\x03')) term._subagentsInterruptedAt = Date.now();
    if (/[\r\n]/.test(data)) hub.touchUserInput(term);
  }
  return !!result?.ok;
}

module.exports = { writeInteractiveTerm, matchesLaunch };
