const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { createSessionRoutes } = require('../routes-sessions');
const { createStructuredChat } = require('../structured-chat');

test('branch view includes older linked records and preserves agent and hidden filters', async () => {
  const ids = ['old-parent', 'old-child', 'hidden-child', 'claude-child'];
  const docs = new Map(ids.map((id, i) => [id, {
    title: id, agent: i === 3 ? 'claude' : 'codex', msgs: [{}], mtime: 10,
  }]));
  const { handleSessionRoutes } = createSessionRoutes({
    config: {}, terms: new Map(), port: 7777, getLastIndexAt: Date.now,
    index: { ready: true, recent: () => [{ sessionId: 'recent', agent: 'codex' }], get: id => docs.get(id) },
    projects: { hidden: () => new Set(['hidden-child']), sessionOwners: () => new Map() },
    conversationBranches: {
      resolveLinks() {}, linkedSessionIds: () => new Set(ids), getTitle: () => null,
      branchMetaFor: () => null, baseTitle: (_, title) => title,
    },
    sessionDisplayTitle: id => id,
  });
  async function request(query) {
    const url = new URL('/api/recent?' + query, 'http://localhost:7777');
    let result;
    const req = { method: 'GET', socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'localhost:7777' } };
    await handleSessionRoutes(url.pathname, url, req, {}, null, (_, status, payload) => {
      assert.equal(status, 200);
      result = payload.sessions.map(s => s.sessionId);
    }, () => true);
    return result;
  }
  assert.deepEqual(await request('n=1&agent=codex'), ['recent']);
  assert.deepEqual(await request('n=1&agent=codex&branches=1'), ['recent', 'old-parent', 'old-child']);
});

const post = async (routes, endpoint, payload) => {
  const url = new URL(endpoint, 'http://127.0.0.1:7777');
  let reply;
  await routes.handleSessionRoutes(endpoint, url, { method: 'POST', headers: {} }, {}, async () => payload,
    (_res, status, data) => { reply = { status, data }; }, () => true);
  return reply;
};

test('deleting a local chat from the sidebar removes its JSON and rejects active or stale sends', async t => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-delete-local-chat-'));
  t.after(() => fs.rmSync(baseDir, { recursive: true, force: true }));
  let finish;
  const hidden = new Set(), hub = {
    baseDir, config: {}, terms: new Map(), index: {}, validSessionId: id => typeof id === 'string' && id,
    projects: { hide: id => hidden.add(id) },
  };
  const service = { accounts: () => [{ id: 'test-model' }], run: () => new Promise(resolve => { finish = resolve; }) };
  const chats = hub.structuredChat = createStructuredChat(hub, service);
  const chat = chats.load(chats.create({ cwd: baseDir, agent: 'local', account: 'test-model' }).id);
  const file = path.join(baseDir, 'data', 'structured-chat', chat.id + '.json');
  const routes = createSessionRoutes(hub);
  chats.list('local');
  chats.send(chat, { revision: 0, text: 'Keep while working' });
  assert.equal((await post(routes, '/api/recent/hide', { id: chat.id })).status, 409);
  assert(fs.existsSync(file));
  finish('done');
  await chats.wait(chat.id);
  assert.deepEqual(await post(routes, '/api/recent/hide', { id: chat.id }), { status: 200, data: { ok: true, deletedLocal: true } });
  assert.equal(chats.load(chat.id), null);
  assert.deepEqual(chats.list('local'), []);
  assert(hidden.has(chat.id));
  assert.throws(() => chats.send(chat, { revision: chat.messages.length, text: 'Stale send' }));
  assert.equal(fs.existsSync(file), false);
});

test('manual terminal close deletes only its verified record after exit, while routine close preserves history', async () => {
  const sid = '01a24fa0-7017-75cc-bd02-410a1b464a46';
  const term = { id: '1', pid: 12345, exited: null, meta: {} };
  let alive = true, forgetOptions;
  const erased = [];
  const terms = new Map([[term.id, term]]), hub = {
    config: {}, index: {}, terms, projects: {}, termSessionId: () => sid,
    ptyCall: async () => ({ pid: 100, terms: [{ id: '1', pid: term.pid, exited: term.exited }] }),
    getPtyHostPid: () => 100, rememberProjectTerm() {},
    forgetTerm: (_, options) => { forgetOptions = options; terms.delete(term.id); return { ok: true }; },
    waitFor: async check => check(), pidAlive: () => alive,
    eraseSingleRecord: async id => { assert.equal(alive, false); erased.push(id); return true; },
  };
  const routes = createSessionRoutes(hub);
  assert.equal((await post(routes, '/api/term/close', { id: term.id, deleteSessionId: sid.replace(/46$/, '47') })).status, 409);
  assert.equal(forgetOptions, undefined);
  const running = await post(routes, '/api/term/close', { id: term.id, deleteSessionId: sid });
  assert.equal(running.status, 200);
  assert(running.data.historyError);
  assert.deepEqual(erased, []);
  assert.equal(forgetOptions.waitForHost, true);
  alive = false;
  terms.set(term.id, term);
  await post(routes, '/api/term/close', { id: term.id });
  assert.deepEqual(erased, []);
  terms.set(term.id, term);
  assert.deepEqual(await post(routes, '/api/term/close', { id: term.id, deleteSessionId: sid }),
    { status: 200, data: { ok: true, deletedSessionId: sid } });
  assert.deepEqual(erased, [sid]);
});

test('recent sessions omit background app runs, internal side chat, and the Hub probe', async () => {
  const rows = [
    { sessionId: 'trend', agent: 'agy', firstPrompt: '입력 항목은 참고 자료입니다. 외부 도구를 사용하지 마세요. 오늘의 AI 기술 동향을 한국어로 요약하세요.' },
    { sessionId: 'app', agent: 'claude', cwd: path.join(__dirname, '..', 'data', 'store-apps', 'package-example', 'files') },
    { sessionId: 'side', agent: 'agy', firstPrompt: "Answer the user's request concisely in the user's language. Workspace directory: demo. You MUST inspect the actual files, data, and git status/diff/log in the workspace directly" },
    { sessionId: 'probe', agent: 'codex', firstPrompt: 'Reply exactly HUB-022E38 without tools.' },
    { sessionId: 'card-test', agent: 'codex', cwd: 'C:/Temp/hub-card-retry-4444', firstPrompt: 'Reply with exactly FIXTURE_CARD. Use no tools.' },
    { sessionId: 'slot-test', agent: 'agy', cwd: '/tmp/hub-real-card-retry-qwerty', firstPrompt: 'Reply with exactly FIXTURE. Use no tools.' },
    { sessionId: 'live-test', agent: 'local', cwd: '/tmp/hub-live-chat-qa-j1g2', structured:true, title: '[Hub live QA] Reply exactly FIXTURE.' },
    { sessionId: 'agy-check', agent: 'agy', firstPrompt: 'Reply with only: AGY_OK' },
    { sessionId: 'app-action', agent: 'agy', firstPrompt: 'Get results' },
    { sessionId: 'app-pinned', agent: 'agy', firstPrompt: 'Keep my conversation' },
    { sessionId: 'user', agent: 'codex', cwd: '/tmp/my-app', firstPrompt: 'Reply with exactly FIXTURE_CARD. Use no tools.' },
    { sessionId: 'named', agent: 'agy', firstPrompt: 'Reply with only: AGY_OK', title:'Personal chat' },
    { sessionId: 'normal', agent: 'agy', firstPrompt: '오늘의 AI 기술 동향을 한국어로 같이 정리해 주세요.' },
  ];
  const { handleSessionRoutes } = createSessionRoutes({
    baseDir: path.join(__dirname, '..'), config: {}, termSessionId: t => t.sid,
    terms: new Map([['1',{sid:'app-action',meta:{appId:'my-app'}}],['2',{sid:'app-pinned',meta:{appId:'my-app',args:['--conversation','app-pinned']}}]]),
    index: { ready: true, recent: () => rows, get: () => null },
    projects: { hidden: () => new Set(), sessionOwners: () => new Map() },
    conversationBranches: { resolveLinks() {}, getTitle() {}, branchMetaFor() {}, baseTitle: (_, title) => title },
  });
  for (const query of ['', '?includeInternal=1']) {
    const url = new URL('/api/recent' + query, 'http://localhost:7777');
    let result;
    await handleSessionRoutes(url.pathname, url, { method: 'GET', headers: {} }, {}, null, (_, status, payload) => {
      assert.equal(status, 200);
      result = payload.sessions.map(session => session.sessionId);
    }, () => true);
    assert.deepEqual(result, query ? rows.map(row => row.sessionId) : ['app-pinned','user','named','normal']);
  }
});
