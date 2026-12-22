'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionRoutes } = require('../routes-sessions');

test('session overview stays available as one shared response while the helper stalls', async () => {
  let calls = 0, finish;
  const waiting = new Promise(resolve => { finish = resolve; });
  const hub = {
    baseDir: __dirname, config: {}, terms: new Map(), consoleInputAt: new Map(), claudeDir: __dirname + '/fixtures/missing',
    checkUsageServer: async () => true, helperCall: () => { calls++; return waiting; },
    isMatchBusy: () => true, setConsoleTitleCache() {}, getPtyHostPid() {}, getHelperMissing() {},
    liveFavs: () => [], agyEnabled: false, accountPrefs: { get: () => ({}) },
    conversationBranches: { resolveLinks() {} },
    projects: { hidden: () => new Set(), sessionOwners: () => new Map(), remember() {}, list: () => [] }
  };
  const routes = createSessionRoutes(hub);
  const timer = setTimeout(() => finish({ consoles: [], error: 'late' }), 2500);
  try {
    const [a,b] = await Promise.all([routes.overviewSnapshot(), routes.overviewSnapshot()]);
    assert.equal(a,b);
    assert.equal(a.services.hub.ok,true);
    assert.deepEqual(a.consoles,[]);
    assert.notEqual(a.consoleError,'late');
    finish({ consoles: [{visible:false,pids:[12]}] });
    await new Promise(done => setImmediate(done));
    routes.overviewStale();
    assert.equal((await routes.overviewSnapshot()).consoles.length,1);
    assert.equal(calls,1);
  } finally { clearTimeout(timer); }
});
