'use strict';

const failed = new Set(['failed','timeout','timed_out','interrupted']);
const { publicCause } = require('./schedule-app-failure');

// The acknowledgement belongs to one continuous failure, not each timer tick.
module.exports = function scheduleAttention({ schedules, runs }) {
  const active = new Map(schedules.filter(s => s.state === 'active').map(s => [s.id,s]));
  const streaks = new Map();
  for (const run of [...runs].sort((a,b) => a.createdAt.localeCompare(b.createdAt))) {
    const item = active.get(run.scheduleId);
    if (!item || run.scheduleRevision !== item.revision) continue;
    if (!failed.has(run.status)) {
      if (run.status === 'succeeded') streaks.delete(item.id);
      continue;
    }
    const reason = run.reason || run.status;
    const last = streaks.get(item.id);
    if (last && last.reason === reason && last.detail === run.errorSummary) last.count++;
    else streaks.set(item.id,{ event:run.id, reason, detail:run.errorSummary, cause:publicCause(run), count:1 });
  }
  return [...streaks].map(([id,{event,count,cause}]) => ({
    kind:'schedules', id, title:active.get(id).name, event,
    reason: (cause || '예약 실행 실패') + (count > 1 ? ` · ${count}회 연속` : ''),
  }));
};
