'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-google-benefits-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ antigravity: true }));
  fs.writeFileSync(path.join(dir, 'agy-quota.json'), JSON.stringify({ account: 'user@example.test', groups: [] }));
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'google-benefits.json'), '{}');

  const { api, stop } = await require('./native-server-fixture.cjs')(dir, key);

  const post = (route, body = {}, extraHeaders = {}) =>
    api(route, {
      method: 'POST',
      headers: { 'x-token': key, 'content-type': 'application/json', ...extraHeaders },
      body: JSON.stringify(body),
    });

  try {
    // 1. POST /api/agy/benefits/adc validation errors -> 400
    const badEmailRes = await post('agy/benefits/adc', {
      email: '../bad@example.test',
      content: { client_id: 'cid', refresh_token: 'rt' },
    });
    assert.equal(badEmailRes.status, 400);

    const missingRtRes = await post('agy/benefits/adc', {
      email: 'user@example.test',
      content: { client_id: 'cid' },
    });
    assert.equal(missingRtRes.status, 400);

    // 2. Valid ADC JSON -> 200, writes data/google-profiles/<email>/adc.json, reflected in GET /api/agy/benefits
    const validRes = await post('agy/benefits/adc', {
      email: 'User@Example.Test',
      content: JSON.stringify({
        client_id: 'sample-client-id',
        client_secret: 'sample-client-secret',
        refresh_token: 'sample-refresh-token',
      }),
    });
    assert.equal(validRes.status, 200);
    const validBody = await validRes.json();
    assert.equal(validBody.ok, true);
    assert.equal(validBody.config.adcConfigured, true);

    const adcFile = path.join(dir, 'data', 'google-profiles', 'user@example.test', 'adc.json');
    assert.equal(fs.existsSync(adcFile), true);
    const stored = JSON.parse(fs.readFileSync(adcFile, 'utf8'));
    assert.equal(stored.client_id, 'sample-client-id');
    assert.equal(stored.refresh_token, 'sample-refresh-token');

    const getRes = await api('agy/benefits?email=user@example.test');
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.ok, true);
    assert.equal(getBody.accounts['user@example.test'].config.adcConfigured, true);

    // 3. POST /api/agy/benefits/install with unknown tool -> 400
    const badInstallRes = await post('agy/benefits/install', { tool: 'badtool' });
    assert.equal(badInstallRes.status, 400);

    // 4. POST /api/agy/benefits/connect with unknown target -> 400
    const badConnectRes = await post('agy/benefits/connect', {
      email: 'user@example.test',
      target: 'other',
    });
    assert.equal(badConnectRes.status, 400);

    // 5. POST /api/agy/benefits/colab-code with unknown flowId -> 400
    const badCodeRes = await post('agy/benefits/colab-code', {
      flowId: 'colab-missing-id',
      code: 'dummy-code',
    });
    assert.equal(badCodeRes.status, 400);

    // 6. Remote/non-local header (x-real-ip) -> 403 on all 4 POST routes
    const remoteHeaders = { 'x-real-ip': '192.0.2.1' };
    for (const [route, payload] of [
      ['agy/benefits/adc', { email: 'user@example.test', content: { client_id: 'c', refresh_token: 'r' } }],
      ['agy/benefits/install', { tool: 'colab' }],
      ['agy/benefits/connect', { email: 'user@example.test', target: 'colab' }],
      ['agy/benefits/colab-code', { flowId: 'x', code: 'y' }],
    ]) {
      const r = await post(route, payload, remoteHeaders);
      assert.equal(r.status, 403, `expected 403 for remote ${route}, got ${r.status}`);
    }

    console.log('Native google benefits checks passed');
  } finally {
    await stop(true);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
