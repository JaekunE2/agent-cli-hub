'use strict';

// Baseline once per PTY lifetime. Two idle samples keep a transient redraw
// or a late interrupt from becoming a completion notification.
module.exports = function watchTerms(emit) {
  let prior = new Map();
  let lastAt = 0;
  return function sample(terms, now=Date.now()) {
    const next = new Map();
    for (const t of terms) {
      if (!t.agent || t.agent==='shell' || t.restoring || t.hibernation || t.appSession ||
          t.projectTask || t.projectMerge || t.research || t.dispatchPending) continue;
      const key = t.id+':'+t.startedAt;
      // A new terminal can finish its first turn between consecutive samples.
      const old = prior.get(key) || (lastAt && t.startedAt>=lastAt
        ? {since:t.startedAt,end:0,stop:0} : null);
      const row = old || {since:now, end:t.turnEndedAt||0, stop:t.turnStoppedAt||0, reply:t.reply};
      next.set(key,row);
      const end = Math.max(t.turnEndedAt||0,t.turnStoppedAt||0);
      const fresh = end>Math.max(row.end,row.stop) && end>=row.since && end>=(t.lastInputAt||0);
      const reply = t.reply && row.reply !== t.reply && t.replyAt>=row.since;
      if (t.reply) row.reply = t.reply;
      row.end = Math.max(row.end,t.turnEndedAt||0);
      row.stop = Math.max(row.stop,t.turnStoppedAt||0);
      const prompt = t.needsInput || t.responseKind || ['permission','confirmation','login','folder-trust'].includes(t.startupBlock);
      if (t.startupBlock || prompt) {
        if (old && prompt && !t.startupHandling && !row.waiting) emit(t,'waiting');
        row.waiting = !!prompt && !t.startupHandling;
        row.busy = false;
        delete row.pending;
        continue;
      }
      row.waiting = false;
      const busy = t.status==='busy' || t.turnActive;
      const redraw = t.lastResizeAt && now-t.lastResizeAt<6000 && t.lastInputAt<t.lastResizeAt;
      const startup = !t.hasInitialPrompt && t.lastInputAt<=t.startedAt && now-t.startedAt<15000;
      if (busy) {
        if (!startup && !redraw) row.busy = true;
        delete row.pending;
        continue;
      }
      if (!old || !(row.busy || row.pending || fresh || reply)) continue;
      const stopped = row.stop && row.stop>=(t.lastInputAt||0) || (t.turnAborted && t.turnEndedAt>=(t.lastInputAt||0));
      const status = stopped ? 'stopped' : t.exited ? 'failed' : t.exited===0 ? 'exited' : 'done';
      row.busy = false;
      if (row.sent && row.sent===t.lastInputAt && !fresh && !reply && !row.pending) continue;
      if (t.exited!=null || row.pending) {
        row.sent = t.lastInputAt;
        emit(t,status);
        delete row.pending;
      } else if (t.status==='idle' || fresh || reply) row.pending = status;
    }
    prior = next;
    lastAt = now;
  };
};
