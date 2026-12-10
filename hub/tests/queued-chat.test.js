'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSessionRoutes } = require('../routes-sessions');

function fixture() {
  const empty = '› Ask Codex to do anything';
  const makeTerm = id => ({ id, cwd: process.cwd(), exited: null, meta: {}, screen: empty, writes: [] });
  const term = makeTerm('1'), other = makeTerm('2');
  const terms = new Map([[term.id, term], [other.id, other]]);
  const meta = new Map();
  let acknowledge = false;
  const hub = {
    terms, agentOf: () => 'codex', isCodexTerm: () => true, inputReady: t => t.screen.includes('›'),
    readTerm: t => [t.screen], codexStatus: t => t.busy ? 'busy' : 'idle',
    sleep: async () => {}, waitFor: async check => check(), touchUserInput: () => {},
    ptyPost: async (id, route, payload) => {
      const t = terms.get(id);
      if (route === '/meta') {
        meta.set(id, { ...meta.get(id), ...structuredClone(payload.meta) });
      } else {
        t.writes.push(payload.data);
        if (payload.data === '\r' || payload.data === '\t') {
          if (acknowledge) {
            t.screen = t.busy && payload.data === '\r'
              ? 'Queued follow-up inputs\n  • ' + t.screen.split('\n')[0].slice(2) + '\n' + empty
              : 'Esc to interrupt';
            t.busy = true;
          }
        } else if (payload.data === '\x05\x15') t.screen = empty;
        else if (t.failPaste) return { ok: false, error: 'write refused' };
        else t.screen = '› ' + payload.data.replace(/^\x1b\[200~|\x1b\[201~$/g, '') + (t.footer || '');
      }
      return { ok: true };
    },
  };
  let routes = createSessionRoutes(hub);
  const call = async (path, body) => {
    const url = new URL(path, 'http://localhost');
    let result;
    const handled = await routes.handleSessionRoutes(url.pathname, url, { method: body ? 'POST' : 'GET' }, null,
      async () => body, (_res, status, payload) => { result = { status, ...payload }; }, () => true);
    assert.equal(handled, true);
    return result;
  };
  return {
    term, other, hub,
    send: (t, text, options = {}) => call('/api/term/send', { id: t.id, text, submit: true, queueIfBusy: true, waitForReady: true, defer: true, ...options }),
    list: t => call('/api/term/chat-queue?term=' + t.id),
    resolve: (t, id, action, expectedState) => call('/api/term/chat-queue', { termId: t.id, id, action, expectedState }),
    tick: () => routes.drainQueuedChat(),
    ready: () => { acknowledge = true; },
    clear: t => { t.screen = empty; t.busy = false; },
    restart() {
      for (const t of terms.values()) {
        t.meta = structuredClone(meta.get(t.id) || {});
        delete t._pendingPromptDraft;
      }
      routes = createSessionRoutes(hub);
    },
  };
}

test('terminal composer follow-up queues while a Codex submission is in flight', async () => {
  const f = fixture();
  f.term._promptSubmission = true;
  const result = await f.send(f.term, 'Next prompt', { defer: false, waitForReady: false, fromTerminalInput: true });
  assert.equal(result.queued, true);
  assert.deepEqual(f.term.writes, []);
  f.term._promptSubmission = false;
  f.ready();
  await f.tick();
  assert.equal(f.term.writes.at(-2), '\x1b[200~Next prompt\x1b[201~');
  assert.equal((await f.list(f.term)).receipt.state, 'confirmed');
});

test('an unconfirmed head survives a Hub restart and does not block another session in the same folder', async () => {
  const f = fixture();
  const text = '한글 첫 줄\n두 번째 줄';
  const first = await f.send(f.term, text);
  const second = await f.send(f.term, 'Next');
  assert.equal(first.queued, true);
  assert.deepEqual(f.term.writes, []);
  await f.tick();
  assert.deepEqual(f.term.writes, [`\x1b[200~${text}\x1b[201~`, '\r']);
  f.restart();
  f.ready();
  await f.send(f.other, 'Separate session');
  await f.tick();
  assert.equal(f.term.writes.length, 2);
  assert.equal(f.other.writes.at(-1), '\r');
  const queue = await f.list(f.term);
  assert.deepEqual(queue.items.map(x => [x.id, x.state, x.text]), [
    [first.queueId, 'uncertain', text], [second.queueId, 'queued', 'Next'],
  ]);
  assert.equal((await f.resolve(f.term, second.queueId, 'retry')).status, 409);
  f.clear(f.term);
  assert.equal((await f.resolve(f.term, first.queueId, 'confirm')).receipt.state, 'acknowledged');
  await f.tick();
  assert.equal(f.term.writes.at(-2), '\x1b[200~Next\x1b[201~');
  assert.equal((await f.list(f.term)).receipt.state, 'confirmed');
});

test('removing an individual queued message leaves the other messages in order and never types into Codex', async () => {
  const f = fixture();
  f.term.busy = true;
  const first = await f.send(f.term, 'First');
  const middle = await f.send(f.term, 'Remove this');
  const last = await f.send(f.term, 'Last');
  assert.equal((await f.resolve(f.term, middle.queueId, 'skip', 'submitting')).status, 409);
  const removed = await f.resolve(f.term, middle.queueId, 'skip', 'queued');
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.items.map(item => item.id), [first.queueId, last.queueId]);
  assert.deepEqual(f.term.writes, []);
  f.restart();
  f.clear(f.term);
  f.ready();
  await f.tick();
  f.clear(f.term);
  await f.tick();
  assert.deepEqual(f.term.writes, ['\x1b[200~First\x1b[201~', '\r', '\x1b[200~Last\x1b[201~', '\r']);
});

test('skipping the head clears its own unsubmitted draft and advances the queue', async () => {
  const f = fixture();
  const first = await f.send(f.term, 'Owned draft');
  await f.send(f.term, 'Next');
  await f.tick();
  assert.equal((await f.list(f.term)).items[0].state, 'uncertain');
  assert.equal((await f.resolve(f.term, first.queueId, 'skip')).receipt.state, 'skipped');
  assert.equal(f.term.writes.at(-1), '\x05\x15');
  f.ready();
  await f.tick();
  assert.equal(f.term.writes.at(-2), '\x1b[200~Next\x1b[201~');
});

test('a failure before submit retains the text and requires recovery before retry', async () => {
  const f = fixture();
  f.term.failPaste = true;
  const first = await f.send(f.term, 'Keep this text');
  await f.tick();
  const queue = await f.list(f.term);
  assert.equal(queue.items[0].state, 'not-sent');
  assert.equal(queue.items[0].text, 'Keep this text');
  assert.equal(queue.items[0].error, 'write refused');
  await f.tick();
  assert.equal(f.term.writes.length, 1);
  f.term.failPaste = false;
  f.ready();
  assert.equal((await f.resolve(f.term, first.queueId, 'retry')).items[0].state, 'queued');
  await f.tick();
  assert.equal((await f.list(f.term)).receipt.state, 'confirmed');
  assert.equal(f.term.writes.at(-1), '\r');
});

test('a blocked earlier message does not queue new input when the CLI is ready', async () => {
  const f = fixture();
  f.term.failPaste = true;
  const blocked = await f.send(f.term, 'Blocked message');
  await f.tick();
  f.term.failPaste = false;
  f.ready();
  const sent = await f.send(f.term, 'New message', { defer: false });
  assert.equal(sent.ok, true);
  assert.equal(sent.queued, undefined);
  assert.deepEqual((await f.list(f.term)).items.map(item => [item.id, item.state]), [[blocked.queueId, 'not-sent']]);
});

test('chat goes straight to a busy Codex when it has an input field', async () => {
  const f = fixture();
  f.term.busy = true;
  f.ready();
  const result = await f.send(f.term, 'Follow-up during a turn', { defer: false });
  assert.equal(result.ok, true);
  assert.equal(result.queued, undefined);
  assert.deepEqual(f.term.writes, ['\x1b[200~Follow-up during a turn\x1b[201~', '\r']);
  assert.deepEqual((await f.list(f.term)).items, []);
});

test('a message waits while the CLI has no input field and sends once it is available', async () => {
  const f = fixture();
  f.term.busy = true;
  f.term.screen = 'Working (esc to interrupt)';
  const result = await f.send(f.term, 'Send when input is available', { defer: false, waitForReady: false });
  assert.equal(result.queueState, 'queued');
  assert.match((await f.list(f.term)).items[0].error, /CLI 입력창/);
  await f.tick();
  assert.deepEqual(f.term.writes, []);
  f.term.cols = 64;
  f.term.rows = 30;
  f.hub.resizeTerm = (term, cols, rows) => {
    assert.deepEqual([cols, rows], [200, 30]);
    term.cols = cols;
    term.screen = '› Ask Codex to do anything';
  };
  f.hub.waitFor = async check => await check() || check();
  f.ready();
  await f.tick();
  await f.tick();
  assert.equal(f.term.writes.filter(key => key === '\r').length, 1);
  assert.equal((await f.list(f.term)).receipt.state, 'confirmed');
});

test('a restored PTY mirror is repaired before queued chat treats old output as a draft', async () => {
  const f = fixture();
  const pending = await f.send(f.term, 'Resume sending');
  f.term.screen = '› Earlier request\n  Earlier answer';
  f.term.buf = ' '.repeat(400_000);
  f.term.restoredAt = Date.now();
  let repairs = 0;
  f.hub.repairTerminalMirror = async term => {
    repairs++;
    f.clear(term);
    return true;
  };
  f.ready();
  await f.tick();
  assert.equal(repairs, 1);
  assert.deepEqual(f.term.writes, ['\x1b[200~Resume sending\x1b[201~', '\r']);
  assert.equal((await f.list(f.term)).receipt.id, pending.queueId);
});

test('send now submits the selected queued item while busy and leaves the other items in order', async () => {
  const f = fixture();
  const first = await f.send(f.term, 'First');
  const selected = await f.send(f.term, 'Send this now');
  f.term.busy = true;
  f.term.screen += '\nTab to steer';
  f.term.footer = '\nTab to steer';
  f.ready();
  const result = await f.resolve(f.term, selected.queueId, 'send-now', 'queued');
  assert.deepEqual(f.term.writes, ['\x1b[200~Send this now\x1b[201~', '\t']);
  assert.deepEqual(result.items.map(item => item.id), [first.queueId]);
  assert.equal(result.receipt.id, selected.queueId);
});

test('an idle CLI receives the default send directly and explicit immediate send bypasses a pending queue', async () => {
  const f = fixture();
  f.ready();
  const direct = await f.send(f.term, 'Default direct message', { defer: false });
  assert.equal(direct.ok, true);
  assert.equal(direct.queued, undefined);
  assert.equal(f.term.writes.at(-1), '\r');
  f.clear(f.term);
  const queued = await f.send(f.term, 'Leave in queue');
  assert.equal(queued.queued, true);
  const automatic = await f.send(f.term, 'Respect the earlier queue entry', { defer: false });
  assert.equal(automatic.queued, true);
  const immediate = await f.send(f.term, 'Send immediately', { immediate: true, defer: false, waitForReady: false });
  assert.equal(immediate.immediate, true);
  assert.deepEqual(f.term.writes, ['\x1b[200~Default direct message\x1b[201~', '\r', '\x1b[200~Send immediately\x1b[201~', '\r']);
  assert.deepEqual((await f.list(f.term)).items.map(item => item.id), [queued.queueId, automatic.queueId]);
});

test('default send respects an unsubmitted draft in an idle CLI', async () => {
  const f = fixture();
  f.term.screen = '› Existing terminal draft';
  const queued = await f.send(f.term, 'Keep it separate', { defer: false, clearDraft: true });
  assert.equal(queued.queued, true);
  await f.tick();
  assert.deepEqual(f.term.writes, []);
  assert.equal(f.term.screen, '› Existing terminal draft');
});

test('a Codex conversation lock reports the actual blocker and preserves the queued prompt', async () => {
  const f = fixture();
  const text = 'Keep this branch follow-up';
  f.term.failPaste = true;
  const queued = await f.send(f.term, text);
  await f.tick();
  const writes = [...f.term.writes];
  f.term.screen = ['› Earlier request', 'Earlier answer', '🔒  This conversation is open in another app',
    'Close it there and press R to continue here.', 'r retry   f fork   ctrl+t transcript'].join('\n');
  const view = await f.list(f.term);
  assert.equal(view.items[0].text, text);
  assert.match(view.items[0].error, /다른 앱에서 이 Codex 대화/);
  const denied = await f.resolve(f.term, queued.queueId, 'send-now', 'not-sent');
  assert.equal(denied.status, 409);
  assert.match(denied.error, /터미널에서 R/);
  assert.deepEqual(f.term.writes, writes);
  f.term.failPaste = false;
  f.clear(f.term);
  f.ready();
  assert.equal((await f.resolve(f.term, queued.queueId, 'send-now', 'not-sent')).receipt.state, 'confirmed');
});

test('Codex submits a short Korean message with a wrapped drive path and goal status in the footer', async () => {
  const f = fixture();
  f.term.footer = '\n\n  GPT-6.2-Sol medium · D:\n  \\Workspace\\project\n        Goal achieved (4h 35m) · ⚠ 3 warnings · f2 to view';
  f.term.screen += f.term.footer;
  const text = '기존 dev의 최신 커밋에서는 어떤식으로 동작했는데?';
  f.ready();
  await f.send(f.term, text);
  await f.tick();
  assert.deepEqual(f.term.writes, [`\x1b[200~${text}\x1b[201~`, '\r']);
  assert.equal((await f.list(f.term)).receipt.state, 'confirmed');
});
