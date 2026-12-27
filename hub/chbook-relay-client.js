'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');

const DEFAULT_RELAY_URL = 'https://web--chbook--2h22nb99gs2g.code.run';
const MAX_DEVICES = 3;

function normalizeRelayBase(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  const u = new URL(s);
  const isLocal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  if (u.protocol !== 'https:' && !(isLocal && u.protocol === 'http:')) {
    throw new Error('릴레이 주소는 https:// (또는 로컬 테스트용 http://127.0.0.1)여야 합니다.');
  }
  return u.origin + u.pathname.replace(/\/+$/, '');
}

function wsUrlFor(base) {
  const u = new URL(base);
  const proto = u.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${u.host}${u.pathname.replace(/\/+$/, '')}/hub-relay/tunnel`;
}

function createCHBookRelayClient({ hub, port, internalSecret, configFile, fetcher = fetch }) {
  const cfgPath = configFile || path.join(os.homedir(), '.agent-cli-hub', 'chbook-relay.json');
  let connecting = null;
  let tunnelWs = null;
  let reconnectTimer = null;
  let pingTimer = null;
  let connected = false;
  let serverSupportsGzip = false;
  let stopping = false;
  let retries = 0;
  let lastError = '';
  const localSockets = new Map();
  const forwardedReads = new Set();

  function loadCfg() {
    try {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {}
    return { enabled: false, relayUrl: '', secret: '' };
  }

  function saveCfg(cfg) {
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    const tmp = `${cfgPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, cfgPath);
  }

  function ensureCfg(patch = null) {
    const cur = loadCfg();
    const chCfg = hub?.chbook?.getConfig?.() || {};
    const hubId = String(cur.hubId || chCfg.hubId || '').trim();
    const next = {
      enabled: typeof patch?.enabled === 'boolean' ? patch.enabled : Boolean(cur.enabled),
      relayUrl: patch?.relayUrl !== undefined && String(patch.relayUrl).trim()
        ? normalizeRelayBase(patch.relayUrl)
        : (cur.relayUrl || normalizeRelayBase(chCfg.url || DEFAULT_RELAY_URL)),
      secret: cur.secret && String(cur.secret).length >= 32 ? cur.secret : crypto.randomBytes(32).toString('hex'),
      hubId,
    };
    if (patch || !fs.existsSync(cfgPath)) saveCfg(next);
    return next;
  }

  async function resolveHubId() {
    const cur = ensureCfg();
    if (cur.hubId && /^chb-[a-z0-9-]{4,32}$/i.test(cur.hubId)) return cur.hubId;
    if (hub?.chbook?.ensureIssued) {
      const issued = await hub.chbook.ensureIssued({ syncRemote: false });
      const id = String(issued?.hubId || '').trim();
      if (id) {
        const next = { ...cur, hubId: id };
        saveCfg(next);
        return id;
      }
    }
    const fallback = `chb-${crypto.randomBytes(2).toString('hex')}-${crypto.randomBytes(2).toString('hex')}`;
    saveCfg({ ...cur, hubId: fallback });
    return fallback;
  }

  function sendJson(obj) {
    if (tunnelWs && tunnelWs.readyState === WebSocket.OPEN) {
      tunnelWs.send(JSON.stringify(obj));
    }
  }

  function cleanupForwarding() {
    // The old tunnel cannot receive a reply. Never cancel a submitted command or write.
    for (const read of forwardedReads) read.destroy();
    forwardedReads.clear();
    for (const entry of localSockets.values()) {
      try { (entry.ws || entry).close(); } catch {}
    }
    localSockets.clear();
  }

  function handleHttpReq(msg) {
    const source = tunnelWs;
    let completed = false;
    const reply = msg => {
      if (!completed && tunnelWs === source) sendJson(msg);
      completed = true;
    };
    const reqId = String(msg.reqId || '');
    const method = String(msg.method || 'GET');
    const reqPath = String(msg.path || '/');
    const role = msg.role === 'readonly' ? 'readonly' : 'full';
    if (reqPath === '/api/events' || reqPath.startsWith('/api/events?')) {
      reply({ type: 'http_res', reqId, status: 204, headers: {}, body: '' });
      return;
    }
    const bodyBuf = msg.body ? Buffer.from(String(msg.body), 'base64') : Buffer.alloc(0);
    const headers = { ...(msg.headers || {}) };
    let clientGzip = false;
    for (const k of Object.keys(headers)) {
      if (k.toLowerCase() === 'accept-encoding') {
        if (/\bgzip\b/i.test(String(headers[k] || ''))) clientGzip = true;
        delete headers[k];
      }
    }
    delete headers.host;
    delete headers.cookie;
    delete headers.connection;
    headers.host = `127.0.0.1:${port}`;
    headers['x-hub-relay-internal'] = internalSecret;
    headers['x-hub-relay-role'] = role;
    if (serverSupportsGzip && clientGzip) headers['accept-encoding'] = 'gzip';
    if (bodyBuf.length) headers['content-length'] = String(bodyBuf.length);

    const fail = err => reply({
      type: 'http_res', reqId, status: 502,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: Buffer.from(JSON.stringify({ error: err.message })).toString('base64'),
    });
    // Input readiness can take 45s. Leave time for verification and the browser's receipt lookup.
    const lookup = /^POST$/i.test(method) && /^\/api\/(?:term\/(?:delivery|launch)|console\/delivery)(?:\?|$)/.test(reqPath);
    const timeout = lookup || /^\/api\/(?:term\/(?:send|new|chat-queue)|console\/send)(?:\?|$)/.test(reqPath) ? 55_000 : 25_000;
    const up = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers, timeout }, (res) => {
      const chunks = [];
      res.on('error', fail);
      res.on('data', (c) => { if (tunnelWs === source) chunks.push(c); });
      res.on('end', () => {
        if (completed || tunnelWs !== source) return;
        const outHeaders = {};
        for (const [k, v] of Object.entries(res.headers)) {
          if (['connection', 'transfer-encoding', 'set-cookie'].includes(k.toLowerCase())) continue;
          if (v !== undefined) outHeaders[k] = v;
        }
        reply({
          type: 'http_res',
          reqId,
          status: res.statusCode || 200,
          headers: outHeaders,
          body: Buffer.concat(chunks).toString('base64'),
        });
      });
    });
    if (lookup || /^(GET|HEAD)$/i.test(method)) {
      forwardedReads.add(up);
      up.once('close', () => forwardedReads.delete(up));
    }
    up.on('timeout', () => up.destroy(new Error('허브 응답 시간 초과')));
    up.on('error', fail);
    if (bodyBuf.length) up.write(bodyBuf);
    up.end();
  }

  function handleWsOpen(msg) {
    const sockId = String(msg.sockId || '');
    const targetPath = String(msg.path || '/');
    const role = msg.role === 'readonly' ? 'readonly' : 'full';
    const previous = localSockets.get(sockId);
    if (previous) previous.ws.close();
    const localWs = new WebSocket(`ws://127.0.0.1:${port}${targetPath}`, {
      handshakeTimeout:12_000,
      headers: {
        'x-hub-relay-internal': internalSecret,
        'x-hub-relay-role': role,
      },
    });
    const entry = { ws: localWs, queue: [], bytes:0 };
    localSockets.set(sockId, entry);
    localWs.on('open', () => {
      if (localSockets.get(sockId) !== entry) return;
      for (const frame of entry.queue) {
        if (localWs.readyState === WebSocket.OPEN) localWs.send(frame);
      }
      entry.queue.length = entry.bytes = 0;
    });
    localWs.on('message', (data, isBinary) => {
      if (localSockets.get(sockId) !== entry) return;
      sendJson({
        type: 'ws_msg',
        sockId,
        binary: isBinary,
        data: isBinary ? Buffer.from(data).toString('base64') : String(data),
      });
    });
    localWs.on('close', () => {
      if (localSockets.get(sockId) === entry && localSockets.delete(sockId)) sendJson({ type: 'ws_close', sockId });
    });
    localWs.on('error', () => {
      if (localSockets.get(sockId) === entry && localSockets.delete(sockId)) sendJson({ type: 'ws_close', sockId });
    });
  }

  async function registerRemote(cfg) {
    const hubId = cfg.hubId || await resolveHubId();
    const res = await fetcher(`${cfg.relayUrl}/api/relay/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hubId, secret: cfg.secret }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `릴레이 등록 실패 (HTTP ${res.status})`);
    return { ...data, hubId };
  }

  function clearTimers() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
  }

  function scheduleReconnect() {
    clearTimeout(reconnectTimer);
    if (stopping || !loadCfg().enabled) return;
    const delay = Math.min(15_000, 1500 * (2 ** Math.min(retries++, 4)));
    reconnectTimer = setTimeout(() => { void connect(); }, delay);
    reconnectTimer.unref?.();
  }

  async function connect() {
    if (stopping || connecting) return;
    const cfg = ensureCfg();
    if (!cfg.enabled) return;
    if (tunnelWs && (tunnelWs.readyState === WebSocket.OPEN || tunnelWs.readyState === WebSocket.CONNECTING)) return;

    const attempt = connecting = {};
    try {
      const hubId = cfg.hubId || await resolveHubId();
      if (attempt !== connecting) return;
      const fullCfg = { ...cfg, hubId };
      await registerRemote(fullCfg);
      if (attempt !== connecting) return;
      const ws = new WebSocket(wsUrlFor(fullCfg.relayUrl), {handshakeTimeout:12_000});
      tunnelWs = ws;

      const authTimer = setTimeout(() => {
        if (tunnelWs !== ws || connected) return;
        lastError = '릴레이 인증 응답 시간 초과';
        ws.terminate();
      }, 20_000);
      authTimer.unref?.();
      let missed = 0;
      ws.on('pong', () => { missed = 0; });
      ws.on('open', () => {
        if (tunnelWs !== ws) return;
        ws.send(JSON.stringify({ type: 'auth', hubId, secret: fullCfg.secret }));
      });
      ws.on('message', (raw) => {
        if (tunnelWs !== ws) return;
        let msg;
        try { msg = JSON.parse(String(raw)); } catch { return; }
        if (msg.type === 'auth_ok') {
          if (connected) return;
          clearTimeout(authTimer);
          connected = true;
          serverSupportsGzip = Boolean(msg.supportsGzip);
          retries = 0;
          lastError = '';
          pingTimer = setInterval(() => {
            if (ws !== tunnelWs || ws.readyState !== WebSocket.OPEN) return;
            if (missed >= 2) {
              lastError = '릴레이 응답 없음 · 다시 연결 중';
              ws.terminate();
              return;
            }
            missed++;
            try { ws.ping(); } catch { ws.terminate(); }
          }, 12_000);
          pingTimer.unref?.();
        } else if (msg.type === 'auth_err') {
          lastError = msg.error || '릴레이 인증 실패';
          ws.terminate();
        } else if (msg.type === 'http_req') {
          handleHttpReq(msg);
        } else if (msg.type === 'ws_open') {
          handleWsOpen(msg);
        } else if (msg.type === 'ws_msg') {
          const sockId = String(msg.sockId || '');
          const entry = localSockets.get(sockId);
          if (entry) {
            const payload = msg.binary ? Buffer.from(String(msg.data || ''), 'base64') : String(msg.data || '');
            if (entry.ws.readyState === WebSocket.OPEN) entry.ws.send(payload);
            else if (entry.ws.readyState === WebSocket.CONNECTING) {
              const bytes=Buffer.byteLength(payload);
              if (entry.bytes+bytes>2*1024*1024 || entry.queue.length>=4096) {
                // Never start a terminal with a truncated sequence of input.
                lastError='터미널 연결 대기 중 입력 한도를 초과했습니다. 다시 연결하고 입력을 확인하세요.';
                localSockets.delete(sockId);
                sendJson({type:'ws_close',sockId,code:1013,reason:'INPUT_QUEUE_FULL'});
                entry.ws.close();
              } else {
                entry.bytes+=bytes;
                entry.queue.push(payload);
              }
            }
          }
        } else if (msg.type === 'ws_close') {
          const sockId = String(msg.sockId || '');
          const entry = localSockets.get(sockId);
          if (entry) { localSockets.delete(sockId); try { entry.ws.close(); } catch {} }
        }
      });
      ws.on('close', () => {
        clearTimeout(authTimer);
        if (tunnelWs !== ws) return;
        connected = false;
        serverSupportsGzip = false;
        cleanupForwarding();
        if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
        tunnelWs = null;
        scheduleReconnect();
      });
      ws.on('error', (err) => {
        if (tunnelWs !== ws) return;
        lastError = err?.message || '릴레이 연결 오류';
      });
    } catch (err) {
      if (attempt !== connecting) return;
      lastError = err?.message || '릴레이 연결 실패';
      scheduleReconnect();
    } finally {
      if (attempt === connecting) connecting = null;
    }
  }

  function disconnect() {
    connecting = null;
    clearTimers();
    connected = false;
    serverSupportsGzip = false;
    cleanupForwarding();
    if (tunnelWs) {
      const ws = tunnelWs;
      tunnelWs = null;
      try { ws.close(); } catch {}
    }
  }

  async function toggle({ enabled, relayUrl } = {}) {
    const patch = { enabled: Boolean(enabled) };
    if (relayUrl !== undefined && String(relayUrl).trim()) patch.relayUrl = String(relayUrl).trim();
    const previous = loadCfg();
    const cfg = ensureCfg(patch);
    if (!cfg.hubId) cfg.hubId = await resolveHubId();
    if (cfg.enabled) {
      if (connected && tunnelWs?.readyState === WebSocket.OPEN && previous.relayUrl === cfg.relayUrl) return status();
      lastError = '';
      disconnect();
      await connect();
    } else {
      disconnect();
      lastError = '';
    }
    return status();
  }

  async function status({fallbackOnly = false} = {}) {
    if (fallbackOnly) return fallbackStatus();
    const cfg = ensureCfg();
    const hubId = cfg.hubId || await resolveHubId();
    const fixedUrl = `${cfg.relayUrl}/h/${encodeURIComponent(hubId)}/`;
    let remote = { online: false, maxDevices: MAX_DEVICES, devices: [], pendingPair: null };
    let remoteVerified = false, devicesVerified = false;
    try {
      const res = await fetcher(`${cfg.relayUrl}/api/relay/status/${encodeURIComponent(hubId)}`, {
        headers: { 'X-Relay-Secret': cfg.secret },
        signal: AbortSignal.timeout(5_000),
      });
      if (res.ok) {
        const d = await res.json();
        if (!d || typeof d !== 'object') throw new Error('Invalid relay status');
        remoteVerified = typeof d.online === 'boolean';
        devicesVerified = Array.isArray(d.devices);
        remote = {
          online: Boolean(d.online),
          maxDevices: Number(d.maxDevices || MAX_DEVICES),
          devices: devicesVerified ? d.devices : [],
          pendingPair: d.pendingPair || null,
        };
      }
    } catch {}
    return {
      ok: true,
      enabled: cfg.enabled,
      connected: cfg.enabled && connected && remoteVerified && remote.online,
      remoteVerified,
      devicesVerified,
      hubId,
      relayUrl: cfg.relayUrl,
      fixedUrl,
      maxDevices: remote.maxDevices,
      devices: remote.devices,
      pendingPair: remote.pendingPair,
      lastError,
    };
  }

  async function createPairCode({ label = '외부 기기', role = 'full' } = {}) {
    const cfg = ensureCfg();
    const hubId = cfg.hubId || await resolveHubId();
    await registerRemote({ ...cfg, hubId });
    const res = await fetcher(`${cfg.relayUrl}/api/relay/pair-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Relay-Secret': cfg.secret },
      body: JSON.stringify({ hubId, label: String(label || '외부 기기').slice(0, 40), role: role === 'readonly' ? 'readonly' : 'full' }),
      signal: AbortSignal.timeout(8_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw Object.assign(new Error(data.error || `페어링 코드 발급 실패 (HTTP ${res.status})`), { status: res.status });
    }
    const pairUrl = `${cfg.relayUrl}${data.pairPath}`;
    let qrDataUrl = '';
    try {
      const QRCode = require('qrcode');
      qrDataUrl = await QRCode.toDataURL(pairUrl, { width: 220, margin: 1 });
    } catch {}
    return { ok: true, ...data, pairUrl, qrDataUrl };
  }

  async function revokeDevice(deviceId) {
    const cfg = ensureCfg();
    const hubId = cfg.hubId || await resolveHubId();
    const res = await fetcher(`${cfg.relayUrl}/api/relay/devices/${encodeURIComponent(hubId)}/${encodeURIComponent(deviceId)}`, {
      method: 'DELETE',
      headers: { 'X-Relay-Secret': cfg.secret },
      signal: AbortSignal.timeout(8_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `기기 추방 실패 (HTTP ${res.status})`);
    return data;
  }

  function startIfEnabled() {
    const cfg = loadCfg();
    if (cfg.enabled) {
      setTimeout(() => { void connect(); }, 2500).unref?.();
    }
  }

  function stop() {
    stopping = true;
    disconnect();
  }

  function fallbackStatus() {
    try {
      const cfg = loadCfg();
      const chCfg = hub?.chbook?.getConfig?.() || {};
      const hubId = String(cfg.hubId || chCfg.hubId || '').trim();
      if (!hubId) return {ok:true,enabled:false,fixedUrl:''};
      const base = cfg.relayUrl || normalizeRelayBase(chCfg.url || DEFAULT_RELAY_URL);
      return {ok:true,enabled:!!cfg.enabled,fixedUrl:`${base}/h/${encodeURIComponent(hubId)}/`};
    } catch { return {ok:false,enabled:false,fixedUrl:''}; }
  }

  function getFixedUrlSync({enabledOnly = false} = {}) {
    const fallback = fallbackStatus();
    return enabledOnly && !fallback.enabled ? '' : fallback.fixedUrl;
  }

  return { status, toggle, createPairCode, revokeDevice, connect, disconnect, startIfEnabled, stop, getFixedUrlSync, isConnected: () => connected };
}

module.exports = { createCHBookRelayClient, normalizeRelayBase, wsUrlFor };
