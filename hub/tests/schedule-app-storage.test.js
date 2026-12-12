'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { prune, maxSize, lifetime, retention } = require('../schedule-app-storage');
const fixture = require('./schedule-app-fixture');

test('capacity and age reclaim only managed files', async t => {
  const { mod, run, get } = fixture(t);
  const at = Date.now();
  t.mock.method(Date, 'now', () => at);
  const first = await run(f => { fs.writeFileSync(f, 'one'); return ''; });
  const old = mod.scheduleOutputs([first]).get(first.id);
  const dir = path.dirname(old);
  const other = path.join(dir, 'other.txt');
  fs.writeFileSync(other, 'keep');
  Date.now.mock.mockImplementation(() => at + 100);
  const second = await run(f => { fs.writeFileSync(f, 'next'); return ''; });
  const recent = mod.scheduleOutputs([second]).get(second.id);
  prune(dir, retention.totalMiB * 1048576 - 4);
  assert.ok(!fs.existsSync(old) && fs.existsSync(recent));
  Date.now.mock.mockImplementation(() => at + lifetime + 100);
  assert.equal((await get('/job/runs')).body.items[0].appOutputStatus, 'expired');
  prune(dir);
  assert.deepEqual(fs.readdirSync(dir), ['other.txt']);
});

test('oversize files keep exact live matching only', async t => {
  const { mod, file, run, get } = fixture(t);
  const row = await run(f => { fs.writeFileSync(f, ''); fs.truncateSync(f, maxSize + 1); return ''; });
  assert.equal((await get('/job/runs')).body.items[0].appOutputSkipped, 'oversize');
  assert.ok(mod.scheduleOutputs([row]).has(row.id));
  fs.writeFileSync(file, 'new');
  assert.equal(mod.scheduleOutputs([row]).size, 0);
});

test('reject linked sources and redirected archive directories', async t => {
  const { mod, file, root, dir, run } = fixture(t);
  const outside = path.join(root, 'outside');
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(root, 'schedule-results'), 'junction');
  const live = await run(f => { fs.writeFileSync(f, 'ok'); return ''; });
  assert.equal(live.appOutput.archive, 'failed');
  assert.deepEqual(fs.readdirSync(outside), []);
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
  fs.symlinkSync(outside, dir, 'junction');
  const row = await run(f => { fs.writeFileSync(f, 'other'); return ''; });
  assert.equal(row.appOutput, undefined);
  assert.equal(mod.scheduleOutputs([row]).size, 0);
});
