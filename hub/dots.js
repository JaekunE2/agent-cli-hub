'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const INSTALL_SPEC = 'chatgpt-dot-cli[mcp] @ git+https://gitlab.com/aa22396584/chatgpt-dot-cli.git@v0.2.6';

function runExec(cmd, args, { env = process.env, timeout = 15000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { env, timeout, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout?.on('data', (d) => { out += String(d); });
    child.stderr?.on('data', (d) => { err += String(d); });
    child.on('error', (e) => resolve({ ok: false, code: -1, out, err: e.message }));
    child.on('close', (code) => resolve({ ok: code === 0, code, out: out.trim(), err: err.trim() }));
  });
}

function createDotsManager({ dir, homeDir = os.homedir() }) {
  const home = homeDir;
  const localBin = path.join(home, '.local', 'bin');
  const isWin = process.platform === 'win32';
  const cliBin = path.join(localBin, isWin ? 'chatgpt-dot-cli.exe' : 'chatgpt-dot-cli');
  const mcpBin = path.join(localBin, isWin ? 'chatgpt-dot-cli-mcp.exe' : 'chatgpt-dot-cli-mcp');

  function discoverCodexHomes() {
    const found = [];
    const addDir = (id, label, codexHome) => {
      if (!codexHome || found.some((x) => x.codexHome.toLowerCase() === codexHome.toLowerCase())) return;
      const auth = path.join(codexHome, 'auth.json');
      let hasAuth = false, size = 0;
      try {
        if (fs.existsSync(auth) && fs.statSync(auth).isFile()) {
          size = fs.statSync(auth).size;
          hasAuth = size > 10;
        }
      } catch {}
      found.push({ id, label, codexHome, hasAuth, size });
    };
    addDir('default', '기본 (.codex)', path.join(home, '.codex'));
    if (process.env.CODEX_HOME) addDir('env', '환경변수 CODEX_HOME', process.env.CODEX_HOME);
    try {
      for (const name of fs.readdirSync(home)) {
        if (/^\.codex[-_]/i.test(name)) {
          const full = path.join(home, name);
          if (fs.statSync(full).isDirectory()) addDir(name, name, full);
        }
      }
    } catch {}
    // Also scan Hub's managed codex account homes if present (read-only path/size check only)
    const hubCodexDir = path.join(dir, 'data', 'codex-accounts');
    try {
      if (fs.existsSync(hubCodexDir)) {
        for (const name of fs.readdirSync(hubCodexDir)) {
          const full = path.join(hubCodexDir, name);
          if (fs.statSync(full).isDirectory()) addDir(`hub:${name}`, `Hub 계정 (${name})`, full);
        }
      }
    } catch {}
    return found;
  }

  function inspectMcpRegistrations() {
    const matchDot = (k) => /chatgpt[-_]?dot|^dot([-_]|$)/i.test(String(k || ''));
    // 1. Claude Code (~/.claude.json)
    let claudeEntries = [];
    const claudePath = path.join(home, '.claude.json');
    try {
      if (fs.existsSync(claudePath)) {
        const j = JSON.parse(fs.readFileSync(claudePath, 'utf8'));
        claudeEntries = Object.keys(j?.mcpServers || {}).filter(matchDot);
      }
    } catch {}
    // 2. Codex (~/.codex/config.toml)
    let codexEntries = [];
    const codexPath = path.join(home, '.codex', 'config.toml');
    try {
      if (fs.existsSync(codexPath)) {
        const txt = fs.readFileSync(codexPath, 'utf8');
        const matches = [...txt.matchAll(/^\[mcp_servers\.([^\].\s]+)\]/gm)].map((m) => m[1]);
        codexEntries = [...new Set(matches.filter(matchDot))];
      }
    } catch {}
    // 3. Antigravity (~/.gemini/config/mcp_config.json)
    let agyEntries = [];
    const agyPath = path.join(home, '.gemini', 'config', 'mcp_config.json');
    try {
      if (fs.existsSync(agyPath)) {
        const j = JSON.parse(fs.readFileSync(agyPath, 'utf8'));
        agyEntries = Object.keys(j?.mcpServers || {}).filter(matchDot);
      }
    } catch {}
    return {
      claude: { registered: claudeEntries.length > 0, entries: claudeEntries, configPath: claudePath },
      codex: { registered: codexEntries.length > 0, entries: codexEntries, configPath: codexPath },
      agy: { registered: agyEntries.length > 0, entries: agyEntries, configPath: agyPath },
    };
  }

  async function getStatus() {
    const uvRes = await runExec('uv', ['--version'], { timeout: 6000 });
    const hasCli = fs.existsSync(cliBin);
    const hasMcp = fs.existsSync(mcpBin);
    const verRes = hasCli ? await runExec(cliBin, ['--version'], { timeout: 6000 }) : { ok: false, out: '' };
    const accounts = discoverCodexHomes();
    const loggedInAccounts = accounts.filter((a) => a.hasAuth);
    const mcps = inspectMcpRegistrations();

    const steps = [
      { id: 'uv', label: 'uv 패키지 도구', done: uvRes.ok, detail: uvRes.ok ? uvRes.out : '미설치' },
      { id: 'cli', label: 'chatgpt-dot-cli 설치', done: hasCli && verRes.ok, detail: verRes.ok ? verRes.out : '미설치' },
      { id: 'mcp-bin', label: 'chatgpt-dot-cli-mcp 바이너리', done: hasMcp, detail: hasMcp ? mcpBin : '미설치 ([mcp] 옵션 필요)' },
      { id: 'auth', label: 'ChatGPT (Codex) 계정 로그인', done: loggedInAccounts.length > 0, detail: loggedInAccounts.length > 0 ? `로그인됨 (${loggedInAccounts.length}개 계정)` : '로그인 필요 (codex login)' },
      { id: 'mcp-claude', label: 'Claude Code MCP 등록', done: mcps.claude.registered, detail: mcps.claude.registered ? mcps.claude.entries.join(', ') : '미등록' },
      { id: 'mcp-codex', label: 'Codex MCP 등록', done: mcps.codex.registered, detail: mcps.codex.registered ? mcps.codex.entries.join(', ') : '미등록' },
      { id: 'mcp-agy', label: 'Antigravity MCP 등록', done: mcps.agy.registered, detail: mcps.agy.registered ? mcps.agy.entries.join(', ') : '미등록' },
    ];
    const doneCount = steps.filter((s) => s.done).length;
    const total = steps.length;
    const percent = Math.round((doneCount / total) * 100);

    return {
      ok: true,
      progress: { done: doneCount, total, percent },
      steps,
      accounts,
      mcps,
      cliBin,
      mcpBin,
    };
  }

  async function installCli() {
    const res = await runExec('uv', ['tool', 'install', '--force', INSTALL_SPEC], { timeout: 120_000 });
    const status = await getStatus();
    return { ok: res.ok && status.steps[1].done && status.steps[2].done, output: (res.out || res.err).slice(-600), status };
  }

  function backupAndWriteAtomic(filePath, content) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    if (fs.existsSync(filePath)) {
      try { fs.copyFileSync(filePath, `${filePath}.hub-bak`); } catch {}
    }
    const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, filePath);
  }

  function upsertTomlSection(txt, header, block) {
    const lines = txt ? txt.split(/\r?\n/) : [];
    const out = [];
    let skipping = false;
    let replaced = false;
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (trimmed === header) {
        if (!replaced) {
          out.push(block);
          replaced = true;
        }
        skipping = true;
        continue;
      }
      if (skipping && /^\[/.test(trimmed)) {
        skipping = false;
      }
      if (!skipping) out.push(lines[i]);
    }
    if (!replaced) {
      while (out.length && out[out.length - 1].trim() === '') out.pop();
      if (out.length) out.push('');
      out.push(block);
    }
    return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
  }

  function registerOneClient(client, { codexHome, name = 'chatgpt-dot' }) {
    const safeName = String(name || 'chatgpt-dot').trim().replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 32) || 'chatgpt-dot';
    const cleanHome = String(codexHome || '').trim();
    if (/[\r\n'"]/.test(cleanHome)) throw new Error('CODEX_HOME 경로에 허용되지 않는 문자가 포함되어 있습니다.');
    const envObj = cleanHome ? { CODEX_HOME: cleanHome } : undefined;

    if (client === 'claude') {
      const p = path.join(home, '.claude.json');
      let data = {};
      if (fs.existsSync(p)) {
        try { data = JSON.parse(fs.readFileSync(p, 'utf8')); }
        catch (e) { throw new Error(`기존 ~/.claude.json 파싱 실패(안전상 덮어쓰지 않음): ${e.message}`); }
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('~/.claude.json 형식이 올바르지 않습니다.');
      data.mcpServers = (data.mcpServers && typeof data.mcpServers === 'object') ? data.mcpServers : {};
      data.mcpServers[safeName] = { command: mcpBin, args: [], ...(envObj ? { env: envObj } : {}) };
      backupAndWriteAtomic(p, JSON.stringify(data, null, 2));
      return { ok: true, client, name: safeName };
    }
    if (client === 'agy') {
      const p = path.join(home, '.gemini', 'config', 'mcp_config.json');
      let data = {};
      if (fs.existsSync(p)) {
        try { data = JSON.parse(fs.readFileSync(p, 'utf8')); }
        catch (e) { throw new Error(`기존 mcp_config.json 파싱 실패(안전상 덮어쓰지 않음): ${e.message}`); }
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('mcp_config.json 형식이 올바르지 않습니다.');
      data.mcpServers = (data.mcpServers && typeof data.mcpServers === 'object') ? data.mcpServers : {};
      data.mcpServers[safeName] = { command: mcpBin, ...(envObj ? { env: envObj } : {}) };
      backupAndWriteAtomic(p, JSON.stringify(data, null, 2));
      return { ok: true, client, name: safeName };
    }
    if (client === 'codex') {
      const p = path.join(home, '.codex', 'config.toml');
      const txt = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
      const header = `[mcp_servers.${safeName}]`;
      const block = [
        header,
        `command = '${mcpBin}'`,
        'args = []',
        ...(cleanHome ? [`env = { CODEX_HOME = '${cleanHome}' }`] : []),
        'startup_timeout_sec = 20',
        'tool_timeout_sec = 60',
      ].join('\n');
      const next = upsertTomlSection(txt, header, block);
      backupAndWriteAtomic(p, next);
      return { ok: true, client, name: safeName };
    }
    throw new Error(`지원하지 않는 클라이언트: ${client}`);
  }

  async function registerMcp({ client = 'all', codexHome = '', name = 'chatgpt-dot' } = {}) {
    if (!fs.existsSync(mcpBin)) {
      return { ok: false, error: 'chatgpt-dot-cli-mcp가 아직 설치되지 않았습니다. 먼저 설치를 실행하세요.' };
    }
    const targets = client === 'all' ? ['claude', 'codex', 'agy'] : [client];
    const results = [];
    for (const c of targets) {
      results.push(registerOneClient(c, { codexHome, name }));
    }
    const status = await getStatus();
    return { ok: true, results, status };
  }

  async function runDotCommand({ action = 'list', codexHome = '', dotId = '', message = '' } = {}) {
    if (!fs.existsSync(cliBin)) {
      return { ok: false, error: 'chatgpt-dot-cli가 설치되어 있지 않습니다.' };
    }
    let args;
    if (action === 'list') args = ['list'];
    else if (action === 'summary') args = ['summary', '--no-activity'];
    else if (action === 'messages') args = ['messages', '--limit', '10', ...(dotId ? ['--dot-id', String(dotId)] : [])];
    else if (action === 'send') {
      const msg = String(message || '').trim();
      if (!msg) return { ok: false, error: '전송할 메시지를 입력하세요.' };
      args = ['send', ...(dotId ? ['--dot-id', String(dotId)] : []), msg];
    } else {
      return { ok: false, error: `지원하지 않는 동작: ${action}` };
    }
    const env = { ...process.env, ...(codexHome ? { CODEX_HOME: codexHome } : {}) };
    const res = await runExec(cliBin, args, { env, timeout: 30_000 });
    return { ok: res.ok, action, output: res.out || res.err || '(출력 없음)', error: res.ok ? '' : (res.err || res.out || '실행 실패') };
  }

  return { getStatus, installCli, registerMcp, runDotCommand };
}

module.exports = { createDotsManager };
