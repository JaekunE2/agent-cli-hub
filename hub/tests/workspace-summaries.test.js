'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createWorkspaceContexts } = require('../workspace-contexts');
const { createSessionRoutes } = require('../routes-sessions');

test('overview groups terminal, live and API folders once and scopes details to the local request', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-overview-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  t.mock.method(os, 'homedir', () => dir);
  const store = createWorkspaceContexts(path.join(dir, 'store.json'));
  const summaries = t.mock.method(store, 'getFolderSummaries');
  const term = { id: '5', meta: { spawnedAt: 1234 }, cwd: dir, exited: 0 };
  const id = 'feed-1234';
  let lookups = 0;
  const hub = {
    terms: new Map([['5', term]]), index: new Map([[id, { agent: 'agy', cwd: dir }]]),
    baseDir: dir, claudeDir: dir, config: {}, validSessionId: Boolean, agentOf: () => 'codex',
    termSessionId() { lookups++; return 'some-term'; },
    agyEnabled: false, isAgyTerm: () => false, termDocOf() {}, termInfo: t => ({ id: t.id, exited: 0, cwd: dir }),
    checkUsageServer: async () => true, helperCall: async () => ({ consoles: [] }),
    isMatchBusy: () => true, setConsoleTitleCache() {}, getPtyHostPid() {}, getHelperMissing() {},
    liveFavs: () => [], accountPrefs: { get: () => ({}) }, conversationBranches: { resolveLinks() {}, branchMetaFor() {}, getTitle() {} },
    projects: { hidden: () => new Set(), sessionOwners: () => new Map(), remember() {}, list: () => [] }
  };
  const routes = createSessionRoutes(hub, store, (_, error) => { throw error; });
  const cached = await routes.overviewSnapshot();
  cached.live.push({ sessionId: 'live-1234', agent: 'claude' });
  hub.index.set('live-1234', { agent: 'claude', cwd: dir });
  cached.activeApiChats.push({ agent: 'agy', sessionId: id });
  const url = new URL('http://localhost:7777/api/overview');
  async function request(remoteAddress,headers) {
    const req = { method: 'GET', headers: { host: url.host, ...headers }, socket: { remoteAddress, localPort: 7777 } };
    let result;
    await routes.handleSessionRoutes(url.pathname, url, req, {}, null,
      (_, status, data) => { assert.equal(status, 200); result = data; }, () => true);
    return [result.terms[0], result.live[0], result.activeApiChats[0]].map(row => row.folderContext);
  }

  const [local,relay] = await Promise.all([
    request('127.0.0.1'),request('127.0.0.1',{'x-hub-relay-internal':'fixture'})
  ]);
  assert.ok(relay.every(f => !Object.hasOwn(f, 'primaryCwd')));
  assert.equal(lookups, 1);
  assert.equal(summaries.mock.callCount(), 1);
  assert.deepEqual(local.map(f => f.sessionKey), ['term:5', 'session:claude:live-1234', 'session:agy:feed-1234']);
  assert.ok(local.every(f => f.primaryCwd === dir));
  const remote = await request('192.0.2.10');
  assert.ok(remote.every(f => !Object.hasOwn(f, 'primaryCwd')));
  assert.equal(cached.terms[0].folderContext, undefined);
  assert.equal(summaries.mock.callCount(), 1);
  store.rememberLaunch({termKey:'term:5', generation:1234}, {row:{revision:7,primary:null,refs:[]}});
  const changed = await request('127.0.0.1');
  assert.equal(changed[0].revision,7);
  assert.equal(changed[0].primaryCwd,null);
  assert.equal(summaries.mock.callCount(), 2);
});
