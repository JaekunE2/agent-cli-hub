'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createVerificationRuns, runEvidence } = require('../verification-runs');
const { createProjectVerification, testFile } = require('../project-verification');
const { createSessionRoutes } = require('../routes-sessions');
const { Readable } = require('node:stream');

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hub-verify-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('artifact verification persists and only a later run of the same condition clears the failure', async t => {
  const file = path.join(await fixture(t), 'runs.json');
  const store = createVerificationRuns(file);
  const input = { sid: 'session', at: 2, kind: 'data', path: 'rows.csv', version: '"7-222-333"' };
  const fail = store.add({ ...input, ...runEvidence('data', { expected: 3 }, { actual: 2 }) });
  assert.equal(store.add({ ...input, ...runEvidence('data', { expected: 3 }, { actual: 2 }) }).id, fail.id);
  const restored = createVerificationRuns(file);
  assert.equal(restored.attention()[0].id, fail.id);
  assert.throws(() => restored.add({ ...input, ...runEvidence('data', { expected: 2 }, { actual: 2 }), previousId: fail.id }), { status: 409 });
  const pass = restored.add({ ...input, version: '"8-222-333"', ...runEvidence('data', { expected: 3 }, { actual: 3 }), previousId: fail.id });
  assert.equal(pass.group, fail.group);
  assert.deepEqual(restored.attention(), []);
  assert.equal(createVerificationRuns(file).list('session').length, 2);
  assert.equal(runEvidence('html', { expected: 'New', outside: 9 }, { actual: 'New', outside: 10 }).status, 'fail');
  assert.equal(runEvidence('html', { expected: 'New', outside: 9 }, { actual: 'New', outside: 9 }).status, 'pass');
});

test('artifact record route enforces session, reply and inspected file version', async t => {
  const dir = await fixture(t);
  const file = path.join(dir, 'rows.csv');
  const sid = 'test-session';
  const stamp = '2026-11-28T08:00:00Z';
  await fs.writeFile(file, 'name\nfirst\n');
  const version = async () => {
    const stat = await fs.stat(file);
    return `"${stat.size}-${stat.mtimeMs}-${stat.ctimeMs}"`;
  };
  const verificationRuns = createVerificationRuns(path.join(dir, 'runs.json'));
  const hidden = new Set();
  const handler = createSessionRoutes({ config: {}, index: { get: () => ({ msgs: [{ role: 'assistant', ts: stamp }] }) },
    projects: { hidden: () => hidden }, terms: new Map(), validSessionId: id => id === sid, verificationRuns,
    artifacts: { list: async () => [{ path: file, ext: 'csv' }] } }).handleSessionRoutes;
  async function post(overrides = {}, auth = true) {
    const input = { sid, at: 0, stamp, kind: 'data', path: file, version: await version(),
      criteria: { expected: 2 }, evidence: { actual: 1 }, ...overrides };
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(input))]), { method: 'POST' });
    let response;
    await handler('/api/transcript/verification', new URL('http://localhost/'), req, {}, null,
      (_res, status, body) => { response = { status, body }; }, () => auth);
    return response;
  }
  assert.equal((await post({}, false)).status, 401);
  assert.equal((await post({ stamp: 'wrong' })).status, 409);
  assert.equal((await post({ path: path.join(dir, 'outside.csv') })).status, 409);
  const stale = await version();
  await fs.appendFile(file, 'second\n');
  assert.equal((await post({ version: stale })).status, 409);
  assert.equal((await post({ evidence: { actual: 2 } })).body.run.status, 'pass');
  assert.equal(verificationRuns.list(sid).length, 1);
  hidden.add(sid);
  assert.equal((await post()).status, 400);
});

test('project runner reruns the unchanged test, retains results and respects workspace and test scope', async t => {
  const dir = await fixture(t);
  const file = path.join(dir, 'save.test.cjs');
  const spec = "require('node:test')('value survives reload',()=>require('node:assert').strictEqual(require('./saved.cjs')(),true));";
  await fs.writeFile(file, spec);
  await fs.writeFile(path.join(dir, 'saved.cjs'), 'module.exports = () => false;');
  const db = path.join(dir, 'verification.json');
  const store = createVerificationRuns(db);
  const execute = createProjectVerification(store, async cwd => assert.equal(cwd, dir));
  const failed = await execute('p', 'task', dir, { path: 'save.test.cjs', behavior: 'value survives reload' });
  assert.equal(failed.status, 'fail');
  assert.equal(store.attention()[0].id, failed.id);
  await fs.writeFile(path.join(dir, 'saved.cjs'), 'module.exports = () => true;');
  const passed = await execute('p', 'task', dir, { previousId: failed.id });
  assert.equal(passed.status, 'pass');
  assert.equal(passed.group, failed.group);
  assert.equal(createVerificationRuns(db).forTask('p', 'task').filter(run => run.evidence).length, 2);
  assert.deepEqual(store.attention(), []);
  await fs.appendFile(file, '\n// changed test');
  await assert.rejects(execute('p', 'task', dir, { previousId: failed.id }), { status: 409 });
  await assert.rejects(testFile(dir, '../missing.test.js'), { status: 400 });
  await fs.writeFile(file, '// no tests');
  const empty = await execute('p', 'task', dir, { path: 'save.test.cjs', behavior: 'No test case' });
  assert.equal(empty.status, 'unknown');
});
