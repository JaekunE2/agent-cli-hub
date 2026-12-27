'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const artifacts = require('../artifacts');

test('file actions use the socket peer, not the browser hostname alone', () => {
  const host = (remoteAddress,localAddress,host,headers={}) => artifacts.onHostDevice({
    socket:{remoteAddress,localAddress,localPort:7777}, headers:{host,...headers}
  });
  assert.equal(host('127.0.0.1','127.0.0.1','localhost:7777'),true);
  assert.equal(host('::1','::1','[::1]:7777'),true);
  assert.equal(host('::ffff:192.168.0.7','192.168.0.7','192.168.0.7:7777'),true);
  assert.equal(host('100.64.1.2','100.64.1.2','100.64.1.2:7777'),true);
  assert.equal(host('192.168.0.8','192.168.0.7','192.168.0.7:7777'),false);
  assert.equal(host('192.168.0.8','192.168.0.7','localhost:7777'),false);
  assert.equal(host('127.0.0.1','127.0.0.1','localhost:7777',{'x-forwarded-for':'192.168.0.8'}),false);
  assert.equal(host('127.0.0.1','127.0.0.1','remote.example'),false);
});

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

  const sibling = index.get('sess-b').msgs[0];
  sibling.text = 'removed reference';
  assert.ok((await store.list('sess-a', { fresh: true })).some(x => x.path === otherReport),
    'editing the same message invalidates cached sibling paths');
  sibling.text = `Created ${otherReport}`;
  assert.ok(!(await store.list('sess-a', { fresh: true })).some(x => x.path === otherReport));
});

test('a bare program path stays available as a reference, not a deliverable', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-reference-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir, 'agent-cli-hub.exe');
  fs.writeFileSync(file,'test');
  const doc = { cwd:dir, offset:1, msgs:[{role:'assistant',text:'`'+file+'`',ts:new Date().toISOString()}] };
  const index = new Map([['session',doc]]);
  index.updateFile = async()=>{};
  const store = artifacts({dir,index});
  const get = async () => (await store.list('session')).find(it=>it.name==='agent-cli-hub.exe');
  assert.equal((await get())?.main,false);
  doc.msgs.push({role:'assistant',text:'Created '+file,ts:new Date().toISOString()});
  doc.offset++;
  assert.equal((await get())?.main,true);
});

test('a pending artifact stat does not block the event loop or reorder results', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-stat-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = Array.from({ length: 12 }, (_, i) => path.join(dir, 'report' + i + '.pdf'));
  const index = new Map([['session', { cwd: dir, msgs: files.map(file => ({ text: '`' + file + '`' })) }]]);
  index.updateFile = async () => {};
  const store = artifacts({ dir, index, terms: new Map(), termSessionId: () => '' });
  let active = 0, peak = 0;
  const stat = fs.promises.stat;
  t.mock.method(fs.promises, 'stat', async file => {
    if (!files.includes(file)) return stat(file);
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    throw Object.assign(new Error('missing'), { code: 'ENOENT' });
  });
  const missing = [];
  await store.list('session', { missing });
  assert.ok(peak > 0 && peak <= 8);
  assert.deepEqual(missing.map(x => x.path), files);
});
