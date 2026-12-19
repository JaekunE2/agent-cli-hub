'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { once } = require('node:events');
const { promisify } = require('node:util');

test('ccd scopes its identity to the current Hub and checks SSH eligibility before queueing', async (t) => {
  const routes = [];
  let pinned;
  const server = http.createServer(async (req, res) => {
    routes.push(req.url);
    let result = {};
    if (req.url === '/api/overview') result = {
      live: [], consoles: [], terms: [{ id: '7', title: 'Codex', exited: null }],
    };
    if (req.url === '/api/artifacts/add') {
      let body = '';
      for await (const chunk of req) body += chunk;
      pinned = JSON.parse(body);
      result = { ok: true, path: pinned.path };
    }
    if (req.url.startsWith('/api/gpu/remote?')) result = { canLaunch: false };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(result));
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const run = (...args) => promisify(execFile)(process.execPath, [path.join(__dirname, '../ccd.js'), ...args], {
    timeout: 8000,
    env: { ...process.env, CCD_TOKEN: 'fixture', CCD_BASE: '', CCD_PORT: '',
      CLAUDE_PID: '', ACH_TERM_ID: '7', ACH_HOOK_PORT: String(server.address().port) },
  });

  await run('artifact', 'add', 'report.md');
  assert.equal(pinned.term, '7');
  assert.equal(pinned.session, '');
  await assert.rejects(run('send', 't:7', 'hello'), err => /own session|yourself/i.test(err.stderr));
  await assert.rejects(run('gpu', 'run', '--gpu', '03', '--mem', '8G', '--', 'python', 'train.py'),
    err => /Reload the Hub GPU module/.test(err.stderr));
  assert.ok(routes.some(route => route.startsWith('/api/gpu/remote?host=03')));
  assert.ok(!routes.some(route => route.startsWith('/api/gpu/request') || route.startsWith('/api/term/write')));
});
