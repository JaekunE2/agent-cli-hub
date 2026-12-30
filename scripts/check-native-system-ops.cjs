'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const start = require('./native-server-fixture.cjs');

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-sys-ops-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });

  const targetFile = path.join(dir, 'project', 'src', 'target-note.txt');
  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  fs.writeFileSync(targetFile, 'hello native');

  const gitFile = path.join(dir, '.git', 'hidden-git.txt');
  fs.mkdirSync(path.dirname(gitFile), { recursive: true });
  fs.writeFileSync(gitFile, 'skip git');

  const nmFile = path.join(dir, 'node_modules', 'pkg', 'hidden-nm.txt');
  fs.mkdirSync(path.dirname(nmFile), { recursive: true });
  fs.writeFileSync(nmFile, 'skip node_modules');

  const alphaDir = path.join(dir, 'workspace', 'alpha');
  fs.mkdirSync(path.join(alphaDir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(alphaDir, 'README.md'), 'alpha readme');

  let server = null;
  try {
    server = await start(dir, key, null, null, true);

    const post = (route, body, extraHeaders = {}) =>
      server.api(route, {
        method: 'POST',
        headers: {
          'x-token': key,
          'content-type': 'application/json',
          ...extraHeaders,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

    const get = (route, extraHeaders = {}) =>
      server.api(route, {
        method: 'GET',
        headers: { 'x-token': key, ...extraHeaders },
      });

    // 1. POST /api/locate
    {
      const r1 = await post('locate', { name: 'target-note.txt', cwd: dir });
      assert.equal(r1.status, 200);
      assert.equal((await r1.json()).path, targetFile);

      const rMiss = await post('locate', { name: 'does-not-exist.txt', cwd: dir });
      assert.equal(rMiss.status, 200);
      assert.equal((await rMiss.json()).path, null);

      const rGit = await post('locate', { name: 'hidden-git.txt', cwd: dir });
      assert.equal(rGit.status, 200);
      assert.equal((await rGit.json()).path, null);

      const rNm = await post('locate', { name: 'hidden-nm.txt', cwd: dir });
      assert.equal(rNm.status, 200);
      assert.equal((await rNm.json()).path, null);
    }

    // 2. POST /api/locate-dir
    {
      const r = await post('locate-dir', {
        name: 'alpha',
        children: [
          { name: 'src', isDir: true },
          { name: 'README.md', isDir: false },
        ],
        cwd: dir,
      });
      assert.equal(r.status, 200);
      const data = await r.json();
      assert.equal(data.path, alphaDir);
      assert.equal(data.ambiguous, false);
    }

    // 3. GET /api/operator & POST /api/operator
    {
      const rGet = await get('operator');
      assert.equal(rGet.status, 200);
      const init = await rGet.json();
      assert.equal(typeof init.agent, 'string');

      const rSave = await post('operator', {
        action: 'save',
        agent: 'codex',
        checkEveryMin: 60,
      });
      assert.equal(rSave.status, 200);
      const saved = await rSave.json();
      assert.equal(saved.ok, true);
      assert.equal(saved.agent, 'codex');
      assert.equal(saved.checkEveryMin, 60);

      const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
      assert.equal(cfg.operator.agent, 'codex');
      assert.equal(cfg.operator.checkEveryMin, 60);

      const rBad = await post('operator', { action: 'save', agent: 'cmd' });
      assert.equal(rBad.status, 400);
    }

    // 4. POST /api/admin/reload
    {
      const rDefault = await post('admin/reload', {});
      assert.equal(rDefault.status, 200);
      const d1 = await rDefault.json();
      assert.equal(d1.ok, true);
      assert.equal(d1.native, true);
      assert.deepEqual(d1.reloaded, ['gpu', 'research']);

      const rFiltered = await post('admin/reload', {
        modules: ['gpu', 'unknown-mod', 'calendar'],
      });
      assert.equal(rFiltered.status, 200);
      const d2 = await rFiltered.json();
      assert.equal(d2.ok, true);
      assert.deepEqual(d2.reloaded, ['gpu', 'calendar']);
    }

    // 5. POST /api/services/tray
    {
      const r = await post('services/tray', {});
      assert.equal(r.status, 200);
      const data = await r.json();
      assert.equal(data.ok, false);
      assert.equal(data.native, true);
    }

    // 6. POST /api/agy/add (antigravity not enabled -> 404)
    {
      const r = await post('agy/add', {});
      assert.equal(r.status, 404);
    }

    // 7. Remote header x-real-ip: 192.0.2.1 -> 403 on all endpoints
    {
      const remote = { 'x-real-ip': '192.0.2.1' };
      assert.equal((await post('locate', { name: 'target-note.txt', cwd: dir }, remote)).status, 403);
      assert.equal((await post('locate-dir', { name: 'alpha', cwd: dir }, remote)).status, 403);
      assert.equal((await get('operator', remote)).status, 403);
      assert.equal((await post('operator', { action: 'save', agent: 'codex' }, remote)).status, 403);
      assert.equal((await post('admin/reload', {}, remote)).status, 403);
      assert.equal((await post('services/tray', {}, remote)).status, 403);
      assert.equal((await post('codex/add', {}, remote)).status, 403);
      assert.equal((await post('agy/add', {}, remote)).status, 403);
      assert.equal((await post('shutdown', {}, remote)).status, 403);
    }

    console.log('PASS system-ops native routes');
  } finally {
    if (server) await server.stop(true);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
