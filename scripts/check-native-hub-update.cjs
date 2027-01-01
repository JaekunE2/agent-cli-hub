'use strict';
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const bin = require('./native-dev-executables.cjs')(require('./native-check-assets.cjs')().bin);

function git(cwd, args) {
  return execFileSync('git', args, { cwd, windowsHide: true, encoding: 'utf8' }).trim();
}

function startMockGitHub() {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push({
      method: req.method,
      url: req.url,
      ifNoneMatch: req.headers['if-none-match'] || null,
    });
    if (req.url === '/repos/example/agent-cli-hub/releases/latest') {
      if (req.headers['if-none-match'] === '"etag-1"') {
        res.writeHead(304, { ETag: '"etag-1"' });
        res.end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/json',
        ETag: '"etag-1"',
      });
      res.end(
        JSON.stringify({
          tag_name: 'v9.2.0',
          name: 'Agent CLI Hub 9.2.0',
          body: 'Test release notes',
          html_url: 'https://github.com/example/agent-cli-hub/releases/tag/v9.2.0',
          published_at: '2026-12-29T00:00:00Z',
          assets: [
            {
              name: 'AgentCLIHub-9.2.0-setup.exe',
              browser_download_url:
                'https://github.com/example/agent-cli-hub/releases/download/v9.2.0/AgentCLIHub-9.2.0-setup.exe',
              size: 12345,
              state: 'uploaded',
              digest: 'sha256:'+'a'.repeat(64),
            },
            {name:'Setup.exe.sha256',state:'uploaded'},
            {name:'Update.zip',state:'uploaded',size:101,digest:'sha256:'+'b'.repeat(64)},
            {name:'Update.zip.sha256',state:'uploaded'},
            {name:'update-manifest.json',state:'uploaded'},
          ],
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        port: addr.port,
        seen,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

async function startHub(cwd, key, apiBase) {
  const env = {
    ...process.env,
    USERPROFILE: cwd,
    HOME: cwd,
    RH_PROJECTS_ROOT: path.join(cwd, '.research'),
    APPDATA: cwd,
    LOCALAPPDATA: cwd,
    CODEX_HOME: path.join(cwd, '.codex'),
    CCD_PORT: '0',
    CCD_PTY_PORT: '0',
    CCD_USAGE_URL: 'disabled',
    CCD_USAGE_RESTART: '0',
    CCD_AUTOPILOT: '0',
    CCD_RECOVER: '0',
    CCD_TELEGRAM: '0',
    CCD_NATIVE_RELAY: '0',
    HUB_UPDATE_API_BASE: apiBase,
  };
  delete env.CCD_PTY_PID;
  delete env.CCD_RECOVERY_FROM;
  delete env.HUB_UPDATE_REPO;
  const child = spawn(path.join(bin, 'hub-server.exe'), [], {
    env,
    cwd,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exit = once(child, 'exit');
  const port = Number(
    await Promise.race([
      once(child.stdout, 'data').then(([v]) => v.toString().trim()),
      exit.then(() => {
        throw Error('Hub failed to start');
      }),
    ]),
  );
  assert(port > 0 && port <= 65535 && port !== 7777, 'expected ephemeral port != 7777, got ' + port);
  const base = 'http://127.0.0.1:' + port;
  const api = (url, options = {}) =>
    fetch(base + '/api/' + url, {
      ...options,
      headers: { 'x-token': key, ...options.headers },
    });
  const id = await (await api('desktop/identity')).json();
  const stop = async () => {
    assert.equal(child.pid, id.pid);
    require('./native-server-fixture.cjs').verify(id,port,process.pid,bin);
    const res = await api('desktop/shutdown', {
      method: 'POST',
      headers: {
        'x-ccd-desktop-pid': String(child.pid),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ ptyPid: id.ptyPid, stopPty: true }),
    });
    assert.equal(res.status, 200);
    assert.equal((await exit)[0], 0);
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        '$p=Get-Process -Id ' +
          id.ptyPid +
          ' -ErrorAction SilentlyContinue; if($p -and !$p.WaitForExit(5000)){exit 1};exit 0',
      ],
      { windowsHide: true },
    );
  };
  return { api, port, stop };
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-update-'));
  const key = crypto.randomBytes(32).toString('hex');
  const mock = await startMockGitHub();
  let host;
  try {
    fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx', mode: 0o600 });
    fs.writeFileSync(path.join(dir, 'config.json'), '{}');
    fs.writeFileSync(path.join(dir, 'VERSION'), '1.0.0\n');
    fs.writeFileSync(path.join(dir, '.gitignore'), '.token\n.import-lock\nconfig.json\ndata/\nsession-groups.json\nui-prefs.json\n');
    git(dir, ['init']);
    git(dir, ['config', 'commit.gpgsign', 'false']);
    git(dir, ['config', 'user.email', 'test@example.com']);
    git(dir, ['config', 'user.name', 'Test']);
    git(dir, ['add', 'VERSION', '.gitignore']);
    git(dir, ['commit', '-m', 'init']);
    git(dir, ['remote', 'add', 'origin', 'https://github.com/example/agent-cli-hub.git']);

    host = await startHub(dir, key, 'http://127.0.0.1:' + mock.port);

    // 1. Preflight clean repo
    const pfRes = await host.api('system/update/preflight');
    assert.equal(pfRes.status, 200);
    const pf = await pfRes.json();
    assert.equal(pf.isGitRepo, true);
    assert.deepEqual(pf.dirtyFiles, []);
    assert.equal(pf.ptySurvives, true);

    // 2. First check discovers v9.2.0 and persists state
    const check1Res = await host.api('system/update/check', { method: 'POST' });
    assert.equal(check1Res.status, 200);
    const check1 = await check1Res.json();
    assert.equal(check1.available.version, '9.2.0');
    assert.equal(check1.available.desktopAsset.sha256,'a'.repeat(64));
    assert.equal(check1.available.updateAsset.sha256,'b'.repeat(64));
    assert.equal(check1.available.checksumAsset.name,'Update.zip.sha256');
    assert.equal(check1.available.manifestAsset.name,'update-manifest.json');
    assert.equal(check1.audit.hasManifestAsset,true);
    assert.equal(check1.pending, true);
    assert.equal(check1.capabilities.cachedOnly, false);
    assert.equal(check1.capabilities.check, true);
    assert.equal(check1.capabilities.apply, true);
    assert.equal(check1.capabilities.rollback, true);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'hub-update.json'), 'utf8'));
    assert.equal(saved.available.version, '9.2.0');
    assert.equal(mock.seen.length, 1);
    assert.equal(mock.seen[0].ifNoneMatch, null);

    // 3. Second check hits 304 ETag and keeps available v9.2.0
    const check2Res = await host.api('system/update/check', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(check2Res.status, 200);
    const check2 = await check2Res.json();
    assert.equal(check2.available.version, '9.2.0');
    assert.equal(check2.pending, true);
    assert.equal(mock.seen.length, 2);
    assert.equal(mock.seen[1].ifNoneMatch, '"etag-1"');

    // 4. Dirty file blocks apply without stash (409)
    fs.writeFileSync(path.join(dir, 'dirty.txt'), 'uncommitted');
    const applyRes = await host.api('system/update/apply', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ stash: false }),
    });
    assert.equal(applyRes.status, 409);
    const applyBody = await applyRes.json();
    assert(Array.isArray(applyBody.dirtyFiles) && applyBody.dirtyFiles.length > 0);
    assert(applyBody.dirtyFiles.some((line) => line.includes('dirty.txt')));

    // 5. Rollback without rollback record returns 400
    const rbRes = await host.api('system/update/rollback', { method: 'POST' });
    assert.equal(rbRes.status, 400);

    // 6. Remote request is rejected with 403
    const remoteRes = await host.api('system/update/check', {
      method: 'POST',
      headers: { 'x-real-ip': '192.0.2.1' },
    });
    assert.equal(remoteRes.status, 403);

    await require('./native-update-recovery.cjs')(dir,git,host,async replay=>{
      await host.stop();
      host=null;
      replay();
      host=await startHub(dir,key,'http://127.0.0.1:'+mock.port);
      return host;
    });
    console.log('PASS native hub update preflight, check (ETag 304), dirty apply 409, rollback 400, remote 403');
  } finally {
    if (host) await host.stop();
    await mock.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
