'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { finish, planFor } = require('../gpu-transfers');
const { RETENTION_MS } = require('../plugins/remote-gpu/transfer');

const server = { ssh: 'test@gpu' };
const plan = { workdir: '/job/.ccd-transfer/g123-abcd', dest: '/output', dirs: ['result'], temporary: true };

test('GPU transfer plans only mark ticket-owned temporary paths for cleanup', () => {
  const ticket = { id: 'g123-abcd' };
  assert.equal(planFor(ticket, plan, server).temporary, true);
  for (const workdir of ['/job/input', '/job/../.ccd-transfer/g123-abcd', '/job/.ccd-transfer/g123-bbbb']) {
    assert.throws(() => planFor(ticket, { ...plan, workdir }, server), /Invalid GPU transfer plan/);
  }
  for (const dir of ['../result', '/output', 'results/../file']) {
    assert.throws(() => planFor(ticket, { ...plan, dirs: [dir] }, server), /Invalid GPU transfer plan/);
  }
});

test('remote process exit 0 does not complete a ticket if result retrieval fails', () => {
  const ticket = { phase: 'fetching', transfer: plan };
  finish(ticket, 0, 'transfer failed', 1000);
  assert.deepEqual(
    [ticket.phase, ticket.fetchStatus, ticket.cleanupStatus, ticket.retainUntil],
    ['fetchFailed', 'failed', 'retained', 1000 + RETENTION_MS],
  );
});

test('GPU cleanup distinguishes before-start failure, successful retrieval and an interrupted launch', () => {
  const staging = { phase: 'staging', transfer: plan };
  finish(staging, 1, null, 1000);
  assert.deepEqual([staging.phase, staging.fetchStatus, staging.cleanupStatus], ['failed', 'skipped', 'pending']);
  const done = { phase: 'fetching', transfer: plan };
  finish(done, 0, null, 1000);
  assert.deepEqual([done.phase, done.fetchStatus, done.cleanupStatus], ['completed', 'ok', 'pending']);
  const launching = { phase: 'launching', transfer: plan };
  finish(launching, 130, null, 1000, true);
  assert.equal(launching.cleanupStatus, 'unconfirmed');
});
