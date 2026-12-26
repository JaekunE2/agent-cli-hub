'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const packCache = require('../ui-pack-cache');
const create = require('../ui-bundle-assets');

test('restart uses only authenticated packs for the same sources and settings', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-pack-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const disk = packCache(dir, 'fixture');
  const page = {revision:'r', html:'<script src="/app.js"></script>',
    assets:new Map([['/app.js',{text:'globalThis.testValue = 123;'}]])};
  const build = () => create({cache:new Map(), gzipMin:1, log:assert.fail, disk,
    store:(key, buf, compress, gz) => ({buf,gz})})('js',page);
  const a = await build();
  const target = path.join(dir,'js.pack');
  const bytes = fs.readFileSync(target);
  const save = t.mock.method(fs.promises,'writeFile');
  assert.deepEqual(await build(), a);
  assert.equal(save.mock.callCount(), 0);
  bytes[bytes.length-1] ^= 1;
  fs.writeFileSync(target,bytes);
  assert.deepEqual(await build(), a);
  assert.equal(save.mock.callCount(), 1);
  page.assets.get('/app.js').text = 'globalThis.testValue = 456;';
  assert.match((await build()).buf.toString(), /456/);
  const entry = disk('js','s',{loader:'js'},'1');
  await entry.save(a.gz);
  await entry.save(require('node:zlib').gzipSync('obsolete'), () => false);
  assert.deepEqual(await entry.read(), a);
  assert.equal(await disk('js','s',{loader:'js'},'2').read(),undefined);
  assert.equal(await packCache(dir,'other')('js','s',{loader:'js'},'1').read(),undefined);
  assert.deepEqual(fs.readdirSync(dir),['js.pack']);
});
