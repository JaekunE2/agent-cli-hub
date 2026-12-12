'use strict';
// plugins/hub-cleanup: content report before moving, never-delete extensions, settings saved to config.json.
// Nothing is moved here (the built-in trash is <drive>:\.hub-trash, shared with real use); the approval is denied.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PLUGIN = path.join(__dirname, '..', 'plugins', 'hub-cleanup');

test('scan writes a content report, the approval names it, protected extensions stay out; settings go to config.json', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ach-cleanup-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, 'work'), hub = path.join(tmp, 'hub');
  const put = (rel, data, days) => {
    const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data);
    const at = new Date(Date.now() - days * 864e5); fs.utimesSync(f, at, at);
  };
  const big = Buffer.alloc(2 << 20, 3);
  put('a/scan.ply', big, 10); put('b/scan.ply', big, 10); put('a/doc.hwp', big, 10); put('b/doc.hwp', big, 10);
  put('logs/old.log', 'x', 90); put('logs/new.log', 'x', 1);
  fs.mkdirSync(hub, { recursive: true });
  const cfg = { other: 1, hubCleanup: { min_age_days: 3, stage1_days: 14, stage2_days: 7, protect: [], protect_ext: ['.hwp'],
    rules: [{ name: 'dup', type: 'duplicates', level: 'confirm', min_mb: 1, roots: [root] }, { name: 'logs', type: 'old_files', level: 'confirm', days: 30, pattern: '*.log', roots: [root] }] } };
  fs.writeFileSync(path.join(hub, 'config.json'), JSON.stringify(cfg));
  const mod = require(path.join(PLUGIN, 'server.js'))({ id: 'hub-cleanup', dir: PLUGIN, config: cfg, instance: { main: true }, baseDir: hub,
    dataDir: path.join(hub, 'data', 'plugins', 'hub-cleanup'), log() {} });
  async function call(method, p, b) {
    const out = {}; const url = new URL(`http://x${p}`);
    await mod.handleApi(url.pathname, url, { method }, {}, async () => b || {}, (_r, code, json) => { out.code = code; out.json = json; });
    return out;
  }
  await call('POST', '/api/cleanup/run');
  for (let i = 0; i < 150 && !(await call('GET', '/api/cleanup')).json.pending.length; i++) await new Promise((r) => setTimeout(r, 200));
  const p = (await call('GET', '/api/cleanup')).json.pending[0];
  assert.ok(p, 'an approval is pending');
  assert.match(p.brief, /3D·점군 1개/);
  const rep = (await call('GET', `/api/cleanup/report?name=${encodeURIComponent(p.reportMd)}`)).json.text;
  assert.match(rep, /scan\.ply/); assert.match(rep, /old\.log/);
  assert.doesNotMatch(rep, /doc\.hwp|new\.log/);
  assert.equal((await call('GET', '/api/cleanup/report?name=..%2Fconfig.json')).code, 400);
  const approval = JSON.parse(fs.readFileSync(path.join(hub, 'approvals', `${p.id}.json`), 'utf8'));
  assert.match(approval.detail, /내용: .*보고서: /s);

  assert.equal((await call('POST', '/api/cleanup/settings', { min_age_days: 5, stage1_days: 20, stage2_days: 10, protect_ext: 'hwp, .PDF *.pt',
    rules: [{ index: 1, name: 'logs', days: 60 }], schedule: { weekday: 0, at: '03:30' } })).code, 200);
  const saved = JSON.parse(fs.readFileSync(path.join(hub, 'config.json'), 'utf8'));
  assert.equal(saved.other, 1);
  assert.deepEqual(saved.hubCleanup.protect_ext, ['.hwp', '.pdf', '.pt']);
  assert.equal(saved.hubCleanup.rules[1].days, 60);
  assert.deepEqual(saved.hubCleanup.schedule, { weekday: 0, at: '03:30' });
  assert.equal((await call('POST', '/api/cleanup/settings', { schedule: { weekday: 9, at: '3' } })).code, 400);
  assert.equal((await call('POST', '/api/cleanup/settings', { stage1_days: -1 })).code, 400);
  assert.equal((await call('POST', '/api/cleanup/settings', { rules: [{ index: 1, name: 'renamed', days: 3 }] })).code, 409);
  assert.equal((await call('GET', '/api/cleanup')).json.settings.stage1Days, 20);

  await call('POST', '/api/cleanup/approve', { id: p.id, approve: false });
  assert.ok(fs.existsSync(path.join(root, 'b', 'scan.ply')));
  mod.stop();
});
