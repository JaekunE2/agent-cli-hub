'use strict';

// Only suggest repeatable manual actions. Never copy arguments or enable a schedule.
module.exports = function workApps(apps, schedules, add, since) {
  const scheduled = new Set(schedules.runs.map(r => r.id));
  const history = apps.loadRuns();
  const choices = new Map(apps.scheduleApps().map(a => [a.id, a.actions]));
  const suggestions = [];
  for (const app of apps.loadStore().apps) {
    const manual = new Map();
    for (const r of history[app.id] || []) {
      if (scheduled.has(r.runId) || r.scheduled || r.actionId === '__setup__') continue;
      const at = Date.parse(r.finishedAt || r.startedAt);
      if (!(at >= since)) continue;
      add({ at, id:app.id, kind:'apps', title:app.name, action:r.actionLabel, state:r.status });
      if (r.status !== 'ok' || !r.runId?.startsWith('run-')) continue;
      const list = manual.get(r.actionId) || [];
      list.push(at);
      manual.set(r.actionId,list);
    }
    for (const [actionId,times] of manual) {
      const action = choices.get(app.id)?.find(a => a.id === actionId);
      if (!action || times.length < 3 || schedules.schedules.some(s => s.state !== 'archived'
        && s.target.appId === app.id && s.target.actionId === actionId)) continue;
      const last = Math.max(...times);
      const date = new Date(last);
      suggestions.push({ appId:app.id, actionId, title:app.name, action:action.label,
        count:times.length, last, hour:date.getHours(), minute:date.getMinutes(),
        timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone });
    }
  }
  return suggestions.sort((a,b)=>b.last-a.last).slice(0,5);
};
