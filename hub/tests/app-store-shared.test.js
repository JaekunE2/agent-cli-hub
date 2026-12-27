'use strict';
// The shared catalog (hub/app-catalog.json on dev_side) can list registries: every hub then sees their apps.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const createAppStore = require('../app-store');

const REG = 'https://example.test/store/catalog.json';

test('only exhausted anonymous public metadata can use the signed-in GitHub CLI', async () => {
  const fetchStore = require('../app-store-fetch');
  const denied = new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
  const request = async () => denied;
  const release = 'https://api.github.com/repos/user/app/releases/latest';
  const calls = [];
  const api = async p => {
    calls.push(p);
    return p.endsWith('/latest') ? { tag_name: 'v2', assets: [] } : { visibility: 'public' };
  };
  const result = await fetchStore(release, {}, request, api);
  assert.equal((await result.json()).tag_name, 'v2');
  assert.deepEqual(calls, ['repos/user/app', 'repos/user/app/releases/latest']);
  for (const url of [release.replace('github.com', 'example.test'), release + '/assets']) {
    assert.equal(await fetchStore(url, {}, request, api), denied);
  }
  assert.equal(await fetchStore(release, { headers: { Authorization: 'mock' } }, request, api), denied);
  assert.equal(calls.length, 2);
  assert.equal(await fetchStore(release, {}, request, async () => ({ visibility: 'private' })), denied);
  const list = 'https://api.github.com/users/user/repos?type=owner&per_page=100&page=1';
  const page = await fetchStore(list, {}, request, async () => [
    { private: false }, ...Array(99).fill({ private: true }),
  ]);
  assert.deepEqual(await page.json(), [{ private: false }]);
  assert.match(page.headers.get('link'), /page=2>/);
});

function store(shared) {
  const asked = [];
  const s = createAppStore({
    dataFile: path.join(os.tmpdir(), 'ach-app-store-shared', 'apps.json'),
    fetcher: async (url) => {
      asked.push(url);
      if (url.endsWith('/hub/app-catalog.json')) return Response.json(shared);
      if (url === REG) return Response.json({ registry: { name: 'Team', submitUrl: 'https://github.com/o/store/issues/new' }, apps: [{ repo: 'https://github.com/o/app-one', name: 'App one', asset: 'one.zip' }] });
      throw new Error(`unexpected ${url}`);
    },
  });
  return { s, asked };
}

test('registries listed in the shared catalog reach every hub; own sources are not read twice', async () => {
  const { s, asked } = store({ sources: [{ url: REG }], apps: [] });
  const r = await s.catalog([]);
  assert.deepEqual(r.entries.map((e) => e.name), ['App one']);
  assert.deepEqual(r.submitUrls, ['https://github.com/o/store/issues/new']);
  const n = asked.length;
  const again = await s.catalog([{ url: REG }]);
  assert.equal(again.entries.length, 1);
  assert.equal(asked.filter((u) => u === REG).length - asked.slice(0, n).filter((u) => u === REG).length, 1);
});

test('the shared catalog cannot point a hub at a local path or plain http', async () => {
  const { s, asked } = store({ sources: [{ path: 'C:\\somewhere\\catalog.json' }, { url: 'http://example.test/c.json' }], apps: [] });
  const r = await s.catalog([]);
  assert.deepEqual(r.entries, []);
  assert.ok(!asked.some((u) => u.includes('example.test')));
});
