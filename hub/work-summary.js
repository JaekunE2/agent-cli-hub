'use strict';
const { localAccess } = require('./schedule-api-input');

function summary(hub, schedules, local, now = Date.now()) {
  const rows = [], since = now - 31 * 86400000;
  const add = row => {
    row.at = Number(row.at) || Date.parse(row.at);
    if (row.at >= since && row.at <= now) rows.push(row);
  };
  const active = new Map(schedules.schedules.filter(s => s.state !== 'archived').map(s => [s.id,s]));
  for (const run of schedules.runs) {
    const item = active.get(run.scheduleId);
    if (!item) continue;
    add({ at:run.finishedAt || run.startedAt || run.createdAt, kind:'schedules', id:item.id,
      title:item.name, run:run.id, state:run.status, check:run.verificationStatus,
      ...(local && run.sessionId ? {sessionId:run.sessionId,startedAt:Number(run.startedAt)||Date.parse(run.startedAt)||null} : {}),
      action:run.targetSnapshot?.actionLabel });
  }
  const suggestions = [];
  if (local) {
    const apps = hub.appsMod();
    suggestions.push(...require('./work-apps')(apps, schedules, add, since));
    require('./work-projects')(hub, add);
    const ids = new Set(rows.filter(r => r.kind === 'schedules').map(r => r.run));
    const outputs = apps.scheduleOutputs(schedules.runs.filter(r => ids.has(r.id) && r.targetSnapshot?.appId));
    for (const r of rows) if (r.kind === 'schedules' && outputs.has(r.run)) r.result = true;
  }
  rows.sort((a,b) => b.at - a.at);
  return { rows:rows.slice(0,500), limited:rows.length>500, suggestions, local };
}

async function read(req, hub, schedules) {
  const view=summary(hub, schedules || { schedules:[], runs:[] }, localAccess(req));
  if(view.local)await hub.artifacts.inspectPins(view.rows);
  return view;
}
module.exports = { read, summary };
