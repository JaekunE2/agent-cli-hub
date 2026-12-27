'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createWorkspaceContexts } = require('../workspace-contexts');
const { createWorkspaceExecution } = require('../workspace-execution');
const { createSessionRoutes } = require('../routes-sessions');

test('console input resolves folder owners once and stops if the target changes during lookup', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-console-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createWorkspaceContexts(path.join(dir, 'settings.json'));
  const terms = new Map();
  for (let i = 1; i <= 80; i++) terms.set(String(i), {
    id: String(i), exited: null, pid: 1000 + i, meta: { spawnedAt: i },
  });
  let lookups = 0, writes = 0, replace = false;
  const hub = {
    terms, config: {}, baseDir: dir, claudeDir: dir, consoleInputAt: new Map(),
    projects: { hidden: () => new Set() }, validSessionId: Boolean, agentOf: () => 'codex',
    termSessionId(term) { lookups++; return 'session-' + term.id; },
    async helperCall({ op }) {
      if (op === 'send') { writes++; return { ok: true }; }
      assert.equal(op, 'list');
      if (replace) terms.set('1', { ...terms.get('1'), meta: { spawnedAt: 999 } });
      return { consoles: [{ id: 17, pids: [1001] }] };
    },
  };
  const routes = createSessionRoutes(hub, store);
  hub.workspaceExecution = createWorkspaceExecution(store, routes.folderSession, async () => ({}));
  const send = async () => {
    let response;
    await routes.handleSessionRoutes('/api/console/send', null, { method: 'POST' }, null,
      async () => ({ pid: 17, keys: ['enter'] }), (_, status, body) => { response = { status, ...body }; }, () => true);
    return response;
  };
  assert.equal((await send()).ok, true);
  assert.equal(lookups, 0);

  store.rememberLaunch({ termKey: 'term:2', generation: 2 }, { row: { revision: 1, primary: null, refs: [] } });
  assert.equal((await send()).ok, true);
  assert.equal(lookups, 81);
  terms.get('1').meta.workspaceFolders = { row: { primary: null, refs: [] } };
  assert.equal((await send()).code, 'FOLDER_UNTRUSTED');
  delete terms.get('1').meta.workspaceFolders;
  store.rememberLaunch({ termKey: 'term:1', generation: 1 }, { row: { revision: 1, primary: null, refs: [] } });
  replace = true;
  const rejected = await send();
  assert.equal(rejected.code, 'TERMINAL_CHANGED');
  assert.equal(rejected.delivery, 'not-sent');
  assert.equal(writes, 2);
});
