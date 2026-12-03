'use strict';
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const root = path.resolve(
  process.env.OPENCLAW_DATA_DIR || path.join(process.env.LOCALAPPDATA || os.homedir(), 'ccd-openclaw')
);
const controlPort = Number(process.env.OPENCLAW_CONTROL_PORT || 4795);
if (!Number.isInteger(controlPort) || controlPort < 1024 || controlPort > 65535) {
  throw new Error('컨트롤 UI 포트는 1024~65535 사이여야 합니다.');
}
const gatewayPort = Number(process.env.OPENCLAW_PORT || 18790);
if (!Number.isInteger(gatewayPort) || gatewayPort < 1024 || gatewayPort > 65535) {
  throw new Error('Gateway 포트는 1024~65535 사이여야 합니다.');
}

const execMode = (process.env.OPENCLAW_EXEC_MODE || 'local').trim().toLowerCase() === 'docker'
  ? 'docker'
  : 'local';
const localNodeDir = path.join(root, 'node');
const localPkgDir = path.join(root, 'pkg');
const outputsDir = path.join(root, 'outputs');
const dockerRepoDir = path.resolve(process.env.OPENCLAW_DOCKER_DIR || path.join(root, 'repo'));
const stateDir = (process.env.OPENCLAW_STATE_DIR || '').trim();
const ccdPath = process.env.HUB_DIR
  ? path.join(process.env.HUB_DIR, 'ccd.js')
  : path.resolve(__dirname, '../../hub/ccd.js');
const hubDir = path.dirname(ccdPath);
const hubNode = process.env.HUB_NODE || process.execPath;

function resolveUsageDir() {
  if (process.env.CCD_USAGE_DIR) return path.resolve(process.env.CCD_USAGE_DIR);
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(hubDir, 'config.json'), 'utf8'));
    if (cfg.usageDir) return path.resolve(hubDir, cfg.usageDir);
  } catch {}
  return path.resolve(hubDir, '..', 'ai-usage');
}

async function fetchHubUsage() {
  try {
    const tok = fs.readFileSync(path.join(hubDir, '.token'), 'utf8').trim();
    const port = Number(process.env.HUB_PORT || 7777);
    const res = await fetch(`http://127.0.0.1:${port}/api/usage`, {
      headers: tok ? { 'x-token': tok } : undefined,
      signal: AbortSignal.timeout(1200),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function loadHubAccounts() {
  const usageDir = resolveUsageDir();
  const usage = await fetchHubUsage();
  const usageAccounts = Array.isArray(usage?.accounts) ? usage.accounts : [];

  let codexList = [];
  try {
    const CA = require(path.join(hubDir, 'codex-accounts.js'));
    const rawCodex = CA.accounts(usageDir);
    const ranked = usageAccounts.length ? CA.rank(rawCodex, usage) : rawCodex;
    codexList = ranked.map((a) => {
      const u = usageAccounts.find((x) =>
        x.type === 'codex' && (x.id === a.id || (a.email && x.email === a.email))
      );
      return {
        id: a.id || a.email || 'default',
        label: a.email || a.label || a.id || 'Codex',
        main: Boolean(a.main),
        pct5h: u?.fiveHour?.pct ?? u?.pct5h ?? null,
        pctWeek: u?.weekly?.pct ?? u?.pctWeek ?? null,
        error: u?.error || null,
      };
    });
  } catch {}

  let claudeList = [];
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(usageDir, 'accounts.json'), 'utf8'));
    const items = Array.isArray(raw) ? raw : Array.isArray(raw.accounts) ? raw.accounts : [];
    claudeList = items
      .filter((a) => !a.type || a.type === 'claude' || a.type === 'oauth')
      .map((a) => {
        const u = usageAccounts.find((x) =>
          (x.type === 'claude' || !x.type) && (x.id === a.id || (a.email && x.email === a.email))
        );
        return {
          id: a.id || a.email || a.label || 'default',
          label: a.label || a.email || a.id || 'Claude',
          main: Boolean(a.main),
          pct5h: u?.fiveHour?.pct ?? u?.pct5h ?? null,
          pctWeek: u?.weekly?.pct ?? u?.pctWeek ?? null,
          error: u?.error || null,
        };
      });
  } catch {}

  const agyList = usageAccounts
    .filter((x) => x.type === 'agy' || x.type === 'antigravity' || /antigravity/i.test(String(x.label || x.name || '')))
    .map((x) => ({
      id: x.id || 'default',
      label: x.email || x.label || x.name || 'Antigravity (this PC)',
      main: true,
      pct5h: x.fiveHour?.pct ?? x.pct5h ?? null,
      pctWeek: x.weekly?.pct ?? x.pctWeek ?? null,
      error: x.error || null,
    }));

  return { codex: codexList, claude: claudeList, agy: agyList };
}

function getAccountEnvInternal(engine, accountId) {
  const usageDir = resolveUsageDir();
  if (engine === 'codex') {
    const CA = require(path.join(hubDir, 'codex-accounts.js'));
    const list = CA.accounts(usageDir);
    const acc = accountId && accountId !== 'auto'
      ? list.find((a) => [a.id, a.email, a.label].some((x) => String(x || '') === String(accountId)))
      : null;
    if (!acc) return { env: {}, label: 'this PC' };
    return { env: CA.envFor(acc), label: acc.email || acc.label || acc.id };
  }
  if (engine === 'claude') {
    const raw = JSON.parse(fs.readFileSync(path.join(usageDir, 'accounts.json'), 'utf8'));
    const items = Array.isArray(raw) ? raw : Array.isArray(raw.accounts) ? raw.accounts : [];
    const acc = accountId && accountId !== 'auto'
      ? items.find((a) => [a.id, a.email, a.label].some((x) => String(x || '') === String(accountId)))
      : null;
    if (!acc) return { env: {}, label: 'this PC' };
    const tok = acc.oauthToken || acc.token || acc.accessToken || '';
    if (!tok) return { env: {}, label: acc.label || acc.email || acc.id };
    return {
      env: { CLAUDE_CODE_OAUTH_TOKEN: String(tok) },
      label: acc.label || acc.email || acc.id,
    };
  }
  return { env: {}, label: 'default' };
}

const controlFile = path.join(root, `control-${controlPort}.txt`);
const gatewayPidFile = path.join(root, `gateway-${gatewayPort}.pid`);
const gatewayLogFile = path.join(root, `gateway-${gatewayPort}.log`);
const gatewayUrl = `http://127.0.0.1:${gatewayPort}`;
const controlUrl = `http://127.0.0.1:${controlPort}`;

function parseSemver(raw) {
  const m = String(raw || '').trim().replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), raw: m[0] };
}

function isNodeCompatible(ver) {
  if (!ver) return false;
  return (ver.major === 24 && ver.minor >= 16) || ver.major >= 26;
}

async function runQuick(cmd, args, opts = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      windowsHide: true,
      timeout: opts.timeout || 4000,
      shell: opts.shell || false,
      env: opts.env || process.env,
    });
    return { ok: true, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() };
  } catch (err) {
    return {
      ok: false,
      error: err.message,
      stdout: String(err.stdout || '').trim(),
      stderr: String(err.stderr || '').trim(),
    };
  }
}

async function resolveNodeBin() {
  const candidates = [
    (process.env.OPENCLAW_NODE_BIN || '').trim(),
    path.join(localNodeDir, process.platform === 'win32' ? 'node.exe' : 'bin/node'),
    process.execPath,
  ].filter(Boolean);

  let fallback = { bin: process.execPath, version: null, compatible: false };
  for (const bin of candidates) {
    if (bin !== process.execPath && !fs.existsSync(bin)) continue;
    const res = await runQuick(bin, ['-v']);
    if (!res.ok) continue;
    const parsed = parseSemver(res.stdout);
    const compatible = isNodeCompatible(parsed);
    if (compatible) return { bin, version: parsed.raw, compatible: true };
    if (!fallback.version) fallback = { bin, version: parsed ? parsed.raw : null, compatible: false };
  }
  return fallback;
}

function findLocalOpenClawEntry() {
  const explicit = (process.env.OPENCLAW_BIN || '').trim();
  const pkgEntry = path.join(localPkgDir, 'node_modules', 'openclaw', 'openclaw.mjs');
  const candidates = [
    explicit,
    pkgEntry,
    process.env.APPDATA && path.join(process.env.APPDATA, 'npm', 'node_modules', 'openclaw', 'openclaw.mjs'),
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

async function resolveOpenClawBin(nodeBin) {
  const entry = findLocalOpenClawEntry();
  if (entry) {
    if (entry.endsWith('.mjs') || entry.endsWith('.js')) {
      const res = await runQuick(nodeBin, [entry, '--version'], { timeout: 6000 });
      return {
        found: true,
        kind: 'node-entry',
        bin: nodeBin,
        entry,
        version: res.ok ? res.stdout.split(/\r?\n/)[0] : null,
        source: entry.startsWith(localPkgDir) ? 'app-local' : 'existing',
      };
    }
    const res = await runQuick(entry, ['--version'], { shell: process.platform === 'win32', timeout: 6000 });
    return {
      found: true,
      kind: 'binary',
      bin: entry,
      entry: '',
      version: res.ok ? res.stdout.split(/\r?\n/)[0] : null,
      source: 'existing',
    };
  }

  const whichCmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const foundPath = await runQuick(whichCmd, ['openclaw']);
  if (foundPath.ok && foundPath.stdout) {
    const first = foundPath.stdout.split(/\r?\n/)[0].trim();
    const res = await runQuick(first, ['--version'], { shell: process.platform === 'win32', timeout: 6000 });
    return {
      found: true,
      kind: 'binary',
      bin: first,
      entry: '',
      version: res.ok ? res.stdout.split(/\r?\n/)[0] : null,
      source: 'system-path',
    };
  }

  return { found: false, kind: 'none', bin: '', entry: '', version: null, source: 'none' };
}

async function probeGatewayHealth() {
  try {
    const res = await fetch(`${gatewayUrl}/`, { signal: AbortSignal.timeout(1000) });
    if (res.status >= 500) return { up: false, portConflict: false, status: res.status };
    const text = await res.text().catch(() => '');
    const isOpenClaw = /openclaw/i.test(text.slice(0, 8192)) || /openclaw/i.test(res.headers.get('server') || '');
    if (!isOpenClaw) {
      return { up: false, portConflict: true, status: res.status };
    }
    return { up: true, portConflict: false, status: res.status };
  } catch (err) {
    return { up: false, portConflict: false, error: err.message };
  }
}

async function detectBinary(name) {
  const whichCmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const res = await runQuick(whichCmd, [name]);
  if (!res.ok || !res.stdout) return { found: false, bin: '' };
  const lines = res.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const preferred = process.platform === 'win32'
    ? lines.find((l) => /\.(exe|cmd)$/i.test(l)) || lines[0]
    : lines[0];
  return { found: Boolean(preferred), bin: preferred || '' };
}

let envProbeCache = null;
let envProbeAt = 0;
const ENV_PROBE_TTL_MS = 60_000;

async function probeStaticEnv(force = false) {
  if (!force && envProbeCache && Date.now() - envProbeAt < ENV_PROBE_TTL_MS) {
    return envProbeCache;
  }
  const nodeInfo = await resolveNodeBin();
  const [clawInfo, claudeInfo, codexInfo, agyInfo, dockerRes] = await Promise.all([
    resolveOpenClawBin(nodeInfo.bin),
    detectBinary('claude'),
    detectBinary('codex'),
    detectBinary('agy'),
    runQuick('docker', ['info', '--format', '{{.NCPU}}']),
  ]);
  envProbeCache = { nodeInfo, clawInfo, claudeInfo, codexInfo, agyInfo, dockerRes };
  envProbeAt = Date.now();
  return envProbeCache;
}

async function checkEnvironment(force = false) {
  const [{ nodeInfo, clawInfo, claudeInfo, codexInfo, agyInfo, dockerRes }, gwHealth, accounts] = await Promise.all([
    probeStaticEnv(force),
    probeGatewayHealth(),
    loadHubAccounts(),
  ]);

  const effectiveStateDir = stateDir || path.join(os.homedir(), '.openclaw');
  const openclawConfigured = fs.existsSync(path.join(effectiveStateDir, 'openclaw.json'));

  const dockerOk = dockerRes.ok;
  const dockerRepoReady = fs.existsSync(path.join(dockerRepoDir, 'docker-compose.yml'));

  const missing = [];
  if (execMode === 'docker') {
    if (!dockerOk) missing.push('Docker 데몬 미실행 또는 미설치');
    if (!dockerRepoReady) missing.push(`OpenClaw Docker 저장소 미준비 (${dockerRepoDir})`);
  } else {
    if (!nodeInfo.compatible) missing.push(`Node.js >= 24.16.0 필요 (현재: ${nodeInfo.version || '미확인'})`);
    if (!clawInfo.found) missing.push('openclaw 미설치 (설치/준비 버튼으로 자동 설치)');
    if (gwHealth.portConflict) missing.push(`포트 ${gatewayPort}을(를) 다른 프로그램이 사용 중입니다 (설정에서 OPENCLAW_PORT 변경 필요)`);
  }

  const readyToStart =
    gwHealth.up ||
    (!gwHealth.portConflict && (execMode === 'docker' ? dockerOk && dockerRepoReady : nodeInfo.compatible && clawInfo.found));

  return {
    execMode,
    nodeBin: nodeInfo.bin,
    nodeVersion: nodeInfo.version,
    nodeCompatible: nodeInfo.compatible,
    openclaw: { ...clawInfo, configured: openclawConfigured },
    engines: {
      openclaw: { found: clawInfo.found || execMode === 'docker', configured: openclawConfigured },
      claude: claudeInfo,
      codex: codexInfo,
      agy: agyInfo,
    },
    accounts,
    dockerOk,
    dockerRepoDir,
    dockerRepoReady,
    stateDir,
    gatewayPort,
    gatewayUrl,
    controlPort,
    controlUrl,
    gatewayHealthy: gwHealth.up,
    gatewayPortConflict: Boolean(gwHealth.portConflict),
    readyToStart,
    missing,
  };
}

module.exports = {
  root,
  controlPort,
  gatewayPort,
  execMode,
  localNodeDir,
  localPkgDir,
  outputsDir,
  dockerRepoDir,
  stateDir,
  ccdPath,
  hubDir,
  hubNode,
  loadHubAccounts,
  getAccountEnvInternal,
  controlFile,
  gatewayPidFile,
  gatewayLogFile,
  gatewayUrl,
  controlUrl,
  resolveNodeBin,
  resolveOpenClawBin,
  checkEnvironment,
  probeGatewayHealth,
};
