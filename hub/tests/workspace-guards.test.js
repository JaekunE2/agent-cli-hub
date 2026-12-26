'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createWorkspaceContexts } = require('../workspace-contexts');
const { createWorkspaceSessions } = require('../workspace-sessions');
const { createWorkspaceExecution } = require('../workspace-execution');

test('input skips unrelated terminals and notices an externally replaced, invalid or deleted store', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-guard-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'folders.json');
  const store = createWorkspaceContexts(file);
  const terms = new Map();
  for (let i = 1; i <= 80; i++) terms.set(String(i), {
    id: String(i), exited: null, meta: { spawnedAt: i }, sid: i < 3 ? 'active-001' : 'other-' + i,
  });
  let lookups = 0, reads = 0;
  const hub = { terms, projects: { hidden: () => new Set() }, agentOf: () => 'codex',
    validSessionId: Boolean, termSessionId(term) { lookups++; return term.sid; } };
  const { resolve } = createWorkspaceSessions(hub, () => []);
  const exec = createWorkspaceExecution(store, resolve, async () => ({}));
  const guard = () => exec.guardTerm(terms.get('1'));
  const replace = data => {
    fs.writeFileSync(file + '.tmp', data);
    fs.renameSync(file + '.tmp', file);
  };
  const settings = id => JSON.stringify({ schemaVersion: 1, trustRevision: 0,
    trustedFolders: [], sessionFolders: { ['session:codex:' + id]: { revision: 1, refs: [] } } });
  const read = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (name, ...args) => {
    if (name === file) reads++;
    return read(name, ...args);
  });

  await guard();
  assert.equal(lookups, 0);
  replace(settings('absent-001'));
  for (let i = 0; i < 20; i++) await guard();
  assert.equal(reads, 1);
  assert.equal(lookups, 20);
  replace(settings('active-001'));
  await assert.rejects(guard, { code: 'SESSION_AMBIGUOUS' });
  terms.get('2').exited = 0;
  await guard();
  replace('{');
  await assert.rejects(guard, SyntaxError);
  fs.unlinkSync(file);
  lookups = 0;
  await guard();
  assert.equal(lookups, 0);
  terms.get('1').meta.workspaceFolders = { row: { primary: null, refs: [] } };
  await assert.rejects(guard, { code: 'FOLDER_UNTRUSTED' });
});
