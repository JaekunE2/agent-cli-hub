'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const { setTimeout: sleep } = require('node:timers/promises');
const { createTermManager } = require('../term-manager');
const { hibernateTerm, canDeferTerminalRecovery } = require('../term-hibernation');
const { createSessionRoutes } = require('../routes-sessions');

test('spawn response sets the authoritative PID on the existing terminal', async t => {
  const hub = createTermManager({ baseDir: os.tmpdir(), port: 7777, cleanModelEffort: () => ({}) });
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    const { id } = JSON.parse(request.body);
    return { json: async () => ({ id, pid: 49068, startedAt: 500 }) };
  });
  const term = hub.createTerm({ cmd: 'agy-test.exe' });
  assert.equal(term.pid, 0);
  const result = await term.spawnResult;
  assert.equal(hub.terms.get(term.id), term);
  assert.equal(term.pid, result.pid);
  assert.equal(term.ptyStartedAt, 500);
});

test('hibernation requires a quiet, resumable agent with an empty composer and no jobs', async () => {
  const sid = 'aaaaaaaa-bbbb-cccc-dddd-000000000001';
  const startedAt = Date.now() - 7_200_000;
  const term = { id: '1', pid: 21, ptyPid: 21, ptyStartedAt: startedAt + 1, startedAt, exited: null,
    status: 'idle', agent: 'codex', meta: {}, buf: '› ', rows: 32, clients: new Set() };
  const processes = new Map([[21, { name: 'codex.exe', ppid: 42 }]]);
  const gpu = { active: [], waiting: [], gpus: [] };
  let scheduled = false;
  let draft = '› unsent';
  let writes = 0;
  const hub = {
    terms: new Map([['1', term]]), agentOf: x => x.agent, termSessionId: () => sid, termInfo: x => x,
    index: { get: () => ({ agent: 'codex', file: __filename }) }, codexTurnActive: () => false,
    getPtyHostPid: () => 42, procTable: async () => processes, gpuQ: () => ({ snapshot: () => gpu }),
    hasTerminalSchedule: () => scheduled, inputReady: () => true, stripAnsi: x => x,
    readTermForInput: () => [draft], termCursorLine: () => 0,
    ptyCall: async () => ({ revision: 17, lastWriteAt: startedAt, buf: term.buf }),
    ptyPost: async (_id, route, body) => {
      writes++;
      assert.equal(route, '/hibernate');
      assert.deepEqual(body, { id: '1', pid: 21, startedAt: startedAt + 1, revision: 17, sessionId: sid });
      term.meta.hibernation = { sessionId: sid };
      term.exited = 0;
      return { ok: true };
    },
    waitFor: async check => check(),
  };
  const run = () => hibernateTerm(hub, term, startedAt);
  assert.equal(await run(), false);
  draft = '› ';
  scheduled = true;
  assert.equal(await run(), false);
  scheduled = false;
  processes.set(25, { name: 'python.exe', ppid: 21 });
  assert.equal(await run(), false);
  processes.delete(25);
  gpu.active.push({ holderPid: 21 });
  assert.equal(await run(), false);
  gpu.active.length = 0;
  assert.equal(writes, 0);
  assert.equal(await run(), true);
  assert.equal(writes, 1);
  assert.equal(await run(), false);
});

test('startup only defers inactive resumable conversations without work or an input draft', () => {
  const sid = 'aaaaaaaa-bbbb-cccc-dddd-000000000001';
  const term = { agent: 'codex', exited: null, status: 'idle', rows: 32, meta: {},
    lastActivityAt: Date.now() - 7200000, lastOutputAt: Date.now() };
  let draft = '› ';
  const hub = {
    inputReady: () => true, readTermForInput: () => [draft], stripAnsi: x => x,
    termCursorLine: () => 0, index: { get: () => ({ agent: 'codex', file: __filename }) },
  };
  assert.equal(canDeferTerminalRecovery(hub, term, term, sid), true);
  assert.equal(canDeferTerminalRecovery(hub, term, { ...term, status: 'busy' }, sid), false);
  assert.equal(canDeferTerminalRecovery(hub, term, { ...term, startupBlock: 'folder-trust' }, sid), false);
  assert.equal(canDeferTerminalRecovery(hub, term, { ...term, lastActivityAt: Date.now() }, sid), false);
  assert.equal(canDeferTerminalRecovery(hub, term, term), false);
  assert.equal(canDeferTerminalRecovery({ ...hub, hasTerminalSchedule: () => true }, term, term, sid), false);
  draft = '› unsent';
  assert.equal(canDeferTerminalRecovery(hub, term, term, sid), false);
});

test('an idle recovery keeps the prior activity time until new input', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ json: async () => ({ ok: true }) }));
  const hub = createTermManager({ baseDir: os.tmpdir(), port: 7777, cleanModelEffort: () => ({}), stripAnsi: x => x });
  const recoveredActivityAt = Date.now() - 7200000;
  const term = hub.createTerm({ cmd: 'pwsh.exe', recoveredActivityAt, lastInputAt: recoveredActivityAt - 1000 });
  await term.spawnResult;
  term.lastOutputAt = Date.now();
  assert.equal(hub.termInfo(term).lastActivityAt, recoveredActivityAt);
  hub.touchUserInput(term);
  assert.ok(hub.termInfo(term).lastActivityAt >= term.lastOutputAt);
});

test('wake resumes the same native conversation and pinned account before removing the sleeper', async () => {
  const sid = 'aaaaaaaa-bbbb-cccc-dddd-000000000001';
  const cwd = os.tmpdir();
  const sleeping = { id: '1', exited: 0, cwd, title: 'Saved conversation', args: [],
    account: { id: 'profile-a' }, agent: 'claude', meta: { hibernation: { sessionId: sid } } };
  const terms = new Map([['1', sleeping]]);
  let launch;
  const hub = {
    baseDir: cwd, claudeDir: cwd, config: {}, terms,
    index: { get: id => id === sid ? { id, cwd, agent: 'claude', file: __filename } : null, updateFile: async () => {} },
    agentOf: t => t.agent, termSessionId: t => t.meta.hibernation?.sessionId, termInfo: t => ({ id: t.id }),
    cliModelEffortArgs: () => [],
    projectAccounts: { resolve: (kind, id) => ({ account: { kind, id } }) },
    accountPrefs: { save() {} },
    createTerm: spec => {
      launch = spec;
      const resumed = { id: '2', agent: 'claude', exited: null, meta: {}, spawnResult: Promise.resolve({ pid: 99 }) };
      terms.set(resumed.id, resumed);
      return resumed;
    },
    inputReady: () => true, readTerm: () => ['› '], waitFor: async check => check(), sleep,
    forgetTerm: t => terms.delete(t.id), saveTermsState: async () => {},
  };
  const route = '/api/term/wake';
  const { handleSessionRoutes } = createSessionRoutes(hub);
  let reply;
  await handleSessionRoutes(route, new URL(route, 'http://localhost'), { method: 'POST', socket: {} }, {},
    async () => ({ id: '1' }), (_res, status, body) => { reply = { status, body }; }, () => true);
  assert.deepEqual(reply, { status: 200, body: { ok: true, id: '2' } });
  assert.deepEqual(launch.args, ['--resume', sid]);
  assert.equal(launch.account.id, 'profile-a');
  assert.equal(launch.cwd, cwd);
  assert.equal(terms.has('1'), false);
});
