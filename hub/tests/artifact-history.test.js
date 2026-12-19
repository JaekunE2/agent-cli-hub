'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const artifacts = require('../artifacts');

test('File check does not pin. Historical links remain distinguishable after changes and moves', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-history-'));
  const file = path.join(dir, '보고서 1.md');
  const moved = path.join(dir, '보고서 2.md');
  t.after(() => {
    for (const f of [file,moved,path.join(dir,'artifacts-store.json')]) if (fs.existsSync(f)) fs.unlinkSync(f);
    fs.rmdirSync(dir);
  });
  fs.writeFileSync(file, 'first');
  const store = artifacts({dir,index:new Map()});
  async function call(action = '', name = file) {
    const url = new URL('http://localhost/api/artifacts' + action + '?session=first&details=1&fresh=1');
    let result;
    await store.handle(url.pathname, url, {method:action.startsWith('/') ? 'POST' : 'GET'}, null,
      async () => ({session:'first',path:name}), (status,body) => {result = {status,...body};});
    return result;
  }
  assert.equal((await call('/check','relative.txt')).status,400);
  assert.equal((await call('/check',dir)).status,400);
  assert.equal((await call('/check',moved)).status,400);
  assert.equal((await call('/check')).name,path.basename(file));
  assert.equal((await call()).items.length,0);
  assert.equal((await call('/add')).status,200);
  const [first] = (await call()).items;
  assert.ok(first.linkedAt && first.createdAt);
  const later = new Date(first.linkedAt + 4000);
  fs.utimesSync(file,later,later);
  const [current] = (await call()).items;
  assert.equal(first.linkedAt,current.linkedAt);
  assert.ok(current.mtime > current.linkedAt);
  fs.renameSync(file,moved);
  const after = await call();
  assert.equal(after.items.length,0);
  assert.equal(after.missing[0].path,file);
  assert.equal(after.missing[0].linkedAt,first.linkedAt);
  assert.deepEqual(await store.list('second'),[]);
});
