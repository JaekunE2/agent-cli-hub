'use strict';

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
