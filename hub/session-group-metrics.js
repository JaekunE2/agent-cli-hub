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
    '$procs = @(Get-CimInstance Win32_Process | ForEach-Object {',
    '  [pscustomobject]@{ p=[int]$_.ProcessId; pp=[int]$_.ParentProcessId; ws=[int64]$_.WorkingSetSize; kt=[int64]$_.KernelModeTime; ut=[int64]$_.UserModeTime; rb=[int64]$_.ReadTransferCount; wb=[int64]$_.WriteTransferCount }',
    '})',
    '$conns = @(Get-NetTCPConnection | Where-Object { $_.State -eq 2 -or $_.State -eq 5 } | ForEach-Object {',
    '  [pscustomobject]@{ p=[int]$_.OwningProcess; lp=[int]$_.LocalPort; st=[int]$_.State }',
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

async function computeMetrics({ terms = [], sessionGroups = { groups: [], assignments: {} } }) {
  const now = Date.now();
  const groups = Array.isArray(sessionGroups?.groups) ? sessionGroups.groups.filter((g) => !g.hidden) : [];
  const assignments = sessionGroups?.assignments || {};

  // Map active non-operator terminal PIDs per group
  const activeTerms = [...terms].filter((t) => t && t.exited === null && !t.operator);
  const groupRootPids = new Map();
  for (const g of groups) groupRootPids.set(g.id, []);
  for (const t of activeTerms) {
    const gid = assignments[`term:${t.id}`] || (t.sessionId ? assignments[`sid:${t.sessionId}`] : '');
    if (!gid || !groupRootPids.has(gid)) continue;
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

  for (const g of groups) {
    const roots = groupRootPids.get(g.id) || [];
    const pids = collectDescendantPids(roots, childrenByParent);
    let procCount = 0;
    let ramBytes = 0;
    let cpuDelta100ns = 0;
    let diskBytes = 0;
    let diskDeltaBytes = 0;
    let gpuMemMb = 0;
    let gpuProcs = 0;
    let netEstablished = 0;
    const listenPorts = new Set();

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
      }
      const gpu = gpuByPid.get(pid);
      if (gpu) {
        gpuMemMb += gpu.memMb;
        gpuProcs += gpu.count;
      }
      const pConns = connsByPid.get(pid);
      if (pConns) {
        for (const c of pConns) {
          if (c.st === 5) netEstablished++;
          else if (c.st === 2 && c.lp > 0 && c.lp < 49152) listenPorts.add(c.lp);
        }
      }
    }

    const cpuPct = dtSec > 0
      ? Math.min(100, Math.round(((cpuDelta100ns / 1e7) / (dtSec * CPU_CORES)) * 1000) / 10)
      : 0;
    const diskBps = dtSec > 0 ? Math.round(diskDeltaBytes / dtSec) : 0;

    byGroup[g.id] = {
      procCount,
      cpuPct,
      ramBytes,
      gpuMemMb: Math.round(gpuMemMb),
      gpuProcs,
      diskBytes,
      diskBps,
      netEstablished,
      netListenPorts: [...listenPorts].sort((a, b) => a - b).slice(0, 6),
    };
  }

  _prevSampleAt = now;
  _prevCpuByPid = nextCpuByPid;
  _prevIoByPid = nextIoByPid;

  return { at: now, cores: CPU_CORES, totalRamBytes: os.totalmem(), byGroup };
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
