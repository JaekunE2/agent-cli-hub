'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const INSTALL_SPEC = 'chatgpt-dot-cli[mcp] @ git+https://gitlab.com/aa22396584/chatgpt-dot-cli.git@v0.2.6';

function runExec(cmd, args, { env = process.env, timeout = 15000, stdinText = null } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { env, timeout, windowsHide: true, stdio: [stdinText !== null ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdin?.on('error', () => {});
    child.stdout?.on('data', (d) => { out += String(d); });
    child.stderr?.on('data', (d) => { err += String(d); });
    child.on('error', (e) => resolve({ ok: false, code: -1, out, err: e.message }));
    child.on('close', (code) => resolve({ ok: code === 0, code, out: out.trim(), err: err.trim() }));
    if (stdinText !== null) {
      try { child.stdin.write(stdinText); child.stdin.end(); } catch {}
    }
  });
}

function createDotsManager({ dir, homeDir = os.homedir() }) {
  const home = homeDir;
  const localBin = path.join(home, '.local', 'bin');
  const isWin = process.platform === 'win32';
  const cliBin = path.join(localBin, isWin ? 'chatgpt-dot-cli.exe' : 'chatgpt-dot-cli');
  const mcpBin = path.join(localBin, isWin ? 'chatgpt-dot-cli-mcp.exe' : 'chatgpt-dot-cli-mcp');
  const profilesFile = path.join(dir, 'data', 'dots-profiles.json');

  function readProfiles() {
    try {
      if (fs.existsSync(profilesFile)) {
        const j = JSON.parse(fs.readFileSync(profilesFile, 'utf8'));
        return {
          defaultProfileId: String(j?.defaultProfileId || ''),
          profiles: Array.isArray(j?.profiles) ? j.profiles : [],
        };
      }
    } catch {}
    return { defaultProfileId: '', profiles: [] };
  }

  function writeProfiles(data) {
    fs.mkdirSync(path.dirname(profilesFile), { recursive: true });
    fs.writeFileSync(profilesFile, JSON.stringify(data, null, 2), 'utf8');
  }

  function discoverCodexHomes() {
    const saved = readProfiles();
    const found = [];
    const addDir = (id, label, codexHome, extra = {}) => {
      if (!codexHome) return;
      const existing = found.find((x) => x.codexHome.toLowerCase() === codexHome.toLowerCase());
      if (existing) {
        Object.assign(existing, extra);
        return;
      }
      const auth = path.join(codexHome, 'auth.json');
      let hasAuth = false, size = 0;
      try {
        if (fs.existsSync(auth) && fs.statSync(auth).isFile()) {
          size = fs.statSync(auth).size;
          hasAuth = size > 10;
        }
      } catch {}
      found.push({
        id,
        label,
        codexHome,
        mcpName: extra.mcpName || (id === 'default' ? 'chatgpt-dot' : `dot-${String(id).replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20)}`),
        defaultDotId: extra.defaultDotId || '',
        isCustom: !!extra.isCustom,
        isDefault: saved.defaultProfileId ? saved.defaultProfileId === id : false,
        hasAuth,
        size,
      });
    };
    for (const p of saved.profiles) {
      if (p?.id && p?.codexHome) {
        addDir(p.id, p.label || p.id, p.codexHome, {
          mcpName: p.mcpName || '',
          defaultDotId: p.defaultDotId || '',
          isCustom: true,
        });
      }
    }
    // Scan ~/.codex-accounts/* (Hub's managed Codex account folders) for real logged-in accounts
    const userCodexAccountsDir = path.join(home, '.codex-accounts');
    try {
      if (fs.existsSync(userCodexAccountsDir)) {
        for (const name of fs.readdirSync(userCodexAccountsDir)) {
          if (/^(_new-|log$|skills$|tmp$)/i.test(name)) continue;
          const full = path.join(userCodexAccountsDir, name);
          if (!fs.statSync(full).isDirectory()) continue;
          if (!fs.existsSync(path.join(full, 'auth.json'))) continue;
          addDir(`acc:${name}`, name, full);
        }
      }
    } catch {}
    // Scan custom ~/.codex-* folders (excluding .codex-accounts container)
    try {
      for (const name of fs.readdirSync(home)) {
        if (/^\.codex[-_]/i.test(name) && name.toLowerCase() !== '.codex-accounts') {
          const full = path.join(home, name);
          if (fs.statSync(full).isDirectory()) addDir(name, name, full);
        }
      }
    } catch {}
    // Include default ~/.codex only if it has auth.json or no other logged-in account exists
    const defaultAuth = fs.existsSync(path.join(home, '.codex', 'auth.json'));
    if (defaultAuth || !found.some((x) => x.hasAuth)) {
      addDir('default', '기본 계정 (.codex)', path.join(home, '.codex'));
    }
    if (process.env.CODEX_HOME) addDir('env', '환경변수 계정', process.env.CODEX_HOME);
    // Also scan Hub's managed codex account homes if present (read-only path/size check only)
    const hubCodexDir = path.join(dir, 'data', 'codex-accounts');
    try {
      if (fs.existsSync(hubCodexDir)) {
        for (const name of fs.readdirSync(hubCodexDir)) {
          const full = path.join(hubCodexDir, name);
          if (fs.statSync(full).isDirectory() && fs.existsSync(path.join(full, 'auth.json'))) {
            addDir(`hub:${name}`, name, full);
          }
        }
      }
    } catch {}
    if (!found.some((x) => x.isDefault) && found.length) {
      const preferred = found.find((x) => x.hasAuth) || found[0];
      preferred.isDefault = true;
    }
    return found;
  }

  function saveProfileAction(body = {}) {
    const action = String(body.action || 'upsert');
    const saved = readProfiles();
    if (action === 'set-default') {
      const id = String(body.id || '').trim();
      const defaultDotId = String(body.defaultDotId || '').trim().slice(0, 80);
      saved.defaultProfileId = id;
      const existing = saved.profiles.find((p) => p.id === id);
      if (existing && body.defaultDotId !== undefined) existing.defaultDotId = defaultDotId;
      else if (!existing && id && body.codexHome) {
        saved.profiles.push({
          id,
          label: String(body.label || id).trim().slice(0, 40),
          codexHome: String(body.codexHome).trim(),
          mcpName: String(body.mcpName || 'chatgpt-dot').trim().slice(0, 32),
          defaultDotId,
        });
      }
      writeProfiles(saved);
      return { ok: true, defaultProfileId: saved.defaultProfileId };
    }
    if (action === 'delete') {
      const id = String(body.id || '').trim();
      saved.profiles = saved.profiles.filter((p) => p.id !== id);
      if (saved.defaultProfileId === id) saved.defaultProfileId = '';
      writeProfiles(saved);
      return { ok: true };
    }
    // upsert custom profile
    const label = String(body.label || '').trim().slice(0, 40);
    if (!label) throw new Error('계정 표시 이름을 입력하세요.');
    const rawSlug = label.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || `acc-${Date.now().toString(36).slice(-4)}`;
    const id = String(body.id || rawSlug).trim().replace(/[^a-zA-Z0-9_:-]+/g, '-').slice(0, 32);
    const codexHome = String(body.codexHome || path.join(home, `.codex-${rawSlug}`)).trim();
    if (/[\r\n'"]/.test(codexHome)) throw new Error('CODEX_HOME 경로에 허용되지 않는 문자가 포함되어 있습니다.');
    const mcpName = String(body.mcpName || `dot-${rawSlug}`).trim().replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 32) || 'chatgpt-dot';
    const defaultDotId = String(body.defaultDotId || '').trim().slice(0, 80);
    const entry = { id, label, codexHome, mcpName, defaultDotId };
    const idx = saved.profiles.findIndex((p) => p.id === id);
    if (idx >= 0) saved.profiles[idx] = entry;
    else saved.profiles.push(entry);
    if (body.setDefault) saved.defaultProfileId = id;
    writeProfiles(saved);
    return { ok: true, profile: entry };
  }

  async function queryAllAccounts() {
    const accounts = discoverCodexHomes();
    const results = [];
    for (const acc of accounts) {
      if (!acc.hasAuth) {
        results.push({ ...acc, ok: false, output: '로그인 필요 (codex login)' });
        continue;
      }
      const r = await runDotCommand({ action: 'list', codexHome: acc.codexHome });
      results.push({ ...acc, ok: r.ok, output: r.output || r.error });
    }
    return { ok: true, results };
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

  let _binVerCache = { at: 0, uvRes: null, verRes: null };
  const _dotsListCache = new Map(); // codexHome -> { at, data }
  const _messagesCache = new Map(); // key -> { at, data }
  const _insightsCache = new Map(); // key -> { at, data }
  const _inFlight = new Map();

  function dedup(key, fn) {
    if (_inFlight.has(key)) return _inFlight.get(key);
    const p = Promise.resolve().then(fn).finally(() => _inFlight.delete(key));
    _inFlight.set(key, p);
    return p;
  }

  async function getStatus({ force = false } = {}) {
    const hasCli = fs.existsSync(cliBin);
    const hasMcp = fs.existsSync(mcpBin);
    const now = Date.now();
    let uvRes, verRes;
    if (!force && _binVerCache.uvRes && (now - _binVerCache.at < 300_000) && (!hasCli || _binVerCache.verRes?.ok)) {
      uvRes = _binVerCache.uvRes;
      verRes = hasCli ? _binVerCache.verRes : { ok: false, out: '' };
    } else {
      [uvRes, verRes] = await Promise.all([
        runExec('uv', ['--version'], { timeout: 6000 }),
        hasCli ? runExec(cliBin, ['--version'], { timeout: 6000 }) : Promise.resolve({ ok: false, out: '' }),
      ]);
      _binVerCache = { at: now, uvRes, verRes };
    }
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
    _binVerCache = { at: 0, uvRes: null, verRes: null };
    const status = await getStatus({ force: true });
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

  async function listDots({ codexHome = '', force = false } = {}) {
    if (!fs.existsSync(cliBin)) return { ok: false, error: 'chatgpt-dot-cli가 설치되어 있지 않습니다.', dots: [] };
    const ck = codexHome || '__default__';
    const cached = _dotsListCache.get(ck);
    if (!force && cached && (Date.now() - cached.at < 300_000)) return cached.data;
    return dedup(`list:${ck}`, async () => {
      const env = { ...process.env, ...(codexHome ? { CODEX_HOME: codexHome } : {}) };
      const res = await runExec(cliBin, ['--json', 'list'], { env, timeout: 25_000 });
      if (!res.ok) return { ok: false, error: res.err || res.out || 'Dot 목록 조회 실패', dots: [] };
      try {
        const raw = JSON.parse(res.out || '[]');
        const arr = Array.isArray(raw) ? raw : [];
        const dots = arr.map((d) => ({
          id: String(d.id || ''),
          name: String(d.display_name || d.name || 'Dot'),
          avatarUrl: String(d.avatar_url || ''),
          status: d.is_paused ? 'paused' : String(d.status || 'active'),
          isPrimary: !!d.is_primary,
          preview: String(d.messaging_room_preview?.message_preview?.preview || ''),
          updatedAt: d.messaging_room_preview?.message_preview?.latest_item_timestamp || d.updated_at || '',
        }));
        const out = { ok: true, dots };
        _dotsListCache.set(ck, { at: Date.now(), data: out });
        return out;
      } catch (e) {
        return { ok: false, error: `Dot JSON 파싱 실패: ${e.message}`, dots: [] };
      }
    });
  }

  function deliveryTarget(home,id) {
    const accounts=discoverCodexHomes();
    const selected=home?'':readProfiles().defaultProfileId;
    const account=home ? accounts.find(a=>a.codexHome===home) :
      accounts.find(a=>selected ? a.id===selected : a.isDefault);
    const resolvedHome=home || account?.codexHome || '';
    const dot=id || account?.defaultDotId || '';
    const identity=account?.hasAuth ? require('./codex-accounts').emailOf(path.join(account.codexHome,'auth.json')) : null;
    const key=require('node:crypto').createHash('sha256').update(JSON.stringify([resolvedHome,dot,identity])).digest('hex').slice(0,24);
    return {resolvedHome,dot,key,unavailable:!account?.hasAuth};
  }

  async function getMessages({ codexHome = '', dotId = '', limit = 20, fresh = false } = {}) {
    if (!fs.existsSync(cliBin)) return { ok: false, error: 'chatgpt-dot-cli가 설치되어 있지 않습니다.', messages: [] };
    const {resolvedHome,dot,key,unavailable}=deliveryTarget(codexHome,dotId);
    if(unavailable)return {ok:false,error:'선택한 Dots 계정의 로그인을 확인하세요.',messages:[]};
    dotId=dot;
    const lim = Math.min(32, Math.max(1, Number(limit) || 20));
    const ck = `${resolvedHome}:${key}:${lim}`;
    const cached = _messagesCache.get(ck);
    if (!fresh && cached && (Date.now() - cached.at < 8_000)) return cached.data;
    return dedup(`msg:${ck}`, async () => {
      const env = { ...process.env, ...(resolvedHome ? { CODEX_HOME: resolvedHome } : {}) };
      const args = ['--json', 'messages', '--limit', String(lim), ...(dotId ? ['--dot-id', String(dotId)] : [])];
      const res = await runExec(cliBin, args, { env, timeout: 25_000 });
      if (!res.ok) return { ok: false, error: res.err || res.out || '메시지 조회 실패', messages: [] };
      try {
        const raw = JSON.parse(res.out || '{}');
        if (!Array.isArray(raw.messages)) throw Error('messages 형식을 확인하세요.');
        const list = raw.messages;
        const messages = list
          .filter((m) => !m.deleted_at)
          .map((m) => ({
            id: String(m.id || ''),
            from: String(m.account_user_id || '').startsWith('calpico-member-') ? 'dot' : 'user',
            text: String(m.content?.text || m.preview || '').trim(),
            createdAt: m.created_at || '',
            ...(m.message_metadata?.turn_trigger && m.message_metadata.turn_trigger !== 'chatgpt_messaging' ? {unsolicited:true} : {}),
          }))
          .filter((m) => m.text);
        let relay = false;
        for (const m of messages) {
          if (m.from === 'user') relay = m.text.startsWith('공동 작업 요청 · ');
          if (relay && m.from === 'dot' && !m.unsolicited) m.relay = true;
        }
        const out = { ok: true, dotId: String(dotId || ''), relayKey:key, name: raw.name || '', messages };
        _messagesCache.set(ck, { at: Date.now(), data: out });
        return out;
      } catch (e) {
        return { ok: false, error: `메시지 JSON 파싱 실패: ${e.message}`, messages: [] };
      }
    });
  }

  async function sendMessage({ codexHome = '', dotId = '', message = '', relayKey, files } = {}) {
    if (!fs.existsSync(cliBin)) return { ok: false, error: 'chatgpt-dot-cli가 설치되어 있지 않습니다.' };
    const msg = String(message || '').trim();
    if (!msg) return { ok: false, error: '전송할 메시지를 입력하세요.' };
    const {resolvedHome,dot,key,unavailable}=deliveryTarget(codexHome,dotId);
    if(unavailable)return {ok:false,error:'선택한 Dots 계정의 로그인을 확인하세요.'};
    if (relayKey && (relayKey!==key || relayKey!==deliveryTarget('','').key)) return {ok:false,error:'Dots 계정이 변경되어 자동 전송을 보류합니다.'};
    dotId=dot;
    const env = { ...process.env, ...(resolvedHome ? { CODEX_HOME: resolvedHome } : {}) };
    const args = ['send', ...(dotId ? ['--dot-id', String(dotId)] : []), '--stdin'];
    const res = await require('./dots-files')(files, extra =>
      runExec(cliBin, [...args,...extra], { env, timeout: extra.length ? 180_000 : 30_000, stdinText: msg }));
    if (res.ok) {
      for (const k of _messagesCache.keys()) {
        if (k.startsWith(`${resolvedHome}:`)) _messagesCache.delete(k);
      }
    }
    return { ok: res.ok, output: res.out || '', error: res.ok ? '' : (res.err || res.out || '전송 실패') };
  }

  async function getInsights({ codexHome = '', dotId = '', force = false } = {}) {
    if (!fs.existsSync(cliBin)) return { ok: false, error: 'chatgpt-dot-cli가 설치되어 있지 않습니다.' };
    const resolvedHome = codexHome || (discoverCodexHomes().find((a) => a.isDefault && a.hasAuth) || discoverCodexHomes().find((a) => a.hasAuth))?.codexHome || '';
    const ck = `${resolvedHome}:${dotId || 'primary'}`;
    const cached = _insightsCache.get(ck);
    if (!force && cached && (Date.now() - cached.at < 60_000)) return cached.data;
    return dedup(`ins:${ck}`, async () => {
      const env = { ...process.env, ...(resolvedHome ? { CODEX_HOME: resolvedHome } : {}) };
      const dotArg = dotId ? ['--dot-id', String(dotId)] : [];
      const runJson = async (subArgs) => {
        const r = await runExec(cliBin, ['--json', ...subArgs], { env, timeout: 15_000 });
        if (!r.ok) return { ok: false, error: r.err || r.out || '조회 실패' };
        try { return { ok: true, data: JSON.parse(r.out || 'null') }; }
        catch { return { ok: true, data: r.out }; }
      };
      const [computers, automations, envStatus, threads] = await Promise.all([
        runJson(['computers', ...dotArg]),
        runJson(['automations', ...dotArg]),
        runJson(['env', ...dotArg]),
        runJson(['threads', ...dotArg]),
      ]);
      const out = { ok: true, computers, automations, envStatus, threads };
      _insightsCache.set(ck, { at: Date.now(), data: out });
      return out;
    });
  }

  return { relayTargetKey:()=>deliveryTarget('','').key, getStatus, installCli, registerMcp, runDotCommand, saveProfileAction, queryAllAccounts, listDots, getMessages, sendMessage, getInsights };
}

module.exports = { createDotsManager };
