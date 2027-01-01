'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { subtle } = crypto.webcrypto;
const startMockRelay = require('./native-share-relay.cjs');

const RAW_SECRET = 'ghp_1234567890123456789012345';
const SUG_SECRET = 'ghp_9876543210987654321098765';
const SESSION_ID = '11111111-2222-3333-4444-555555555555';
const RELAY_SECRET = 'local-test-relay-secret';

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-share-'));
  process.env.CCD_NATIVE_RELAY = '0';
  process.env.CLAUDE_CONFIG_DIR = path.join(dir, '.claude');
  process.env.NO_PROXY = '127.0.0.1,localhost';
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });

  const projDir = path.join(dir, '.claude', 'projects', 'demo-proj');
  fs.mkdirSync(projDir, { recursive: true });
  const transcriptFile = path.join(projDir, `${SESSION_ID}.jsonl`);
  fs.writeFileSync(
    transcriptFile,
    [
      JSON.stringify({
        type: 'user',
        cwd: dir,
        timestamp: '2026-12-29T10:00:00.000Z',
        message: { content: '배포 점검 요청' },
      }),
      JSON.stringify({
        type: 'assistant',
        cwd: dir,
        timestamp: '2026-12-29T10:00:05.000Z',
        message: { content: [{ type: 'text', text: `임시 토큰 확인: ${RAW_SECRET}` }] },
      }),
    ].join('\n') + '\n',
    'utf8',
  );

  let mockRelay, server;
  try {
    mockRelay = await startMockRelay(RELAY_SECRET);
    server = await require('./native-server-fixture.cjs')(dir, key, undefined, undefined, 'side');
    const { api } = server;
    const post = (route, body) =>
      api(route, {
        method: 'POST',
        headers: { 'x-token': key, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    // 1. GET/POST /api/share/config
    const initCfgRes = await api('share/config');
    assert.equal(initCfgRes.status, 200);
    const initCfg = await initCfgRes.json();
    assert.equal(initCfg.ok, true);
    assert.equal(initCfg.relayUrl, '');
    assert.equal(initCfg.hasSecret, false);

    const badCfgRes = await post('share/config', { relayUrl: 'http://relay.invalid' });
    assert.equal(badCfgRes.status, 400);

    const saveCfgRes = await post('share/config', {
      relayUrl: mockRelay.url,
      relaySecret: RELAY_SECRET,
    });
    assert.equal(saveCfgRes.status, 200);
    const savedCfg = await saveCfgRes.json();
    assert.equal(savedCfg.ok, true);
    assert.equal(savedCfg.relayUrl, mockRelay.url);
    assert.equal(savedCfg.hasSecret, true);

    // 2. GET /api/share/snapshot.html?session=<sid>
    const snapRes = await api(`share/snapshot.html?session=${encodeURIComponent(SESSION_ID)}`);
    assert.equal(snapRes.status, 200);
    assert.match(snapRes.headers.get('content-type') || '', /text\/html;\s*charset=utf-8/i);
    assert.match(snapRes.headers.get('content-disposition') || '', /attachment/i);
    const html = await snapRes.text();
    assert.ok(html.includes('[REDACTED_GH_TOKEN]'), 'snapshot HTML should redact GH token');
    assert.ok(!html.includes(RAW_SECRET), 'snapshot HTML must not expose raw GH token');

    assert.equal((await fetch(mockRelay.url + '/api/rooms', { method: 'POST' })).status, 403);

    // 3. POST /api/share/relay/start
    const startRes = await post('share/relay/start', {
      session: SESSION_ID,
      ttlMinutes: 10,
    });
    assert.equal(startRes.status, 200);
    const started = await startRes.json();
    assert.equal(started.ok, true);
    const share = started.share;
    assert.ok(share && share.id, 'share record must include id');
    assert.ok(share.roomId, 'share record must include roomId');
    assert.ok(typeof share.viewUrl === 'string' && share.viewUrl.includes('#k='), 'viewUrl must include #k=');
    assert.equal(share.writeToken, undefined, 'writeToken must not be exposed');

    // 4. Cross-language E2EE check: Node decrypts Rust's pushed payload
    const room = mockRelay.rooms.get(share.roomId);
    const roomUrl = `${mockRelay.url}/api/rooms/${share.roomId}`;
    assert.equal((await fetch(roomUrl + '/suggestions')).status, 401);
    assert.equal((await fetch(roomUrl, { method: 'DELETE' })).status, 401);
    const frame = room?.state.storage.get('latest');
    assert.ok(frame, 'mock relay must receive initial E2EE push');
    const keyB64 = share.viewUrl.split('#k=')[1];
    const keyBuf = Buffer.from(keyB64, 'base64url');
    assert.equal(keyBuf.length, 32);
    const sessionKey = await subtle.importKey('raw', keyBuf, 'AES-GCM', false, ['decrypt', 'encrypt']);
    const plain = await subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(frame.iv, 'base64') },
      sessionKey, Buffer.from(frame.ciphertext, 'base64'));
    const decrypted = JSON.parse(Buffer.from(plain).toString('utf8'));
    assert.equal(decrypted.sanitized, true);
    assert.ok(Array.isArray(decrypted.messages) && decrypted.messages.length >= 2);
    const joined = decrypted.messages.map((m) => m.text).join('\n');
    assert.ok(joined.includes('[REDACTED_GH_TOKEN]'), 'decrypted push must contain redacted placeholder');
    assert.ok(!joined.includes(RAW_SECRET), 'decrypted push must not contain raw GH token');

    // 5. Reverse E2EE check: Node encrypts suggestion, Rust decrypts & redacts
    const text = `제안 토큰: ${SUG_SECRET}`;
    const iv = crypto.randomBytes(12);
    const cipher = await subtle.encrypt({ name: 'AES-GCM', iv }, sessionKey,
      Buffer.from(JSON.stringify({ author: '리뷰어', text, at: Date.now() })));
    const sent = await fetch(roomUrl + '/suggest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ iv: iv.toString('base64'), ciphertext: Buffer.from(cipher).toString('base64') }),
    });
    assert.equal(sent.status, 201);

    async function checkSuggestion(sugId) {
      const queue = room.state.storage.get('suggestions');
      assert.equal(queue.length, 1);
      assert.equal(queue[0].id, sugId);
      const sugRes = await api(`share/relay/suggestions?id=${encodeURIComponent(share.id)}`);
      assert.equal(sugRes.status, 200);
      const sugData = await sugRes.json();
      assert.equal(sugData.ok, true);
      assert.equal(sugData.suggestions.length, 1);
      assert.equal(sugData.suggestions[0].id, sugId);
      assert.equal(sugData.suggestions[0].author, '리뷰어');
      assert.equal(sugData.suggestions[0].text, '제안 토큰: [REDACTED_GH_TOKEN]');
      assert.ok(!sugData.suggestions[0].text.includes(SUG_SECRET), 'suggestion text must not leak raw GH token');

      // 6. POST /api/share/relay/suggestions/resolve (dismiss)
      const resolveRes = await post('share/relay/suggestions/resolve', {
        id: share.id,
        suggestionId: sugId,
        action: 'dismiss',
      });
      assert.equal(resolveRes.status, 200);
      const resolved = await resolveRes.json();
      assert.equal(resolved.ok, true);
      assert.equal(resolved.action, 'dismiss');
      assert.equal(mockRelay.getDeletedSuggestionId(), sugId);
      assert.equal(room.state.storage.get('suggestions').length, 0);
    }
    const { id: suggestionId } = await sent.json();
    assert.equal((await fetch(roomUrl + '/suggestions/' + suggestionId, { method: 'DELETE' })).status, 401);
    await checkSuggestion(suggestionId);
    console.log('PASS share snapshot and bidirectional Rust/Node WebCrypto');
    await require('./native-share-viewer.cjs')({
      url: share.viewUrl, origin: mockRelay.url, text,
      checkSuggestion: () => checkSuggestion(room.state.storage.get('suggestions')[0]?.id),
    });

    // 7. POST /api/share/relay/stop
    const stopRes = await post('share/relay/stop', { id: share.id });
    assert.equal(stopRes.status, 200);
    const stopped = await stopRes.json();
    assert.equal(stopped.ok, true);
    assert.equal(stopped.revoked, true);
    assert.equal(mockRelay.getDeletedRoomId(), share.roomId);
    assert.equal((await fetch(roomUrl + '/latest')).status, 410);
    assert.equal((await fetch(roomUrl + '/suggest', { method: 'POST', body: '{"iv":"","ciphertext":""}' })).status, 410);

    const listRes = await api('share/list');
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.ok, true);
    assert.ok(!listData.shares.some((s) => s.id === share.id), 'stopped share must be removed from list');

    console.log('Native share config, snapshot, cross-language E2EE relay, suggestions and stop checks passed');
  } finally {
    try {
      await server?.stop(true);
    } finally {
      await mockRelay?.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

run().catch(err => {
  // Playwright error details may include the shared URL fragment.
  console.error(err.name, err.stack?.match(/[\w-]*share[\w-]*\.cjs:\d+:\d+/g));
  process.exitCode = 1;
});
