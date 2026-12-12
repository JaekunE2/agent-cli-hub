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
const { execFileSync } = require('node:child_process');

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

test('session and schedule verification use server-selected workspaces and retain the tested Git SHA', async t => {
  const dir = await fixture(t);
  const cwd = path.join(dir, 'workspace');
  await fs.mkdir(cwd);
  const file = 'save.test.cjs';
  await fs.writeFile(path.join(cwd, file), "require('node:test')('tested behavior', () => {});");
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('config', 'user.email', 'fixture@localhost');
  git('config', 'user.name', 'Fixture');
  git('add', file);
  git('commit', '-qm', 'fixture');
  const sid = 'local-session', scheduleRunId = 'schedule-run';
  const verificationRuns = createVerificationRuns(path.join(dir, 'runs.json'));
  const hub = { config: {}, index: { get: () => ({ cwd }) }, terms: new Map(), verificationRuns,
    projects: { hidden: () => new Set() }, validSessionId: id => id === sid,
    findScheduleRun: id => id === scheduleRunId ? { sessionId: sid, finishedAt: new Date().toISOString(), targetSnapshot: { primaryCwd: cwd } } : null,
    verifyProjectBehavior: createProjectVerification(verificationRuns, async folder => assert.equal(folder, cwd)),
  };
  const route = '/api/transcript/behavior-verification';
  const handler = createSessionRoutes(hub).handleSessionRoutes;
  const request = async (method, fields, remoteAddress = '127.0.0.1', auth = true) => {
    const input = { sid, ...fields };
    const url = new URL('http://localhost:7777' + route);
    if (method === 'GET') url.search = new URLSearchParams(input);
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(input))]), {
      method, socket: { remoteAddress, localPort: 7777 }, headers: { host: 'localhost:7777' },
    });
    let response;
    await handler(route, url, req, {}, null, (_res, status, payload) => { response = { status, payload }; }, () => auth);
    return response;
  };
  assert.equal((await request('GET', {}, undefined, false)).status, 401);
  assert.equal((await request('POST', {}, '192.0.2.1')).status, 403);
  assert.equal((await request('GET', { scheduleRunId: 'another-run' })).status, 404);
  const input = { path: file, behavior: 'Fixture verifies a saved value' };
  const session = await request('POST', input);
  assert.equal(session.payload.run.commit, git('rev-parse', 'HEAD'));
  assert.equal(session.payload.run.evidence.exitCode, 0);
  assert.equal((await request('POST', { scheduleRunId, previousId: session.payload.run.id })).status, 404);
  const scheduled = await request('POST', { ...input, scheduleRunId });
  assert.equal(scheduled.payload.run.status, 'pass');
  const history = (await request('GET', { scheduleRunId })).payload.runs;
  assert.equal(history.length, 2);
  assert.ok(history.every(run => run.scheduleRunId === scheduleRunId && run.workspace === undefined));
  await fs.appendFile(path.join(cwd, file), '\n// dirty test');
  assert.equal((await request('POST', input)).payload.run.commit, undefined);
});
