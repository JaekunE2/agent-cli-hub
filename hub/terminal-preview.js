'use strict';
const {matchesLaunch} = require('./interactive-term-input');

function screenText(term) {
  const b = term.vt.buffer.active, lines = [];
  const start = b.baseY || 0, cols = term.vt.cols;
  for (let i = start; i < b.length; i++) {
    lines.push(b.getLine(i)?.translateToString(true, 0, cols) || '');
  }
  return lines.join('\n').trimEnd();
}

// Use the already parsed visible screen. No scrollback, PTY queries or input handlers.
function subscribe(hub, term, ws, url) {
  const q = url.searchParams;
  const current = () => hub.terms.get(term.id) === term &&
    matchesLaunch(term,q.get('start')) &&
    (!q.has('pid') || q.get('pid') === String(term.pid));
  if (!current()) {
    ws.once('error', () => {});
    ws.close(4009, 'Terminal changed');
    return true;
  }
  if (q.get('text') !== '1' || !term.vt?.onWriteParsed) return false;

  let previous, timer, stopped = false;
  const schedule = () => {
    if (!stopped && !timer) timer = setTimeout(send, 100);
  };
  // Keep the normal viewer lifetime and exit/resize notifications, without raw output.
  const viewer = { readOnlyTermViewer:true, textPreview:true, send:schedule, close:()=>ws.close() };
  const parsed = term.vt.onWriteParsed(schedule);
  const sized = term.vt.onResize?.(schedule);
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    parsed.dispose();
    sized?.dispose();
    term.clients.delete(viewer);
  };
  function send() {
    timer = null;
    if (stopped || ws.readyState !== 1) return;
    if (!current()) { stop(); ws.close(4009, 'Terminal changed'); return; }
    if (term.restoring || ws.bufferedAmount > 64000) return schedule();
    const text = screenText(term);
    if (previous === text && term.exited == null) return;
    const msg = {type:'preview', text, exited:term.exited};
    if (previous) {
      let from = 0, suffix = 0;
      const end = Math.min(previous.length, text.length);
      while (from < end && previous[from] === text[from]) from++;
      while (suffix < end-from && previous.at(-suffix-1) === text.at(-suffix-1)) suffix++;
      if (from + suffix > 40) {
        msg.from = from;
        msg.to = previous.length - suffix;
        msg.text = text.slice(from, text.length - suffix);
      }
    }
    previous = text;
    ws.send(JSON.stringify(msg));
    if (term.exited != null) { stop(); ws.close(); }
  }
  term.clients.add(viewer);
  ws.once('close', stop);
  ws.once('error', stop);
  send();
  return true;
}

module.exports = {subscribe};
