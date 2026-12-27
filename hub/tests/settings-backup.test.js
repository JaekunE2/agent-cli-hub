'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { exportHubSettings, importHubSettings, BACKUP_SCHEMA } = require('../settings-backup');

test('settings-backup exports non-secret settings only, dryRuns safely, imports cleanly, and blocks traversal slugs', () => {
  const srcBase = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-bk-src-'));
  const srcVault = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-bk-vsrc-'));
  const dstBase = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-bk-dst-'));
  const dstVault = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-bk-vdst-'));
  try {
    // Seed secret files that MUST NOT be exported
    fs.writeFileSync(path.join(srcBase, '.token'), 'super-secret-hub-token-99999', 'utf8');
    fs.mkdirSync(path.join(srcBase, 'data'), { recursive: true });
    fs.writeFileSync(path.join(srcBase, 'data', 'webhooks.json'), JSON.stringify({ slack: 'https://hooks.slack.com/secret' }), 'utf8');
    fs.writeFileSync(path.join(srcBase, 'data', 'share-config.json'), JSON.stringify({ relaySecret: 'relay-sec' }), 'utf8');

    // Seed portable settings
    fs.writeFileSync(path.join(srcBase, 'data', 'ui-prefs.json'), JSON.stringify({ sideStaleDays: 10, dailyTokenBudget: 500000 }), 'utf8');
    fs.writeFileSync(path.join(srcBase, 'session-groups.json'), JSON.stringify({ groups: [{ id: 'g1', name: 'Work' }], assignments: { 'term:1': 'g1' } }), 'utf8');
    fs.writeFileSync(path.join(srcVault, 'slash-snippets.json'), JSON.stringify([{ name: 'review', title: 'Review', prompt: 'Review {{folder}}' }]), 'utf8');
    fs.mkdirSync(path.join(srcVault, 'skills', 'deploy-check'), { recursive: true });
    fs.writeFileSync(path.join(srcVault, 'skills', 'deploy-check', 'SKILL.md'), '---\nname: deploy-check\n---\n# Check\n', 'utf8');

    const bundle = exportHubSettings({ baseDir: srcBase, vaultDir: srcVault });
    assert.equal(bundle.schema, BACKUP_SCHEMA);
    assert.equal(bundle.excludedSecrets, true);
    const raw = JSON.stringify(bundle);
    assert.ok(!raw.includes('super-secret-hub-token-99999'));
    assert.ok(!raw.includes('hooks.slack.com/secret'));
    assert.ok(!raw.includes('relay-sec'));

    // dryRun does not write to dst
    const dry = importHubSettings(bundle, { baseDir: dstBase, vaultDir: dstVault, dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.deepEqual(dry.summary, { uiPrefsKeys: 2, groupsCount: 1, snippetsCount: 1, playbooksCount: 1 });
    assert.equal(fs.existsSync(path.join(dstBase, 'data', 'ui-prefs.json')), false);

    // Real import restores everything
    const applied = importHubSettings(bundle, { baseDir: dstBase, vaultDir: dstVault, dryRun: false });
    assert.equal(applied.dryRun, false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstBase, 'data', 'ui-prefs.json'), 'utf8')).sideStaleDays, 10);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstBase, 'session-groups.json'), 'utf8')).groups[0].name, 'Work');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstVault, 'slash-snippets.json'), 'utf8'))[0].name, 'review');
    assert.ok(fs.existsSync(path.join(dstVault, 'skills', 'deploy-check', 'SKILL.md')));

    // Traversal slug rejected
    assert.throws(() => importHubSettings({
      schema: BACKUP_SCHEMA,
      data: { playbooks: [{ slug: '../escape', content: 'bad' }] },
    }, { baseDir: dstBase, vaultDir: dstVault }));
  } finally {
    fs.rmSync(srcBase, { recursive: true, force: true });
    fs.rmSync(srcVault, { recursive: true, force: true });
    fs.rmSync(dstBase, { recursive: true, force: true });
    fs.rmSync(dstVault, { recursive: true, force: true });
  }
});
