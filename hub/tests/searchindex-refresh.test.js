'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SearchIndex } = require('../searchindex');

test('a partial directory scan keeps existing indexed history', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-index-reconcile-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const index = new SearchIndex(root, null, []);
  index.docs.clear();
  index.save = () => {};
  index.docs.set('prior', { file: path.join(root, 'not-discovered.jsonl') });
  index.listFilesAsync = async incomplete => { incomplete(); return []; };
  await index.refresh();
  assert.equal(index.docs.has('prior'), true);
  index.listFilesAsync = async () => [];
  await index.refresh();
  assert.equal(index.docs.has('prior'), false);
});

test('one changed transcript is updated without a full index refresh', { timeout: 5000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-index-watcher-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  fs.mkdirSync(project);
  const file = path.join(project, 'one.jsonl');
  const index = new SearchIndex(root, null, []);
  index.save = () => {};
  index.refresh = () => assert.fail('filesystem updates should be targeted');
  const notified = new Promise((resolve, reject) => {
    // The watcher and its debounce timer are intentionally unref'd.
    const timer = setTimeout(() => reject(new Error('No transcript event')), 4500);
    t.after(() => clearTimeout(timer));
    const close = index.watchFiles(resolve)();
    t.after(close);
  });
  fs.writeFileSync(file, '{}\n');
  fs.appendFileSync(file, '{}\n');
  assert.equal(await notified, 'one');
  assert.equal(index.get('one').file, file);
});
