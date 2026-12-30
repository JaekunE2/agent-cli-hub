'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

function signHmac(rawBody, secret) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-triggers-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  const { api, port, stop } = await require('./native-server-fixture.cjs')(dir, key);
  const base = 'http://127.0.0.1:' + port;

  const post = (route, body, extraHeaders = {}) =>
    api(route, {
      method: 'POST',
      headers: { 'x-token': key, 'content-type': 'application/json', ...extraHeaders },
      body: JSON.stringify(body),
    });

  const webhook = (id, rawBody, headers = {}) =>
    fetch(`${base}/api/triggers/webhook/${id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: rawBody,
    });

  try {
    // 1. POST /api/triggers/rules local-only 403 with x-forwarded-for
    const proxyRes = await post(
      'triggers/rules',
      { name: 'Remote Blocked', source: 'github', repoCwd: dir },
      { 'x-forwarded-for': '10.0.0.2' },
    );
    assert.equal(proxyRes.status, 403);

    // 2. Valid creation returns secret once; GET /api/triggers/rules hides secret (hasSecret: true)
    const createRes = await post('triggers/rules', {
      name: 'Issue Filter',
      source: 'github',
      matchText: 'urgent-needle',
      repoCwd: dir,
      agent: 'codex',
      useWorktree: false,
      promptTemplate: 'Analyze this issue.',
    });
    assert.equal(createRes.status, 200);
    const created = await createRes.json();
    assert.equal(created.ok, true);
    assert.equal(typeof created.secret, 'string');
    assert.ok(created.secret.length >= 32);
    assert.equal(created.rule.secret, undefined);
    assert.equal(created.rule.hasSecret, true);
    const ruleId = created.rule.id;
    const secret = created.secret;

    const listRes = await api('triggers/rules');
    assert.equal(listRes.status, 200);
    const listed = await listRes.json();
    assert.equal(listed.ok, true);
    const found = listed.rules.find((r) => r.id === ruleId);
    assert.ok(found);
    assert.equal(found.secret, undefined);
    assert.equal(found.hasSecret, true);

    // 3. POST /api/triggers/test dry-run returns {ok:true, triggered:false, dryRun:true, event, prompt}
    const testRes = await post('triggers/test', {
      ruleId,
      payload: {
        issue: {
          title: 'urgent-needle build broken',
          body: 'Token sk-abcdefghijklmnopqrst',
          user: { login: 'tester' },
        },
      },
    });
    assert.equal(testRes.status, 200);
    const tested = await testRes.json();
    assert.equal(tested.ok, true);
    assert.equal(tested.triggered, false);
    assert.equal(tested.dryRun, true);
    assert.equal(tested.event.title, 'urgent-needle build broken');
    assert.equal(tested.event.author, 'tester');
    assert.equal(typeof tested.prompt, 'string');
    assert.ok(tested.prompt.includes('<external_event_data>'));
    assert.ok(!tested.prompt.includes('sk-abcdefghijklmnopqrst'));

    // 4a. Webhook without x-token and invalid signature -> 401 + rejected log entry
    const badRaw = JSON.stringify({ issue: { title: 'urgent-needle', body: 'bad sig' } });
    const badSigRes = await webhook(ruleId, badRaw, {
      'x-hub-signature-256': 'sha256=' + '0'.repeat(64),
    });
    assert.equal(badSigRes.status, 401);

    const logsRes = await api('triggers/logs');
    assert.equal(logsRes.status, 200);
    const logs = await logsRes.json();
    assert.equal(logs.ok, true);
    assert.ok(
      logs.logs.some((entry) => entry.ruleId === ruleId && entry.status === 'rejected'),
      'expected rejected log entry for invalid signature',
    );

    // 4b. Webhook without x-token and valid HMAC-SHA256 with filter mismatch -> 200 triggered: false
    const missRaw = JSON.stringify({ issue: { title: 'harmless note', body: 'no match here' } });
    const missRes = await webhook(ruleId, missRaw, {
      'x-hub-signature-256': signHmac(missRaw, secret),
    });
    assert.equal(missRes.status, 200);
    const missed = await missRes.json();
    assert.equal(missed.ok, true);
    assert.equal(missed.triggered, false);
    assert.equal(missed.reason, 'filter mismatch');

    // 4c. Slack rule url_verification with valid HMAC -> 200 {challenge}
    const slackCreateRes = await post('triggers/rules', {
      name: 'Slack Verify Rule',
      source: 'slack',
      repoCwd: dir,
      useWorktree: false,
    });
    assert.equal(slackCreateRes.status, 200);
    const slackCreated = await slackCreateRes.json();
    const slackId = slackCreated.rule.id;
    const slackSecret = slackCreated.secret;

    const challengeRaw = JSON.stringify({
      type: 'url_verification',
      challenge: 'hub-challenge-42',
    });
    const challengeRes = await webhook(slackId, challengeRaw, {
      'x-hub-signature-256': signHmac(challengeRaw, slackSecret),
    });
    assert.equal(challengeRes.status, 200);
    const challenged = await challengeRes.json();
    assert.deepEqual(challenged, { challenge: 'hub-challenge-42' });

    // 5. DELETE /api/triggers/rules?id=<id> -> 200 {ok:true}, second delete -> 404 {ok:false}
    const del1 = await api(`triggers/rules?id=${encodeURIComponent(ruleId)}`, { method: 'DELETE' });
    assert.equal(del1.status, 200);
    assert.deepEqual(await del1.json(), { ok: true });

    const del2 = await api(`triggers/rules?id=${encodeURIComponent(ruleId)}`, { method: 'DELETE' });
    assert.equal(del2.status, 404);
    assert.deepEqual(await del2.json(), { ok: false });

    const delSlack = await api(`triggers/rules?id=${encodeURIComponent(slackId)}`, { method: 'DELETE' });
    assert.equal(delSlack.status, 200);

    console.log('Native external triggers checks passed');
  } finally {
    await stop(true);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
