'use strict';
// Requests plugin (plugins/requests): text-only inbox — add / list / update / prompt, input cleaning, side instances.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const factory = require('../plugins/requests/server');

function make({ main = true, config = {} } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ach-requests-'));
  const events = [];
  const mod = factory({ id: 'requests', dir: path.join(__dirname, '..', 'plugins', 'requests'), config, instance: { main }, baseDir: dataDir, dataDir,
    routeBase: '/api/plugins/requests', hub: { publishEvent: (t, d) => events.push([t, d]) }, log() {} });
  async function call(method, p, b) {
    const out = {};
    const url = new URL(`http://x${p}`);
    const handled = await mod.handleApi(url.pathname, url, { method }, {}, async () => b || {}, (_res, code, json) => { out.code = code; out.json = json; });
    return { handled, ...out };
  }
  return { mod, call, dataDir, events };
}

test('add → list → update → done keeps a history and only text', async () => {
  const { call, dataDir, events } = make();
  const a = await call('POST', '/api/plugins/requests/add', { type: 'bug', text: 'GX10 drive list hangs\u0007\r\nsteps: open drive', source: 'test' });
  assert.equal(a.code, 200);
  assert.equal(a.json.item.id, 'R1');
  assert.equal(a.json.item.title, 'GX10 drive list hangs');
  assert.equal(a.json.item.text, 'GX10 drive list hangs\nsteps: open drive');
  const b = await call('POST', '/api/plugins/requests/add', { type: 'nonsense', title: 'x', text: 'y' });
  assert.equal(b.json.item.type, 'other');
  assert.equal(b.json.item.id, 'R2');

  const l = await call('GET', '/api/plugins/requests?status=open');
  assert.deepEqual(l.json.items.map((x) => x.id), ['R2', 'R1']);

  const c = await call('POST', '/api/plugins/requests/update', { id: 'r1', status: 'doing', by: 't:5' });
  assert.equal(c.json.item.status, 'doing');
  assert.equal(c.json.item.owner, 't:5');
  await call('POST', '/api/plugins/requests/update', { id: '1', note: 'found it', by: 't:5' });
  const d = await call('POST', '/api/plugins/requests/update', { id: 'R1', status: 'done', note: 'fixed timeout', by: 't:5' });
  assert.deepEqual(d.json.item.notes.map((n) => n.status || n.text), ['doing', 'found it', 'done']);

  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'requests.json'), 'utf8'));
  assert.equal(saved.seq, 2);
  assert.equal(saved.items.find((x) => x.id === 'R1').status, 'done');
  assert.ok(events.length >= 4);
});

test('bad input is refused with a reason', async () => {
  const { call } = make();
  assert.equal((await call('POST', '/api/plugins/requests/add', { text: '   ' })).code, 400);
  assert.equal((await call('POST', '/api/plugins/requests/update', { id: 'R9', status: 'done' })).code, 404);
  await call('POST', '/api/plugins/requests/add', { text: 'a' });
  assert.equal((await call('POST', '/api/plugins/requests/update', { id: 'R1', status: 'finished' })).code, 400);
  assert.equal((await call('POST', '/api/plugins/requests/update', { id: 'R1' })).code, 400);
  assert.equal((await call('POST', '/api/plugins/requests/dispatch', { id: 'R1', to: 'term 3' })).code, 400);
});

test('prompt tells the agent how to report back', async () => {
  const { call } = make();
  await call('POST', '/api/plugins/requests/add', { type: 'feature', text: 'export the list as CSV' });
  const p = await call('GET', '/api/plugins/requests/prompt/R1');
  assert.match(p.json.prompt, /R1/);
  assert.match(p.json.prompt, /export the list as CSV/);
  assert.match(p.json.prompt, /ccd requests done R1/);
  assert.match(p.json.prompt, /ccd requests block R1/);
});

test('side instance reads and adds but does not dispatch; config false disables', async () => {
  const { call } = make({ main: false });
  await call('POST', '/api/plugins/requests/add', { text: 'a' });
  assert.equal((await call('POST', '/api/plugins/requests/dispatch', { id: 'R1' })).code, 403);
  assert.equal((await call('GET', '/api/other')).handled, false);
  assert.equal(make({ config: { requests: false } }).mod.enabled, false);
});

test('overview counts open and in-progress requests', async () => {
  const { call, mod } = make();
  await call('POST', '/api/plugins/requests/add', { text: 'a' });
  await call('POST', '/api/plugins/requests/add', { text: 'b' });
  await call('POST', '/api/plugins/requests/update', { id: 'R2', status: 'doing' });
  assert.deepEqual(mod.overview().requestsInbox, { open: 1, doing: 1 });
});
