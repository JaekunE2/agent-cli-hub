'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const { createArtifactReviews } = require('../artifact-reviews');
const { handoffChanges } = require('../handoff-changes');
const { reviewRegion } = require('../artifact-review-region');

test('reads the original picker coordinates and ignores selectors added in a comment', () => {
  const message = 'request\n#1\n선택 영역 (왼쪽%, 위%, 너비%, 높이%): 15.0, 50.0, 20.1, 10.0\n코멘트: update\nHTML 요소: #wrong';
  assert.deepEqual(reviewRegion({kind:'image', message}), {rect:[15,50,20.1,10]});
  assert.equal(reviewRegion({kind:'html', message}), null);
  const point = '#2\nHTML 클릭 좌표 (왼쪽%, 위%): 5, 4\n문서 좌표 (왼쪽, 위, 너비, 높이): 20, 400, 0, 0\nHTML 요소: #apply';
  assert.deepEqual(reviewRegion({kind:'html', message:'request\n' + point + '\n코멘트: edit'}), {rect:[20,400,0,0],selector:'#apply',point:true});
});

test('area review retains both versions, waits for its reply, and links a follow-up', async t => {
  const temp = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(temp, 'hub-artifact-review-'));
  t.after(() => { assert.equal(path.dirname(fs.realpathSync(dir)), temp); fs.rmSync(dir, { recursive: true }); });
  const file = path.join(dir, 'page.html');
  fs.writeFileSync(file, '<h1>Before</h1>');
  const messages = [];
  const deps = {
    list: async sid => sid === 'session' ? [{ path: file, kind: 'html' }] : [],
    index: { get: () => ({ msgs: messages }) },
    serve: (_req, _res, snapshot) => fs.readFileSync(snapshot, 'utf8'),
  };
  const root = path.join(dir, 'reviews');
  let handle = createArtifactReviews(root, deps);
  const call = (input, id, version, session = 'session') => {
    const url = new URL('http://localhost/api/artifact-reviews');
    url.search = new URLSearchParams({ path: file, session, ...(id && { id }), ...(version && { version }) });
    return handle(url, { method: input ? 'POST' : 'GET' }, null, async () => input, (status, value) => ({ status, ...value }));
  };
  const comment = { operation: 'create', comment: 'Update heading', message: 'Update heading', targetSid: 'session' };
  const { review } = await call(comment);
  assert.equal((await call({ operation: 'sent' }, review.id)).status, 200);
  assert.equal((await call({ operation: 'capture' }, review.id)).status, 409);
  fs.writeFileSync(file, '<h1>After</h1>');
  assert.equal((await call()).items[0].state, 'pending');
  messages.push({ role: 'user', text: 'Review-ID: ' + review.id }, { role: 'assistant', text: 'Updated.' });
  assert.equal((await call()).items[0].state, 'ready');
  assert.equal((await call({ operation: 'complete' }, review.id)).review.state, 'done');
  assert.equal((await call({ operation: 'sent' }, review.id)).review.state, 'done');
  handle = createArtifactReviews(root, deps);
  fs.writeFileSync(file, '<h1>Changed again</h1>');
  assert.equal(await call(undefined, review.id, 'before'), '<h1>Before</h1>');
  assert.equal(await call(undefined, review.id, 'after'), '<h1>After</h1>');
  assert.equal((await call(undefined, review.id, 'after', 'other')).status, 404);
  const retry = await call({ ...comment, parentId: review.id });
  assert.equal(retry.review.parentId, review.id);
  assert.equal(await call(undefined, retry.review.id, 'before'), '<h1>Changed again</h1>');
});

test('handoff reads renamed and untracked paths and excludes environment files', async t => {
  const temp = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(temp, 'hub-handoff-changes-'));
  t.after(() => { assert.equal(path.dirname(fs.realpathSync(dir)), temp); fs.rmSync(dir, { recursive: true }); });
  const git = (...args) => execFileSync('git', args, { cwd: dir, windowsHide: true, stdio: 'ignore' });
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'before.txt'), 'original');
  git('add', 'before.txt');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'first');
  git('mv', 'before.txt', 'after.txt');
  fs.writeFileSync(path.join(dir, 'new file.txt'), 'new');
  fs.writeFileSync(path.join(dir, '.env.local'), 'example');
  assert.deepEqual(await handoffChanges(dir), ['R  "after.txt" ← "before.txt"', '?? "new file.txt"']);
});
