'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const crypto = require('node:crypto');
const { createSessionRelayManager, fromBase64Url } = require('../session-relay');

test('E2EE relay-worker suggestion queue encrypts viewer suggestions, enforces writeToken, dismisses, and caps at 20', async () => {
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
    RELAY_SECRET: 'tok',
    SHARE_ROOMS: { idFromName: (n) => n, get: (id) => makeStub(id) },
  };
  const fakeFetcher = async (url, opts = {}) => workerMod.handleWorkerRequest(new Request(url, opts), env);
  const storeMap = new Map();
  const mockStore = {
    get: (id) => storeMap.get(id) || null,
    upsert: (rec) => { storeMap.set(rec.id, rec); return rec; },
    remove: (id) => storeMap.delete(id),
  };

  const mgr = createSessionRelayManager({ store: mockStore, fetcher: fakeFetcher, pollMs: 60_000 });
  const share = await mgr.startLiveRelay({
    sessionKey: 'term:1',
    relayUrl: 'https://relay.test',
    relaySecret: 'tok',
    ttlMinutes: 10,
    collectPayload: async () => ({ title: 'Live', agent: 'codex', messages: [{ role: 'user', text: 'hi' }] }),
  });

  // Viewer encrypts suggestion using Web Crypto AES-GCM from URL fragment #k=
  const keyB64 = new URL(share.viewUrl).hash.slice(3);
  const webKey = await globalThis.crypto.subtle.importKey('raw', fromBase64Url(keyB64), { name: 'AES-GCM' }, false, ['encrypt']);
  const encryptWithWebCrypto = async (obj) => {
    const iv = crypto.randomBytes(12);
    const ct = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, webKey, new TextEncoder().encode(JSON.stringify(obj)));
    return { iv: Buffer.from(iv).toString('base64'), ciphertext: Buffer.from(ct).toString('base64') };
  };

  const encSug = await encryptWithWebCrypto({ author: 'Alice', text: 'Please check sk-1234567890abcdefghijklmnop', at: Date.now() });
  const postRes = await fakeFetcher(`https://relay.test/api/rooms/${share.roomId}/suggest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(encSug),
  });
  assert.equal(postRes.status, 201);

  // Unauthorized GET /suggestions rejected
  const unauth = await fakeFetcher(`https://relay.test/api/rooms/${share.roomId}/suggestions`);
  assert.equal(unauth.status, 401);

  // Host fetches & decrypts cleanly (and redacts secret defensively!)
  const list = await mgr.fetchSuggestions(share.id);
  assert.equal(list.length, 1);
  assert.equal(list[0].author, 'Alice');
  assert.ok(!list[0].text.includes('sk-1234567890'));

  // Dismiss deletes suggestion
  await mgr.dismissSuggestion(share.id, list[0].id);
  assert.equal((await mgr.fetchSuggestions(share.id)).length, 0);

  // Max 20 suggestions cap enforced
  for (let i = 0; i < 20; i++) {
    const r = await fakeFetcher(`https://relay.test/api/rooms/${share.roomId}/suggest`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(await encryptWithWebCrypto({ author: 'u', text: `m${i}` })),
    });
    assert.equal(r.status, 201);
  }
  const over = await fakeFetcher(`https://relay.test/api/rooms/${share.roomId}/suggest`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(await encryptWithWebCrypto({ author: 'u', text: 'overflow' })),
  });
  assert.equal(over.status, 429);

  mgr.stopAll();
});
