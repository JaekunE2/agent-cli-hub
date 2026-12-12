'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRemoteCliManager, SUPPORTED_REMOTE_CLIS, resolveRemoteCwd, shPathExpr } = require('../remote-cli');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'hub-remote-cli-test-'));
}

test('remote recovery attaches only to the same recorded tmux session and never starts a replacement', async t => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const mgr = createRemoteCliManager({ dir, config: { gpu: { servers: [{ id: 'host', ssh: 'fixture@localhost' }] } } });
  const record = { hostId: 'host', cli: 'codex', tmuxSession: 'hub-codex-112233aabbcc' };
  const ready = (server, command) => {
    assert.equal(server.id, 'host');
    assert.equal(command, "tmux has-session -t '=hub-codex-112233aabbcc'");
    return { ok: true };
  };
  const result = await mgr.reattach(record, ready);
  assert.equal(result.args.at(-1), "tmux attach-session -t '=hub-codex-112233aabbcc'");
  await assert.rejects(mgr.reattach(record, () => ({ ok: false })), { status: 409 });
  await assert.rejects(mgr.reattach({ ...record, tmuxSession: 'other-session' }, ready), { status: 404 });
});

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

test('listHosts loads workdir, remotePaths, and filters disabled remoteCliEnabled hosts', () => {
  const dir = makeTempDir();
  try {
    const mgr = createRemoteCliManager({
      dir,
      config: {
        gpu: {
          servers: [
            { id: 'gpu-1', name: 'GPU 01', ssh: 'u@10.0.0.1', workdir: '/work/main', remotePaths: ['/work/repo-a', '/work/repo-b'] },
            { id: 'gpu-off', name: 'GPU Off', ssh: 'u@10.0.0.2', remoteCliEnabled: false },
          ],
        },
      },
    });
    const enabled = mgr.listHosts();
    assert.equal(enabled.length, 1);
    assert.equal(enabled[0].id, 'gpu-1');
    assert.equal(enabled[0].remoteDir, '/work/main');
    assert.deepEqual(enabled[0].remotePaths, ['/work/repo-a', '/work/repo-b']);
    const all = mgr.listHosts({ includeDisabled: true });
    assert.equal(all.length, 2);
    assert.equal(all.find((x) => x.id === 'gpu-off').remoteCliEnabled, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveRemoteCwd supports subfolder creation under root and explicit paths', () => {
  // Empty -> server root or default $HOME/hub-workspaces
  assert.equal(resolveRemoteCwd('', '/data/work'), '/data/work');
  assert.equal(resolveRemoteCwd('', ''), '$HOME/hub-workspaces');
  // Relative folder name -> created under root
  assert.equal(resolveRemoteCwd('exp-01', '/data/work'), '/data/work/exp-01');
  assert.equal(resolveRemoteCwd('team/exp-02', ''), '$HOME/hub-workspaces/team/exp-02');
  // Path traversal sanitized
  assert.equal(resolveRemoteCwd('../../etc', '/data/work'), '/data/work/etc');
  // Explicit absolute or ~/ path -> used directly
  assert.equal(resolveRemoteCwd('/mnt/ssd/repo', '/data/work'), '/mnt/ssd/repo');
  assert.equal(resolveRemoteCwd('~/projects/app', '/data/work'), '$HOME/projects/app');
  // Safe shell path quoting
  assert.equal(shPathExpr('$HOME/hub-workspaces/exp-01'), '"$HOME"/\'hub-workspaces/exp-01\'');
  assert.equal(shPathExpr('/data/work/exp-01'), '\'/data/work/exp-01\'');
});
