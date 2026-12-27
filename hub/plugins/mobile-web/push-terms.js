'use strict';

// Confirm idle twice, for the same conversation and input.
module.exports = function watchTerms(emit) {
  let prior = new Map();
  let lastAt = 0;
  return function sample(terms, now=Date.now()) {
    const next = new Map();
    for (const t of terms) {
      if (!t.agent || t.agent==='shell' || t.restoring || t.hibernation || t.appSession ||
          t.projectTask || t.projectMerge || t.research || t.dispatchPending) continue;
      const key = t.id+':'+t.startedAt;
      let old = prior.get(key);
      if (old?.sid && t.sessionId && old.sid!==t.sessionId) old={since:lastAt,end:0,stop:0};
      if (!old && lastAt && t.startedAt>=lastAt) old={since:t.startedAt,end:0,stop:0};
      const row = old || {since:now, end:t.turnEndedAt||0, stop:t.turnStoppedAt||0, reply:t.reply};
      next.set(key,row);
      if (t.sessionId) row.sid=t.sessionId;
      const input=t.lastInputAt||0;
      if (row.input!==input) {
        row.input=input;
        row.pending=row.waiting=false;
        if (t.exited==null) row.busy=false;
        row.sentAt=0;
      }
      const end = Math.max(t.turnEndedAt||0,t.turnStoppedAt||0);
      const since = Math.max(input,row.since);
      const fresh = end>Math.max(row.end,row.stop) && end>=since;
      const reply = t.reply && row.reply!==t.reply && t.replyAt>=since && t.replyAt>row.sentAt;
      if (t.reply) row.reply = t.reply;
      row.end = Math.max(row.end,t.turnEndedAt||0);
      row.stop = Math.max(row.stop,t.turnStoppedAt||0);
      const prompt = t.needsInput || t.responseKind || ['permission','confirmation','login','folder-trust'].includes(t.startupBlock);
      if (t.startupBlock || prompt) {
        if (old && prompt && !t.startupHandling && !row.waiting) emit(t,'waiting');
        row.waiting = !!prompt && !t.startupHandling;
        row.busy=row.pending=false;
        continue;
      }
      row.waiting = false;
      if (t.status==='busy' || t.turnActive) {
        const redraw = t.lastResizeAt && now-t.lastResizeAt<6000 && input<t.lastResizeAt;
        const startup = !t.hasInitialPrompt && input<=t.startedAt && now-t.startedAt<15000;
        if (!startup && !redraw) row.busy = true;
        row.pending=false;
        continue;
      }
      if (!old || !(row.busy || row.pending || fresh || reply)) continue;
      const stopped = row.stop && row.stop>=input || (t.turnAborted && t.turnEndedAt>=input);
      const status = stopped ? 'stopped' : t.exited ? 'failed' : t.exited===0 ? 'exited' : 'done';
      row.busy = false;
      if (row.sentAt && !row.pending && !reply && (!fresh || (status==='done' && end<=row.sentAt))) continue;
      if (t.exited!=null || row.pending) {
        row.sentAt = now;
        emit(t,status);
        row.pending=false;
      } else if (t.status==='idle' || fresh || reply) row.pending=true;
    }
    prior = next;
    lastAt = now;
  };
};
