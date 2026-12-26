'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const uiPage = require('../ui-page');
const asset = { etag:'W/"fixture"' };
const release = revision => ({
  revision,
  html:'<head><link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="/b.css"></head>' +
    '<script src="/a.js"></script><script src="/b.js"></script>',
});

test('preload, simultaneous tabs and subsequent requests share a neutral page per revision', async () => {
  const calls = [];
  const prepare = uiPage((kind,page) => { calls.push([kind,page.revision]); return asset; });
  const first = prepare(release('one'));
  assert.equal(first, prepare(release('one')));
  const html = await first;
  assert.equal(await prepare(release('one')), html);
  assert.equal(html.match(/hub-bundle/g).length,2);
  assert.equal(html.match(/v=one&h=Wfixture/g).length,2);
  assert.doesNotMatch(html, /LOCAL_TOKEN|HUB_FILE_HOST/);
  assert.match(await prepare(release('two')), /v=two/);
  assert.deepEqual(calls,[['js','one'],['css','one'],['js','two'],['css','two']]);
});

test('failed or incomplete preloads retry without evicting a newer release', async () => {
  let reject, missing = true;
  const pending = new Promise((_,fail) => { reject=fail; });
  const prepare = uiPage((kind,page) =>
    page.revision === 'old' ? pending : missing && kind === 'js' ? null : asset);
  const old = prepare(release('old'));
  const fallback = await prepare(release('new'));
  assert.match(fallback, /src="\/a.js"/);
  assert.match(fallback, /hub-bundle.css/);
  missing = false;
  const newest = prepare(release('new'));
  reject(Error('stale'));
  await assert.rejects(old,/stale/);
  assert.match(await newest,/hub-bundle.js/);
  assert.equal(prepare(release('new')),newest);
});
