'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionRoutes } = require('../routes-sessions');

test('cleanup checks terminal identity, current activity and GPU jobs before closing', async () => {
  const startedAt = Date.now() - 7_200_000;
  const term = { id: '1', pid: 21, startedAt, lastOutputAt: startedAt, lastInputAt: startedAt, status: 'idle', agent: 'codex', exited: null, meta: {} };
  const terms = new Map([['1', term]]);
  const processes = new Map([[21, { name: 'codex.exe' }], [22, { name: 'python.exe', ppid: 21 }]]);
  const gpu = { active: [], waiting: [], gpus: [] };
  let closes = 0, missing = false, acknowledged = true, alive = false;
  const { handleSessionRoutes } = createSessionRoutes({
    config: {}, terms, termInfo: t => t, procTable: async () => processes,
    gpuQ: () => ({ snapshot: () => gpu }), rememberProjectTerm() {},
    getHelperMissing: () => missing,
    waitFor: async check => check(), pidAlive: () => alive,
    forgetTerm(t, opts) { assert.equal(opts.waitForHost, true); closes++; return {ok:acknowledged}; },
  });
  async function cleanup(kind, stamp = startedAt) {
    const route = '/api/term/cleanup';
    let result;
    await handleSessionRoutes(route, new URL(route, 'http://localhost'), { method: 'POST' }, {},
      async () => ({ id: '1', cleanup: kind, startedAt: stamp }),
      (_, status, data) => { result = { status, data }; }, () => true);
    return result.status;
  }
  assert.equal(await cleanup('exited'), 409);
  assert.equal(await cleanup('dormant', startedAt - 1), 409);
  term.needsInput = true;
  assert.equal(await cleanup('dormant'), 409);
  term.needsInput = false;
  term.lastInputAt = Date.now();
  assert.equal(await cleanup('dormant'), 409);
  term.lastInputAt = startedAt;
  gpu.active.push({ childPid: 22 });
  assert.equal(await cleanup('dormant'), 409);
  gpu.active.length = 0;
  gpu.waiting.push({ requester: { term: '1' } });
  assert.equal(await cleanup('dormant'), 409);
  assert.equal(closes, 0);
  gpu.waiting.length = 0;
  missing = true;
  assert.equal(await cleanup('dormant'), 503);
  assert.equal(closes, 0);
  missing = false;
  acknowledged = false;
  assert.equal(await cleanup('dormant'), 503);
  acknowledged = true;
  alive = true;
  assert.equal(await cleanup('dormant'), 503);
  alive = false;
  assert.equal(await cleanup('dormant'), 200);
  term.exited = 0;
  assert.equal(await cleanup('exited'), 200);
  assert.equal(closes, 4);
});
