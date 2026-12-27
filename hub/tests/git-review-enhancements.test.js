'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createGitCheckpoints } = require('../git-checkpoints');
const { createGitReviewRoutes, computeLastTurnDiff, defaultCrossReviewer, extractPrUrl } = require('../routes-git-review');

function initRepo(dir) {
  execFileSync('git', ['init'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'a.txt'), 'line1\nline2\n', 'utf8');
  execFileSync('git', ['add', '.'], { cwd: dir });
  execFileSync('git', ['commit', '-m', 'initial commit'], { cwd: dir });
}

test('checkpoint persists sessionId/msgIndex and last-turn diff detects modified & untracked files', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-git-enh-'));
  const dataDir = path.join(dir, '.hub-data');
  try {
    initRepo(dir);
    const ck = createGitCheckpoints({ dataDir });
    const created = await ck.createCheckpoint(dir, {
      label: 'turn start',
      source: 'turn',
      termId: '7',
      sessionId: 'abc-123',
      msgIndex: 4,
    });
    assert.equal(created.checkpoint.sessionId, 'abc-123');
    assert.equal(created.checkpoint.msgIndex, 4);

    // Modify existing file + create new untracked file after turn checkpoint
    fs.writeFileSync(path.join(dir, 'a.txt'), 'line1\nline2-edited\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'new-after-turn.txt'), 'hello\n', 'utf8');

    const lt = await computeLastTurnDiff(dir, ck, { termId: '7' });
    assert.equal(lt.hasTurnCheckpoint, true);
    assert.equal(lt.checkpoint.sessionId, 'abc-123');
    assert.equal(lt.checkpoint.msgIndex, 4);
    assert.ok(lt.files.includes('a.txt'));
    assert.ok(lt.files.includes('new-after-turn.txt'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('routes-git-review handles /api/git/ci, /api/git/pr/draft, and /api/git/cross-review with redaction', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-git-rt-'));
  const dataDir = path.join(dir, '.hub-data');
  try {
    initRepo(dir);
    fs.writeFileSync(path.join(dir, 'a.txt'), 'token=sk-1234567890abcdefghij123456\n', 'utf8');

    const ck = createGitCheckpoints({ dataDir });
    let capturedPrompt = '';
    let responsePayload = null;
    const routes = createGitReviewRoutes({
      hub: { terms: new Map() },
      projects: { list: () => [] },
      gitCheckpoints: ck,
      inspectGit: async () => ({ ok: true }),
      send: (_res, status, data) => { responsePayload = { status, data }; },
      body: async (req) => req._body || {},
      authed: () => true,
      local: () => true,
      inspectCi: async () => ({ state: 'passed', checks: [{ name: 'test', status: 'passed' }] }),
      cliReview: async (agent, _cwd, prompt) => {
        capturedPrompt = prompt;
        return `[${agent}] looks clean`;
      },
    });

    await routes.handle('/api/git/ci', new URL(`http://127.0.0.1/api/git/ci?cwd=${encodeURIComponent(dir)}`), { method: 'GET' }, {});
    assert.equal(responsePayload.status, 200);
    assert.equal(responsePayload.data.state, 'passed');

    await routes.handle('/api/git/pr/draft', new URL(`http://127.0.0.1/api/git/pr/draft?cwd=${encodeURIComponent(dir)}`), { method: 'GET' }, {});
    assert.equal(responsePayload.status, 200);
    assert.equal(responsePayload.data.dirtyCount, 1);

    await routes.handle(
      '/api/git/cross-review',
      new URL('http://127.0.0.1/api/git/cross-review'),
      { method: 'POST', _body: { cwd: dir, sessionAgent: 'codex' } },
      {},
    );
    assert.equal(responsePayload.status, 200);
    assert.equal(responsePayload.data.reviewer, 'claude');
    assert.ok(!capturedPrompt.includes('sk-1234567890abcdefghij123456'), 'secret should be redacted before cross-review');

    assert.equal(defaultCrossReviewer('codex'), 'claude');
    assert.equal(defaultCrossReviewer('claude'), 'codex');
    assert.equal(extractPrUrl('Created: https://github.com/org/repo/pull/42'), 'https://github.com/org/repo/pull/42');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
