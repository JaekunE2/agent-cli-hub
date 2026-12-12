'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { appFailure } = require('../schedule-app-failure');
const { finish } = require('../schedule-runs');
const fixture = require('./schedule-app-fixture');

test('failed runs only propagate fixed causes and next steps', async t => {
  const { run, get, mod } = fixture(t);
  for (const [message, expected] of [['HTTP 429', /한도/], ['Please log in', /로그인/],
    ['EACCES', /권한/], ['ENOENT', /설치/], ['ETIMEDOUT', /네트워크/], ['other', /입력 파일/]]) {
    const r = await run(() => { throw new Error(message + ' private-marker'); });
    assert.equal(r.reason, 'APP_FAILED');
    assert.match(r.errorSummary, expected);
    const row = { targetSnapshot: r.targetSnapshot };
    finish(row, r.status, r.reason, Date.now(), r);
    assert.equal(row.errorSummary, r.errorSummary);
    assert.doesNotMatch(JSON.stringify(row), /private-marker/);
    r.errorSummary = '';
    const history = (await get('/job/runs')).body;
    assert.match(history.items.find(item => item.id === r.id).errorSummary, expected);
    assert.doesNotMatch(JSON.stringify(history), /private-marker/);
  }
  assert.match(appFailure({ stdout: 'quota exceeded' }), /한도/);
  assert.match(appFailure({ reason: 'TIMEOUT', stderr: '429' }), /제한 시간/);
  assert.equal((await get('/job/runs', false)).body.items[0].errorSummary, undefined);
  const url = new URL('http://localhost/api/apps/demo/runs');
  await mod.handle(url.pathname, url, { method: 'GET' }, null, (_, result) => {
    assert.doesNotMatch(JSON.stringify(result), /private-marker/);
    assert.equal(result.appOutputRetention.days, 30);
  });
});
