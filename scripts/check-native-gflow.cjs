'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

// Minimal valid 1x1 PNG (70 bytes).
const MIN_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-gflow-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });

  const mediaDir = path.join(dir, 'uploads', 'gflow', '20261230');
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.writeFileSync(path.join(mediaDir, 'sample.png'), MIN_PNG);
  fs.writeFileSync(path.join(mediaDir, 'note.txt'), 'not media', 'utf8');

  const { api, stop } = await require('./native-server-fixture.cjs')(dir, key);

  try {
    // 1. Valid PNG returns 200, image/png, private cache-control, exact bytes.
    const okRes = await api('gflow/media?file=20261230/sample.png');
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('content-type'), 'image/png');
    const cacheControl = okRes.headers.get('cache-control') || '';
    assert.ok(cacheControl.includes('private'), `expected private cache-control, got ${cacheControl}`);
    const body = Buffer.from(await okRes.arrayBuffer());
    assert.deepEqual(body, MIN_PNG);

    // 2. Path traversal returns 400.
    const badRes = await api('gflow/media?file=../.token');
    assert.equal(badRes.status, 400);

    // 3. Missing file returns 404.
    const missRes = await api('gflow/media?file=20261230/missing.png');
    assert.equal(missRes.status, 404);

    // 4. Disallowed extension returns 403.
    const forbidRes = await api('gflow/media?file=20261230/note.txt');
    assert.equal(forbidRes.status, 403);

    console.log('Native gflow media checks passed');
  } finally {
    await stop(true);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
