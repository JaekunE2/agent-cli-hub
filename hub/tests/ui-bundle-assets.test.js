'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gunzipSync } = require('node:zlib');
const vm = require('node:vm');
const createBundles = require('../ui-bundle-assets');

function release(revision) {
  return {
    html: '<link rel="stylesheet" href="/styles.css"><script src="/app.js"></script>',
    revision,
    assets: new Map([
      ['/app.js', { text: 'globalThis.version = "' + revision + '";' }],
      ['/styles.css', { text: 'body { display: block; }' }],
    ]),
  };
}
function fixture() {
  const cache = new Map();
  return createBundles({
    cache, gzipMin: 1, log: assert.fail,
    store(key, buf, compressible, gz) {
      assert.ok(compressible);
      assert.deepEqual(gunzipSync(gz), buf);
      cache.set(key, buf);
      return buf;
    },
  });
}

test('one pending job per revision and kind, including overlapping page loads', async () => {
  const build = fixture();
  const old = build('js', release('old'));
  assert.equal(build('js', release('old')), old);
  const [a, b, css] = await Promise.all([
    old, build('js', release('new')), build('css', release('old')),
  ]);
  assert.equal(vm.runInNewContext(a.toString()), 'old');
  assert.equal(vm.runInNewContext(b.toString()), 'new');
  assert.match(css.toString(), /display:\s*block/);
  assert.equal(await build('js', release('old')), a);
});

test('unavailable assets fall back to individual tags and do not poison a retry', async () => {
  const build = fixture();
  const page = release('restored');
  page.assets.clear();
  assert.equal(await build('js', page), null);
  assert.ok(await build('js', release('restored')));
  assert.equal(await build('js', undefined), null);
});

test('a plugin script missing from the release cannot be loaded from disk later', async () => {
  const page = release('missing-plugin');
  page.html += '<script src="/plugins/mobile-web/ui.js"></script>';
  assert.equal(await fixture()('js', page), null);
});
