'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSessionShareService, sanitizeShareText, renderShareHtml, extractGistId } = require('../session-share');
const { encryptPayload, decryptPayload, toBase64Url, fromBase64Url, normalizeRelayUrl, createSessionRelayManager } = require('../session-relay');

test('session-share redacts secrets, masks personal paths, escapes XSS, and never passes --public to gh gist', async () => {
  const hubTok = 'hub-super-secret-token-1234567890';
  const raw = [
    'key=sk-ant-api03-abcdefghijklmnopqrstuvwx',
    'gh=ghp_1234567890abcdefghijklmnopqrst',
    'google=AIzaSyD1234567890abcdefghijklmnopqrstuv',
    `hub=${hubTok}`,
    `path=${path.join(os.homedir(), 'secret', 'file.js')}`,
    '-----BEGIN RSA PRIVATE KEY-----\nMIIE...\n-----END RSA PRIVATE KEY-----',
  ].join('\n');
  const clean = sanitizeShareText(raw, { extraSecrets: [hubTok], maskPaths: true });
  assert.ok(!clean.includes('sk-ant-api03-'));
  assert.ok(!clean.includes('ghp_1234567890'));
  assert.ok(!clean.includes('AIzaSyD1234567890'));
  assert.ok(!clean.includes(hubTok));
  assert.ok(!clean.includes('BEGIN RSA PRIVATE KEY'));
  assert.ok(!clean.includes(os.homedir()));

  const html = renderShareHtml({
    title: '<script>alert(1)</script>',
    agent: 'codex',
    messageCount: 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [{ role: 'user', text: '<img src=x onerror=alert(1)> [ok](https://example.com) [bad](javascript:alert(1))' }],
  });
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('href="https://example.com"'));
  assert.ok(!html.includes('href="javascript:'));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-share-gist-'));
  const calls = [];
  try {
    const svc = createSessionShareService({
      storeFile: path.join(dir, 'shares.json'),
      run: async (cmd, args) => {
        calls.push([cmd, args]);
        if (args[1] === 'create') return { stdout: 'https://gist.github.com/user/0123456789abcdef0123456789abcdef\n' };
        return { stdout: '' };
      },
    });
    const payload = svc.sanitizePayload({ title: 'Demo', agent: 'claude', messages: [{ role: 'user', text: 'hi' }] });
    const rec = await svc.publishGist({ sessionKey: 'term:1', payload });
    assert.equal(rec.gistId, '0123456789abcdef0123456789abcdef');
    assert.ok(!calls[0][1].includes('--public'), 'must create Secret Gist only');
    await svc.updateGist(rec.id, payload);
    assert.equal(calls[1][1][1], 'edit');
    await svc.deleteGist(rec.id);
    assert.equal(calls[2][1][1], 'delete');
    assert.equal(svc.store.list().length, 0);
    assert.equal(extractGistId('https://gist.github.com/abc/0123456789abcdef01234567'), '0123456789abcdef01234567');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('E2EE AES-256-GCM payload encrypted by Node decrypts cleanly with Web Crypto subtle.decrypt', async () => {
  const keyBuf = crypto.randomBytes(32);
  const sample = { title: '라이브 테스트', agent: 'claude', messages: [{ role: 'user', text: '안녕하세요 E2EE!' }] };
  const frame = encryptPayload(sample, keyBuf);

  // Round-trip via Node helper
  assert.deepEqual(decryptPayload(frame, keyBuf), sample);

  // Round-trip via Web Crypto API (identical to relay-worker browser viewer!)
  const b64url = toBase64Url(keyBuf);
  const rawKey = fromBase64Url(b64url);
  const webKey = await globalThis.crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['decrypt']);
  const iv = Buffer.from(frame.iv, 'base64');
  const ct = Buffer.from(frame.ciphertext, 'base64');
  const pt = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, webKey, ct);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(pt)), sample);

  assert.throws(() => normalizeRelayUrl('http://example.com/relay'));
  assert.equal(normalizeRelayUrl('https://relay.example.com/'), 'https://relay.example.com');
  assert.equal(normalizeRelayUrl('http://127.0.0.1:8787/'), 'http://127.0.0.1:8787');
});

test('relay-worker handleWorkerRequest + ShareRoom enforces writeToken, stores ciphertext, and revokes cleanly', async () => {
  const workerMod = await import('../../relay-worker/src/index.js');
  const rooms = new Map();
  const makeStub = (id) => {
    if (!rooms.has(id)) {
      const kv = new Map();
      const storage = {
        get: async (k) => kv.get(k),
        put: async (k, v) => { kv.set(k, v); },
        deleteAll: async () => { kv.clear(); },
        setAlarm: async () => {},
        deleteAlarm: async () => {},
      };
      rooms.set(id, new workerMod.ShareRoom({ storage }));
    }
    return rooms.get(id);
  };
  const env = {
    RELAY_SECRET: 's3cr3t',
    SHARE_ROOMS: {
      idFromName: (name) => name,
      get: (id) => makeStub(id),
    },
  };

  // Missing RELAY_SECRET -> 403
  const rBad = await workerMod.handleWorkerRequest(new Request('https://relay.test/api/rooms', { method: 'POST' }), env);
  assert.equal(rBad.status, 403);

  // Full Hub relayManager lifecycle backed by handleWorkerRequest
  const fakeFetcher = async (url, opts = {}) => workerMod.handleWorkerRequest(new Request(url, opts), env);
  const storeMap = new Map();
  const mockStore = {
    get: (id) => storeMap.get(id) || null,
    upsert: (rec) => { storeMap.set(rec.id, rec); return rec; },
    remove: (id) => storeMap.delete(id),
  };
  const mgr = createSessionRelayManager({ store: mockStore, fetcher: fakeFetcher, pollMs: 60_000 });
  const share = await mgr.startLiveRelay({
    sessionKey: 'term:99',
    relayUrl: 'https://relay.test',
    relaySecret: 's3cr3t',
    ttlMinutes: 10,
    collectPayload: async () => ({ title: 'Live', agent: 'codex', messages: [{ role: 'user', text: 'secret-text' }] }),
  });
  assert.ok(share.viewUrl.startsWith('https://relay.test/s/'));
  assert.ok(share.viewUrl.includes('#k='));
  assert.equal(share.writeToken, undefined, 'public record must omit writeToken');

  // Viewer fetches ciphertext (server never sees plaintext!)
  const latestRes = await workerMod.handleWorkerRequest(new Request(`https://relay.test/api/rooms/${share.roomId}/latest`), env);
  const latestText = await latestRes.text();
  assert.ok(!latestText.includes('secret-text'), 'relay must only hold ciphertext');
  const latestJson = JSON.parse(latestText);
  const keyB64 = new URL(share.viewUrl).hash.slice(3);
  const decrypted = decryptPayload(latestJson.latest, fromBase64Url(keyB64));
  assert.equal(decrypted.messages[0].text, 'secret-text');

  // Unauthorized push rejected
  const unauthRes = await workerMod.handleWorkerRequest(new Request(`https://relay.test/api/rooms/${share.roomId}/push`, {
    method: 'POST',
    headers: { Authorization: 'Bearer wrong', 'Content-Type': 'application/json' },
    body: JSON.stringify({ iv: 'a', ciphertext: 'b' }),
  }), env);
  assert.equal(unauthRes.status, 401);

  // Stop & revoke wipes room
  await mgr.stopLiveRelay(share.id);
  const afterStop = await workerMod.handleWorkerRequest(new Request(`https://relay.test/api/rooms/${share.roomId}/latest`), env);
  assert.equal(afterStop.status, 410);
  mgr.stopAll();
});
