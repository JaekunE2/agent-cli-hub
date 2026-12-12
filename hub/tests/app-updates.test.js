'use strict';
// Updates of installed store apps: a new release is found, the per-app policy decides (ask → pending prompt,
// skip one version, off → nothing, auto → installed with the current settings).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const createApps = require('../apps');
const createArtifacts = require('../artifacts');

test('a new release is offered per app: ask, skip this version, off, auto with the current settings', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ach-app-updates-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const repo = 'owner/report-tool';
  const release = {};
  function build(version) {
    const dir = path.join(tmp, `src-${version}`, 'report-tool');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({ id: 'report-tool', name: 'Report tool', version, requires: { ccd: '>=0.0.0' },
      actions: [{ cmd: 'example-command' }], settings: [{ key: 'MODE', type: 'select', default: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }] }));
    const zipPath = path.join(tmp, `report-tool-${version}.zip`);
    execFileSync(process.env.CCD_PYTHON || 'python', ['-m', 'zipfile', '-c', zipPath, dir], { windowsHide: true });
    const zip = fs.readFileSync(zipPath);
    Object.assign(release, { tag: version, zip, digest: 'sha256:' + createHash('sha256').update(zip).digest('hex') });
  }
  const download = () => `https://github.com/${repo}/releases/download/${release.tag}/report-tool.zip`;
  const mod = createApps({
    dataFile: path.join(tmp, 'apps.json'), runsFile: path.join(tmp, 'app-runs.json'), secretsDir: path.join(tmp, 'secrets'),
    terms: new Map(), liveSessions: () => [], writeInteractiveTerm: async () => true, artifactsMod: createArtifacts({ dir: path.join(tmp, 'artifacts') }),
    storeFetch: async (input) => {
      const url = String(input);
      if (url.includes('raw.githubusercontent.com')) return Response.json({ apps: [] });
      if (url.includes('/repos?') || url.includes('/users/') || url.includes('/orgs/')) return Response.json([{ full_name: repo, name: 'Report tool', topics: ['agent-cli-hub-app'] }]);
      if (url.endsWith('/releases/latest')) return Response.json({ tag_name: release.tag, assets: [{ name: 'report-tool.zip', digest: release.digest, size: release.zip.length, browser_download_url: download(), state: 'uploaded' }] });
      if (url === download()) return new Response(release.zip);
      return new Response('not found', { status: 404 });
    },
  });
  t.after(() => mod.stop());
  async function call(method, p, body) {
    const url = new URL(`http://127.0.0.1${p}`); let status = 0, payload = null;
    await mod.handle(url.pathname, url, { method, url: p, headers: {} }, async () => body || {}, (code, obj) => { status = code; payload = obj; return true; }, {});
    return { status, payload };
  }
  fs.mkdirSync(path.join(tmp, 'artifacts'), { recursive: true });

  build('v1');
  assert.equal((await call('POST', '/api/apps-store/source', { source: 'https://github.com/owner' })).status, 200);
  const key = (await call('GET', '/api/apps-store')).payload.entries.find((e) => e.repo === repo).key;
  const pre = (await call('POST', '/api/apps-store/package', { key })).payload.package;
  assert.equal((await call('POST', '/api/apps-store/package', { key, digest: pre.digest, settings: { MODE: 'b' } })).status, 200);
  const id = mod.loadStore().apps[0].id;

  let u = (await call('POST', '/api/apps-store/updates/check')).payload;
  assert.equal(u.pending, 0);
  assert.equal(u.apps[0].available, null);

  build('v2');
  u = (await call('POST', '/api/apps-store/updates/check')).payload;
  assert.equal(u.pending, 1);
  assert.deepEqual([u.apps[0].installed, u.apps[0].available.version, u.apps[0].policy], ['v1', 'v2', 'ask']);

  u = (await call('POST', '/api/apps-store/updates/policy', { id, skip: true })).payload;     // skip this version
  assert.equal(u.pending, 0);
  build('v3');                                                                                // a newer one is offered again
  u = (await call('POST', '/api/apps-store/updates/check')).payload;
  assert.equal(u.pending, 1);
  u = (await call('POST', '/api/apps-store/updates/policy', { id, policy: 'off' })).payload;
  assert.equal(u.pending, 0);
  assert.equal((await call('POST', '/api/apps-store/updates/policy', { id, policy: 'sometimes' })).status, 400);
  assert.equal((await call('POST', '/api/apps-store/updates/policy', { id: 'nope', policy: 'ask' })).status, 404);

  await call('POST', '/api/apps-store/updates/policy', { id, policy: 'auto' });
  u = (await call('POST', '/api/apps-store/updates/check')).payload;
  const [app] = mod.loadStore().apps;
  assert.equal(app.storeSource.version, 'v3');
  assert.equal(app.env.MODE, 'b');                                                            // the user's setting survives
  assert.equal(u.apps[0].available, null);
  assert.equal(u.apps[0].lastUpdate.version, 'v3');
  assert.equal(u.apps[0].policy, 'auto');
});
