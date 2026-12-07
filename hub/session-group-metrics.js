'use strict';

// Collects real per-session-group PC resource usage (CPU, RAM, GPU VRAM, Disk I/O, Network connections/ports)
// strictly scoped to each session group's terminal PIDs and their descendant process trees.

const os = require('node:os');
const { execFile } = require('node:child_process');

const CACHE_TTL_MS = 4000;
const CPU_CORES = Math.max(1, (os.cpus() || []).length);

let _cache = { at: 0, data: null };
let _inflight = null;
let _prevSampleAt = 0;
let _prevCpuByPid = new Map(); // pid -> total 100ns ticks
let _prevIoByPid = new Map();  // pid -> total read+write bytes

function runExec(file, args, timeoutMs = 6000) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 12 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
      if (err) return resolve('');
      resolve(String(stdout || ''));
    });
  });
}

async function sampleWindowsSystem() {
  const psScript = [
    '$ErrorActionPreference="SilentlyContinue"',
    '[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)',
    '$procs = @(Get-CimInstance Win32_Process | ForEach-Object {',
    '  [pscustomobject]@{ p=[int]$_.ProcessId; pp=[int]$_.ParentProcessId; n=$_.Name; ep=$_.ExecutablePath; cmd=if($_.CommandLine){$_.CommandLine.Substring(0,[math]::Min(260,$_.CommandLine.Length))}else{""}; ws=[int64]$_.WorkingSetSize; kt=[int64]$_.KernelModeTime; ut=[int64]$_.UserModeTime; rb=[int64]$_.ReadTransferCount; wb=[int64]$_.WriteTransferCount }',
    '})',
    '$conns = @(Get-NetTCPConnection | Where-Object { $_.State -eq 2 -or $_.State -eq 5 } | ForEach-Object {',
    '  [pscustomobject]@{ p=[int]$_.OwningProcess; lp=[int]$_.LocalPort; ra=$_.RemoteAddress; st=[int]$_.State }',
    '})',
    '[pscustomobject]@{ procs=$procs; conns=$conns } | ConvertTo-Json -Compress -Depth 3',
  ].join('; ');

  const [psOut, gpuOut] = await Promise.all([
    runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', psScript], 7000),
    runExec('nvidia-smi', ['--query-compute-apps=pid,used_memory', '--format=csv,noheader,nounits'], 3500),
  ]);

  let procs = [];
  let conns = [];
  try {
    const parsed = JSON.parse(psOut.trim() || '{}');
    procs = Array.isArray(parsed.procs) ? parsed.procs : (parsed.procs ? [parsed.procs] : []);
    conns = Array.isArray(parsed.conns) ? parsed.conns : (parsed.conns ? [parsed.conns] : []);
  } catch {}

  const gpuByPid = new Map(); // pid -> { memMb, count }
  for (const line of gpuOut.split(/\r?\n/)) {
    const parts = line.split(',').map((s) => s.trim());
    if (parts.length < 2) continue;
    const pid = Number(parts[0]);
    const mem = Number(parts[1]);
    if (!Number.isFinite(pid) || pid <= 0) continue;
    const cur = gpuByPid.get(pid) || { memMb: 0, count: 0 };
    cur.memMb += Number.isFinite(mem) && mem > 0 ? mem : 0;
    cur.count += 1;
    gpuByPid.set(pid, cur);
  }

  return { procs, conns, gpuByPid };
}

function collectDescendantPids(rootPids, childrenByParent) {
  const visited = new Set();
  const queue = [];
  for (const pid of rootPids) {
    if (pid > 0 && !visited.has(pid)) {
      visited.add(pid);
      queue.push(pid);
    }
  }
  while (queue.length) {
    const cur = queue.shift();
    const kids = childrenByParent.get(cur);
    if (!kids) continue;
    for (const k of kids) {
      if (!visited.has(k)) {
        visited.add(k);
        queue.push(k);
      }
    }
  }
  return visited;
}

async function computeMetrics({ terms = [], sessionGroups = { groups: [], assignments: {} }, gpuServers = [] }) {
  const now = Date.now();
  const groups = Array.isArray(sessionGroups?.groups) ? sessionGroups.groups.filter((g) => !g.hidden) : [];
  const assignments = sessionGroups?.assignments || {};

  // Build remote GPU server IP -> serverId map for automatic remote usage detection
  const ipToServerId = new Map();
  for (const s of (Array.isArray(gpuServers) ? gpuServers : [])) {
    if (!s?.id) continue;
    const ssh = String(s.ssh || '');
    const host = ssh.includes('@') ? ssh.split('@').pop().trim() : ssh.trim();
    if (host && host !== '127.0.0.1' && host !== 'localhost') {
      ipToServerId.set(host.toLowerCase(), s.id);
    }
  }

  // Map active non-operator terminal PIDs and unique project folders per group (+ __other__ for unassigned normal terminals)
  const OTHER_ID = '__other__';
  const activeTerms = [...terms].filter((t) => t && t.exited === null && !t.operator);
  const operatorPids = [...terms].filter((t) => t && t.exited === null && t.operator).map((t) => Number(t.pid || 0)).filter((p) => p > 0);
  const groupRootPids = new Map();
  const groupCwds = new Map();
  const groupResPatterns = new Map(); // local linked resource path/program keywords per group
  const groupText = new Map();        // combined recent terminal I/O text per group for dynamic attribution
  const homeNorm = os.homedir().replace(/\\/g, '/').toLowerCase();
  for (const g of groups) {
    groupRootPids.set(g.id, []);
    groupCwds.set(g.id, new Set());
    groupText.set(g.id, '');
    const pats = new Set();
    for (const r of (Array.isArray(g.resources) ? g.resources : [])) {
      if (r.hostId && r.hostId !== 'local') continue;
      const p = String(r.path || '').trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
      if (p.length >= 3) pats.add(p);
    }
    groupResPatterns.set(g.id, pats);
  }
  groupRootPids.set(OTHER_ID, []);
  groupCwds.set(OTHER_ID, new Set());
  groupResPatterns.set(OTHER_ID, new Set());
  groupText.set(OTHER_ID, '');

  // Collect explicit group cwds first so unassigned shells opened inside a group's unique project folder can also be recognized if needed
  for (const t of activeTerms) {
    const rawGid = assignments[`term:${t.id}`] || (t.sessionId ? assignments[`sid:${t.sessionId}`] : '');
    if (rawGid && groupRootPids.has(rawGid)) {
      const cwdNorm = String(t.cwd || '').trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
      if (cwdNorm && cwdNorm !== homeNorm && !cwdNorm.endsWith('/operator') && cwdNorm.split('/').length >= 3) {
        groupCwds.get(rawGid).add(cwdNorm);
      }
    }
  }

  for (const t of activeTerms) {
    const rawGid = assignments[`term:${t.id}`] || (t.sessionId ? assignments[`sid:${t.sessionId}`] : '');
    let gid = (rawGid && groupRootPids.has(rawGid)) ? rawGid : OTHER_ID;
    // If an unassigned plain shell (no agent) runs inside a group's unique project folder, attribute its child work (e.g. ssh to remote server) to that group
    if (gid === OTHER_ID && !t.agent) {
      const cwdNorm = String(t.cwd || '').trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
      if (cwdNorm) {
        for (const g of groups) {
          if (groupCwds.get(g.id)?.has(cwdNorm)) { gid = g.id; break; }
        }
      }
    }
    const pid = Number(t.pid || 0);
    if (pid > 0) groupRootPids.get(gid).push(pid);
    if (t.recentText) {
      const prev = groupText.get(gid) || '';
      if (prev.length < 180000) groupText.set(gid, `${prev}\n${String(t.recentText).toLowerCase()}`);
    }
  }

  if (process.platform !== 'win32') {
    const byGroup = {};
    for (const g of groups) {
      byGroup[g.id] = { procCount: 0, cpuPct: 0, ramBytes: 0, gpuMemMb: 0, gpuProcs: 0, diskBytes: 0, diskBps: 0, netEstablished: 0, netListenPorts: [] };
    }
    return { at: now, byGroup };
  }

  const { procs, conns, gpuByPid } = await sampleWindowsSystem();
  const procByPid = new Map();
  const childrenByParent = new Map();
  const nextCpuByPid = new Map();
  const nextIoByPid = new Map();

  for (const pr of procs) {
    const pid = Number(pr.p || 0);
    const ppid = Number(pr.pp || 0);
    if (pid <= 0) continue;
    procByPid.set(pid, pr);
    if (ppid > 0 && ppid !== pid) {
      let arr = childrenByParent.get(ppid);
      if (!arr) { arr = []; childrenByParent.set(ppid, arr); }
      arr.push(pid);
    }
    nextCpuByPid.set(pid, Number(pr.kt || 0) + Number(pr.ut || 0));
    nextIoByPid.set(pid, Number(pr.rb || 0) + Number(pr.wb || 0));
  }

  const connsByPid = new Map();
  for (const c of conns) {
    const pid = Number(c.p || 0);
    if (pid <= 0) continue;
    let arr = connsByPid.get(pid);
    if (!arr) { arr = []; connsByPid.set(pid, arr); }
    arr.push(c);
  }

  const dtSec = _prevSampleAt > 0 ? Math.max(0.5, (now - _prevSampleAt) / 1000) : 0;
  const byGroup = {};

  // First pass: collect strict descendant process trees per group (+ __other__)
  const allBucketIds = [...groups.map((g) => g.id), OTHER_ID];
  const pidsByGroup = new Map();
  const claimedPids = new Set();
  for (const gid of allBucketIds) {
    const pids = collectDescendantPids(groupRootPids.get(gid) || [], childrenByParent);
    pidsByGroup.set(gid, pids);
    for (const p of pids) claimedPids.add(p);
  }

  // Second pass: attach detached background dev processes & explicitly linked local resources (e.g. Windows services / installed apps)
  for (const pr of procs) {
    const pid = Number(pr.p || 0);
    if (pid <= 0 || claimedPids.has(pid)) continue;
    const cmdLow = String(pr.cmd || '').replace(/\\/g, '/').toLowerCase();
    const epLow = String(pr.ep || '').replace(/\\/g, '/').toLowerCase();
    const nameLow = String(pr.n || '').toLowerCase();
    if (/hub\/(?:server|ptyhost)\.js\b/.test(cmdLow)) continue;
    let bestGid = '';
    let bestLen = 0;
    for (const g of groups) {
      for (const pat of groupResPatterns.get(g.id) || []) {
        if (pat.length > bestLen && (epLow.includes(pat) || cmdLow.includes(pat) || nameLow.includes(pat))) {
          bestLen = pat.length;
          bestGid = g.id;
        }
      }
      if (!bestGid) {
        for (const cwd of groupCwds.get(g.id) || []) {
          if (cwd.length > bestLen && cmdLow.includes(cwd)) {
            bestLen = cwd.length;
            bestGid = g.id;
          }
        }
      }
    }
    if (bestGid) {
      const extra = collectDescendantPids([pid], childrenByParent);
      const targetSet = pidsByGroup.get(bestGid);
      for (const ep of extra) {
        if (!claimedPids.has(ep)) {
          claimedPids.add(ep);
          targetSet.add(ep);
        }
      }
    }
  }

  // Third pass: dynamic attribution of Windows services & external desktop apps launched/tested by a session group
  // Matches non-OS processes whose unique executable name or listening service port appears in that group's recent terminal buffer
  const GENERIC_PROCS = new Set([
    'system', 'registry', 'idle', 'smss', 'csrss', 'wininit', 'services', 'lsass', 'winlogon', 'dwm', 'svchost',
    'explorer', 'taskhostw', 'sihost', 'ctfmon', 'runtimebroker', 'searchindexer', 'spoolsv', 'fontdrvhost',
    'chrome', 'msedge', 'msedgewebview2', 'firefox', 'brave', 'code', 'cursor', 'powershell', 'pwsh', 'cmd',
    'conhost', 'openconsole', 'windowsterminal', 'node', 'python', 'pythonw', 'codex', 'claude', 'agy', 'git',
    'ssh', 'sshd', 'tailscaled', 'teamviewer_service', 'onedrive', 'onedrive.sync.service', 'msiexec',
  ]);
  const attributedAppDirs = new Map(); // normalized install root dir -> gid

  for (const pr of procs) {
    const pid = Number(pr.p || 0);
    if (pid <= 4 || claimedPids.has(pid)) continue;
    const epLow = String(pr.ep || '').replace(/\\/g, '/').toLowerCase();
    const cmdLow = String(pr.cmd || '').replace(/\\/g, '/').toLowerCase();
    if (epLow.startsWith('c:/windows/') || /hub\/(?:server|ptyhost)\.js\b/.test(cmdLow)) continue;
    const baseName = String(pr.n || '').replace(/\.exe$/i, '').toLowerCase();
    if (!baseName || GENERIC_PROCS.has(baseName)) continue;

    // Collect this process's own listening service ports (1024..49151)
    const pListenPorts = [];
    for (const c of (connsByPid.get(pid) || [])) {
      if (c.st === 2 && c.lp >= 1024 && c.lp < 49152) pListenPorts.push(c.lp);
    }

    let matchedGid = '';
    let bestScore = 0;
    const epTokens = new Set(
      `${epLow} ${baseName}`.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !['program', 'files', 'users', 'appdata', 'local', 'roaming', 'windows', 'system32', 'console', 'agent', 'service', 'servicehost', 'server', 'client', 'common'].includes(w))
    );
    for (const g of groups) {
      let score = 0;
      const txt = groupText.get(g.id) || '';
      const gCwds = [...(groupCwds.get(g.id) || [])];
      const cwdMatch = gCwds.some((c) => {
        const lastParts = c.split('/').slice(-2).join(' ');
        return [...epTokens].some((tk) => lastParts.includes(tk));
      });
      if (cwdMatch) score += 100;
      if (txt && baseName.length >= 7 && txt.includes(baseName)) score += 10;
      if (txt && pListenPorts.some((port) => new RegExp(`(?:[:/\\s]|\\b)${port}\\b`).test(txt))) score += 20;
      // Only attribute if the process was actually invoked/referenced in terminal OR directly matches a unique project token (and not a generic OS proc)
      if (score >= 10 && score > bestScore) {
        bestScore = score;
        matchedGid = g.id;
      }
    }
    if (matchedGid) {
      const extra = collectDescendantPids([pid], childrenByParent);
      const targetSet = pidsByGroup.get(matchedGid);
      for (const ep of extra) {
        if (!claimedPids.has(ep)) {
          claimedPids.add(ep);
          targetSet.add(ep);
        }
      }
      // Remember app package install folder (e.g. c:/program files/surro/dfc) to also include companion console/UI processes
      const mDir = epLow.match(/^(c:\/program files(?: \(x86\))?\/[^/]+\/[^/]+)\//);
      if (mDir && !attributedAppDirs.has(mDir[1])) attributedAppDirs.set(mDir[1], matchedGid);
    }
  }

  // Companion processes under the same attributed app package folder (e.g. Surro.Dfc.Console + its WebView2 under C:\Program Files\Surro\DFC\)
  if (attributedAppDirs.size) {
    for (const pr of procs) {
      const pid = Number(pr.p || 0);
      if (pid <= 4 || claimedPids.has(pid)) continue;
      const epLow = String(pr.ep || '').replace(/\\/g, '/').toLowerCase();
      for (const [dirPrefix, gid] of attributedAppDirs) {
        if (epLow.startsWith(`${dirPrefix}/`)) {
          const extra = collectDescendantPids([pid], childrenByParent);
          const targetSet = pidsByGroup.get(gid);
          for (const ep of extra) {
            if (!claimedPids.has(ep)) {
              claimedPids.add(ep);
              targetSet.add(ep);
            }
          }
          break;
        }
      }
    }
  }

  let groupsRamBytes = 0;
  for (const gid of allBucketIds) {
    const pids = pidsByGroup.get(gid) || new Set();
    let procCount = 0;
    let ramBytes = 0;
    let cpuDelta100ns = 0;
    let diskBytes = 0;
    let diskDeltaBytes = 0;
    let gpuMemMb = 0;
    let gpuProcs = 0;
    let netEstablished = 0;
    const listenPorts = new Set();
    const remoteHosts = new Set();

    for (const pid of pids) {
      const pr = procByPid.get(pid);
      if (pr) {
        procCount++;
        ramBytes += Math.max(0, Number(pr.ws || 0));
        const curCpu = nextCpuByPid.get(pid) || 0;
        const curIo = nextIoByPid.get(pid) || 0;
        diskBytes += Math.max(0, curIo);
        if (dtSec > 0 && _prevCpuByPid.has(pid)) {
          const dCpu = curCpu - _prevCpuByPid.get(pid);
          if (dCpu > 0) cpuDelta100ns += dCpu;
        }
        if (dtSec > 0 && _prevIoByPid.has(pid)) {
          const dIo = curIo - _prevIoByPid.get(pid);
          if (dIo > 0) diskDeltaBytes += dIo;
        }
        const pname = String(pr.n || '').toLowerCase();
        if (pname === 'ssh.exe' || pname === 'scp.exe' || pname === 'sftp.exe') {
          const cmdLow = String(pr.cmd || '').toLowerCase();
          for (const [ip, sid] of ipToServerId) {
            if (cmdLow.includes(ip)) remoteHosts.add(sid);
          }
        }
      }
      const gpu = gpuByPid.get(pid);
      if (gpu) {
        gpuMemMb += gpu.memMb;
        gpuProcs += gpu.count;
      }
      const pConns = connsByPid.get(pid);
      if (pConns) {
        for (const c of pConns) {
          if (c.st === 5) {
            netEstablished++;
            const ra = String(c.ra || '').trim().toLowerCase();
            if (ra && ipToServerId.has(ra)) remoteHosts.add(ipToServerId.get(ra));
          } else if (c.st === 2 && c.lp > 0 && c.lp < 49152) listenPorts.add(c.lp);
        }
      }
    }

    const cpuPct = dtSec > 0
      ? Math.min(100, Math.round(((cpuDelta100ns / 1e7) / (dtSec * CPU_CORES)) * 1000) / 10)
      : 0;
    const diskBps = dtSec > 0 ? Math.round(diskDeltaBytes / dtSec) : 0;
    groupsRamBytes += ramBytes;

    byGroup[gid] = {
      procCount,
      cpuPct,
      ramBytes,
      gpuMemMb: Math.round(gpuMemMb),
      gpuProcs,
      diskBytes,
      diskBps,
      netEstablished,
      netListenPorts: [...listenPorts].sort((a, b) => a - b).slice(0, 6),
      remoteHosts: [...remoteHosts],
    };
  }

  // Also compute Hub core (server.js + ptyhost.js + operator) vs total PC memory for transparent overview
  const hubCorePids = collectDescendantPids([process.pid, ...operatorPids], childrenByParent);
  let hubCoreRamBytes = 0;
  for (const pr of procs) {
    const pid = Number(pr.p || 0);
    if (claimedPids.has(pid)) continue;
    const cmdLow = String(pr.cmd || '').replace(/\\/g, '/').toLowerCase();
    if (hubCorePids.has(pid) || /hub\/(?:server|ptyhost)\.js\b/.test(cmdLow)) {
      hubCoreRamBytes += Math.max(0, Number(pr.ws || 0));
    }
  }
  const totalRamBytes = os.totalmem();
  const usedRamBytes = Math.max(0, totalRamBytes - os.freemem());
  const externalRamBytes = Math.max(0, usedRamBytes - groupsRamBytes - hubCoreRamBytes);

  _prevSampleAt = now;
  _prevCpuByPid = nextCpuByPid;
  _prevIoByPid = nextIoByPid;

  return {
    at: now,
    cores: CPU_CORES,
    totalRamBytes,
    summary: { totalRamBytes, usedRamBytes, groupsRamBytes, hubCoreRamBytes, externalRamBytes },
    byGroup,
  };
}

async function getSessionGroupMetrics(ctx, { force = false } = {}) {
  const now = Date.now();
  if (!force && _cache.data && (now - _cache.at < CACHE_TTL_MS)) {
    return _cache.data;
  }
  if (_inflight) return _inflight;
  _inflight = computeMetrics(ctx)
    .then((data) => { _cache = { at: Date.now(), data }; return data; })
    .finally(() => { _inflight = null; });
  return _inflight;
}

module.exports = { getSessionGroupMetrics };
