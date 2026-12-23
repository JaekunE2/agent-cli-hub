'use strict';
// Remote isolated CLI execution (Claude Code & Codex only) over SSH + tmux.
// Reuses Hub's existing gpu-server-store (config.gpu.servers + gpu-servers.json) so remote hosts
// are managed in one place without duplicating credentials.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { readGpuServerStore, mergeGpuServers } = require('./gpu-server-store');

const SUPPORTED_REMOTE_CLIS = new Set(['claude', 'codex']);
const PROBE_TTL_MS = 60_000;

function shQuote(s) {
  return `'${String(s ?? '').replace(/'/g, `'\\''`)}'`;
}

function resolveRemoteCwd(rawCwd, defaultDir = '') {
  const input = String(rawCwd || '').trim().replace(/\\/g, '/');
  const rootRaw = String(defaultDir || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
  const root = rootRaw || '$HOME/hub-workspaces';
  if (!input) return root;
  if (input.startsWith('/')) return path.posix.normalize(input);
  if (input === '~') return '$HOME';
  if (input.startsWith('~/')) {
    const sub = path.posix.normalize(input.slice(2)).replace(/^(\.\.\/)+/, '').replace(/^\.\/?/, '');
    return sub ? `$HOME/${sub}` : '$HOME';
  }
  const rel = path.posix.normalize(input).replace(/^(\.\.\/)+/, '').replace(/^\/+/, '').replace(/^\.\/?/, '');
  if (!rel || rel === '..') return root;
  return `${root}/${rel}`;
}

function shPathExpr(remotePath) {
  if (remotePath === '$HOME') return '"$HOME"';
  if (remotePath.startsWith('$HOME/')) return `"$HOME"/${shQuote(remotePath.slice(6))}`;
  return shQuote(remotePath);
}

function createRemoteCliManager({ dir, config, getVaultDir }) {
  const probeCache = new Map(); // id -> { at, data }

  function listRawServers() {
    const store = readGpuServerStore(dir);
    return mergeGpuServers(config || {}, store).filter((s) => s && s.id && s.ssh);
  }

  function getServer(id) {
    return listRawServers().find((s) => String(s.id) === String(id)) || null;
  }

  function sanitizeServer(s) {
    const cached = probeCache.get(s.id)?.data || null;
    const remoteDir = s.workdir || s.remoteDir || '';
    const remotePaths = Array.isArray(s.remotePaths) ? s.remotePaths.filter(Boolean) : [];
    return {
      id: s.id,
      name: s.name || s.id,
      ssh: s.ssh,
      port: Number(s.port) || 22,
      remoteDir,
      remotePaths,
      remoteCliEnabled: s.remoteCliEnabled !== false,
      remoteExtraPath: s.remoteExtraPath || '',
      syncVault: s.syncVault !== false,
      hasKey: Boolean(s.key),
      hasPassword: Boolean(s.password),
      source: s.source || 'config',
      probe: cached,
    };
  }

  function pathExportCmd(s) {
    const extra = String(s?.remoteExtraPath || '').trim();
    const extraClean = extra && !/[\r\n"'`$;&|<>]/.test(extra) ? `${extra}:` : '';
    return [
      `export PATH="${extraClean}$HOME/.local/hub-bin/node_modules/.bin:$HOME/.local/hub-bin:$HOME/.local/bin:$HOME/.npm-global/bin:$HOME/miniconda3/bin:$HOME/anaconda3/bin:$HOME/.fnm/current/bin:$PATH"`,
      'for _d in "$HOME/.nvm/versions/node/"*/bin; do [ -d "$_d" ] && PATH="$_d:$PATH"; done',
      'export PATH',
    ].join('; ');
  }

  function sshBaseArgs(s, interactive = false) {
    return [
      ...(interactive ? ['-tt'] : ['-o', 'BatchMode=yes']),
      '-o', 'ConnectTimeout=8',
      '-o', 'StrictHostKeyChecking=accept-new',
      '-o', 'ServerAliveInterval=30',
      '-o', 'ServerAliveCountMax=3',
      ...(s.port ? ['-p', String(s.port)] : []),
      ...(s.key ? ['-i', s.key] : []),
      s.ssh,
    ];
  }

  function interactiveSsh(server, command) {
    const env = server.password ? { SSH_ASKPASS: buildAskpassScript(server.password), SSH_ASKPASS_REQUIRE: 'force', DISPLAY: 'hub:0' } : {};
    return { cmd: 'ssh', args: [...sshBaseArgs(server, true), command], env };
  }

  async function reattach({ hostId, cli, tmuxSession }, probe = runSsh) {
    const server = getServer(hostId);
    if (!server || server.remoteCliEnabled === false || !SUPPORTED_REMOTE_CLIS.has(cli) ||
        !new RegExp(`^hub-${cli}-[a-f0-9]{12}$`).test(tmuxSession)) {
      throw Object.assign(new Error('다시 연결할 원격 세션을 찾을 수 없습니다.'), { status: 404 });
    }
    const target = shQuote('=' + tmuxSession);
    const ready = await probe(server, `tmux has-session -t ${target}`);
    if (!ready.ok) throw Object.assign(new Error('서버에 연결할 수 없거나 원격 세션이 이미 종료되었습니다.'), { status: 409 });
    return interactiveSsh(server, `tmux attach-session -t ${target}`);
  }

  async function runSsh(s, command, { timeout = 15000, stdinText = '' } = {}) {
    if (!s?.password) {
      return new Promise((resolve) => {
        const child = spawn('ssh', [...sshBaseArgs(s, false), command], {
          timeout, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
        });
        let out = '', err = '';
        child.stdout?.on('data', (d) => { out += String(d); });
        child.stderr?.on('data', (d) => { err += String(d); });
        child.on('error', (e) => resolve({ ok: false, out, err: e.message }));
        child.on('close', (code) => resolve({ ok: code === 0, code, out, err: err.trim() }));
        try {
          if (stdinText) child.stdin.write(stdinText);
          child.stdin.end();
        } catch {}
      });
    }
    let python;
    try { python = await require('./ssh-python')(config); }
    catch (e) { return { ok: false, out: '', err: e.message }; }
    const [userPart, hostPart] = String(s.ssh || '').includes('@') ? String(s.ssh).split('@') : ['', String(s.ssh || '')];
    const pyScript = [
      'import json, sys, paramiko',
      'cfg = json.load(sys.stdin)',
      'cli = paramiko.SSHClient()',
      'cli.set_missing_host_key_policy(paramiko.AutoAddPolicy())',
      'kw = {"hostname": cfg["host"], "port": cfg.get("port") or 22, "password": cfg["password"], "timeout": 8, "look_for_keys": False, "allow_agent": False}',
      'if cfg.get("user"): kw["username"] = cfg["user"]',
      'if cfg.get("key"): kw["key_filename"] = cfg["key"]',
      'cli.connect(**kw)',
      'stdin_ch, stdout, stderr = cli.exec_command(cfg["cmd"], timeout=cfg.get("timeout", 15))',
      'if cfg.get("stdin"):',
      '    stdin_ch.write(cfg["stdin"])',
      '    stdin_ch.channel.shutdown_write()',
      'out = stdout.read().decode("utf-8", "replace")',
      'err = stderr.read().decode("utf-8", "replace")',
      'code = stdout.channel.recv_exit_status()',
      'cli.close()',
      'sys.stdout.write(out)',
      'if err: sys.stderr.write(err)',
      'sys.exit(code)',
    ].join('\n');
    return new Promise((resolve) => {
      const child = spawn(python, ['-c', pyScript], { timeout, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      child.stdin.on('error', () => {});
      let out = '', err = '';
      child.stdout?.on('data', (d) => { out += String(d); });
      child.stderr?.on('data', (d) => { err += String(d); });
      child.on('error', (e) => resolve({ ok: false, out, err: e.message }));
      child.on('close', (code) => resolve({ ok: code === 0, code, out, err: err.trim() }));
      try {
        child.stdin.write(JSON.stringify({
          host: hostPart, user: userPart, port: Number(s.port) || 22,
          password: s.password, key: s.key || '', cmd: command,
          stdin: stdinText || '', timeout: Math.max(5, Math.floor(timeout / 1000)),
        }));
        child.stdin.end();
      } catch (e) { resolve({ ok: false, out, err: e.message }); }
    });
  }

  async function probeHost(id, { force = false } = {}) {
    const s = getServer(id);
    if (!s) return { ok: false, error: `원격 호스트 '${id}'를 찾을 수 없습니다.` };
    const cached = probeCache.get(s.id);
    if (!force && cached && Date.now() - cached.at < PROBE_TTL_MS) return cached.data;

    const probeCmd = [
      pathExportCmd(s),
      'printf "OS=%s\\nUSER=%s\\nHOME=%s\\n" "$(uname -s 2>/dev/null || echo unknown)" "$(whoami 2>/dev/null || true)" "$HOME"',
      'for bin in claude codex tmux node npm; do printf "BIN_%s=%s\\n" "$bin" "$(command -v "$bin" 2>/dev/null || true)"; done',
      'free -m 2>/dev/null | awk \'/^Mem:/{printf "RAM_TOTAL=%s\\nRAM_AVAIL=%s\\n",$2,$7}\' || true',
      'tmux ls -F "#{session_name}" 2>/dev/null | head -n 20 | sed \'s/^/TMUX=/\' || true',
      'ps -eo pid=,comm=,pcpu=,pmem= 2>/dev/null | awk \'$2 ~ /^(claude|codex|python|python3|node|uvicorn|torchrun)$/ { printf "PROC=%s|%s|%s|%s\\n",$1,$2,$3,$4 }\' | head -n 12 || true',
    ].join('; ');

    const res = await runSsh(s, probeCmd, { timeout: 12000 });
    if (!res.ok && !res.out.trim()) {
      const failData = { ok: false, id: s.id, name: s.name || s.id, error: res.err || 'SSH 연결 실패', probedAt: Date.now() };
      probeCache.set(s.id, { at: Date.now(), data: failData });
      return failData;
    }

    const kv = {};
    const tmuxSessions = [];
    const processes = [];
    for (const line of res.out.split(/\r?\n/)) {
      const m = /^([A-Z_]+)=(.*)$/.exec(line.trim());
      if (!m) continue;
      if (m[1] === 'TMUX') { if (m[2]) tmuxSessions.push(m[2]); }
      else if (m[1] === 'PROC') {
        const [pid, comm, cpu, mem] = m[2].split('|');
        if (pid && comm) processes.push({ pid: Number(pid) || pid, comm, cpu: Number(cpu) || 0, mem: Number(mem) || 0 });
      }
      else kv[m[1]] = m[2].trim();
    }
    const data = {
      ok: true,
      id: s.id,
      name: s.name || s.id,
      os: kv.OS || 'Linux',
      user: kv.USER || '',
      home: kv.HOME || '',
      clis: {
        claude: kv.BIN_claude || '',
        codex: kv.BIN_codex || '',
        tmux: kv.BIN_tmux || '',
        node: kv.BIN_node || '',
        npm: kv.BIN_npm || '',
      },
      ram: kv.RAM_TOTAL ? { totalMB: Number(kv.RAM_TOTAL) || 0, availMB: Number(kv.RAM_AVAIL) || 0 } : null,
      tmuxSessions,
      processes,
      probedAt: Date.now(),
    };
    probeCache.set(s.id, { at: Date.now(), data });
    return data;
  }

  async function installCli(id, cli) {
    if (!SUPPORTED_REMOTE_CLIS.has(cli)) return { ok: false, error: '원격 자동 설치는 Claude Code와 Codex만 지원합니다.' };
    const s = getServer(id);
    if (!s) return { ok: false, error: `원격 호스트 '${id}'를 찾을 수 없습니다.` };
    const pkg = cli === 'claude' ? '@anthropic-ai/claude-code' : '@openai/codex';
    const cmd = [
      pathExportCmd(s),
      'command -v npm >/dev/null 2>&1 || { echo "npm이 원격 서버에 설치되어 있지 않습니다." >&2; exit 2; }',
      'mkdir -p "$HOME/.local/hub-bin"',
      `npm install --no-audit --no-fund --prefix "$HOME/.local/hub-bin" ${pkg}`,
    ].join(' && ');
    const res = await runSsh(s, cmd, { timeout: 120_000 });
    const probe = await probeHost(id, { force: true });
    if (!res.ok) return { ok: false, error: res.err || res.out.slice(-300) || '원격 CLI 설치 실패', probe };
    return { ok: true, cli, installedPath: probe.clis?.[cli] || '', probe };
  }

  function collectVaultPayload() {
    const files = {};
    const vaultDir = typeof getVaultDir === 'function' ? getVaultDir() : '';
    const candidates = [
      vaultDir ? path.join(vaultDir, 'AGENTS.md') : '',
      vaultDir ? path.join(vaultDir, 'CLAUDE.md') : '',
      path.join(os.homedir(), '.claude', 'CLAUDE.md'),
    ].filter(Boolean);
    for (const f of candidates) {
      try {
        if (fs.existsSync(f) && fs.statSync(f).isFile()) {
          const base = path.basename(f);
          if (!files[base]) files[base] = fs.readFileSync(f, 'utf8').slice(0, 65536);
        }
      } catch {}
    }
    return files;
  }

  function buildAskpassScript(password) {
    const tmpDir = path.join(dir, 'data', 'remote-askpass');
    fs.mkdirSync(tmpDir, { recursive: true });
    const token = crypto.randomBytes(12).toString('hex');
    const scriptPath = path.join(tmpDir, `ask-${token}.cmd`);
    // Escaped batch echo; deleted shortly after SSH handshake.
    const safe = String(password).replace(/[%^&|<>!"]/g, '^$&');
    fs.writeFileSync(scriptPath, `@echo off\r\necho ${safe}\r\n`, 'utf8');
    setTimeout(() => { try { fs.unlinkSync(scriptPath); } catch {} }, 30_000).unref?.();
    return scriptPath;
  }

  async function prepareIsolatedLaunch({ hostId, cli, cwd, args = [], authEnv = {}, accountLabel = '' }) {
    if (!SUPPORTED_REMOTE_CLIS.has(cli)) {
      throw Object.assign(new Error('원격 격리 실행은 Claude Code와 Codex만 지원합니다.'), { status: 400 });
    }
    const server = getServer(hostId);
    if (!server) throw Object.assign(new Error(`원격 호스트 '${hostId}'를 찾을 수 없습니다.`), { status: 404 });
    if (server.remoteCliEnabled === false) {
      throw Object.assign(new Error(`원격 호스트(${server.name || server.id})는 원격 CLI 실행이 비활성화되어 있습니다.`), { status: 400 });
    }

    const probe = await probeHost(hostId);
    if (!probe.ok) throw Object.assign(new Error(`원격 호스트 연결 실패: ${probe.error}`), { status: 502 });
    if (!probe.clis?.[cli]) {
      throw Object.assign(new Error(`원격 호스트(${server.name || server.id})에 ${cli} CLI가 설치되어 있지 않습니다. 설정에서 '원격 설치'를 먼저 실행하세요.`), { status: 400 });
    }

    const runId = crypto.randomBytes(6).toString('hex');
    const remoteRunDir = `$HOME/.cache/hub-remote/run-${runId}`;
    const defaultDir = server.workdir || server.remoteDir || '';
    const remoteCwd = resolveRemoteCwd(cwd, defaultDir);

    // Prepare isolated auth + vault payload sent over SSH stdin (never in process argv)
    const envLines = ['export LANG=C.UTF-8', 'export LC_ALL=C.UTF-8'];
    let codexAuthJson = '';
    if (cli === 'claude') {
      envLines.push(`export CLAUDE_CONFIG_DIR="${remoteRunDir}/claude-config"`);
      if (authEnv.CLAUDE_CODE_OAUTH_TOKEN) envLines.push(`export CLAUDE_CODE_OAUTH_TOKEN=${shQuote(authEnv.CLAUDE_CODE_OAUTH_TOKEN)}`);
      if (authEnv.ANTHROPIC_API_KEY) envLines.push(`export ANTHROPIC_API_KEY=${shQuote(authEnv.ANTHROPIC_API_KEY)}`);
    } else if (cli === 'codex') {
      envLines.push(`export CODEX_HOME="${remoteRunDir}/codex-home"`);
      if (authEnv.OPENAI_API_KEY) envLines.push(`export OPENAI_API_KEY=${shQuote(authEnv.OPENAI_API_KEY)}`);
      const localCodexHome = authEnv.CODEX_HOME || path.join(os.homedir(), '.codex');
      const authFile = path.join(localCodexHome, 'auth.json');
      try { if (fs.existsSync(authFile)) codexAuthJson = fs.readFileSync(authFile, 'utf8'); } catch {}
    }

    const vaultFiles = server.syncVault === false ? {} : collectVaultPayload();
    const stagePayload = JSON.stringify({ env: envLines.join('\n') + '\n', codexAuthJson, vaultFiles });
    const stageCmd = [
      `mkdir -p "${remoteRunDir}/claude-config" "${remoteRunDir}/codex-home" && chmod 700 "${remoteRunDir}" "${remoteRunDir}/claude-config" "${remoteRunDir}/codex-home"`,
      `python3 -c 'import json,os,sys; d=json.load(sys.stdin); r=os.path.expandvars("${remoteRunDir}"); open(r+"/env.sh","w").write(d["env"]); os.chmod(r+"/env.sh",0o600); (open(r+"/codex-home/auth.json","w").write(d["codexAuthJson"]), os.chmod(r+"/codex-home/auth.json",0o600)) if d.get("codexAuthJson") else None; [open(os.path.join(r,sub,k),"w").write(v) for k,v in (d.get("vaultFiles") or {}).items() for sub in ("claude-config","codex-home")]'`,
    ].join(' && ');

    const staged = await runSsh(server, stageCmd, { timeout: 15000, stdinText: stagePayload });
    if (!staged.ok) {
      throw Object.assign(new Error(`원격 격리 환경 준비 실패: ${staged.err || 'unknown error'}`), { status: 502 });
    }

    const cliBin = cli === 'claude' ? 'claude' : 'codex';
    const quotedArgs = args.map(shQuote).join(' ');
    const cwdExpr = shPathExpr(remoteCwd);
    const innerRun = [
      pathExportCmd(server),
      `trap 'rm -rf "${remoteRunDir}/env.sh" "${remoteRunDir}/codex-home/auth.json"' EXIT`,
      `source "${remoteRunDir}/env.sh" && rm -f "${remoteRunDir}/env.sh"`,
      `mkdir -p ${cwdExpr} 2>/dev/null; cd ${cwdExpr} 2>/dev/null || cd "$HOME"`,
      `${cliBin}${quotedArgs ? ' ' + quotedArgs : ''}`,
    ].join('; ');

    const tmuxSession = `hub-${cli}-${runId}`;
    const remoteEntry = probe.clis?.tmux
      ? `tmux new-session -A -s ${shQuote(tmuxSession)} ${shQuote(`bash -lc ${shQuote(innerRun)}`)}`
      : `bash -lc ${shQuote(innerRun)}`;

    return {
      ...interactiveSsh(server, remoteEntry),
      title: `☁ ${server.name || server.id} · ${cli}${accountLabel ? ` (${accountLabel})` : ''}`,
      remoteMeta: {
        hostId: server.id,
        hostName: server.name || server.id,
        cli,
        tmuxSession: probe.clis?.tmux ? tmuxSession : '',
        remoteCwd,
      },
    };
  }

  return {
    listHosts: ({ includeDisabled = false } = {}) => listRawServers()
      .filter((s) => includeDisabled || s.remoteCliEnabled !== false)
      .map(sanitizeServer),
    getServer,
    probeHost,
    installCli,
    prepareIsolatedLaunch,
    reattach,
  };
}

module.exports = { createRemoteCliManager, SUPPORTED_REMOTE_CLIS, resolveRemoteCwd, shPathExpr };
