'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-gdrive-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  const { api, port, stop } = await require('./native-server-fixture.cjs')(dir, key);

  const post = (route, body = {}, extraHeaders = {}) =>
    api(route, {
      method: 'POST',
      headers: { 'x-token': key, 'content-type': 'application/json', ...extraHeaders },
      body: JSON.stringify(body),
    });

  const clientFile = path.join(dir, 'data', 'secrets', 'google-oauth-client.json');
  const noteFile = path.join(dir, 'artifact.md');
  fs.writeFileSync(noteFile, '# Drive test artifact\n', 'utf8');

  try {
    // 1. Initial GET /api/drive/status -> configured: false, connected: false
    const initRes = await api('drive/status');
    assert.equal(initRes.status, 200);
    const init = await initRes.json();
    assert.equal(init.configured, false);
    assert.equal(init.connected, false);
    assert.equal(init.account, null);

    // 2. GET /api/drive/auth without client file -> 400 NOT_CONFIGURED
    const unconfAuth = await api('drive/auth');
    assert.equal(unconfAuth.status, 400);
    const unconfBody = await unconfAuth.json();
    assert.equal(unconfBody.code, 'NOT_CONFIGURED');

    // 3. Seed OAuth client file and verify status + auth URL
    fs.mkdirSync(path.dirname(clientFile), { recursive: true });
    fs.writeFileSync(
      clientFile,
      JSON.stringify({
        installed: {
          client_id: 'test-drive-client-id',
          client_secret: 'test-drive-client-secret',
        },
      }),
      'utf8',
    );
    const confStatus = await (await api('drive/status')).json();
    assert.equal(confStatus.configured, true);
    assert.equal(confStatus.connected, false);

    const authRes = await api('drive/auth');
    assert.equal(authRes.status, 200);
    const authBody = await authRes.json();
    const authUrl = new URL(authBody.url);
    assert.equal(authUrl.origin, 'https://accounts.google.com');
    assert.equal(authUrl.searchParams.get('client_id'), 'test-drive-client-id');
    assert.equal(authUrl.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.file');
    assert.ok(authUrl.searchParams.get('state'));

    // 4. POST /api/drive/upload without token -> 401 NOT_CONNECTED
    const unconnUpload = await post('drive/upload', { path: noteFile });
    assert.equal(unconnUpload.status, 401);
    const unconnUploadBody = await unconnUpload.json();
    assert.equal(unconnUploadBody.code, 'NOT_CONNECTED');

    // 5. Proxy header on POST /api/drive/disconnect and POST /api/drive/upload -> 403
    const proxyDisconnect = await post('drive/disconnect', {}, { 'x-forwarded-for': '10.0.0.2' });
    assert.equal(proxyDisconnect.status, 403);
    const proxyUpload = await post(
      'drive/upload',
      { path: noteFile },
      { 'x-forwarded-for': '10.0.0.2' },
    );
    assert.equal(proxyUpload.status, 403);

    // 6. OAuth callback without x-token: error=access_denied and bad state -> 400 HTML
    const rawBase = `http://127.0.0.1:${port}`;
    const cancelRes = await fetch(`${rawBase}/api/drive/google/callback?error=access_denied`);
    assert.equal(cancelRes.status, 400);
    assert.match(cancelRes.headers.get('content-type') || '', /text\/html/i);
    const cancelHtml = await cancelRes.text();
    assert.match(cancelHtml, /취소|cancelled|canceled/i);

    const badStateRes = await fetch(
      `${rawBase}/api/drive/google/callback?code=dummy&state=invalid-state`,
    );
    assert.equal(badStateRes.status, 400);
    assert.match(badStateRes.headers.get('content-type') || '', /text\/html/i);

    // 7. POST /api/drive/disconnect -> 200 { ok: true }
    const discRes = await post('drive/disconnect');
    assert.equal(discRes.status, 200);
    const discBody = await discRes.json();
    assert.deepEqual(discBody, { ok: true });

    console.log('Native Google Drive status, auth, upload guard, proxy guard, callback and disconnect checks passed');
  } finally {
    await stop(true);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
