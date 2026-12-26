'use strict';

function outputSince(t, offset) {
  const end = t.outputEnd ?? t.buf.length;
  const first = end - t.buf.length;
  const reset = !Number.isSafeInteger(offset) || offset < first || offset > end;
  return {end, reset, data:t.buf.slice(reset ? 0 : offset - first)};
}

function snapshot(t, ws) {
  const limit = ws.readOnlyTermViewer ? 24576 : 400000;
  const buffer = t.buf || '';
  if (buffer.length <= limit) return buffer;
  const tail = buffer.slice(-limit);
  const newline = tail.indexOf('\n');
  return newline >= 0 && newline < 512 ? tail.slice(newline + 1) : tail;
}

// A hidden viewer needs one position, never another output buffer. The PTY, chat
// monitor and other clients continue to consume every chunk.
function flushViewer(t, ws) {
  const deferred = ws.deferredScreen;
  if (!deferred) return;
  ws.deferredScreen = null;
  if (deferred.size) ws.send(JSON.stringify({...deferred.size, recovered:true}));
  const {data, reset} = outputSince(t, deferred.offset);
  if (!data && !reset) return;
  const redraw = reset || (ws.readOnlyTermViewer && data.length > 24576);
  ws.send(JSON.stringify({type:'data', replay:true, data:redraw ? '\x1bc' + snapshot(t, ws) : data}));
}

function setViewer(t, ws, visible, deferOutput) {
  ws.hiddenTermViewer = !visible;
  if (visible) flushViewer(t, ws);
  else if (deferOutput) ws.deferredScreen ??= {offset:t.outputEnd ?? t.buf.length};
}

function broadcast(t, message, except) {
  let frame;
  for (const ws of t.clients) {
    if (ws === except || (ws.textPreview && message.type === 'data')) continue;
    if (ws.deferredScreen) {
      if (message.type === 'data') continue;
      if (message.type === 'resize') {
        ws.deferredScreen.size = message;
        continue;
      }
    }
    try {
      if (message.type === 'exit') flushViewer(t, ws);
      ws.send(frame ??= JSON.stringify(message));
    } catch {
      t.clients.delete(ws);
    }
  }
}

module.exports = {broadcast, setViewer, outputSince, snapshot};
