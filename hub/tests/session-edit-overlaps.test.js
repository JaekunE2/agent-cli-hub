'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSessionRoutes } = require('../routes-sessions');

function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-overlap-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const cwd = path.join(tmp, 'main'), other = path.join(tmp, 'worktree');
  const name = '한 글.js';
  for (const dir of [cwd, other]) {
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, name), '');
  }
  const a = { id: '1', cwd, exited: null, sid: 'one' };
  const b = { ...a, id: '2', sid: 'two' };
  const doc = { cwd, msgs: [], mtime: Date.now() };
  const work = { files: [{ path: name }] };
  const hub = {
    baseDir: cwd, claudeDir: cwd, config: {}, terms: new Map([[1, a], [2, b]]),
    agentOf: () => 'codex', termSessionId: term => term.sid,
    index: new Map([[a.sid, { ...doc, _work: work }], [b.sid, doc]]),
  };
  const { handleSessionRoutes: handle } = createSessionRoutes(hub);
  const query = async () => {
    const url = new URL('http://localhost/api/session/edit-overlaps');
    url.searchParams.set('cwd', cwd);
    let result;
    await handle(url.pathname, url, { method: 'GET' }, {}, null,
      (_, status, data) => { result = data.overlaps; }, () => true);
    return result;
  };
  return { cwd, other, name, hub, b, doc, work, query };
}

test('deduplicate aliases and edits', async t => {
  const { b, doc, cwd, name, query } = fixture(t);
  b.cwd = path.join(cwd, '../alias');
  fs.symlinkSync(cwd, b.cwd, 'junction');
  const workResult = { files: [{ path: path.join(cwd, name) }, { path: name }] };
  doc.msgs.push({ role: 'assistant', ts: new Date().toISOString(), workResult });
  assert.deepEqual(await query(), [{ path: name, agents: ['codex t:1', 'codex t:2'] }]);
  doc._work = { files: [] };
  assert.deepEqual(await query(), []);
});

test('exclude other worktrees and inactive sessions', async t => {
  const { b, hub, doc, work, other, name, query } = fixture(t);
  doc._work = { files: [{ path: path.join(other, name) }] };
  assert.deepEqual(await query(), []);
  doc._work = work;
  for (const change of [{ cwd: other }, { sid: 'one' }, { exited: 0 }, { meta: { remoteRun: {} } }]) {
    hub.terms.set(2, { ...b, ...change });
    assert.deepEqual(await query(), []);
  }
  hub.terms.set(2, b);
  doc.mtime = 1;
  assert.deepEqual(await query(), []);
});

test('only successful write hooks count', async t => {
  const { hub, name, query } = fixture(t);
  const e = { ts: Date.now(), target: name, tool: 'Read', status: 'done', sessionId: 'two' };
  hub.toolHooks = { getEvents: () => ({ source: 'hook', events: [e] }) };
  assert.deepEqual(await query(), []);
  e.tool = 'Edit';
  for (e.status of ['error', 'start']) assert.deepEqual(await query(), []);
  e.status = 'done';
  assert.equal((await query()).length, 1);
});
