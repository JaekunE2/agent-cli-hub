'use strict';

// Estimate only when recent comparable tasks and an unblocked schedule exist.
function projectFinishEstimate(p, now=Date.now()) {
  const start=t=>t.timeline?.find(e=>e.phase==='writing')?.at;
  const samples=new Map(), ends=new Map();
  const remaining=p.tasks.filter(t=>t.stage!=='done');
  if(!remaining.length || remaining.some(t=>t.launchBlock || t.reviewPaused ||
    t.reviewStatus==='awaiting-input' || t.parentId || t.dispatchWait ||
    (t.stage==='planned' && (!p.autopilot && !t.leaderTurnId || t.autoExclude)))) return;
  for(const t of p.tasks) {
    if(t.stage!=='done')continue;
    ends.set(t.id,now);
    const last=t.timeline?.at(-1);
    const duration=last?.at-start(t);
    if(last?.phase!=='done'||!(duration>0)||t.timeline.some(e=>['paused','awaiting-input'].includes(e.phase)))continue;
    if(!samples.has(t.kind))samples.set(t.kind,[]);
    samples.get(t.kind).push(duration);
  }
  const slots=Array(Math.min(remaining.length,Math.max(1,p.maxConcurrent||2))).fill(now);
  remaining.sort((a,b)=>Number(a.stage==='planned')-Number(b.stage==='planned'));
  while(remaining.length){
    const deps=t=>t.prerequisites || t.after || [];
    const index=remaining.findIndex(t=>deps(t).every(id=>ends.has(id)));
    if(index<0)return;
    const [t]=remaining.splice(index,1);
    const times=samples.get(t.kind);
    if(!times || times.length<3)return;
    times.sort((a,b)=>a-b);
    const ms=times[Math.floor(times.length/2)];
    slots.sort((a,b)=>a-b);
    const at=t.stage==='planned' ? Math.max(slots[0],...deps(t).map(id=>ends.get(id))) : start(t);
    if(!at || at+ms<=now)return;
    slots[0]=at+ms;
    ends.set(t.id,slots[0]);
  }
  return Math.ceil(Math.max(...slots)/60000)*60000;
}

function projectCheckTimes(task, now) {
  const current = (task.earlyReview || []).filter(g => g.startedAt && (g.finishedAt || !task.reviewPaused))
    .map(g => ({ at: g.startedAt, end: g.finishedAt || now }));
  return [...(task.earlyTimes || []), ...current].filter(x => x.at < x.end);
}

// Measure wall time. A single batch integration can appear on several cards.
function projectStageTotals(rows, now) {
  const writing = [], review = [], merge = [], pending = [], reply = [];
  const stages = { writing, review, 'merge-integrating': merge, 'merge-session': merge,
    'merge-pending': pending, 'reply-queued': reply };
  for (const { times, t } of rows) {
    for (const part of times) stages[part.phase]?.push(part);
    review.push(...projectCheckTimes(t, now));
  }
  function duration(ranges) {
    let elapsed = 0, last = 0;
    for (const { at, end } of ranges.sort((a, b) => a.at - b.at)) {
      elapsed += Math.max(0, end - Math.max(at, last));
      last = Math.max(last, end);
    }
    return elapsed;
  }
  const w = duration(writing), r = duration(review);
  return { writing: w, review: r, merge: duration(merge), pending: duration(pending), reply: duration(reply),
    overlap: w + r - duration([...writing, ...review]) };
}

function longestProjectWait(rows) {
  let longest;
  for (const { times, t } of rows) {
    if (!t.timeline?.length) continue;
    for (const { phase, at, end } of times) {
      if (!/^(ready|dependency|children|limit|workspace|local|owner|worktree|review-queued|backoff|awaiting-input|reply-queued|retry-queued|merge-pending|merge-blocked|paused)$/.test(phase)) continue;
      if (end - at > (longest?.ms || 999)) longest = { t, phase, ms: end - at };
    }
  }
  return longest;
}

function showProjectTotals(host, rows, now) {
  const stats = projectStageTotals(rows, now);
  const labels = host.querySelectorAll('.pj-time-key span');
  const values = [['작성', stats.writing], ['검토', stats.review], ['통합', stats.merge]];
  values.forEach(([name, ms], i) => {
    const text = ms ? name + ' ' + fmtPlanElapsed(ms) : name;
    if (labels[i].textContent !== text) labels[i].textContent = text;
  });
  const detail = host.querySelector('[data-pj-durations]');
  const parts = [['작성과 검토 동시', stats.overlap], ['반영 대기', stats.pending], ['답장 후 대기', stats.reply]]
    .filter(([, ms]) => ms).map(([label, ms]) => label + ' ' + fmtPlanElapsed(ms));
  const text = parts.join(' · ');
  if (detail.textContent !== text) detail.textContent = text;
  detail.hidden = !text;
}
