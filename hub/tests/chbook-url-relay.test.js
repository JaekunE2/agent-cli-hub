'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const zlib = require('node:zlib');
const WebSocket = require('ws');
const { createCHBookRelayClient } = require('../chbook-relay-client');

const CHBOOK_DIR = path.resolve(__dirname, '..', '..', '..', 'CHBook');

async function startMockHub() {
  const internalSecret = 'test-internal-secret-1234567890abcdef';
  const server = http.createServer((req, res) => {
    const ok = req.headers['x-hub-relay-internal'] === internalSecret;
    if (!ok) { res.writeHead(401).end('unauthorized'); return; }
    if (req.url === '/') {
      const html = '<html><head><title>Hub</title></head><body><h1>허브 정상</h1><script src="/hub-bundle.js"></script></body></html>';
      if (/\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) {
        const gz = zlib.gzipSync(Buffer.from(html, 'utf8'));
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip', 'content-length': gz.length });
        res.end(gz);
      } else {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(html);
      }
      return;
    }
    if (req.url === '/app.js') {
      const js = 'console.log("hub-js-ok-한글");';
      if (/\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) {
        const gz = zlib.gzipSync(Buffer.from(js, 'utf8'));
        res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8', 'content-encoding': 'gzip', 'content-length': gz.length });
        res.end(gz);
      } else {
        res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
        res.end(js);
      }
      return;
    }
    if (req.url === '/icon-192.png') {
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
      res.writeHead(200, { 'content-type': 'image/png', 'content-length': png.length });
      res.end(png);
      return;
    }
    if (req.url === '/api/echo' && req.method === 'POST') {
      const role = req.headers['x-hub-relay-role'];
      if (role === 'readonly') { res.writeHead(403).end('readonly'); return; }
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, echo: Buffer.concat(chunks).toString('utf8'), role }));
      });
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, path: req.url, role: req.headers['x-hub-relay-role'] }));
  });
  const wss = new WebSocket.Server({ server });
  wss.on('connection', (ws) => {
    ws.on('message', (data) => ws.send(`hub-echo:${String(data)}`));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, wss, port: server.address().port, internalSecret };
}

async function getFreePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

async function bootCHBookOnPort(port, dataFile) {
  // The tsx CLI forks a second process. Own the server itself so even a failed
  // test or a disconnected test runner cannot leave it listening on Windows.
  const entry = "process.once('disconnect',()=>process.exit(0)); import('./server/index.ts');";
  const child = spawn(process.execPath, ['--import', 'tsx', '--eval', entry], {
    cwd: CHBOOK_DIR,
    windowsHide: true,
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_FILE: dataFile, DATABASE_URL: '' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  let failure;
  const exited = new Promise(resolve => {
    child.once('exit', resolve);
    child.once('error', error => {
      failure = error;
      if (!child.pid) resolve();
    });
  });
  const stop = async () => {
    if (child.connected) child.disconnect();
    await exited;
  };
  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 200));
    if (failure || child.exitCode !== null || child.signalCode) break;
    try {
      const r = await fetch(`${baseUrl}/api/health`, {signal:AbortSignal.timeout(1000)});
      if (r.ok) return { stop, baseUrl };
    } catch {}
  }
  await stop();
  throw failure || new Error('CHBook server failed to start in time');
}

test('CHBook fixed-URL relay enforces max 3 devices, 1-time pairing, readonly RBAC, WS echo, and revoke', { skip: !fs.existsSync(path.join(CHBOOK_DIR, 'server', 'hub-relay.ts')) }, async t => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-chb-relay-'));
  const hubMock = await startMockHub();
  let service;
  t.after(async () => {
    try { await service?.stop(); }
    finally {
      hubMock.wss.close();
      hubMock.server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    if (service) await new Promise((resolve,reject) => {
      const probe = http.createServer();
      probe.once('error',reject).listen(chPort,'127.0.0.1',()=>probe.close(resolve));
    });
  });
  const chPort = await getFreePort();
  service = await bootCHBookOnPort(chPort, path.join(tmpDir, 'chbook.json'));
  const { baseUrl } = service;
  const hubId = 'chb-test-1234';
  const relay = createCHBookRelayClient({
    hub: { chbook: { getConfig: () => ({ hubId, url: baseUrl }), ensureIssued: async () => ({ hubId }) } },
    port: hubMock.port,
    internalSecret: hubMock.internalSecret,
    configFile: path.join(tmpDir, 'chbook-relay.json'),
  });

  try {
    // Enable relay and wait for outbound WS tunnel
    await relay.toggle({ enabled: true, relayUrl: baseUrl });
    for (let i = 0; i < 20 && !relay.isConnected(); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(relay.isConnected(), true, 'outbound tunnel should connect');

    // Wrong secret rejected
    const badReg = await fetch(`${baseUrl}/api/relay/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hubId, secret: 'wrong-secret-00000000000000000000' }),
    });
    assert.equal(badReg.status, 403);

    // Unpaired browser sees pairing screen (NO Google login)
    const unpaired = await fetch(`${baseUrl}/h/${hubId}/`);
    assert.equal(unpaired.status, 200);
    const unpairedHtml = await unpaired.text();
    assert.ok(unpairedHtml.includes('1회용 페어링 코드'));
    assert.ok(!/accounts\.google\.com|Google\s*로그인/i.test(unpairedHtml));

    // PWA manifest & icons are served cookie-less scoped to /h/:hubId/, while /api/* stays 401
    const manifestRes = await fetch(`${baseUrl}/h/${hubId}/manifest.json`);
    assert.equal(manifestRes.status, 200);
    assert.match(String(manifestRes.headers.get('content-type') || ''), /application\/manifest\+json/i);
    const manifest = await manifestRes.json();
    assert.equal(manifest.start_url, `/h/${hubId}/`);
    assert.equal(manifest.scope, `/h/${hubId}/`);
    assert.equal(manifest.id, `/h/${hubId}/`);
    assert.equal(manifest.icons[0].src, `/h/${hubId}/icon-192.png`);

    const iconRes = await fetch(`${baseUrl}/h/${hubId}/icon-192.png`);
    assert.equal(iconRes.status, 200);
    assert.match(String(iconRes.headers.get('content-type') || ''), /image\/png/i);

    const apiNoCookie = await fetch(`${baseUrl}/h/${hubId}/api/check`);
    assert.equal(apiNoCookie.status, 401);

    // Device #1 pairs with full role
    const p1 = await relay.createPairCode({ label: 'Phone', role: 'full' });
    const pair1Res = await fetch(`${baseUrl}/h/${hubId}/_pair`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: p1.code, label: 'My Phone' }).toString(),
    });
    assert.equal(pair1Res.status, 303);
    assert.match(pair1Res.headers.get('set-cookie'), /HttpOnly; SameSite=Lax;/);
    assert.doesNotMatch(pair1Res.headers.get('set-cookie'), /Partitioned/);
    const cookie1 = String(pair1Res.headers.get('set-cookie') || '').split(';')[0];
    assert.ok(cookie1.startsWith(`chb_dev_${hubId}=`));

    // Reusing the 1-time code fails
    const reuseRes = await fetch(`${baseUrl}/h/${hubId}/_pair`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: p1.code }).toString(),
    });
    assert.equal(reuseRes.status, 403);

    // Device #1 loads gzipped Hub HTML with prefix shim, gzipped JS, SSE 204, and POSTs successfully
    const h1 = await fetch(`${baseUrl}/h/${hubId}/`, { headers: { cookie: cookie1, 'Accept-Encoding': 'gzip, deflate, br' } });
    assert.equal(h1.status, 200);
    const h1Html = await h1.text();
    assert.ok(h1Html.includes('허브 정상'), 'gzipped HTML must be decompressed cleanly');
    assert.ok(h1Html.includes(`var B="/h/${hubId}";window.HUB_RELAY_BASE=B`));
    assert.ok(h1Html.includes(`src="/h/${hubId}/hub-bundle.js"`));

    const js1 = await fetch(`${baseUrl}/h/${hubId}/app.js`, { headers: { cookie: cookie1, 'Accept-Encoding': 'gzip, deflate, br' } });
    assert.equal(js1.status, 200);
    assert.equal(await js1.text(), 'console.log("hub-js-ok-한글");');

    const sse1 = await fetch(`${baseUrl}/h/${hubId}/api/events`, { headers: { cookie: cookie1 } });
    assert.equal(sse1.status, 204);

    const post1 = await fetch(`${baseUrl}/h/${hubId}/api/echo`, {
      method: 'POST', headers: { cookie: cookie1, 'Content-Type': 'text/plain' }, body: 'hello-relay',
    });
    assert.equal(post1.status, 200);
    assert.equal((await post1.json()).echo, 'hello-relay');

    // Device #1 bidirectional WebSocket echo over tunnel
    const wsReply = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${chPort}/h/${hubId}/ws/echo`, { headers: { cookie: cookie1 } });
      ws.on('open', () => ws.send('ping-e2e'));
      ws.on('message', (d) => { ws.close(); resolve(String(d)); });
      ws.on('error', reject);
      setTimeout(() => reject(new Error('ws echo timeout')), 4000);
    });
    assert.equal(wsReply, 'hub-echo:ping-e2e');

    // Device #2 pairs with readonly role
    const p2 = await relay.createPairCode({ label: 'Tablet', role: 'readonly' });
    const pair2Res = await fetch(`${baseUrl}/h/${hubId}/_pair`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-Site': 'same-origin', 'X-Forwarded-Proto': 'https', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: p2.code }).toString(),
    });
    assert.equal(pair2Res.status, 303);
    assert.match(pair2Res.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=None; Partitioned;/);
    const cookie2 = String(pair2Res.headers.get('set-cookie') || '').split(';')[0];

    // Readonly device GET ok, POST blocked (403)
    const get2 = await fetch(`${baseUrl}/h/${hubId}/api/check`, { headers: { cookie: cookie2 } });
    assert.equal(get2.status, 200);
    const post2 = await fetch(`${baseUrl}/h/${hubId}/api/echo`, {
      method: 'POST', headers: { cookie: cookie2 }, body: 'blocked',
    });
    assert.equal(post2.status, 403);

    const third = await relay.createPairCode({ label: 'Third', role: 'full' });
    const paired = await fetch(`${baseUrl}/h/${hubId}/_pair`, {
      method: 'POST', redirect: 'manual',
      body: new URLSearchParams({ code: third.code }),
    });
    assert.equal(paired.status, 303);
    await assert.rejects(
      () => relay.createPairCode({ label: 'Fourth', role: 'full' }),
      (err) => err && err.status === 409,
    );

    // Revoking Device #1 invalidates cookie and frees slot
    const st = await relay.status();
    assert.equal(st.remoteVerified, true);
    assert.equal(st.devicesVerified, true);
    assert.equal(st.connected, true);
    assert.equal(st.maxDevices, 3);
    assert.equal(st.devices.length, 3);
    const dev1 = st.devices.find((d) => d.label === 'My Phone');
    await relay.revokeDevice(dev1.id);

    const afterRevoke = await fetch(`${baseUrl}/h/${hubId}/`, { headers: { cookie: cookie1 } });
    assert.ok((await afterRevoke.text()).includes('1회용 페어링 코드'));

    // Freed slot allows issuing a new pairing code
    const p3 = await relay.createPairCode({ label: 'Replacement', role: 'full' });
    assert.ok(p3.code);
  } finally {
    relay.stop();
  }
});
