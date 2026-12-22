'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture(api) {
  const window = {};
  const source = fs.readFileSync(require.resolve('../public/git-review-ui.js'), 'utf8');
  const esc = s => s.replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  vm.runInNewContext(source, { window, state: {}, sessionScope: () => null, api, esc, URLSearchParams, ICO: {}, UI_ICO: {} });
  const box = { isConnected: true, replaceChildren() { this.innerHTML = ''; } };
  return { box, window };
}

const overlaps = [{ path: '<script>.js', agents: ['codex t:1', 'claude t:2'] }];
test('Git review shows escaped evidence and optional folder separation', async () => {
  const { box, window } = fixture(async path => {
    const url = new URL(path, 'http://localhost');
    if (url.pathname === '/api/git/review') return { ok: true, root: '/repo' };
    assert.equal(url.pathname, '/api/session/edit-overlaps');
    assert.equal(url.searchParams.get('cwd'), '/repo/작업');
    assert.equal(url.searchParams.get('root'), '/repo');
    return { overlaps };
  });
  const node = { addEventListener() {}, append() {}, querySelectorAll: () => [] };
  const host = { isConnected: true, dataset: {}, querySelectorAll: () => [], querySelector(s) {
    if (s === '[data-gr-overlaps]') return box;
    return ['.pg-wrap', '.pg-more', '.pg-branch', '.pg-review'].includes(s) ? node : null;
  } };
  await window.mountGitReviewPanel(host, { compact: true, cwd: '/repo/작업' });
  assert.match(host.innerHTML, /data-gr-overlaps/);
  assert.equal(box.hidden, false);
  assert.match(box.innerHTML, /&lt;script&gt;\.js/);
  assert.match(box.innerHTML, /codex t:1, claude t:2/);
  assert.match(box.innerHTML, /다른 작업 폴더/);
});

test('an old response cannot restore a warning after changing folders', async () => {
  let finish;
  const { box, window } = fixture(() => new Promise(resolve => { finish = resolve; }));
  const first = window.showEditOverlaps(box, '/old');
  const old = finish;
  const second = window.showEditOverlaps(box, '/new');
  finish({ overlaps: [] });
  await second;
  old({ overlaps });
  await first;
  assert.equal(box.hidden, true);
  assert.equal(box.innerHTML, '');
});
