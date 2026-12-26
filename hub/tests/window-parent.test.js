'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionRoutes } = require('../routes-sessions');

test('only CLI children carry a caller ID, including after their parent is gone', t => {
  const fs = require('node:fs');
  const baseDir = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'hub-caller-'));
  t.after(() => fs.rmSync(baseDir, {recursive:true, force:true}));
  const hub = require('../term-manager').createTermManager({baseDir});
  const info = meta => hub.termInfo({id:'3', exited:0, meta:{cmd:'claude', ...meta}});
  assert.equal(info({}).calledByTermId, undefined);
  const child = info({parentTermId:'2'});
  assert.equal(child.calledByTermId, '2');
  assert.equal(child.windowParent.termId, '2');
  assert.equal(info({parentTermId:'2', windowParent:{termId:'2'}}).calledByTermId, undefined);
});

test('session windows include owned shells and linked native windows only', async () => {
  const root = { id: '1', pid: 101, exited: null, meta: { sid: 'parent-session' } };
  const other = { id: '2', pid: 102, exited: null, meta: { sid: 'other-session' } };
  const terms = new Map([['1', root], ['2', other]]);
  terms.set('4', { id: '4', pid: 104, exited: null, meta: { parentTermId: '1' } });
  terms.set('5', { id: '5', pid: 105, exited: null, meta: { agent: 'codex', parentTermId: '1' } });
  let helper;
  const hub = {
    baseDir: __dirname, config: {}, terms,
    termSessionId: term => term.meta.sid,
    agentOf: term => term.meta.agent,
    termInfo: term => ({ id: term.id, windowParent: term.meta.windowParent }),
    createTerm(meta) {
      const term = { id: '3', pid: 103, exited: null, meta, spawnResult: Promise.resolve({ ok: true }) };
      terms.set('3', term);
      return term;
    },
    saveTermsState: async () => {},
    forgetTerm: term => terms.delete(term.id),
    helperCall: async args => {
      helper = args;
      if (args.op === 'close_window') return { ok: true };
      const windows = [{ hwnd: 55, browser: true, linked: false }, { hwnd: 56, browser: true, linked: args.term_pids.includes(101) }];
      return { ok: true, windows: windows.filter(w => w.linked || !args.linked_only) };
    },
  };
  const { handleSessionRoutes } = createSessionRoutes(hub);
  async function request(route, method, body, expectedStatus = 200) {
    const url = new URL(route, 'http://127.0.0.1:7777');
    let result;
    await handleSessionRoutes(url.pathname, url, { method }, {}, async () => body,
      (_, status, data) => { result = { status, data }; }, () => true);
    assert.equal(result.status, expectedStatus, result.data.error);
    return result.data;
  }

  const child = await request('/api/term/new', 'POST', {
    kind: 'cmd', parentTermId: '1', windowParent: { termId: '1', sessionId: '' },
  });
  assert.deepEqual(child.windowParent, { termId: '1', sessionId: 'parent-session' });
  const parentWindows = await request('/api/term/windows?id=1&all=1', 'GET');
  assert.deepEqual(parentWindows.terminals.map(t => t.id), ['4', child.id]);
  assert.deepEqual(parentWindows.windows.map(w => w.hwnd), [56]);
  assert.deepEqual(helper.term_pids, [101, 104, 103]);
  assert.equal(helper.include_browsers, false);
  assert.equal(helper.all, false);
  assert.deepEqual(await request('/api/term/windows?id=2', 'GET'), { ok: true, windows: [], terminals: [], error: null });
  assert.deepEqual((await request('/api/term/windows?sid=parent-session', 'GET')).terminals, [child]);
  await request('/api/term/windows?id=2', 'POST', { termId: child.id }, 404);
  await request('/api/term/windows?id=1', 'POST', { termId: '5' }, 404);
  await request('/api/term/windows?pid=999', 'POST', { hwnd: 56, pid: 201 }, 400);
  assert.equal((await request('/api/term/windows?id=1&pid=999', 'POST', { hwnd: 56, pid: 201 })).closeRequested, true);
  assert.deepEqual(helper, { op: 'close_window', hwnd: 56, pid: 201, term_pids: [101, 104, 103] });
  assert.equal((await request('/api/term/windows?id=1', 'POST', { termId: '4' })).closeRequested, true);
  terms.get('3').exited = 0;
  assert.deepEqual((await request('/api/term/windows?id=1', 'GET')).terminals, []);
});
