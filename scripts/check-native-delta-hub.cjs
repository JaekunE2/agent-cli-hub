'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const start = require('./native-server-fixture.cjs');

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-delta-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  fs.mkdirSync(path.join(dir, 'data', 'secrets'), { recursive: true });

  let mockBase = '';
  const mock = http.createServer(async (req, res) => {
    const url = new URL(req.url, mockBase);

    if (req.method === 'POST' && url.pathname === '/login') {
      const raw = await readBody(req);
      const params = new URLSearchParams(raw);
      assert.equal(params.get('user'), 'alice');
      assert.equal(params.get('password'), 'secret');
      assert.equal(params.get('code'), '123456');
      assert.equal(params.get('next'), '/');
      res.writeHead(302, {
        'set-cookie': 'hl_s=mock-cookie; Path=/; HttpOnly',
        location: '/',
      });
      res.end();
      return;
    }

    if (req.method === 'GET' && url.pathname === '/') {
      assert.equal(req.headers.cookie, 'hl_s=mock-cookie');
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok');
      return;
    }

    if (req.method === 'GET' && url.pathname === '/hub-api/snapshot') {
      assert.equal(req.headers.cookie, 'hl_s=mock-cookie');
      assert.equal(url.searchParams.has('t'), false);
      assert.equal(url.searchParams.get('foo'), 'bar');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, items: [] }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/hub-api/run') {
      assert.equal(req.headers.cookie, 'hl_s=mock-cookie');
      assert.equal(req.headers['x-hub-request'], 'local-ui');
      assert.ok(req.headers['idempotency-key']);
      assert.equal(req.headers.origin, mockBase);
      assert.equal(req.headers.referer, `${mockBase}/`);
      const body = JSON.parse(await readBody(req));
      assert.equal(body.prompt, 'hi');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, started: true }));
      return;
    }

    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
  });

  await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
  mockBase = `http://127.0.0.1:${mock.address().port}`;

  fs.writeFileSync(
    path.join(dir, 'config.json'),
    JSON.stringify({
      delta: { portal: mockBase, hub: mockBase, uiPort: 0 },
    }),
  );

  let server = null;
  try {
    server = await start(dir, key, null, null, true);

    // 1. Status before login
    {
      const r = await server.api('delta/status');
      assert.equal(r.status, 200);
      const body = await r.json();
      assert.equal(body.configured, true);
      assert.equal(body.loggedIn, false);
    }

    // 2. Login
    {
      const r = await server.api('delta/login', {
        method: 'POST',
        headers: { 'x-token': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          user: 'alice',
          password: 'secret',
          code: '123 456',
        }),
      });
      assert.equal(r.status, 200);
      const body = await r.json();
      assert.equal(body.ok, true);
      assert.equal(body.configured, true);
      assert.equal(body.loggedIn, true);
      assert.equal(body.user, 'alice');
    }

    // 3. Proxy GET /api/delta/hub/snapshot
    {
      const r = await server.api(`delta/hub/snapshot?t=${encodeURIComponent(key)}&foo=bar`);
      assert.equal(r.status, 200);
      const body = await r.json();
      assert.deepEqual(body, { ok: true, items: [] });
    }

    // 4. Proxy POST /api/delta/hub/run
    {
      const r = await server.api('delta/hub/run', {
        method: 'POST',
        headers: { 'x-token': key, 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'hi' }),
      });
      assert.equal(r.status, 200);
      const body = await r.json();
      assert.deepEqual(body, { ok: true, started: true });
    }

    // 5. Disallowed POST /api/delta/hub/forbidden -> 403
    {
      const r = await server.api('delta/hub/forbidden', {
        method: 'POST',
        headers: { 'x-token': key, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(r.status, 403);
    }

    // 6. Handoff -> 200 with cookie
    {
      const r = await server.api('delta/handoff');
      assert.equal(r.status, 200);
      const body = await r.json();
      assert.equal(body.url, `${mockBase}/`);
      assert.equal(body.cookie, 'hl_s=mock-cookie');
    }

    // 7. Remote header x-real-ip -> 403
    {
      const r = await server.api('delta/status', {
        headers: { 'x-token': key, 'x-real-ip': '192.0.2.1' },
      });
      assert.equal(r.status, 403);
    }

    // 8. Logout -> 200 and loggedIn: false
    {
      const r = await server.api('delta/logout', {
        method: 'POST',
        headers: { 'x-token': key },
      });
      assert.equal(r.status, 200);
      const body = await r.json();
      assert.equal(body.ok, true);

      const st = await (await server.api('delta/status')).json();
      assert.equal(st.loggedIn, false);
    }

    console.log('PASS native delta hub plugin');
  } finally {
    try {
      await server?.stop(true);
    } finally {
      mock.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
