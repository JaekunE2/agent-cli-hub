const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionRoutes } = require('../routes-sessions');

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
