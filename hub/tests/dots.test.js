'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDotsManager } = require('../dots');

function makeSandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-dots-test-'));
  const homeDir = path.join(root, 'home');
  const hubDir = path.join(root, 'hub');
  const localBin = path.join(homeDir, '.local', 'bin');
  fs.mkdirSync(localBin, { recursive: true });
  fs.mkdirSync(hubDir, { recursive: true });
  const mcpExe = path.join(localBin, process.platform === 'win32' ? 'chatgpt-dot-cli-mcp.exe' : 'chatgpt-dot-cli-mcp');
  fs.writeFileSync(mcpExe, 'stub', 'utf8');
  return { root, homeDir, hubDir, mcpExe };
}

test('registerMcp preserves existing Claude, Codex, and Antigravity configs and prevents duplicate TOML sections', async () => {
  const sb = makeSandbox();
  try {
    // Seed existing configs
    fs.writeFileSync(path.join(sb.homeDir, '.claude.json'), JSON.stringify({
      userID: 'keep-me',
      mcpServers: { context7: { url: 'https://mcp.context7.com/mcp' } },
    }, null, 2));
    fs.mkdirSync(path.join(sb.homeDir, '.codex'), { recursive: true });
    fs.writeFileSync(path.join(sb.homeDir, '.codex', 'config.toml'), [
      'model = "gpt-5"',
      '',
      '[mcp_servers.context7]',
      'url = "https://mcp.context7.com/mcp"',
      '',
    ].join('\n'));
    fs.mkdirSync(path.join(sb.homeDir, '.gemini', 'config'), { recursive: true });
    fs.writeFileSync(path.join(sb.homeDir, '.gemini', 'config', 'mcp_config.json'), JSON.stringify({
      mcpServers: { 'sequential-thinking': { command: 'npx' } },
    }, null, 2));

    const mgr = createDotsManager({ dir: sb.hubDir, homeDir: sb.homeDir });
    const codexHomeA = path.join(sb.homeDir, '.codex-a');
    const codexHomeB = path.join(sb.homeDir, '.codex-b');

    const r1 = await mgr.registerMcp({ client: 'all', codexHome: codexHomeA });
    assert.equal(r1.ok, true);
    // Run a second time with a different CODEX_HOME to verify clean idempotent update (no duplicate TOML section)
    const r2 = await mgr.registerMcp({ client: 'all', codexHome: codexHomeB });
    assert.equal(r2.ok, true);

    // Claude preserved
    const claude = JSON.parse(fs.readFileSync(path.join(sb.homeDir, '.claude.json'), 'utf8'));
    assert.equal(claude.userID, 'keep-me');
    assert.ok(claude.mcpServers.context7);
    assert.equal(claude.mcpServers['chatgpt-dot'].env.CODEX_HOME, codexHomeB);
    assert.equal(fs.existsSync(path.join(sb.homeDir, '.claude.json.hub-bak')), true);

    // Codex TOML valid & single section
    const toml = fs.readFileSync(path.join(sb.homeDir, '.codex', 'config.toml'), 'utf8');
    assert.equal((toml.match(/\[mcp_servers\.chatgpt-dot\]/g) || []).length, 1);
    assert.match(toml, /\[mcp_servers\.context7\]/);
    assert.ok(toml.includes(codexHomeB));
    assert.ok(!toml.includes(codexHomeA));

    // Antigravity preserved
    const agy = JSON.parse(fs.readFileSync(path.join(sb.homeDir, '.gemini', 'config', 'mcp_config.json'), 'utf8'));
    assert.ok(agy.mcpServers['sequential-thinking']);
    assert.equal(agy.mcpServers['chatgpt-dot'].env.CODEX_HOME, codexHomeB);
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test('registerMcp refuses to overwrite corrupted JSON config files', async () => {
  const sb = makeSandbox();
  try {
    const broken = '{ broken json !!!';
    fs.writeFileSync(path.join(sb.homeDir, '.claude.json'), broken, 'utf8');
    const mgr = createDotsManager({ dir: sb.hubDir, homeDir: sb.homeDir });
    await assert.rejects(() => mgr.registerMcp({ client: 'claude' }), /파싱 실패/);
    assert.equal(fs.readFileSync(path.join(sb.homeDir, '.claude.json'), 'utf8'), broken);
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test('saveProfileAction manages multiple accounts, default app Dot, and distinct MCP names', async () => {
  const sb = makeSandbox();
  try {
    const mgr = createDotsManager({ dir: sb.hubDir, homeDir: sb.homeDir });
    mgr.saveProfileAction({ action: 'upsert', label: '회사 Plus', mcpName: 'dot-work', defaultDotId: 'dot_111', setDefault: true });
    mgr.saveProfileAction({ action: 'upsert', label: '개인 Pro', mcpName: 'dot-home', defaultDotId: 'dot_222' });
    const st = await mgr.getStatus();
    const work = st.accounts.find((a) => a.mcpName === 'dot-work');
    const pers = st.accounts.find((a) => a.mcpName === 'dot-home');
    assert.ok(work && pers);
    assert.equal(work.isDefault, true);
    assert.equal(pers.isDefault, false);

    // Register both accounts simultaneously under distinct MCP names
    await mgr.registerMcp({ client: 'codex', codexHome: work.codexHome, name: work.mcpName });
    await mgr.registerMcp({ client: 'codex', codexHome: pers.codexHome, name: pers.mcpName });
    const toml = fs.readFileSync(path.join(sb.homeDir, '.codex', 'config.toml'), 'utf8');
    assert.match(toml, /\[mcp_servers\.dot-work\]/);
    assert.match(toml, /\[mcp_servers\.dot-home\]/);
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});
