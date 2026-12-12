'use strict';

// Esc also closes menus. Remember only an acknowledged interrupt of a busy CLI.
function interruptWrite(hub,term,key) {
  if (key !== '\x1b' && key !== '\x03') return;
  const info = hub.termInfo?.(term);
  if (!info?.agent || info.status !== 'busy' || info.startupBlock || info.needsInput || term.restoring) return;
  const at = Date.now(), input = term.lastInputAt, seq = term._interactiveInputSeq;
  return () => {
    if (term.lastInputAt === input && seq === term._interactiveInputSeq) {
      term._interrupt = { at,input };
    }
  };
}

function observeInterrupt(term,info,now=Date.now()) {
  const stop = term._interrupt;
  if (stop) {
    const invalid = stop.input !== term.lastInputAt || info.needsInput || info.startupBlock ||
      (stop.confirmed ? info.status === 'busy' : now - stop.at > 15000);
    if (invalid) delete term._interrupt;
    else if (info.status === 'idle' && !info.turnActive) {
      stop.confirmed = true;
      info.turnStoppedAt = stop.at;
    }
  }
  if (info.turnAborted && info.turnEndedAt >= (info.lastInputAt || 0)) info.turnStoppedAt = info.turnEndedAt;
}

// A direct call has its own lifetime. It must not finish or cancel a terminal turn.
function directOutcome(info,job) {
  if (!job || info.directBusy || info.status === 'busy' || job.startedAt < Math.max(
    info.startedAt || 0,info.lastInputAt || 0,info.turnEndedAt || 0,info.turnStoppedAt || 0)) return;
  info.directOutcome = job.cancelled ? 'stopped' : job.status === 'error' ? 'failed' : 'done';
}

module.exports = {interruptWrite,observeInterrupt,directOutcome};
