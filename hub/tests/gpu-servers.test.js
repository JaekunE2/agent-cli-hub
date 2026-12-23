'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('node:vm');

const gpuQueue = require('../gpu');

test('gpuQueue persists UI-added remote servers in gpu-servers.json and validates inputs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-gpu-srv-'));
  try {
    const q = gpuQueue({ dir, config: {} });
    const call = async (method, p, body) => {
      let status = 0;
      let data = null;
      await q.handle(p, new URL(`http://127.0.0.1${p}`), { method }, async () => body || {}, (code, obj) => {
        status = code;
        data = obj;
      });
      return { status, data };
    };

    // Invalid ID rejected
    const badId = await call('POST', '/api/gpu/servers', { action: 'save', id: 'local', ssh: 'u@h' });
    assert.equal(badId.status, 400);

    // Invalid SSH target rejected
    const badSsh = await call('POST', '/api/gpu/servers', { action: 'save', ssh: 'u@h;rm' });
    assert.equal(badSsh.status, 400);

    // Auto-generates ID when omitted and never exposes password in /api/gpu
    const savedFile = path.join(dir, 'gpu-servers.json');
    fs.writeFileSync(savedFile, JSON.stringify({
      servers: [{ id: 'box1', name: 'Box 1', ssh: 'ubuntu@10.0.0.2', port: 2222, password: 'super-secret-pw', auto: true }],
      removedIds: [],
    }));
    const q2 = gpuQueue({ dir, config: {} });
    let snap = null;
    await q2.handle('/api/gpu', new URL('http://127.0.0.1/api/gpu'), { method: 'GET' }, async () => ({}), (_c, obj) => { snap = obj; });
    assert.equal(snap.servers.length, 1);
    assert.equal(snap.servers[0].id, 'box1');
    assert.equal(snap.servers[0].port, 2222);
    assert.equal(snap.servers[0].auto, true);
    assert.equal(snap.servers[0].hasPassword, true);
    assert.equal(snap.servers[0].canLaunch, true);
    assert.doesNotMatch(JSON.stringify(snap), /super-secret-pw/);

    const blocked = await (async () => {
      let response;
      await q2.handle('/api/gpu/request', new URL('http://127.0.0.1/api/gpu/request'), { method: 'POST' },
        async () => ({ gpu: 'box1', heartbeat: true, mem: '8G' }), (code, data) => { response = { code, data }; });
      return response;
    })();
    assert.equal(blocked.code, 400);
    assert.match(blocked.data.error, /updated ccd on the Hub PC/);
    let remote, accepted;
    await q2.handle('/api/gpu/remote', new URL('http://127.0.0.1/api/gpu/remote?host=box1'), { method: 'GET' },
      async () => ({}), (_, data) => { remote = data; });
    assert.equal(remote.authMode, 'password');
    assert.doesNotMatch(JSON.stringify(remote), /super-secret-pw/);
    await q2.handle('/api/gpu/request', new URL('http://127.0.0.1/api/gpu/request'), { method: 'POST' },
      async () => ({ gpu: 'box1', heartbeat: true, passwordSsh: true, mem: '8G' }), (code, data) => { accepted = { code, data }; });
    assert.equal(accepted.code, 200);
    assert.equal(accepted.data.status, 'waiting');

    await q2.handle('/api/gpu/servers', new URL('http://127.0.0.1/api/gpu/servers'), { method: 'POST' }, async () => ({ action: 'delete', id: 'box1' }), () => {});
    let snapAfter = null;
    await q2.handle('/api/gpu', new URL('http://127.0.0.1/api/gpu'), { method: 'GET' }, async () => ({}), (_c, obj) => { snapAfter = obj; });
    assert.equal(snapAfter.servers.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('remote job VRAM counts only GPU processes in the job process group', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-gpu-job-'));
  const file = path.join(dir, 'queue.json');
  t.after(() => { fs.unlinkSync(file); fs.rmdirSync(dir); });
  const ticket = { id: 'g1', gpu: 'box1:0', status: 'granted', grantedAt: Date.now(), memMB: 0,
    remoteJob: { pid: 101, dir: '.ccd-jobs/g1' } };
  fs.writeFileSync(file, JSON.stringify({ tickets: [ticket], durationsSeeded: true }));
  const ctx = vm.createContext({ module: { exports: {} }, process, require: (name) => name === 'child_process' ? {
    execFile(cmd, args, opts, cb) {
      const out = cmd === 'ssh' ? [
        '0, GPU-aaa, GPU model A, 16000, 10000, 80', '1, GPU-bbb, GPU model B, 16000, 800, [N/A]', '__APPS__',
        '102, python, GPU-aaa, 4100', '103, python, GPU-aaa, 2900', '202, python, GPU-aaa, 3000', '104, python, GPU-bbb, 800',
        '__GPU_GROUPS__', '101 101', '102 101', '103 101', '104 101', '202 201', '__MEM__', '__JOB__ g1 run',
      ].join('\n') : '';
      cb(null, out, '');
    },
  } : require(name.startsWith('./') ? '../' + name.slice(2) : name) });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../gpu.js'), 'utf8'), ctx);
  const q = ctx.module.exports({ dir, file: 'queue.json', config: { gpu: { servers: [{ id: 'box1', ssh: 'u@h' }] } } });
  const call = async (method, route, body) => {
    let data;
    await q.handle(route, new URL('http://localhost' + route), { method }, async () => body, (_, obj) => { data = obj; });
    return data;
  };
  await call('POST', '/api/gpu/servers', { action: 'probe', id: 'box1' });
  const snap = await call('GET', '/api/gpu');
  assert.equal(snap.active[0].jobVramMB, 7000);
  assert.equal(snap.active[0].memMB, 0);
  assert.equal(snap.gpus[0].util, 80);
  assert.equal(snap.gpus[1].util, null);
  assert.equal(snap.gpus[0].usedMB, 10000);
});
