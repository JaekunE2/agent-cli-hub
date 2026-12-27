'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSessionCiWatch } = require('../session-ci-watch');

test('session-ci-watch configures watch, dispatches once on failure, and marks stale on commit change', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-ciw-'));
  try {
    const storeFile = path.join(dir, 'watch.json');
    let state = 'pending';
    let commit = '1111111111111111111111111111111111111111';
    const dispatched = [];
    const hub = {
      terms: new Map([['12', { id: '12', exited: null }]]),
      sendSessionPrompt: async (tid, prompt) => { dispatched.push({ tid, prompt }); return true; },
    };
    const watch = createSessionCiWatch(hub, storeFile, {
      inspect: async () => ({
        state,
        checks: [{ name: 'unit', status: state === 'failed' ? 'failed' : 'pending' }],
        pull: { url: 'https://github.com/org/repo/pull/7', state: 'OPEN', commit },
      }),
    });

    const configured = await watch.configure({ cwd: dir, termId: '12', commit, enabled: true });
    assert.equal(configured.state, 'watching');

    await watch.tick();
    assert.equal(dispatched.length, 0);

    // CI fails -> dispatches ONCE
    state = 'failed';
    await watch.tick();
    await watch.tick();
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].tid, '12');
    assert.ok(dispatched[0].prompt.includes('unit'));
    assert.equal(watch.view(dir).state, 'sent');

    // Re-arming the same commit is rejected because it was already handled
    await assert.rejects(() => watch.configure({ cwd: dir, termId: '12', commit, enabled: true }));

    // New commit passes
    commit = '2222222222222222222222222222222222222222';
    state = 'pending';
    await watch.configure({ cwd: dir, termId: '12', commit, enabled: true });
    state = 'passed';
    await watch.tick();
    assert.equal(watch.view(dir).state, 'passed');

    // Commit changes while watching -> stale
    commit = '3333333333333333333333333333333333333333';
    state = 'pending';
    await watch.configure({ cwd: dir, termId: '12', commit, enabled: true });
    commit = '4444444444444444444444444444444444444444';
    await watch.tick();
    assert.equal(watch.view(dir).state, 'stale');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
