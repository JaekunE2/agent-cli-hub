'use strict';

const IDLE_MS = 60 * 60 * 1000;

function dormantIdleMs(hub) {
  const ms = Number(hub?.getDormantMs?.());
  return Number.isFinite(ms) && ms >= IDLE_MS ? ms : IDLE_MS;
}

function terminalActivityAt(info) {
  return Number(info.lastActivityAt) || Math.max(info.lastOutputAt || 0, info.lastInputAt || 0, info.startedAt || 0);
}

async function canCloseDormantTerm(hub, term, startedAt, checkProcesses) {
  if (!term || term.exited !== null || !term.pid || term.meta?.operator || term.research
      || term.meta?.research || term.meta?.projectTask || term.meta?.projectMerge) return false;
  const processes = await hub.procTable?.();
  const gpu = hub.gpuQ?.()?.snapshot();
  if (!processes?.has(term.pid) || !gpu || hub.terms.get(String(term.id)) !== term) return false;
  const owns = pid => {
    for (let depth = 0; pid && depth < 30; depth++, pid = processes.get(pid)?.ppid) {
      if (Number(pid) === term.pid) return true;
    }
    return false;
  };
  if (checkProcesses && !checkProcesses(processes, owns)) return false;
  const info = hub.termInfo(term);
  const activity = terminalActivityAt(info);
  if (info.exited !== null || info.startedAt !== startedAt || !activity || Date.now() - activity < dormantIdleMs(hub)
      || info.restoring || info.startupBlock || info.needsInput || info.queuedChatCount || info.directBusy || term._promptSubmission
      || term._projectDispatchPending || (info.agent && info.status !== 'idle')) return false;
  if (!info.agent && [...processes].some(([pid, proc]) => pid !== term.pid && owns(pid) && !/^conhost\.exe$/i.test(proc.name))) return false;
  const sid = hub.termSessionId?.(term);
  if (hub.liveSessions?.().some(s => s.status === 'busy' && (owns(s.pid) || (sid && s.sessionId === sid)))) return false;
  if ([...(hub._sidechatJobs?.values() || [])].some(j => j.status === 'running'
    && (String(j.termId) === String(term.id) || (sid && j.sessionId === sid)))) return false;
  const tickets = [...gpu.active, ...gpu.waiting];
  if (tickets.some(t => String(t.requester?.term) === String(term.id) || (sid && t.requester?.session === sid)
    || [t.requester?.pid, t.holderPid, t.childPid, ...(t.holderPids || [])].some(owns))) return false;
  return !gpu.gpus.some(g => g.host === 'local' && g.procs?.some(p => owns(p.pid)));
}

module.exports = { canCloseDormantTerm, terminalActivityAt, dormantIdleMs, IDLE_MS };
