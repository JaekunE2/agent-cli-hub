'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fixture = require('./schedule-app-fixture');

test('each run survives overwrite, deletion and rotation without exposing paths', async t => {
  const { run, get, file, mod, runsFile, root } = fixture(t);
  const first = await run(f => { fs.writeFileSync(f, 'one'); return ''; });
  const second = await run(f => { fs.writeFileSync(f, 'second'); return ''; });
  fs.unlinkSync(file);
  assert.equal(mod.loadRuns().demo.length, 2);
  fs.unlinkSync(runsFile);
  const url = '/job/runs/' + first.id + '/result';
  const res = await get(url);
  assert.equal(res.code, 200);
  assert.match(res.headers['content-security-policy'], /^sandbox /);
  assert.match(String(res.body), /^one/);
  assert.match(String((await get('/job/runs/' + second.id + '/result')).body), /^second/);
  assert.equal((await get(url, false)).code, 403);
  assert.equal((await get(url, true, false)).code, 401);
  assert.equal((await get(url.replace('job', 'other'))).code, 404);
  const page = (await get('/job/runs')).body;
  assert.equal(page.items[0].appOutputStatus, 'archived');
  assert.ok(page.items.every(r => r.hasAppOutput && Date.parse(r.appOutputExpiresAt)));
  assert.ok(!JSON.stringify(page).includes(JSON.stringify(root).slice(1, -1)));
  assert.equal((await get('')).body.items[0].lastRun.hasAppOutput, true);
  assert.equal((await get('/job/runs', false)).body.items[0].appOutputStatus, undefined);
});

test('archives require the original registration, action, output policy and intact bytes', async t => {
  const { run, get, mod, save, app } = fixture(t);
  const r = await run(f => { fs.writeFileSync(f, 'original'); return ''; });
  const url = '/job/runs/' + r.id + '/result';
  const archived = mod.scheduleOutputs([r]).get(r.id);
  for (const replacement of [[], [{ ...app, actions: [] }], [{ ...app, createdAt: 'new' }],
    [{ ...app, outputs: { viewDir: 'views', viewGlob: '*.txt' } }]]) {
    save(...replacement);
    assert.equal((await get(url)).code, 404);
  }
  save(app);
  assert.equal(mod.scheduleOutputs([{ ...r, id: 'other' }]).size, 0);
  fs.writeFileSync(archived, 'tampered');
  assert.equal((await get(url)).code, 404);
  fs.unlinkSync(archived);
  assert.equal((await get('/job/runs')).body.items[0].appOutputStatus, 'evicted');
});
