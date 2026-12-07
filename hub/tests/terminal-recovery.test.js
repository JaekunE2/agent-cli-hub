const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const recover = require('../terminal-recovery');
const { createTermManager, sessionStartupBlock, dispatchTerminalPrompt, waitForTerminalInput } = require('../term-manager');
const id = 'aaaaaaaa-bbbb-cccc-dddd-000000000001';

test('managed PTY launch replaces TERM=dumb and keeps valid terminal types', async (t) => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.match(url, /\/spawn$/);
    sent.push(JSON.parse(request.body).env.TERM);
    return { json: async () => ({ ok: true }) };
  });
  const hub = createTermManager({ baseDir: os.tmpdir(), port: 7777, cleanModelEffort: () => ({}) });
  for (const TERM of ['dumb', '', 'xterm']) {
    const term = hub.createTerm({ cmd: 'codex.exe', env: { TERM }, projectTask: { projectId: 'p', taskId: 't' } });
    assert.deepEqual(await term.spawnResult, { ok: true });
  }
  assert.deepEqual(sent, ['xterm-256color', 'xterm-256color', 'xterm']);
});

test('new PTY answers CLI startup queries before a terminal viewer or PID is available', async (t) => {
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    if (url.endsWith('/write')) writes.push(JSON.parse(request.body).data);
    return { json: async () => ({ ok: true }) };
  });
  const hub = createTermManager({ baseDir: os.tmpdir(), port: 7777, cleanModelEffort: () => ({}) });
  const term = hub.createTerm({ cmd: 'codex.exe' });
  assert.equal(term.pid, 0);
  assert.equal(term.clients.size, 0);
  await new Promise((resolve) => term.vt.write('\x1b[5n', resolve));
  await term.spawnResult;
  assert.deepEqual(writes, ['\x1b[0n']);
});

test('a read-only preview leaves terminal startup replies to the Hub', async (t) => {
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    if (url.endsWith('/write')) writes.push(JSON.parse(request.body).data);
    return { json: async () => ({ ok: true }) };
  });
  const hub = createTermManager({ baseDir: os.tmpdir(), port: 7777, cleanModelEffort: () => ({}) });
  const term = hub.createTerm({ cmd: 'codex.exe' });
  await term.spawnResult;
  term.clients.add({ readOnlyTermViewer: true });
  const parse = (data) => new Promise(resolve => term.vt.write(data, () => setImmediate(resolve)));
  await parse('\x1b[5n\x1b[18t\x1b]11;?\x07');
  assert.deepEqual(writes, ['\x1b[0n', '\x1b[8;32;200t', '\x1b]11;rgb:0e0e/0e0e/1111\x1b\\']);
  term.clients.add({ readOnlyTermViewer: false });
  await parse('\x1b[5n\x1b[18t\x1b]11;?\x07');
  assert.equal(writes.length, 3);
});

test('Codex hook settings are not mistaken for a ready prompt', () => {
  const cwd = os.tmpdir();
  const manager = createTermManager({ baseDir: cwd, CA: { MAIN: cwd }, index: { docs: new Map() }, stripAnsi: (text) => text });
  const lines = ['SessionStart hooks', '› [ ]  2  Loading ponytail mode...', 'space/enter toggle · esc back'];
  const term = { vt: { buffer: { active: { get length() { return lines.length; }, getLine: (i) => ({ translateToString: () => lines[i] }) } } } };
  assert.equal(sessionStartupBlock(lines.join('\n')), 'hooks-menu');
  assert.equal(manager.inputReady(term), false);
  assert.equal(sessionStartupBlock('Running SessionStart hooks…'), 'hooks-running');
  lines.push('› Ask anything');
  assert.equal(manager.inputReady(term), true);
});

test('Codex startup closes the new hooks menu and chooses only the explicit skip option', () => {
  const { codexHookStartupInput } = require('../term-manager');
  const menu = 'Hooks\nLifecycle hooks from config and enabled plugins.\n3 hooks need review before they can run.\n> PostToolUse\n t trust all · enter review · esc close';
  assert.equal(sessionStartupBlock(menu), 'hooks-menu');
  assert.equal(codexHookStartupInput(menu), '\x1b');
  assert.equal(codexHookStartupInput(menu + '\n› Ask anything'), '');
  assert.equal(codexHookStartupInput('Hooks need review\n› Review hooks\n  Continue without trusting'), '\x1b[B\r');
  assert.equal(codexHookStartupInput('Hooks need review\n  Review hooks\n› Continue without trusting'), '\r');
  assert.equal(codexHookStartupInput('Hooks need review\n› Trust all\n  Continue without trusting'), '');
});

test('chat-only send recovers the composer omitted by a Hub restart snapshot', async (t) => {
  const partial = ('\x1b[1;1H'.repeat(70_000) + '\x1b[30;3H').slice(-400_000);
  const full = '\x1b[30;3H› Ask Codex to do anything' + partial;
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(new URL(url).pathname);
    return { json: async () => url.includes('/buf?') ? { buf: full } : { ok: true } };
  });
  const hub = createTermManager({ baseDir: os.tmpdir(), port: 7777, cleanModelEffort: () => ({}), stripAnsi: s => s });
  const term = hub.createTerm({ cmd: 'codex.exe' });
  await term.spawnResult;
  term.buf = partial;
  term.restoredAt = Date.now();
  await new Promise(resolve => term.vt.write(partial, resolve));
  assert.equal(hub.inputReady(term), false);
  await waitForTerminalInput(hub, term);
  assert.equal(hub.inputReady(term), true);
  assert.deepEqual(requests, ['/spawn', '/buf']);
});

test('chat-only Codex startup widens a narrow terminal without sending keys', async t => {
  let now = 10_000;
  t.mock.method(Date, 'now', () => now);
  const term = { id: '1', cols: 59, rows: 68, clients: new Set(), exited: null };
  let ready = false;
  const sizes = [];
  const hub = {
    terms: new Map([[term.id, term]]), agentOf: () => 'codex',
    readTerm: () => ready ? ['› Ask Codex to do anything'] : [],
    inputReady: () => ready,
    waitFor: async check => {
      assert.equal(await check(), false);
      return check();
    },
    resizeTerm: (term, cols, rows) => {
      sizes.push([cols, rows]);
      Object.assign(term, { cols, rows, lastResizeAt: now });
      ready = true;
    },
    sleep: async ms => { now += ms; },
  };
  await waitForTerminalInput(hub, term);
  assert.deepEqual(sizes, [[200, 68]]);
});

test('headless Codex can redraw after widening leaves the composer missing', async t => {
  let now = 10_000, ready = false;
  t.mock.method(Date, 'now', () => now);
  const term = { id: '1', cols: 134, rows: 70, clients: new Set(), exited: null };
  const sizes = [];
  const hub = {
    terms: new Map([[term.id, term]]), agentOf: () => 'codex',
    readTerm: () => ready ? ['› Ask Codex to do anything'] : [],
    inputReady: () => ready,
    waitFor: async check => {
      assert.equal(await check(), false);
      now += 2600;
      assert.equal(await check(), false);
      return check();
    },
    resizeTerm: (term, cols, rows) => {
      sizes.push([cols, rows]);
      Object.assign(term, { cols, rows, lastResizeAt: now });
      ready = sizes.length === 3;
    },
    sleep: async ms => { now += ms; },
  };
  await waitForTerminalInput(hub, term);
  assert.deepEqual(sizes, [[200, 70], [200, 69], [200, 70]]);
});

for (const cli of ['codex', 'claude', 'agy']) test(`${cli} redraws a visible terminal to verify the same paste before pressing Enter`, async () => {
  const term = { id: '1', cols: 101, rows: 70, clients: new Set([{}]), exited: null };
  const sizes = [], writes = [];
  let screen = '› Ask Codex to do anything';
  const hub = {
    terms: new Map([[term.id, term]]), agentOf: () => cli,
    readTerm: () => [screen], codexStatus: () => writes.includes('\r') ? 'busy' : 'idle',
    claudeStatus: () => writes.includes('\r') ? 'busy' : 'idle',
    waitFor: async check => check(), sleep: async () => {},
    resizeTerm: (term, cols, rows) => {
      sizes.push([cols, rows]);
      Object.assign(term, { cols, rows });
      if (rows === 70) screen = '› Verify redraw';
    },
    ptyPost: async (_id, _path, { data }) => {
      writes.push(data);
      if (data === '\r') screen = 'Working (esc to interrupt)';
      return { ok: true };
    },
  };
  await dispatchTerminalPrompt(hub, term, 'Verify redraw', { cli });
  assert.deepEqual(sizes, [[101, 69], [101, 70]]);
  assert.equal(writes.length, 2);
  assert.equal(writes[0].replace(/^\x1b\[200~|\x1b\[201~$/g, ''), 'Verify redraw');
  assert.equal(writes[1], '\r');
});

for (const cli of ['claude', 'agy']) test(`${cli} restores an unseen input field before any terminal write`, async t => {
  let now = 20_000;
  t.mock.method(Date, 'now', () => now);
  const term = { id: '1', cols: 82, rows: 30, exited: null };
  const sizes = [];
  const hub = {
    terms: new Map([[term.id, term]]), agentOf: () => cli,
    readTerm: () => sizes.length === 2 ? ['› Type your message'] : ['Loading CLI'],
    waitFor: async check => {
      assert.equal(await check(), false);
      now += 2600;
      assert.equal(await check(), false);
      return check();
    },
    sleep: async () => {},
    resizeTerm: (t, cols, rows) => {
      Object.assign(t, { cols, rows });
      sizes.push([cols, rows]);
    },
    ptyPost: async () => assert.fail('Readiness must not send keys'),
  };
  await waitForTerminalInput(hub, term);
  assert.deepEqual(sizes, [[82, 29], [82, 30]]);
});

test('terminal input recovery leaves Codex locks and folder trust prompts untouched', async () => {
  const term = { id: '1', cols: 100, rows: 30, exited: null };
  for (const screen of [
    ['🔒  This conversation is open', 'in another app', 'Close it there and press R', 'to continue here.'],
    ['Trust this folder?', '› 1. Trust and continue', '2. Back to Agent Command Center'],
  ]) {
    const hub = {
      terms: new Map([[term.id, term]]), agentOf: () => 'codex', readTerm: () => screen,
      waitFor: async check => check(),
      resizeTerm: () => assert.fail('Do not resize an interactive prompt'),
      ptyPost: async () => assert.fail('Do not write through an interactive prompt'),
    };
    await assert.rejects(waitForTerminalInput(hub, term), /다른 앱|신뢰 확인/);
    await assert.rejects(dispatchTerminalPrompt(hub, term, 'Blocked prompt'), { delivery: 'not-sent' });
  }
});

test('Codex input inspection ignores a prompt that has scrolled off the active screen', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ json: async () => ({ ok: true }) }));
  const hub = createTermManager({ baseDir: os.tmpdir(), port: 7777, cleanModelEffort: () => ({}), stripAnsi: s => s });
  const term = hub.createTerm({ cmd: 'codex.exe' });
  await term.spawnResult;
  assert.equal(term.cols, 200);
  await new Promise(resolve => term.vt.write('› Ask Codex to do anything\r\n' + 'working\r\n'.repeat(34), resolve));
  assert.ok(hub.readTerm(term, 60).some(line => line.includes('Ask Codex')));
  assert.ok(hub.readTermForInput(term, 60).every(line => !line.includes('Ask Codex')));
  assert.equal(hub.inputReady(term), false);
});

test('termInfo reports a Codex project draft only while the paste badge is in the composer', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({ json: async () => ({ ok: true }) }));
  const manager = createTermManager({ baseDir: os.tmpdir(), port: 7777, cleanModelEffort: () => ({}), stripAnsi: (text) => text });
  const term = manager.createTerm({ cmd: 'codex.exe', projectTask: { projectId: 'p', taskId: 't' } });
  await term.spawnResult;
  const screen = (text) => new Promise((resolve) => term.vt.write(text, resolve));
  await screen('› Ask Codex to do anything');
  assert.equal(manager.termInfo(term).inputDraft, false);
  await screen('\r\n› [Pasted Content 200 chars]');
  assert.equal(manager.termInfo(term).inputDraft, true);
  await screen('\r\n› Ask Codex to do anything');
  assert.equal(manager.termInfo(term).inputDraft, false);
  term.exited = 0;
  assert.equal(manager.termInfo(term).inputDraft, false);
});

test('Codex project dispatch retries Enter without repasting and preserves an existing draft', async () => {
  const text = 'Complete the task.\n' + 'x'.repeat(1000);
  const paste = `\x1b[200~${text}\x1b[201~`;
  const ready = '› Ask Codex to do anything';
  const draft = ['› [Pasted Content 1019 chars]', '  GPT-medium · D:\\repo'].join('\n');
  const term = { id: '1', exited: null };
  let screen = ready;
  const writes = [];
  const hub = {
    readTerm: (_term, n) => screen.split('\n').slice(-n),
    inputReady: () => screen === ready,
    codexStatus: () => screen === 'working' ? 'busy' : 'idle',
    waitFor: async (check) => check(),
    sleep: async () => {},
    ptyPost: async (_id, _path, { data }) => {
      writes.push(data);
      if (data === paste) screen = draft;
      if (writes.length === 3) screen = 'working';
      return { ok: true };
    },
  };
  assert.equal(await dispatchTerminalPrompt(hub, term, text), true);
  assert.deepEqual(writes, [paste, '\r', '\r']);

  screen = draft;
  await assert.rejects(dispatchTerminalPrompt(hub, term, text), /제출되지 않은/);
  assert.equal(writes.length, 3);

  hub.ptyPost = async (_id, _path, { data }) => {
    writes.push(data);
    screen = data === '\r' ? ready : draft;
    return { ok: true };
  };
  await assert.rejects(dispatchTerminalPrompt(hub, term, text, { submitDraft: true }), /실행을 시작했다는 신호가 없습니다/);
  assert.deepEqual(writes.slice(3), ['\r']);

  const ending = 'Verify all output and document the final test results in the project reference folder.';
  screen = '› ' + ending.replace('project reference', 'project\n  reference');
  hub.ptyPost = async (_id, _path, { data }) => { writes.push(data); screen = 'working'; return { ok: true }; };
  assert.equal(await dispatchTerminalPrompt(hub, term, `Earlier lines are scrolled off.\n${ending}`, { submitDraft: true }), true);
  assert.equal(writes.at(-1), '\r');
});

test('the same verified Codex draft can be retried without appending a second paste', async () => {
  const text = 'a'.repeat(240);
  const term = { id: '1', exited: null };
  let screen = '› Ask Codex to do anything';
  const writes = [];
  const hub = {
    readTerm: () => [screen], codexStatus: () => screen === 'working' ? 'busy' : 'idle',
    waitFor: async (check) => check(), sleep: async () => {},
    ptyPost: async (_id, _path, { data }) => {
      writes.push(data);
      if (writes.length === 1) screen = '› [Pasted Content 240 chars]';
      if (writes.length === 4) screen = 'working';
      return { ok: true };
    },
  };
  await assert.rejects(dispatchTerminalPrompt(hub, term, text), /실행을 시작했다는 신호가 없습니다/);
  await assert.rejects(dispatchTerminalPrompt(hub, term, text + 'b'), /제출되지 않은/);
  assert.equal(writes.length, 3);
  // A different request invalidates the stored draft, so retry the original failed transfer.
  writes.length = 0;
  screen = '› Ask Codex to do anything';
  await assert.rejects(dispatchTerminalPrompt(hub, term, text), /실행을 시작했다는 신호가 없습니다/);
  assert.equal(await dispatchTerminalPrompt(hub, term, text), true);
  assert.deepEqual(writes.slice(1), ['\r', '\r', '\r']);
});

test('Codex recovery restores the conversation without sending a saved prompt', () => {
  assert.deepEqual(recover(['resume', id, '계속 진행해']), ['resume', id]);
  assert.deepEqual(recover(['/c', 'codex.cmd', '--no-daemon', 'resume', '--last', '계속 진행해'], id),
    ['/c', 'codex.cmd', '--no-daemon', 'resume', id]);
  assert.deepEqual(recover(['handoff prompt']), []);
  assert.deepEqual(recover(['resume', '--last', '계속 진행해']), ['resume', '--last']);
  assert.deepEqual(recover(['--dangerously-bypass-approvals-and-sandbox', 'resume', id, '계속 진행해']),
    ['--dangerously-bypass-approvals-and-sandbox', 'resume', id]);
});

test('Codex branches in the same folder keep separate terminal session IDs', () => {
  const start = Date.UTC(2026, 10, 23, 3, 41);
  const sid = (at) => {
    const hex = at.toString(16).padStart(12, '0');
    return `${hex.slice(0, 8)}-${hex.slice(8)}-7000-8000-000000000000`;
  };
  const parentId = sid(start + 5000);
  const childId = sid(start + 15000);
  const cwd = os.tmpdir();
  const docs = new Map([
    [childId, { id: childId, agent: 'codex', cwd, mtime: start + 30_000 }],
    [parentId, { id: parentId, agent: 'codex', cwd, mtime: start + 7000 }],
  ]);
  const manager = createTermManager({ baseDir: cwd, CA: { MAIN: cwd }, index: { docs, get: (id) => docs.get(id) } });
  const parent = { id: '12', cwd, meta: { cmd: 'codex.exe', spawnedAt: start } };
  const child = { id: '13', cwd, meta: { cmd: 'codex.exe', spawnedAt: start + 10_000 } };
  manager.terms.set(parent.id, parent);
  manager.terms.set(child.id, child);

  assert.equal(manager.termDocOf(parent).id, parentId);
  assert.equal(manager.termSessionId(parent), parentId);
  assert.equal(manager.termSessionId(child), childId);

  docs.get(parentId).mtime = start + 40_000;
  assert.equal(manager.termSessionId(child), childId);
  docs.delete(parentId);
  assert.equal(manager.termDocOf(parent), null);
  parent.meta.args = ['resume', parentId];
  assert.equal(manager.termSessionId(parent), parentId);
});

test('Codex resume --last keeps the session from launch time after a new fork in the same folder', () => {
  const cwd = os.tmpdir();
  const start = Date.UTC(2026, 11, 1, 6);
  const before = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
  const after = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000002';
  const stamp = ms => new Date(ms).toISOString();
  const docs = new Map([
    [before, { id: before, agent: 'codex', cwd, createdAt: stamp(start - 1000), mtime: start + 1000, msgs: [{ ts: stamp(start - 500) }] }],
    [after, { id: after, agent: 'codex', cwd, createdAt: stamp(start + 5000), mtime: start + 10000,
      msgs: [{ ts: stamp(start - 200) }, { ts: stamp(start + 10000) }] }],
  ]);
  const manager = createTermManager({ baseDir: cwd, CA: { MAIN: cwd }, index: { docs, get: id => docs.get(id) } });
  const resumed = { id: '1', cwd, meta: { cmd: 'codex.exe', args: ['resume', '--last'], spawnedAt: start } };
  const fork = { id: '2', cwd, meta: { cmd: 'codex.exe', args: ['fork', before], spawnedAt: start + 4800 } };
  manager.terms.set(resumed.id, resumed);
  manager.terms.set(fork.id, fork);
  assert.equal(manager.termSessionId(resumed), before);
  assert.equal(manager.termSessionId(fork), after);
  docs.delete(before);
  assert.equal(manager.termSessionId(resumed), null);
  const created = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000003';
  docs.set(created, { id: created, agent: 'codex', cwd, createdAt: stamp(start + 200), mtime: start + 15000 });
  assert.equal(manager.termSessionId(resumed), created);
});

test('new Claude terminals in the same folder retain their declared session IDs before either transcript exists', async (t) => {
  const launches = [];
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    launches.push(JSON.parse(request.body));
    return { json: async () => ({ ok: true }) };
  });
  const cwd = os.tmpdir();
  const hub = { baseDir: cwd, port: 7777, config: {}, index: new Map(), cleanModelEffort: () => ({}),
    cliModelEffortArgs: () => [], stripAnsi: (s) => s };
  Object.assign(hub, createTermManager(hub));
  const { handleSessionRoutes } = require('../routes-sessions').createSessionRoutes(hub);
  const start = async () => {
    let response;
    await handleSessionRoutes('/api/term/new', null, { method: 'POST' }, null, async () => ({ kind: 'claude', cwd }),
      (_, status, body) => { assert.equal(status, 200); response = body; }, () => true);
    return response;
  };
  const first = await start();
  const second = await start();
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.sessionId, second.sessionId);
  assert.deepEqual(launches.map((p) => p.args.slice(0, 2)), [['--session-id', first.sessionId], ['--session-id', second.sessionId]]);
  assert.equal(hub.termSessionId(hub.terms.get(first.id)), first.sessionId);
  assert.equal(hub.termSessionId(hub.terms.get(second.id)), second.sessionId);
});

test('Codex sessions started in the same folder and second use the rollout timestamp', (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-codex-rollout-'));
  const files = [];
  t.after(() => { for (const file of files) fs.unlinkSync(file); fs.rmdirSync(cwd); });
  const start = Date.UTC(2026, 10, 23, 3, 41);
  const register = (id, offset) => {
    const file = path.join(cwd, `rollout-2026-11-23T03-41-00-${id}.jsonl`);
    const timestamp = new Date(start + offset).toISOString();
    fs.writeFileSync(file, JSON.stringify({ type: 'session_meta', payload: { id, timestamp, cwd, base_instructions: 'x'.repeat(20000) } }) + '\n');
    files.push(file);
    return [id, { id, agent: 'codex', cwd, file, mtime: start + 1000 }];
  };
  const firstId = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
  const secondId = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000002';
  const docs = new Map([register(secondId, 700), register(firstId, 300)]);
  const manager = createTermManager({ baseDir: cwd, CA: { MAIN: cwd }, index: { docs, get: (id) => docs.get(id) } });
  const first = { id: '1', cwd, meta: { cmd: 'codex.exe', spawnedAt: start + 100 } };
  const second = { id: '2', cwd, meta: { cmd: 'codex.exe', spawnedAt: start + 500 } };
  manager.terms.set(first.id, first);
  manager.terms.set(second.id, second);
  assert.equal(manager.termSessionId(first), firstId);
  assert.equal(manager.termSessionId(second), secondId);
  second.meta.spawnedAt = first.meta.spawnedAt;
  assert.equal(manager.termDocOf(first), null);
  assert.equal(manager.termDocOf(second), null);
});
