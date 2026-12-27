'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHubUpdater, parseSemver, compareSemver, parseGithubRepo } = require('../hub-update');

function makeTempRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-update-test-'));
  const hubDir = path.join(root, 'hub');
  fs.mkdirSync(path.join(root, '.git'), { recursive: true });
  fs.mkdirSync(path.join(hubDir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(hubDir, 'package.json'), JSON.stringify({ name: 'agent-cli-hub', version: '1.0.0' }));
  return { root, hubDir };
}

test('semver parsing and comparison handles v prefix and prereleases', () => {
  assert.deepEqual(parseSemver('v1.2.3'), { major: 1, minor: 2, patch: 3, pre: [] });
  assert.equal(compareSemver('v1.2.0', '1.1.9'), 1);
  assert.equal(compareSemver('1.2.0-rc.1', '1.2.0'), -1);
  assert.equal(compareSemver('1.2.0-rc.2', '1.2.0-rc.1'), 1);
  assert.equal(compareSemver('v1.2.0', '1.2.0'), 0);
});

test('parseGithubRepo extracts owner/repo from https and ssh remotes', () => {
  assert.equal(parseGithubRepo('https://github.com/JaekunE2/agent-cli-hub.git'), 'JaekunE2/agent-cli-hub');
  assert.equal(parseGithubRepo('https://github.com/JaekunE2/agent-cli-hub'), 'JaekunE2/agent-cli-hub');
  assert.equal(parseGithubRepo('git@github.com:JaekunE2/agent-cli-hub.git'), 'JaekunE2/agent-cli-hub');
  assert.equal(parseGithubRepo(''), null);
});

test('checkLatest detects newer GitHub release and treats 404 as no release', async (t) => {
  const { root, hubDir } = makeTempRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  let mode = 'release';
  const updater = createHubUpdater({
    baseDir: hubDir,
    repoRoot: root,
    gitExec: async (args) => {
      if (args[0] === 'rev-parse' && args[1] === '--short') return 'abc1234';
      if (args[0] === 'rev-parse' && args[1] === 'HEAD') return 'abc1234567890';
      if (args[0] === 'rev-parse' && args[1] === '--abbrev-ref') return 'main';
      if (args[0] === 'describe') return 'v1.0.0';
      if (args[0] === 'remote') return 'https://github.com/JaekunE2/agent-cli-hub.git';
      return '';
    },
    fetchFn: async (url) => {
      if (mode === 'release' && url.endsWith('/releases/latest')) {
        return {
          ok: true,
          status: 200,
          headers: new Map([['etag', '"e1"']]),
          json: async () => ({
            tag_name: 'v1.2.0',
            name: 'v1.2.0 Release',
            body: '- 새 기능 추가\n- 버그 수정',
            html_url: 'https://github.com/JaekunE2/agent-cli-hub/releases/tag/v1.2.0',
            published_at: '2026-12-14T00:00:00Z',
          }),
        };
      }
      return { ok: false, status: 404 };
    },
  });

  const st1 = await updater.checkLatest({ force: true });
  assert.equal(st1.available.tag, 'v1.2.0');
  assert.equal(st1.available.notes, '- 새 기능 추가\n- 버그 수정');
  assert.equal(st1.pending, true);

  mode = 'none';
  const st2 = await updater.checkLatest({ force: true });
  assert.equal(st2.available, null);
  assert.equal(st2.pending, false);
  assert.equal(st2.error, null);
});

test('applyUpdate enforces dirty guard, supports stash, saves one-time sticky note, and supports rollback', async (t) => {
  const { root, hubDir } = makeTempRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const gitLog = [];
  let dirty = true;
  let currentTag = 'v1.0.0';
  let currentCommit = '1111111';
  let restarted = 0;

  const updater = createHubUpdater({
    baseDir: hubDir,
    repoRoot: root,
    gitExec: async (args) => {
      gitLog.push(args.join(' '));
      if (args[0] === 'rev-parse' && args[1] === '--short') return currentCommit.slice(0, 7);
      if (args[0] === 'rev-parse' && args[1] === 'HEAD') return currentCommit;
      if (args[0] === 'rev-parse' && args[1] === '--abbrev-ref') return 'main';
      if (args[0] === 'describe') return currentTag;
      if (args[0] === 'remote') return 'https://github.com/JaekunE2/agent-cli-hub.git';
      if (args[0] === 'status') return dirty ? ' M hub/server.js' : '';
      if (args[0] === 'merge-base') throw new Error('not ancestor');
      if (args[0] === 'stash' && args[1] === 'push') { dirty = false; return 'Saved'; }
      if (args[0] === 'checkout') {
        currentTag = args[1];
        currentCommit = args[1] === 'v1.2.0' ? '2222222' : '1111111';
        return '';
      }
      if (args[0] === 'diff') return '';
      return '';
    },
    fetchFn: async () => ({
      ok: true,
      status: 200,
      headers: new Map(),
      json: async () => ({ tag_name: 'v1.2.0', name: 'v1.2.0', body: '스티커 메모 테스트 로그' }),
    }),
    restartServer: () => { restarted++; },
  });

  await updater.checkLatest({ force: true });
  await assert.rejects(() => updater.applyUpdate({ stash: false }), (err) => err.code === 409 && err.dirtyFiles.length === 1);

  const res = await updater.applyUpdate({ stash: true });
  await res.done;
  assert.equal(restarted, 1);
  assert.ok(gitLog.some((c) => c.startsWith('stash push')));
  assert.ok(gitLog.includes('checkout v1.2.0'));

  const stAfter = await updater.getState();
  assert.equal(stAfter.postUpdateNote.version, 'v1.2.0');
  assert.equal(stAfter.postUpdateNote.notes, '스티커 메모 테스트 로그');
  assert.equal(stAfter.postUpdateNote.stashed, true);
  assert.equal(stAfter.rollback.tag, 'v1.0.0');

  updater.dismissNote();
  const stDismissed = await updater.getState();
  assert.equal(stDismissed.postUpdateNote, null);

  const rbRes = await updater.rollbackUpdate();
  await rbRes.done;
  assert.equal(restarted, 2);
  assert.ok(gitLog.includes('checkout main'));
  assert.ok(gitLog.includes('reset --hard 1111111'));
});

test('applyUpdate prefers fast-forward on branch, extracts desktopAsset, and detects versionMismatch', async (t) => {
  const { root, hubDir } = makeTempRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  fs.mkdirSync(path.join(root, 'desktop'), { recursive: true });
  fs.writeFileSync(path.join(root, 'desktop', 'tauri.conf.json'), JSON.stringify({ version: '1.3.0' }));

  const gitLog = [];
  let currentTag = 'v1.0.0';
  let currentCommit = '1111111';
  let currentBranch = 'main';

  const updater = createHubUpdater({
    baseDir: hubDir,
    repoRoot: root,
    gitExec: async (args) => {
      gitLog.push(args.join(' '));
      if (args[0] === 'rev-parse' && args[1] === '--short') return currentCommit.slice(0, 7);
      if (args[0] === 'rev-parse' && args[1] === 'HEAD') return currentCommit;
      if (args[0] === 'rev-parse' && args[1] === '--abbrev-ref') return currentBranch;
      if (args[0] === 'describe') return currentTag;
      if (args[0] === 'remote') return 'https://github.com/JaekunE2/agent-cli-hub.git';
      if (args[0] === 'merge-base') return '';
      if (args[0] === 'merge' && args[1] === '--ff-only') {
        currentTag = args[2];
        currentCommit = '2222222';
        return '';
      }
      if (args[0] === 'checkout') {
        currentBranch = args[1];
        return '';
      }
      if (args[0] === 'reset') {
        currentCommit = args[2];
        currentTag = 'v1.0.0';
        return '';
      }
      return '';
    },
    fetchFn: async () => ({
      ok: true,
      status: 200,
      headers: new Map(),
      json: async () => ({
        tag_name: 'v1.2.0',
        name: 'v1.2.0',
        body: 'FF 업데이트 테스트',
        assets: [{ name: 'Agent-CLI-Hub_1.2.0_x64-setup.exe', state: 'uploaded', size: 12345, browser_download_url: 'https://github.com/JaekunE2/agent-cli-hub/releases/download/v1.2.0/setup.exe' }],
      }),
    }),
    restartServer: () => {},
  });

  const before = await updater.getLocalInfo();
  assert.deepEqual(before.versionMismatch, { hub: '1.0.0', desktop: '1.3.0' });
  assert.equal(before.isDetachedHead, false);

  await updater.checkLatest({ force: true });
  const res = await updater.applyUpdate();
  await res.done;

  assert.ok(gitLog.includes('merge --ff-only v1.2.0'));
  assert.ok(!gitLog.includes('checkout v1.2.0'));

  const st = await updater.getState();
  assert.equal(st.postUpdateNote.detachedHead, false);
  assert.equal(st.postUpdateNote.desktopAsset.name, 'Agent-CLI-Hub_1.2.0_x64-setup.exe');
  assert.deepEqual(st.postUpdateNote.versionMismatch, { hub: '1.2.0', desktop: '1.3.0' });

  const rb = await updater.rollbackUpdate();
  await rb.done;
  assert.ok(gitLog.includes('checkout main'));
  assert.ok(gitLog.includes('reset --hard 1111111'));
});

test('getLocalInfo reads root VERSION as single source of truth', async (t) => {
  const { root, hubDir } = makeTempRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'VERSION'), '2.5.0\n');
  const updater = createHubUpdater({ baseDir: hubDir, repoRoot: root, gitExec: async () => '' });
  const local = await updater.getLocalInfo();
  assert.equal(local.version, '2.5.0');
  assert.equal(local.displayVersion, 'v2.5.0');
});
