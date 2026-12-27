const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { createProjectRoutes } = require('../routes-projects');
const { releaseFile } = require('../project-release');

test('deployment confirmation stays local, version-specific and reversible', async t => {
  const baseDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'release-'));
  t.after(() => fs.rmSync(baseDir, { recursive: true, force: true }));
  const commit = 'a'.repeat(40);
  const version = { number: '1.0.0', completedCommit: commit };
  const project = { id: 'demo', revision: 2, versions: [version, { ...version, number: '2.0.0' }],
    tasks: [{ id: 'a', version: '1.0.0' }, { id: 'b', version: '2.0.0' }] };
  const hub = { baseDir, config: {}, projects: { list: () => [project] } };
  const { handleProjectRoutes } = createProjectRoutes(hub);
  async function call(body, host = 'localhost:42', number = '1.0.0', auth = true) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    Object.assign(req, { method: body ? 'POST' : 'GET', headers: { host },
      socket: { remoteAddress: '127.0.0.1', localPort: 42 } });
    const url = new URL('http://test/api/projects/version-release?projectId=demo&version=' + number);
    let response;
    await handleProjectRoutes(url.pathname, url, req, null, null,
      (_, code, value) => { response = { code, ...value }; }, () => auth);
    return response;
  }
  const post = { confirmed: true, expectedAt: 0, commit, revision: 2 };
  assert.deepEqual((await call()).checks, [{ id: 'a', status: 'unknown' }]);
  assert.equal((await call(post, undefined, undefined, false)).code, 401);
  assert.equal((await call(post, 'other:42')).code, 403);
  assert.equal((await call({ ...post, confirmed: 1 })).code, 400);
  assert.equal((await call({ ...post, revision: 1 })).code, 409);
  assert.equal((await call({ ...post, commit: 'b'.repeat(40) })).code, 409);
  assert.equal(fs.existsSync(releaseFile(baseDir, project.id)), false);
  const { confirmedAt } = await call(post);
  assert.ok(confirmedAt > 0);
  const summary = await call(null,undefined,'&summary=1');
  assert.equal((await call(null,undefined,'&summary=1',false)).code,401);
  assert.deepEqual(summary.versions.map(row=>[row.number,row.confirmedAt,row.unknown]),
    [['1.0.0',confirmedAt,1],['2.0.0',0,1]]);
  assert.equal((await call()).confirmedAt, confirmedAt);
  assert.equal((await call(null, undefined, '2.0.0')).confirmedAt, 0);
  assert.equal((await call(post)).code, 409);
  version.completedCommit = 'b'.repeat(40);
  assert.equal((await call()).confirmedAt, 0);
  version.completedCommit = '';
  assert.equal((await call()).confirmedAt, 0);
  assert.equal((await call(post)).code, 409);
  version.completedCommit = commit;
  assert.equal((await call({ ...post, confirmed: false, expectedAt: confirmedAt })).code, 200);
  assert.equal((await call()).confirmedAt, 0);
  fs.writeFileSync(releaseFile(baseDir, project.id), '{');
  assert.ok((await call()).warning);
  assert.equal((await call(post)).code, 500);
});
