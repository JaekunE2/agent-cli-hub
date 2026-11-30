'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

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
    assert.doesNotMatch(JSON.stringify(snap), /super-secret-pw/);

    await q2.handle('/api/gpu/servers', new URL('http://127.0.0.1/api/gpu/servers'), { method: 'POST' }, async () => ({ action: 'delete', id: 'box1' }), () => {});
    let snapAfter = null;
    await q2.handle('/api/gpu', new URL('http://127.0.0.1/api/gpu'), { method: 'GET' }, async () => ({}), (_c, obj) => { snapAfter = obj; });
    assert.equal(snapAfter.servers.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
