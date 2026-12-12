'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const artifacts = require('../artifacts');

test('includes .exe deliverables as main artifacts and isolates workspace scans per session', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-art-iso-'));
  const cwd = path.join(dir, 'proj');
  const distDir = path.join(cwd, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  const exe = path.join(distDir, 'KmBridge.exe');
  const noiseExe = path.join(distDir, 'apphost.exe');
  const otherReport = path.join(cwd, 'other-session.md');
  const laterReport = path.join(cwd, 'later-session.md');

  const now = Date.now();
  fs.writeFileSync(exe, 'mz');
  fs.writeFileSync(noiseExe, 'mz');
  fs.writeFileSync(otherReport, '# other');
  fs.writeFileSync(laterReport, '# later');

  fs.utimesSync(exe, new Date(now - 60_000), new Date(now - 60_000));
  fs.utimesSync(noiseExe, new Date(now - 60_000), new Date(now - 60_000));
  fs.utimesSync(otherReport, new Date(now - 60_000), new Date(now - 60_000));
  fs.utimesSync(laterReport, new Date(now + 120_000), new Date(now + 120_000));

  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const index = new Map([
    ['sess-a', {
      sessionId: 'sess-a',
      cwd,
      file: path.join(dir, 'a.jsonl'),
      offset: 1,
      mtime: now - 30_000,
      msgs: [{ role: 'user', ts: new Date(now - 120_000).toISOString(), text: 'build it' }],
    }],
    ['sess-b', {
      sessionId: 'sess-b',
      cwd,
      file: path.join(dir, 'b.jsonl'),
      offset: 1,
      mtime: now,
      msgs: [{ role: 'assistant', ts: new Date(now - 50_000).toISOString(), text: `Created ${otherReport}` }],
    }],
  ]);
  index.updateFile = async () => {};

  const store = artifacts({ dir, index, terms: new Map(), termSessionId: () => '' });
  const itemsA = await store.list('sess-a');
  const pathsA = itemsA.map(x => x.path);

  assert.ok(pathsA.includes(exe), 'dist/KmBridge.exe should be discovered');
  assert.equal(itemsA.find(x => x.path === exe)?.main, true, '.exe should be classified as main');
  assert.ok(!pathsA.includes(noiseExe), 'apphost.exe should be excluded');
  assert.ok(!pathsA.includes(otherReport), 'sibling session transcript file should not bleed into sess-a');
  assert.ok(!pathsA.includes(laterReport), 'file modified after sess-a ended should not be included');
});
