'use strict';

module.exports = (hub, activity) => {
  const states = new Map();
  function inspectProjects() {
    const seen = new Set();
    for (const p of hub.projects.list()) for (const task of p.tasks || []) {
      const target = p.id + '/' + task.id;
      seen.add(target);
      const failed = ['error','merge-blocked','rejected'].includes(task.reviewStatus);
      const prior = states.get(target);
      const status = failed ? task.reviewStatus : task.stage;
      const stamp = status + '/' + (task.lastRun?.startedAt || task.lastRun?.termId || '');
      if (prior !== stamp && (failed || task.stage === 'done')) {
        activity.record({ kind:'project', target, occurrence:stamp, failed,
          code:task.reviewStatus, agent:task.lastRun?.agent });
      }
      states.set(target,stamp);
    }
    for (const key of states.keys()) if (!seen.has(key)) states.delete(key);
  }
  function schedule(snapshot, ids) {
    for (const id of ids) {
      const run = snapshot.runs.find(r => r.id === id);
      if (!run || !['succeeded','failed','interrupted'].includes(run.status)) continue;
      const item = snapshot.schedules.find(s => s.id === run.scheduleId);
      if (!item || item.target.appId) continue;
      activity.record({ kind:'schedule',target:item.id,occurrence:id,failed:run.status !== 'succeeded',
        agent:item.target.cli,code:run.reason });
    }
  }
  function app(run) {
    if (!['ok','error'].includes(run.status)) return;
    activity.record({ kind:'app',target:run.appId + '/' + run.actionId,occurrence:run.runId,
      failed:run.status === 'error',code:run.reason || run.exitCode });
  }
  let last, misses=0, offlineRun, connectionError=false;
  async function inspectRelay(read=require('./dots-relay-proxy')) {
    if (!hub.appsMod) return;
    const s = await read(hub,'/status','GET',{}).catch(()=>null);
    const latest=hub.appsMod().latestRun?.(require('./relay-app')(hub)?.id||'dots-relay');
    const stopped=latest?.actionId==='stop' && latest.status==='ok';
    const offline=!s || s.offline;
    // A relay can still report the previous Hub outage during the first startup check.
    const transient = !offline && !s.paused && !!s.connection?.at && !!s.connection.error;
    const confirm = transient && !connectionError;
    connectionError = transient;
    const runId=s?.offline && latest?.status==='ok' && latest.actionId==='start' ? latest.runId : null;
    const repeated=runId && offlineRun===runId;
    offlineRun=runId;
    if (offline && !stopped) {
      if (latest?.actionId!=='start' || latest.status!=='ok' || ++misses<2) return;
    } else misses=0;
    if (s?.paused || !offline && !s.connection?.at) return;
    const stalled=!offline && Date.now()-s.connection.at>90000;
    if (confirm && !stalled && !s.threads?.some(t=>t.state==='paused_delivery')) return;
    const failed=offline ? !stopped : Boolean(stalled || s.connection.error || s.threads?.some(t=>t.state==='paused_delivery'));
    if (repeated) {
      try { await hub.dotsRecovery?.recover(latest); }
      catch { console.warn('[Dots] 릴레이 자동 복구 실패'); }
    }
    if (failed===last) return;
    last=failed;
    activity.record({kind:'app',target:'dots-relay/connection',occurrence:offline ? latest.runId : s.connection.at,
      failed,code:offline?'RELAY_OFFLINE':stalled?'TIMEOUT':'APP_FAILED'});
  }
  return { inspectProjects, inspectRelay, schedule, app };
};
