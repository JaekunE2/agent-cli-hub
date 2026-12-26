'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { redactSecrets, createAiDelegation, MAX_DEPTH_HARD } = require('../ai-delegation');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'hub-delegation-test-'));
}

test('redactSecrets masks API keys, bearer tokens, and key-value secrets', () => {
  const raw = [
    'key=sk-proj-abcdef1234567890abcdef',
    'gh=ghp_1234567890abcdefghij123456',
    'google=AIzaSyA1234567890abcdefghij123456',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc',
    'x-token: supersecretvalue123',
    'normal text stays intact',
  ].join('\n');
  const masked = redactSecrets(raw);
  assert.ok(!masked.includes('sk-proj-abcdef'));
  assert.ok(!masked.includes('ghp_1234567890'));
  assert.ok(!masked.includes('AIzaSyA1234567890'));
  assert.ok(!masked.includes('eyJhbGciOiJIUzI1Ni'));
  assert.ok(!masked.includes('supersecretvalue123'));
  assert.ok(masked.includes('normal text stays intact'));
});

test('ai-delegation enforces off/confirm/auto modes, allowlist, limits, and hard depth=1', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const events = [];
  const del = createAiDelegation({ baseDir: dir, publishEvent: (ev, p) => events.push({ ev, p }) });

  // Default mode is confirm, maxDepth always hard-capped at 1
  const saved = del.saveConfig({
    mode: 'off',
    allowedAgents: ['codex', 'gflow'],
    maxCallsPerSession: 2,
    maxCallsPerDay: 5,
    maxDepth: 99,
    defaults: { before: 'agy', after: 'codex', compare: ['agy', 'claude'] },
    accounts: { codex: 'acc-1', gflow: 'agyswap:test@example.com' },
  });
  assert.equal(saved.maxDepth, MAX_DEPTH_HARD);
  assert.deepEqual(saved.allowedAgents, ['codex', 'gflow']);
  assert.equal(saved.defaults.before, 'agy');
  assert.equal(saved.defaults.after, 'codex');
  assert.deepEqual(saved.defaults.compare, ['agy', 'claude']);
  assert.equal(saved.accounts.codex, 'acc-1');

  // Reloading from disk preserves persisted config
  const del2 = createAiDelegation({ baseDir: dir });
  assert.equal(del2.getConfig().mode, 'off');
  assert.equal(del2.getConfig().maxCallsPerSession, 2);
  assert.equal(del2.getConfig().defaults.before, 'agy');
  assert.equal(del2.getConfig().accounts.gflow, 'agyswap:test@example.com');

  // Off blocks AI caller, allows user caller
  assert.equal(del.evaluatePolicy({ caller: 'ai', agent: 'codex', sessionKey: 's1', depth: 0 }).code, 'delegation-disabled');
  assert.equal(del.evaluatePolicy({ caller: 'user', agent: 'codex', sessionKey: 's1', depth: 0 }).ok, true);

  // Recursive call (depth >= 1) is ALWAYS blocked even in auto mode
  del.saveConfig({ mode: 'auto' });
  assert.equal(del.evaluatePolicy({ caller: 'ai', agent: 'codex', sessionKey: 's1', depth: 1 }).code, 'recursive-call-blocked');

  // Allowlist check
  assert.equal(del.evaluatePolicy({ caller: 'ai', agent: 'claude', sessionKey: 's1', depth: 0 }).code, 'agent-not-allowed');

  // Session limit check
  assert.equal(del.evaluatePolicy({ caller: 'ai', agent: 'codex', sessionKey: 's1', depth: 0 }).ok, true);
  del.recordCall('s1');
  del.recordCall('s1');
  assert.equal(del.evaluatePolicy({ caller: 'ai', agent: 'codex', sessionKey: 's1', depth: 0 }).code, 'session-limit-reached');
  assert.equal(del.evaluatePolicy({ caller: 'ai', agent: 'codex', sessionKey: 's2', depth: 0 }).ok, true);

  // Confirm mode requires approval for AI caller
  del.saveConfig({ mode: 'confirm' });
  const conf = del.evaluatePolicy({ caller: 'ai', agent: 'gflow', sessionKey: 's2', depth: 0 });
  assert.equal(conf.ok, true);
  assert.equal(conf.requireApproval, true);
});

test('approval gate and before/after pipeline lifecycle emit events and resolve cleanly', async (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const events = [];
  const del = createAiDelegation({ baseDir: dir, publishEvent: (ev, p) => events.push({ ev, p }) });

  const pApr = del.requestApproval({ fromTermId: '251', fromLabel: 'CGMedTech', agent: 'claude', question: 'diff 리뷰' });
  const pending = del.listApprovals();
  assert.equal(pending.length, 1);
  assert.equal(del.resolveApproval(pending[0].id, true), true);
  const dec = await pApr;
  assert.equal(dec.approved, true);
  assert.equal(del.listApprovals().length, 0);

  const pipe = del.createPipeline({ kind: 'after', agent: 'claude', question: '검토해줘', termId: '251', expectedStartedAt: 1000 });
  assert.equal(pipe.status, 'waiting-turn');
  assert.equal(del.getPipeline(pipe.id).expectedStartedAt,1000);
  del.updatePipeline(pipe.id, { status: 'done', reply: '이상 없음', ms: 1200 });
  assert.equal(del.getPipeline(pipe.id).status, 'done');
  assert.ok(events.some((e) => e.ev === 'delegation' && e.p.type === 'approval-requested'));
  assert.ok(events.some((e) => e.ev === 'delegation' && e.p.type === 'pipeline'));
});
