'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSessionChains } = require('../session-chains');
const { draftPlaybookFromSession, savePlaybookSkill } = require('../playbook-extractor');

test('session-chains waits while busy, skips aborted turns, and triggers once on clean completion with lastReply', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-chain-'));
  try {
    const sent = [];
    const src = { id: '1', status: 'busy', turnEndedAt: 0, turnAborted: false };
    const tgt = { id: '2', status: 'idle', exited: null };
    const hub = {
      terms: new Map([['1', src], ['2', tgt]]),
      sendSessionPrompt: async (tid, prompt) => { sent.push({ tid, prompt }); return true; },
    };
    const chains = createSessionChains(hub, path.join(dir, 'chains.json'), {
      getLastReply: async () => 'All tests passed with key sk-1234567890abcdefghijklmnop',
    });

    const c = chains.addChain({
      sourceTermId: '1',
      targetMode: 'existing',
      targetTermId: '2',
      promptTemplate: 'Proceed with deploy based on: {{lastReply}}',
    });
    assert.equal(c.state, 'waiting');

    // Busy -> no trigger
    await chains.tick();
    assert.equal(sent.length, 0);

    // Aborted turn -> no trigger
    src.status = 'idle';
    src.turnAborted = true;
    src.turnEndedAt = Date.now() + 1000;
    await chains.tick();
    assert.equal(sent.length, 0);

    // Clean completion -> triggers ONCE with secret redacted
    src.turnAborted = false;
    src.turnEndedAt = Date.now() + 2000;
    await chains.tick();
    await chains.tick();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].tid, '2');
    assert.ok(sent[0].prompt.includes('All tests passed'));
    assert.ok(!sent[0].prompt.includes('sk-1234567890'));
    assert.equal(chains.listChains()[0].state, 'triggered');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('playbook-extractor redacts secrets/paths and saves valid SKILL.md while rejecting traversal slugs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-pb-'));
  try {
    const draft = draftPlaybookFromSession({
      title: 'Hotfix Deploy',
      messages: [
        { role: 'user', text: 'Fix hub/server.js bug with token ghp_1234567890abcdefghijklmnopqrst' },
        { role: 'assistant', text: `Updated hub/server.js under ${path.join(os.homedir(), 'repo')}` },
      ],
    }, { name: 'Hotfix Deploy' });
    assert.equal(draft.slug, 'hotfix-deploy');
    assert.ok(draft.content.includes('---\nname: hotfix-deploy'));
    assert.ok(!draft.content.includes('ghp_1234567890'));
    assert.ok(!draft.content.includes(os.homedir()));
    assert.ok(draft.content.includes('hub/server.js'));

    const saved = savePlaybookSkill({ slug: draft.slug, content: draft.content, vaultDir: dir });
    assert.equal(saved.ok, true);
    assert.ok(fs.existsSync(path.join(dir, 'skills', 'hotfix-deploy', 'SKILL.md')));

    assert.throws(() => savePlaybookSkill({ slug: '../evil', content: 'x', vaultDir: dir }));
    assert.throws(() => savePlaybookSkill({ slug: 'a/b', content: 'x', vaultDir: dir }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
