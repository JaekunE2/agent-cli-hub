'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const artifacts = require('../artifacts');

test('terminal pins survive conversation discovery and never follow a reused terminal ID', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-artifact-term-'));
  const file = path.join(dir, 'report.md');
  fs.writeFileSync(file, 'result');
  t.after(() => {
    for (const f of [file, path.join(dir, 'artifacts-store.json')]) fs.unlinkSync(f);
    fs.rmdirSync(dir);
  });
  const owner = { meta: { spawnedAt: Date.now() - 10 }, sid: '' };
  const terms = new Map([['7', owner]]);
  const store = artifacts({ dir, terms, index: new Map(), termSessionId: term => term.sid });
  const add = async () => {
    let status;
    await store.handle('/api/artifacts/add', null, { method: 'POST' }, null,
      async () => ({ term: '7', path: file }), (code) => { status = code; });
    assert.equal(status, 200);
  };

  await add();
  assert.deepEqual((await store.list('', { termId: '7' })).map(x => x.path), [file]);
  owner.sid = 'codex-original';
  assert.deepEqual((await store.list(owner.sid)).map(x => x.path), [file]);

  terms.set('7', { meta: { spawnedAt: Date.now() - 5 }, sid: '' });
  await add();
  const other = { meta: { spawnedAt: Date.now() + 10 }, sid: 'codex-unrelated' };
  terms.set('7', other);
  assert.deepEqual(await store.list(other.sid, { termId: '7' }), []);
  assert.deepEqual((await store.list(owner.sid)).map(x => x.path), [file]);
});
