'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDotsManager } = require('../dots');
const { createSystemRoutes } = require('../routes-system');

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

test('Dots reads shared sessions and creates reusable artifacts without changing existing files', async () => {
  const sb = makeSandbox();
  try {
    const term = { id: '200', title: 'Codex', customTitle: '내부공유영상', cwd: sb.root, agent: 'codex', exited: null, meta: { spawnedAt: Date.now() } };
    const terms = new Map([[term.id, term]]);
    const index = { get: () => null, docs: new Map() };
    const outbound = [];
    const hub = {
      baseDir: sb.hubDir, config: {}, USAGE_DIR: sb.root, terms, index,
      termInfo: (value) => value, termSessionId: () => '',
      readTerm: () => ['fixture screen'],
      dots: { sendMessage: async ({ message }) => { outbound.push(message); return { ok: true }; } },
      artifacts: require('../artifacts')({ dir: sb.hubDir, index, terms, termSessionId: () => '' }),
    };
    const routes = createSystemRoutes(hub);
    async function call(route, data) {
      const p = '/api/dots/' + route;
      let response;
      await routes.handleSystemRoutes(p, new URL(p, 'http://localhost'), { method: 'POST', headers: {} },
        {}, async () => data, (_, status, body) => { response = { status, body }; }, () => true);
      return response;
    }
    assert.equal((await call('read-session', { query: '다른 세션' })).status, 404);
    assert.equal((await call('read-session', { termId: '200' })).status, 403);
    await call('sessions/share', { term: 't:200' });
    assert.equal((await call('read-session', { query: '내부공유영상' })).body.screen, 'fixture screen');
    const artifact = (data) => call('artifact', { termId: '200', ...data });
    assert.equal((await artifact({ action: 'create', filename: '../outside.md', content: 'blocked' })).status, 400);
    assert.equal((await artifact({ action: 'create', filename: '요약.md', content: '보고서' })).status, 200);
    await artifact({ action: 'create', filename: '요약.md', content: '보고서' });
    const { body: { items } } = await artifact({ action: 'list' });
    assert.equal(items.filter(item => item.name === '요약.md').length, 1);
    assert.equal((await artifact({ action: 'read', id: items.find(item => item.name === '요약.md').id })).body.content, '보고서');
    assert.equal((await artifact({ action: 'read', id: '../outside.md' })).status, 404);
    await call('send', { message: '첫 요청', includeGuide: true });
    await call('send', { message: '자유로운 대화' });
    await call('send', { message: 'fixture outcome', internal: true });
    assert.match(outbound[0], /hub-artifact/);
    assert.doesNotMatch(outbound[1], /hub-artifact/);
    assert.equal(outbound[2], '[Hub 자동 작업 결과]\nfixture outcome');
    await call('sessions/share', { term: 't:200', on: false });
    term.recentText = () => { throw new Error('reference should fetch screen on demand'); };
    const ref = await call('handoff-session', { termId: '200', note: '현재 상태 확인', referenceOnly: true });
    assert.equal(ref.body.contextMode, 'reference');
    assert.equal(ref.body.relayingTo, '');
    assert.equal(outbound[3], '[Hub 참조 세션] t:200 · 내부공유영상\n현재 상태 확인');
    assert.equal((await call('read-session', { termId: '200' })).body.screen, 'fixture screen');
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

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
