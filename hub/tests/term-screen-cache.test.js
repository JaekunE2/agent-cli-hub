'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Terminal } = require('@xterm/headless');
const { ACTIVE_SCROLLBACK, useTermScreen, trimIdleTermScreens } = require('../term-screen-cache');

test('an idle terminal keeps its current screen, cursor, and raw replay while reducing parsed history', async () => {
  const vt = new Terminal({ cols: 100, rows: 25, scrollback: ACTIVE_SCROLLBACK, allowProposedApi: true });
  const text = Array.from({ length: 3100 }, (_, i) => `line ${i}\r\n`).join('') + 'current prompt';
  const term = { vt, buf: text, startedAt: 1, clients: new Set(), exited: null };
  const screen = () => Array.from({ length: vt.rows }, (_, i) => vt.buffer.active.getLine(vt.buffer.active.baseY + i)?.translateToString(true));
  try {
    await new Promise(resolve => vt.write(text, resolve));
    const before = screen(), cursor = [vt.buffer.active.cursorX, vt.buffer.active.cursorY];
    assert.equal(vt.buffer.active.length, 3025);
    trimIdleTermScreens([term], 130_000);
    assert.equal(vt.buffer.active.length, 537);
    assert.deepEqual(screen(), before);
    assert.deepEqual([vt.buffer.active.cursorX, vt.buffer.active.cursorY], cursor);
    assert.equal(term.buf, text);
    assert.equal(term.exited, null);
    useTermScreen(term, 130_001);
    assert.equal(vt.options.scrollback, ACTIVE_SCROLLBACK);
    assert.deepEqual(screen(), before);
  } finally { vt.dispose(); }
});

test('active viewers, recently used terminals and unfinished submissions keep their full history capacity', () => {
  const state = changes => ({ startedAt: 1, clients: new Set(), vt: { options: { scrollback: ACTIVE_SCROLLBACK } }, ...changes });
  const terminals = [
    state({ clients: new Set([{ hiddenTermViewer: false, readOnlyTermViewer: false }]) }),
    state({ lastHttpViewerAt: 129_000 }), state({ lastOutputAt: 130_000 }),
    state({ _promptSubmission: true }), state({ restoring: true }),
  ];
  trimIdleTermScreens(terminals, 130_000);
  for (const term of terminals) assert.equal(term.vt.options.scrollback, ACTIVE_SCROLLBACK);
});
