'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-webhooks-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  const { api, stop } = await require('./native-server-fixture.cjs')(dir, key);

  const post = (route, body, extraHeaders = {}) =>
    api(route, {
      method: 'POST',
      headers: { 'x-token': key, 'content-type': 'application/json', ...extraHeaders },
      body: JSON.stringify(body),
    });

  const storeFile = path.join(dir, 'data/webhooks.json');

  try {
    // 1. Initial GET /api/webhooks
    const initRes = await api('webhooks');
    assert.equal(initRes.status, 200);
    const init = await initRes.json();
    assert.equal(init.ok, true);
    assert.equal(init.webhooks.enabled, false);
    assert.equal(init.webhooks.testByChannel, true);
    assert.equal(typeof init.webhooks.revision, 'string');
    assert.equal(init.webhooks.configured.slack, false);
    assert.equal(init.webhooks.configured.generic, false);
    assert.doesNotMatch(JSON.stringify(init), /hooks\.slack\.com|secret-token/);

    // 2. POST /api/webhooks saving slack + generic + hubUrl
    const saveRes = await post('webhooks', {
      revision: init.webhooks.revision,
      hubUrl: 'https://hub.example.test/?t=should-strip',
      slack: 'https://hooks.slack.com/services/T0/B0/secret-slack',
      generic: 'https://hooks.example.org/notify/secret-token',
    });
    assert.equal(saveRes.status, 200);
    const saved = await saveRes.json();
    assert.equal(saved.ok, true);
    assert.equal(saved.webhooks.enabled, true);
    assert.equal(saved.webhooks.configured.slack, true);
    assert.equal(saved.webhooks.configured.generic, true);
    assert.equal(saved.webhooks.hubUrl, 'https://hub.example.test');
    assert.notEqual(saved.webhooks.revision, init.webhooks.revision);
    assert.doesNotMatch(JSON.stringify(saved), /secret-slack|secret-token|should-strip/);
    assert.equal(fs.existsSync(storeFile), true);

    const disk = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
    assert.equal(disk.slack, 'https://hooks.slack.com/services/T0/B0/secret-slack');
    assert.equal(disk.generic, 'https://hooks.example.org/notify/secret-token');

    const getAfter = await (await api('webhooks')).json();
    assert.equal(getAfter.webhooks.enabled, true);
    assert.doesNotMatch(JSON.stringify(getAfter), /secret-slack|secret-token|should-strip/);

    // 3. Stale revision -> 409
    const staleSave = await post('webhooks', {
      revision: init.webhooks.revision,
      hubUrl: 'https://other.example.test',
    });
    assert.equal(staleSave.status, 409);

    // 4. SSRF / invalid URLs -> 400
    for (const bad of [
      { generic: 'http://hooks.example.org/notify' },
      { generic: 'https://127.0.0.1/x' },
      { generic: 'https://192.168.1.1/x' },
      { slack: 'https://evil.com/services/x' },
    ]) {
      const badRes = await post('webhooks', { revision: saved.webhooks.revision, ...bad });
      assert.equal(badRes.status, 400, `expected 400 for ${JSON.stringify(bad)}`);
    }

    // 5. Proxy header on POST /api/webhooks and POST /api/webhooks/test -> 403
    const proxySave = await post(
      'webhooks',
      { revision: saved.webhooks.revision, hubUrl: 'https://hub.example.test' },
      { 'x-forwarded-for': '10.0.0.2' },
    );
    assert.equal(proxySave.status, 403);
    const proxyTest = await post(
      'webhooks/test',
      { revision: saved.webhooks.revision, channel: 'slack' },
      { 'x-forwarded-for': '10.0.0.2' },
    );
    assert.equal(proxyTest.status, 403);

    // 6. POST /api/webhooks/test stale revision -> 409, unknown/unconfigured channel -> 400
    const staleTest = await post('webhooks/test', {
      revision: init.webhooks.revision,
      channel: 'slack',
    });
    assert.equal(staleTest.status, 409);

    for (const badChannel of ['unknown', 'discord', 'telegram']) {
      const badTest = await post('webhooks/test', {
        revision: saved.webhooks.revision,
        channel: badChannel,
      });
      assert.equal(badTest.status, 400, `expected 400 for channel ${badChannel}`);
    }

    // 7. clear_slack / clear_generic resets configured and enabled: false
    const clearRes = await post('webhooks', {
      revision: saved.webhooks.revision,
      clear_slack: true,
      clear_generic: true,
    });
    assert.equal(clearRes.status, 200);
    const cleared = await clearRes.json();
    assert.equal(cleared.ok, true);
    assert.equal(cleared.webhooks.enabled, false);
    assert.equal(cleared.webhooks.configured.slack, false);
    assert.equal(cleared.webhooks.configured.generic, false);
    assert.notEqual(cleared.webhooks.revision, saved.webhooks.revision);

    console.log('Native webhook config, SSRF, revision, proxy guard and clear checks passed');
  } finally {
    await stop(true);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
