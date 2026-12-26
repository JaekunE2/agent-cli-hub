'use strict';

// Confirm only consecutive PTY results, grouped per event-loop turn. Slow later
// keys must not postpone acknowledgement of an already delivered prefix.
function viewerAcks(t, ws, current) {
  let issued = 0, through = 0, failed = false, flush;
  const complete = new Map();
  function reply() {
    flush = null;
    if (!current() || !t.clients.has(ws) || ws.readyState > 1) return;
    const frame = JSON.stringify({type:'input-ack', seq:through, ok:!failed});
    failed = false;
    ws.send(frame);
  }
  return seq => {
    if (!Number.isSafeInteger(seq) || seq !== issued + 1) return null;
    issued = seq;
    return ok => {
      complete.set(seq, !!ok);
      if (seq !== through + 1) return;
      do {
        if (!complete.get(++through)) failed = true;
        complete.delete(through);
      } while (complete.has(through + 1));
      flush ??= setImmediate(reply);
    };
  };
}

module.exports = function viewerInput(hub, t, ws, current, inputAck, inputError) {
  const acknowledge = inputAck && viewerAcks(t, ws, current);
  const viewer = {revision:0};
  let lastFailure;
  return async msg => {
    if (typeof msg.data !== 'string' || !msg.data) return;
    let done;
    if (acknowledge && msg.seq !== undefined) {
      done = acknowledge(msg.seq);
      if (!done) return;
    }
    if (ws.hiddenTermViewer) {
      if (done) { done(false); inputError(); }
      return;
    }
    const revision = viewer.revision;
    let error, ok = false;
    try {
      ok = await (hub.writeViewerInput ? hub.writeViewerInput(t, msg.data, viewer)
        : hub.writeInteractiveTerm(t, msg.data, viewer));
    } catch (failure) { error = failure; }
    done?.(ok);
    if (ok || lastFailure === revision || !current() || !t.clients.has(ws)) return;
    if (revision !== viewer.revision) lastFailure = revision;
    inputError(error);
  };
};
