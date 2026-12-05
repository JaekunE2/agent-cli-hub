'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRemoteCliManager, SUPPORTED_REMOTE_CLIS } = require('../remote-cli');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'hub-remote-cli-test-'));
}

test('SUPPORTED_REMOTE_CLIS allows only claude and codex', () => {
  assert.deepEqual([...SUPPORTED_REMOTE_CLIS].sort(), ['claude', 'codex']);
});

test('listHosts merges config servers and strips raw password', () => {
  const dir = makeTempDir();
  try {
    const mgr = createRemoteCliManager({
      dir,
      config: {
        gpu: {
          servers: [
            { id: 'gpu-1', name: 'GPU 01', ssh: 'user@10.0.0.1', port: 2222, password: 'super-secret-password', remoteDir: '/work' },
            { id: 'gpu-2', name: 'GPU 02', ssh: 'user@10.0.0.2', key: '/path/to/id_ed25519' },
          ],
        },
      },
    });
    const hosts = mgr.listHosts();
    assert.equal(hosts.length, 2);
    const h1 = hosts.find((h) => h.id === 'gpu-1');
    const h2 = hosts.find((h) => h.id === 'gpu-2');
    assert.equal(h1.hasPassword, true);
    assert.equal(h1.hasKey, false);
    assert.equal(h1.port, 2222);
    assert.equal(h1.remoteDir, '/work');
    assert.equal('password' in h1, false);
    assert.equal(h2.hasKey, true);
    assert.equal(h2.hasPassword, false);
    assert.equal('key' in h2, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('prepareIsolatedLaunch rejects unsupported CLIs and unknown hosts', async () => {
  const dir = makeTempDir();
  try {
    const mgr = createRemoteCliManager({
      dir,
      config: {
        gpu: {
          servers: [{ id: 'gpu-1', name: 'GPU 01', ssh: 'user@10.0.0.1' }],
        },
      },
    });
    await assert.rejects(
      () => mgr.prepareIsolatedLaunch({ hostId: 'gpu-1', cli: 'agy', cwd: '', args: [] }),
      (err) => err && err.status === 400
    );
    await assert.rejects(
      () => mgr.prepareIsolatedLaunch({ hostId: 'gpu-1', cli: 'cursor', cwd: '', args: [] }),
      (err) => err && err.status === 400
    );
    await assert.rejects(
      () => mgr.prepareIsolatedLaunch({ hostId: 'missing-host', cli: 'claude', cwd: '', args: [] }),
      (err) => err && err.status === 404
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('installCli rejects unsupported CLIs and unknown hosts', async () => {
  const dir = makeTempDir();
  try {
    const mgr = createRemoteCliManager({
      dir,
      config: {
        gpu: {
          servers: [{ id: 'gpu-1', name: 'GPU 01', ssh: 'user@10.0.0.1' }],
        },
      },
    });
    const r1 = await mgr.installCli('gpu-1', 'agy');
    assert.equal(r1.ok, false);
    assert.match(r1.error, /Claude Code/);
    const r2 = await mgr.installCli('missing-host', 'claude');
    assert.equal(r2.ok, false);
    assert.match(r2.error, /missing-host/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
