'use strict';

const crypto = require('node:crypto');

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  return Buffer.from(s + pad, 'base64');
}

function normalizeRelayUrl(raw) {
  const u = new URL(String(raw || '').trim());
  const isLocal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  if (u.protocol !== 'https:' && !(isLocal && u.protocol === 'http:')) {
    throw new Error('릴레이 URL은 https:// (또는 로컬 테스트용 http://127.0.0.1)여야 합니다.');
  }
  return u.origin + u.pathname.replace(/\/+$/, '');
}

// Node AES-256-GCM concatenating ciphertext || authTag (16 bytes), matching Web Crypto AES-GCM directly.
function encryptPayload(obj, keyBuf) {
  const key = Buffer.isBuffer(keyBuf) ? keyBuf : Buffer.from(keyBuf);
  if (key.length !== 32) throw new Error('AES-256 키는 32바이트여야 합니다.');
  const iv = crypto.randomBytes(12);
  const plaintext = Buffer.from(JSON.stringify(obj), 'utf8');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    ciphertext: Buffer.concat([ct, tag]).toString('base64'),
  };
}

function decryptPayload({ iv, ciphertext }, keyBuf) {
  const key = Buffer.isBuffer(keyBuf) ? keyBuf : Buffer.from(keyBuf);
  const ivBuf = Buffer.from(iv, 'base64');
  const combined = Buffer.from(ciphertext, 'base64');
  const ct = combined.subarray(0, combined.length - 16);
  const tag = combined.subarray(combined.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, ivBuf);
  decipher.setAuthTag(tag);
  const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
  return JSON.parse(pt.toString('utf8'));
}

function createSessionRelayManager({ store, fetcher = fetch, pollMs = 3000 } = {}) {
  const active = new Map(); // shareId -> { timer, keyBuf, writeToken, relayUrl, roomId, seq, lastHash, expiresAt, collectPayload, stopping }

  async function pushOne(shareId, force = false) {
    const ctx = active.get(shareId);
    if (!ctx || ctx.stopping) return { skipped: true };
    if (ctx.expiresAt && Date.now() >= ctx.expiresAt) {
      await stopLiveRelay(shareId, { remoteDelete: false }).catch(() => {});
      return { expired: true };
    }
    const payload = await ctx.collectPayload();
    const jsonHash = crypto.createHash('sha256').update(JSON.stringify(payload.messages) + (payload.diff || '')).digest('hex');
    if (!force && jsonHash === ctx.lastHash) return { unchanged: true };
    const encrypted = encryptPayload(payload, ctx.keyBuf);
    const seq = ++ctx.seq;
    const res = await fetcher(`${ctx.relayUrl}/api/rooms/${encodeURIComponent(ctx.roomId)}/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.writeToken}`,
      },
      body: JSON.stringify({ ...encrypted, seq }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`릴레이 푸시 실패 (HTTP ${res.status})`);
    ctx.lastHash = jsonHash;
    const rec = store?.get?.(shareId);
    if (rec) store.upsert({ ...rec, seq, updatedAt: Date.now(), lastPushAt: Date.now() });
    return { ok: true, seq };
  }

  async function startLiveRelay({ sessionKey = '', relayUrl, relaySecret = '', ttlMinutes = 60, collectPayload }) {
    const cleanUrl = normalizeRelayUrl(relayUrl);
    const ttlMs = Math.max(60_000, Math.min(24 * 3600_000, Math.round(Number(ttlMinutes || 60) * 60_000)));
    const headers = { 'Content-Type': 'application/json' };
    if (relaySecret) headers['X-Relay-Secret'] = String(relaySecret);

    const res = await fetcher(`${cleanUrl}/api/rooms`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ttlMs }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`릴레이 방 생성 실패 (HTTP ${res.status})`);
    const created = await res.json();
    const { roomId, writeToken, expiresAt } = created || {};
    if (!roomId || !writeToken) throw new Error('릴레이 응답에 roomId 또는 writeToken이 없습니다.');

    const keyBuf = crypto.randomBytes(32);
    const shareId = `relay-${crypto.randomBytes(6).toString('hex')}`;
    const viewUrl = `${cleanUrl}/s/${encodeURIComponent(roomId)}#k=${toBase64Url(keyBuf)}`;

    const ctx = {
      timer: null,
      keyBuf,
      writeToken,
      relayUrl: cleanUrl,
      roomId,
      seq: 0,
      lastHash: '',
      expiresAt: Number(expiresAt) || Date.now() + ttlMs,
      collectPayload,
      stopping: false,
    };
    active.set(shareId, ctx);

    const initial = await pushOne(shareId, true);
    const record = {
      id: shareId,
      kind: 'relay',
      sessionKey,
      roomId,
      relayUrl: cleanUrl,
      viewUrl,
      writeToken,
      seq: initial.seq || 1,
      expiresAt: ctx.expiresAt,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lastPushAt: Date.now(),
      active: true,
    };
    store?.upsert?.(record);

    ctx.timer = setInterval(() => {
      pushOne(shareId, false).catch(() => {});
    }, pollMs);
    ctx.timer.unref?.();

    return publicRecord(record);
  }

  async function stopLiveRelay(shareId, { remoteDelete = true } = {}) {
    const ctx = active.get(shareId);
    const rec = store?.get?.(shareId);
    if (ctx) {
      ctx.stopping = true;
      if (ctx.timer) clearInterval(ctx.timer);
      active.delete(shareId);
    }
    const relayUrl = ctx?.relayUrl || rec?.relayUrl;
    const roomId = ctx?.roomId || rec?.roomId;
    const writeToken = ctx?.writeToken || rec?.writeToken;
    if (remoteDelete && relayUrl && roomId && writeToken) {
      await fetcher(`${relayUrl}/api/rooms/${encodeURIComponent(roomId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${writeToken}` },
        signal: AbortSignal.timeout(8_000),
      }).catch(() => {});
    }
    store?.remove?.(shareId);
    return { ok: true, id: shareId, revoked: true };
  }

  function publicRecord(rec) {
    if (!rec) return null;
    const { writeToken: _omit, ...rest } = rec;
    return { ...rest, active: active.has(rec.id) || (!!rec.active && (!rec.expiresAt || rec.expiresAt > Date.now())) };
  }

  function stopAll() {
    for (const ctx of active.values()) {
      ctx.stopping = true;
      if (ctx.timer) clearInterval(ctx.timer);
    }
    active.clear();
  }

  async function fetchSuggestions(shareId) {
    const ctx = active.get(shareId);
    if (!ctx || ctx.stopping) throw new Error('활성 E2EE 릴레이 공유를 찾을 수 없습니다.');
    const res = await fetcher(`${ctx.relayUrl}/api/rooms/${encodeURIComponent(ctx.roomId)}/suggestions`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${ctx.writeToken}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`제안 조회 실패 (HTTP ${res.status})`);
    const data = await res.json();
    const rows = Array.isArray(data?.suggestions) ? data.suggestions : [];
    const { redactSecrets } = require('./ai-delegation');
    const out = [];
    for (const row of rows) {
      try {
        const pt = decryptPayload({ iv: row.iv, ciphertext: row.ciphertext }, ctx.keyBuf);
        const text = redactSecrets(String(pt?.text || '').slice(0, 2000)).trim();
        if (!text) continue;
        out.push({
          id: String(row.id || ''),
          author: String(pt?.author || '뷰어').slice(0, 40),
          text,
          at: Number(pt?.at || row.createdAt || Date.now()),
        });
      } catch {}
    }
    return out;
  }

  async function dismissSuggestion(shareId, sugId) {
    const ctx = active.get(shareId);
    if (!ctx || ctx.stopping) throw new Error('활성 E2EE 릴레이 공유를 찾을 수 없습니다.');
    if (!/^[a-zA-Z0-9_-]{4,40}$/.test(String(sugId || ''))) throw new Error('잘못된 제안 ID입니다.');
    const res = await fetcher(`${ctx.relayUrl}/api/rooms/${encodeURIComponent(ctx.roomId)}/suggestions/${encodeURIComponent(sugId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ctx.writeToken}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`제안 삭제 실패 (HTTP ${res.status})`);
    return { ok: true, id: sugId };
  }

  return {
    startLiveRelay,
    pushOne,
    stopLiveRelay,
    stopAll,
    publicRecord,
    fetchSuggestions,
    dismissSuggestion,
    isActive: (id) => active.has(id),
  };
}

module.exports = {
  createSessionRelayManager,
  encryptPayload,
  decryptPayload,
  normalizeRelayUrl,
  toBase64Url,
  fromBase64Url,
};
