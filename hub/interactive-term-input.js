'use strict';

const { useTermScreen } = require('./term-screen-cache');

// xterm emits automatic reports on the same onData channel as typing and paste.
const TERMINAL_REPORT = /^(?:\x1b(?:\[(?:[IO]|0n|\??\d+;\d+R|[?>][\d;]+c|\??\d+;\d+\$y|[468];\d+;\d+t|<3[2-9];\d+;\d+M)|\](?:1[012]|4;\d+);rgb:(?:[\da-fA-F]{1,4}\/){2}[\da-fA-F]{1,4}(?:\x07|\x1b\\)|P(?:0\$r|1\$r\d+(?:;\d+)*(?:[mqr]|[ "][qp]))\x1b\\))+$/;

async function writeInteractiveTerm(hub, term, data) {
  if (!term || term.exited !== null || typeof data !== 'string' || !data || data.length > 400_000) return false;
  const userInput = /[\r\n]/.test(data) || !TERMINAL_REPORT.test(data);
  if (userInput) {
    useTermScreen(term);
    term._interactiveInputSeq = (term._interactiveInputSeq || 0) + 1;
    hub.termMonitor?.onInput(term, data);
    if (term.meta?.projectAutoClose && term.lastInputAt === term.meta.spawnedAt) hub.touchUserInput(term);
  }
  const interrupted = require('./term-interruption').interruptWrite(hub,term,data);
  const result = await term.proc.write(data);
  if (result?.guardError) throw result.guardError;
  if (result?.ok && userInput) {
    interrupted?.();
    if (data.includes('\x03')) term._subagentsInterruptedAt = Date.now();
    if (/[\r\n]/.test(data)) hub.touchUserInput(term);
  }
  return !!result?.ok;
}

module.exports = { writeInteractiveTerm };
