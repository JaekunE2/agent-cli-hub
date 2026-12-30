'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { encryptPayload, decryptPayload, fromBase64Url } = require('../hub/session-relay');

const RAW_SECRET = 'ghp_1234567890123456789012345';
const SUG_SECRET = 'ghp_9876543210987654321098765';
const SESSION_ID = '11111111-2222-3333-4444-555555555555';
const RELAY_SECRET = 'local-test-relay-secret';

function startMockRelay() {
  const rooms = new Map();
  let deletedRoomId = '';
  let deletedSuggestionId = '';

  const readJson = (req) =>
    new Promise((resolve, reject) => {
      let raw = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        raw += chunk;
      });
      req.on('end', () => {
        if (!raw) return resolve({});
        try {
          resolve(JSON.parse(raw));
        } catch (err) {
          reject(err);
        }
      });
      req.on('error', reject);
    });

  const sendJson = (res, status, payload) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const parts = url.pathname.split('/').filter(Boolean);

      if (req.method === 'POST' && url.pathname === '/api/rooms') {
        if (req.headers['x-relay-secret'] !== RELAY_SECRET) {
          return sendJson(res, 403, { error: 'bad secret' });
        }
        const body = await readJson(req);
        const roomId = `room-${crypto.randomBytes(4).toString('hex')}`;
        const writeToken = `wt-${crypto.randomBytes(8).toString('hex')}`;
        const expiresAt = Date.now() + Number(body.ttlMs || 3600_000);
        rooms.set(roomId, { writeToken, expiresAt, pushes: [], suggestions: [] });
        return sendJson(res, 200, { roomId, writeToken, expiresAt });
      }

      if (parts[0] === 'api' && parts[1] === 'rooms' && parts[2]) {
        const roomId = decodeURIComponent(parts[2]);
        const room = rooms.get(roomId);
        if (!room) return sendJson(res, 404, { error: 'room not found' });
        if (req.headers.authorization !== `Bearer ${room.writeToken}`) {
          return sendJson(res, 401, { error: 'unauthorized' });
        }

        if (req.method === 'POST' && parts[3] === 'push' && parts.length === 4) {
          const body = await readJson(req);
          room.pushes.push(body);
          return sendJson(res, 200, { ok: true, seq: body.seq });
        }

        if (req.method === 'GET' && parts[3] === 'suggestions' && parts.length === 4) {
          return sendJson(res, 200, { suggestions: room.suggestions });
        }

        if (req.method === 'DELETE' && parts[3] === 'suggestions' && parts[4]) {
          const sugId = decodeURIComponent(parts[4]);
          room.suggestions = room.suggestions.filter((s) => s.id !== sugId);
          deletedSuggestionId = sugId;
          return sendJson(res, 200, { ok: true, id: sugId });
        }

        if (req.method === 'DELETE' && parts.length === 3) {
          rooms.delete(roomId);
          deletedRoomId = roomId;
          return sendJson(res, 200, { ok: true });
        }
      }

      sendJson(res, 404, { error: 'not found' });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        rooms,
        getDeletedRoomId: () => deletedRoomId,
        getDeletedSuggestionId: () => deletedSuggestionId,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-share-'));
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

  const mockRelay = await startMockRelay();
  const { api, stop } = await require('./native-server-fixture.cjs')(dir, key, undefined, undefined, true);

  const post = (route, body) =>
    api(route, {
      method: 'POST',
      headers: { 'x-token': key, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  try {
    // 1. GET/POST /api/share/config
    const initCfgRes = await api('share/config');
    assert.equal(initCfgRes.status, 200);
    const initCfg = await initCfgRes.json();
    assert.equal(initCfg.ok, true);
    assert.equal(initCfg.relayUrl, '');
    assert.equal(initCfg.hasSecret, false);

    const badCfgRes = await post('share/config', { relayUrl: 'http://example.com' });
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
    assert.ok(room && room.pushes.length >= 1, 'mock relay must receive initial E2EE push');
    const keyB64 = share.viewUrl.split('#k=')[1];
    const keyBuf = fromBase64Url(keyB64);
    assert.equal(keyBuf.length, 32);

    const decrypted = decryptPayload(room.pushes[0], keyBuf);
    assert.equal(decrypted.sanitized, true);
    assert.ok(Array.isArray(decrypted.messages) && decrypted.messages.length >= 2);
    const joined = decrypted.messages.map((m) => m.text).join('\n');
    assert.ok(joined.includes('[REDACTED_GH_TOKEN]'), 'decrypted push must contain redacted placeholder');
    assert.ok(!joined.includes(RAW_SECRET), 'decrypted push must not contain raw GH token');

    // 5. Reverse E2EE check: Node encrypts suggestion, Rust decrypts & redacts
    const sugId = 'sug_test_01';
    const encSug = encryptPayload(
      { author: '리뷰어', text: `제안 토큰: ${SUG_SECRET}`, at: Date.now() },
      keyBuf,
    );
    room.suggestions.push({ id: sugId, iv: encSug.iv, ciphertext: encSug.ciphertext, createdAt: Date.now() });

    const sugRes = await api(`share/relay/suggestions?id=${encodeURIComponent(share.id)}`);
    assert.equal(sugRes.status, 200);
    const sugData = await sugRes.json();
    assert.equal(sugData.ok, true);
    assert.equal(sugData.suggestions.length, 1);
    assert.equal(sugData.suggestions[0].id, sugId);
    assert.equal(sugData.suggestions[0].author, '리뷰어');
    assert.ok(sugData.suggestions[0].text.includes('[REDACTED_GH_TOKEN]'), 'suggestion text should be redacted');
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
    assert.equal(room.suggestions.length, 0);

    // 7. POST /api/share/relay/stop
    const stopRes = await post('share/relay/stop', { id: share.id });
    assert.equal(stopRes.status, 200);
    const stopped = await stopRes.json();
    assert.equal(stopped.ok, true);
    assert.equal(stopped.revoked, true);
    assert.equal(mockRelay.getDeletedRoomId(), share.roomId);

    const listRes = await api('share/list');
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.ok, true);
    assert.ok(!listData.shares.some((s) => s.id === share.id), 'stopped share must be removed from list');

    console.log('Native share config, snapshot, cross-language E2EE relay, suggestions and stop checks passed');
  } finally {
    await stop(true);
    await mockRelay.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
