'use strict';
const {broadcast:broadcastTerm, setViewer, snapshot} = require('./terminal-output');
const {matchesLaunch} = require('./interactive-term-input');
const {useTermScreen} = require('./term-screen-cache');

// Caller has authenticated the connection and resolved the relay role.
module.exports = function attachTermViewer(hub, t, ws, url, {relay, readOnly, inputError}) {
  const current = () => hub.terms.get(t.id) === t && matchesLaunch(t, url.searchParams.get('start'));
  const changed = () => {
    ws.once('error', () => {});
    ws.close(4009, 'Terminal changed');
  };
  if (!current()) return changed();
  ws.readOnlyTermViewer = url.searchParams.get('preview') === '1' || readOnly;
  ws.hiddenTermViewer = url.searchParams.get('hidden') === '1';
  const relayHeartbeat = relay && !ws.readOnlyTermViewer;
  const inputAck = !ws.readOnlyTermViewer && !!url.searchParams.get('start');
  let viewerExpiry;
  ws.on('error', () => t.clients.delete(ws));
  ws.on('close', () => { clearTimeout(viewerExpiry); t.clients.delete(ws); });
  t.clients.add(ws);
  if (!ws.hiddenTermViewer && !ws.readOnlyTermViewer) useTermScreen(t);
  ws.send(JSON.stringify({ type: 'resize', cols: t.cols, rows: t.rows, ...(relayHeartbeat && { relayHeartbeat }), ...(inputAck && {inputAck}) }));
  ws.send(JSON.stringify({type:'data', data:snapshot(t,ws)}));
  if (t.exited !== null) ws.send(JSON.stringify({ type: 'exit', code: t.exited }));
  if (url.searchParams.get('preview') === '1') return;
  const input = require('./terminal-viewer-acks')(hub, t, ws, current, inputAck, inputError);
  ws.on('message', (m) => {
    if (!current()) return changed();
    let msg; try { msg = JSON.parse(m); } catch { return; }
    if (!msg) return;
    if (msg.type === 'viewer' && typeof msg.visible === 'boolean') {
      setViewer(t, ws, msg.visible, msg.deferOutput === true);
      if (msg.visible && !ws.readOnlyTermViewer) useTermScreen(t);
      // A tunnel-level pong only proves the local relay proxy is alive.
      if (relayHeartbeat && msg.probe) {
        ws.send(JSON.stringify({ type: 'viewer-ack' }));
        if (viewerExpiry) viewerExpiry.refresh();
        else viewerExpiry = setTimeout(() => { ws.hiddenTermViewer = true; }, 30000).unref();
      }
    }
    if (ws.readOnlyTermViewer) return;
    if (msg.type === 'input') return input(msg);
    if (t.exited !== null || ws.hiddenTermViewer) return;
    if (msg.type === 'resize' && msg.cols > 0 && msg.rows > 0 && hub.resizeTerm(t, msg.cols, msg.rows)) {
      broadcastTerm(t, {type:'resize', cols:t.cols, rows:t.rows}, ws);
    }
  });
};
