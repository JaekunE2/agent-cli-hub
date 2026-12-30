'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const start = require('./native-server-fixture.cjs');

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-local-proxy-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });

  const mock = http.createServer((req, res) => {
    if (req.url === '/hello.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.url === '/redir') {
      const addr = mock.address();
      res.writeHead(302, {
        location: `http://127.0.0.1:${addr.port}/hello.json`,
      });
      res.end();
      return;
    }
    if (req.url === '/') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'x-frame-options': 'DENY',
      });
      res.end(
        '<!doctype html><html><head><title>Mock</title></head>' +
          '<body><script src="/assets/app.js"></script>' +
          '<a href="/about">About</a>' +
          '<img src="//cdn.example.com/x.png"></body></html>',
      );
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  });

  await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
  const mockPort = mock.address().port;

  let server = null;
  try {
    server = await start(dir, key, null, null, true);
    const base = `http://127.0.0.1:${server.port}`;

    // 1. Bad token -> 401
    {
      const r = await fetch(`${base}/local-proxy/${mockPort}/wrong-token/`);
      assert.equal(r.status, 401);
    }

    // 2. Bad Origin -> 401
    {
      const r = await fetch(`${base}/local-proxy/${mockPort}/${key}/`, {
        headers: { origin: 'http://evil.example.com' },
      });
      assert.equal(r.status, 401);
    }

    // 3. Proxy header -> 403
    {
      const r = await fetch(`${base}/local-proxy/${mockPort}/${key}/`, {
        headers: { 'x-forwarded-for': '1.2.3.4' },
      });
      assert.equal(r.status, 403);
    }

    // 4. Disallowed port (80 and ptyPort) -> 403
    {
      const r80 = await fetch(`${base}/local-proxy/80/${key}/`);
      assert.equal(r80.status, 403);

      const rPty = await fetch(`${base}/local-proxy/${server.id.ptyPort}/${key}/`);
      assert.equal(rPty.status, 403);

      const rHub = await fetch(`${base}/local-proxy/${server.port}/${key}/`);
      assert.equal(rHub.status, 403);
    }

    // 5. No trailing slash -> 302 with location ending in '/'
    {
      const r = await fetch(`${base}/local-proxy/${mockPort}/${key}?foo=1`, {
        redirect: 'manual',
      });
      assert.equal(r.status, 302);
      assert.equal(
        r.headers.get('location'),
        `/local-proxy/${mockPort}/${key}/?foo=1`,
      );
      assert.equal(r.headers.get('cache-control'), 'no-store');
    }

    // 6. Root HTML -> 200 with rewritten /assets/app.js and injected shim
    {
      const r = await fetch(`${base}/local-proxy/${mockPort}/${key}/`);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('x-frame-options'), null);
      const html = await r.text();
      assert(
        html.includes(`src="/local-proxy/${mockPort}/${key}/assets/app.js"`),
        'expected rewritten script src',
      );
      assert(
        html.includes(`href="/local-proxy/${mockPort}/${key}/about"`),
        'expected rewritten link href',
      );
      assert(
        html.includes('src="//cdn.example.com/x.png"'),
        'expected protocol-relative URL preserved',
      );
      assert(
        html.includes(`<head><script>(function(){var B="/local-proxy/${mockPort}/${key}";`),
        'expected injected shim after <head>',
      );
    }

    // 7. Redirect -> 302 with rewritten Location
    {
      const r = await fetch(`${base}/local-proxy/${mockPort}/${key}/redir`, {
        redirect: 'manual',
      });
      assert.equal(r.status, 302);
      assert.equal(
        r.headers.get('location'),
        `/local-proxy/${mockPort}/${key}/hello.json`,
      );
    }

    // 8. JSON passthrough -> 200 { ok: true }
    {
      const r = await fetch(`${base}/local-proxy/${mockPort}/${key}/hello.json`);
      assert.equal(r.status, 200);
      assert.deepEqual(await r.json(), { ok: true });
    }

    console.log('check-native-local-proxy: ok');
  } finally {
    if (server) await server.stop(true).catch(() => {});
    await new Promise((resolve) => mock.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
