'use strict';

// Collects real per-session-group PC resource usage (CPU, RAM, GPU VRAM, Disk I/O, Network connections/ports)
// from terminal process trees and resources explicitly linked to their group.

const os = require('node:os');
const { execFile } = require('node:child_process');

const CACHE_TTL_MS = 10_000;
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

function parseNetstatTcp(text) {
  const conns = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const parts = raw.trim().split(/\s+/);
    if (parts.length < 5 || parts[0].toUpperCase() !== 'TCP') continue;
    const stateStr = parts[3].toUpperCase();
    const st = stateStr === 'LISTENING' ? 2 : stateStr === 'ESTABLISHED' ? 5 : 0;
    if (!st) continue;
    const pid = Number(parts[4]);
    if (!Number.isFinite(pid) || pid <= 0) continue;
    const localAddr = parts[1];
    const remoteAddr = parts[2];
    const lColon = localAddr.lastIndexOf(':');
    const lp = lColon >= 0 ? Number(localAddr.slice(lColon + 1)) : 0;
    const rColon = remoteAddr.lastIndexOf(':');
    const ra = (rColon >= 0 ? remoteAddr.slice(0, rColon) : remoteAddr).replace(/^\[|\]$/g, '');
    conns.push({ p: pid, lp: Number.isFinite(lp) ? lp : 0, ra, st });
  }
  return conns;
}

async function sampleWindowsSystem() {
  const psScript = [
    '$ErrorActionPreference="SilentlyContinue"',
    '[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)',
    '@(Get-CimInstance Win32_Process | ForEach-Object {',
    '  [pscustomobject]@{ p=[int]$_.ProcessId; pp=[int]$_.ParentProcessId; n=$_.Name; ep=$_.ExecutablePath; cmd=if($_.CommandLine){$_.CommandLine.Substring(0,[math]::Min(260,$_.CommandLine.Length))}else{""}; ws=[int64]$_.WorkingSetSize; kt=[int64]$_.KernelModeTime; ut=[int64]$_.UserModeTime; rb=[int64]$_.ReadTransferCount; wb=[int64]$_.WriteTransferCount }',
    '}) | ConvertTo-Json -Compress -Depth 2',
  ].join('; ');

  const [psOut, netOut, gpuOut] = await Promise.all([
    runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', psScript], 7000),
    runExec('netstat', ['-ano', '-p', 'tcp'], 3500),
    runExec('nvidia-smi', ['--query-compute-apps=pid,used_memory', '--format=csv,noheader,nounits'], 3500),
  ]);

  let procs = [];
  try {
    const parsed = JSON.parse(psOut.trim() || '[]');
    procs = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
  } catch {}
  const conns = parseNetstatTcp(netOut);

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

function isPlaywrightCmd(cmdLow) {
  return cmdLow.includes('playwright_chromiumdev_profile')
    || cmdLow.includes('playwright\\driver')
    || cmdLow.includes('playwright/driver')
    || (cmdLow.includes('playwright') && (cmdLow.includes('--remote-debugging') || cmdLow.includes('--user-data-dir')));
}

function classifyProcessGroup(pr) {
  const nameLow = String(pr?.n || '').toLowerCase();
  const cmdLow = String(pr?.cmd || '').toLowerCase();
  if (isPlaywrightCmd(cmdLow)) {
    if (nameLow === 'msedge.exe') return 'Playwright/Edge';
    if (nameLow === 'chrome.exe' || nameLow === 'chromium.exe') return 'Playwright/Chrome';
    if (nameLow === 'node.exe') return 'Playwright/Driver';
  }
  return String(pr?.n || 'proc').replace(/\.exe$/i, '') || 'proc';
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

  // Map active non-operator terminal PIDs to their groups.
  const OTHER_ID = '__other__';
  const activeTerms = [...terms].filter((t) => t && t.exited === null && !t.operator);
  const operatorPids = [...terms].filter((t) => t && t.exited === null && t.operator).map((t) => Number(t.pid || 0)).filter((p) => p > 0);
  const groupRootPids = new Map();
  const groupResPatterns = new Map(); // local linked resource path/program keywords per group
  for (const g of groups) {
    groupRootPids.set(g.id, []);
    const pats = new Set();
    for (const r of (Array.isArray(g.resources) ? g.resources : [])) {
      if (r.hostId && r.hostId !== 'local') continue;
      const p = String(r.path || '').trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
      if (p.length >= 3) pats.add(p);
    }
    groupResPatterns.set(g.id, pats);
  }
  groupRootPids.set(OTHER_ID, []);
  groupResPatterns.set(OTHER_ID, new Set());

  for (const t of activeTerms) {
    const rawGid = assignments[`term:${t.id}`] || (t.sessionId ? assignments[`sid:${t.sessionId}`] : '');
    const gid = groupRootPids.has(rawGid) ? rawGid : OTHER_ID;
    const pid = Number(t.pid || 0);
    if (pid > 0) groupRootPids.get(gid).push(pid);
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

  // Include detached processes only when the user linked their resource explicitly.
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
    const byProcName = new Map();
    let playwrightProcs = 0;
    let playwrightRamBytes = 0;

    for (const pid of pids) {
      const pr = procByPid.get(pid);
      if (pr) {
        procCount++;
        const wsBytes = Math.max(0, Number(pr.ws || 0));
        ramBytes += wsBytes;
        const pLabel = classifyProcessGroup(pr);
        const curBucket = byProcName.get(pLabel) || { name: pLabel, count: 0, ramBytes: 0 };
        curBucket.count += 1;
        curBucket.ramBytes += wsBytes;
        byProcName.set(pLabel, curBucket);
        if (pLabel.startsWith('Playwright/')) {
          playwrightProcs += 1;
          playwrightRamBytes += wsBytes;
        }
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
    const topProcs = [...byProcName.values()]
      .filter((x) => x.ramBytes > 0)
      .sort((a, b) => b.ramBytes - a.ramBytes)
      .slice(0, 3);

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
      topProcs,
      playwrightProcs,
      playwrightRamBytes,
    };
  }

  // Detect detached/orphan Playwright browser trees not owned by any live terminal group
  const orphanPlaywrightPids = new Set();
  for (const pr of procs) {
    const pid = Number(pr.p || 0);
    if (pid <= 0 || claimedPids.has(pid) || orphanPlaywrightPids.has(pid)) continue;
    if (isPlaywrightCmd(String(pr.cmd || '').toLowerCase())) {
      for (const dp of collectDescendantPids([pid], childrenByParent)) {
        if (!claimedPids.has(dp)) orphanPlaywrightPids.add(dp);
      }
    }
  }
  let orphanPlaywrightRamBytes = 0;
  for (const pid of orphanPlaywrightPids) {
    const pr = procByPid.get(pid);
    if (pr) orphanPlaywrightRamBytes += Math.max(0, Number(pr.ws || 0));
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
    summary: {
      totalRamBytes,
      usedRamBytes,
      groupsRamBytes,
      hubCoreRamBytes,
      externalRamBytes,
      orphanPlaywrightProcs: orphanPlaywrightPids.size,
      orphanPlaywrightRamBytes,
    },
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

async function listTermChildProcesses(rootPid) {
  const rpid = Number(rootPid || 0);
  if (process.platform !== 'win32' || !Number.isFinite(rpid) || rpid <= 0) {
    return { children: [], groups: [] };
  }
  const psScript = [
    '$ErrorActionPreference="SilentlyContinue"',
    '[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)',
    '@(Get-CimInstance Win32_Process | ForEach-Object {',
    '  [pscustomobject]@{ p=[int]$_.ProcessId; pp=[int]$_.ParentProcessId; n=$_.Name; cmd=if($_.CommandLine){$_.CommandLine.Substring(0,[math]::Min(220,$_.CommandLine.Length))}else{""}; ws=[int64]$_.WorkingSetSize }',
    '}) | ConvertTo-Json -Compress -Depth 2',
  ].join('; ');
  const psOut = await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', psScript], 7000);
  let procs = [];
  try {
    const parsed = JSON.parse(psOut.trim() || '[]');
    procs = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
  } catch {}
  const procByPid = new Map();
  const childrenByParent = new Map();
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
  }
  const desc = collectDescendantPids([rpid], childrenByParent);
  desc.delete(rpid);
  const children = [];
  const byGroup = new Map();
  for (const pid of desc) {
    const pr = procByPid.get(pid);
    if (!pr) continue;
    const nameLow = String(pr.n || '').toLowerCase();
    if (nameLow === 'conhost.exe') continue;
    const group = classifyProcessGroup(pr);
    const wsBytes = Math.max(0, Number(pr.ws || 0));
    const cmd = String(pr.cmd || '').trim();
    children.push({ pid, name: String(pr.n || ''), group, wsBytes, cmd });
    const g = byGroup.get(group) || { name: group, count: 0, ramBytes: 0, pids: [], sampleCmd: '' };
    g.count += 1;
    g.ramBytes += wsBytes;
    g.pids.push(pid);
    if (!g.sampleCmd && cmd) g.sampleCmd = cmd;
    byGroup.set(group, g);
  }
  const groups = [...byGroup.values()].sort((a, b) => b.ramBytes - a.ramBytes || b.count - a.count);
  children.sort((a, b) => b.wsBytes - a.wsBytes);
  return { children, groups };
}

async function killProcessTrees(pids = [], { protectedPids = [] } = {}) {
  if (process.platform !== 'win32') return 0;
  const blocked = new Set(protectedPids.map(Number).filter((n) => Number.isFinite(n) && n > 0));
  const targets = [...new Set((Array.isArray(pids) ? pids : []).map(Number).filter((n) => Number.isFinite(n) && n > 0 && !blocked.has(n)))];
  let killed = 0;
  await Promise.all(targets.map(async (pid) => {
    await runExec('taskkill', ['/PID', String(pid), '/T', '/F'], 4000);
    killed++;
  }));
  return killed;
}

module.exports = { getSessionGroupMetrics, isPlaywrightCmd, classifyProcessGroup, parseNetstatTcp, listTermChildProcesses, killProcessTrees };
