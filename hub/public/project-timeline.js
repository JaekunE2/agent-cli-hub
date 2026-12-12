const projectTimeOpen = new Set();

function projectIntervals(task, now) {
  const source = task.timeline?.length ? task.timeline : (task.handoff?.history || []).map(e =>
    ({ at: e.at, phase: e.phase === 'confirmed' ? 'writing' : e.phase }));
  return source.flatMap((e, i) => {
    const end = source[i + 1]?.at ?? (task.timeline?.length || task.stage === 'doing' ? now : 0);
    return !['planned', 'done'].includes(e.phase) && end > e.at ? [{ ...e, end }] : [];
  });
}

function projectParallelStats(rows) {
  const events = [];
  for (const { times } of rows) {
    for (const x of times) if (x.phase === 'writing') events.push([x.at, 1], [x.end, -1]);
  }
  let last = 0, active = 0, overlap = 0, peak = 0;
  for (const [at, n] of events.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    if (active > 1) overlap += at - last;
    last = at;
    peak = Math.max(peak, active += n);
  }
  return { overlap, peak };
}

function projectTimeChart(p, active) {
  const host = document.querySelector('[data-pj-timeline]');
  if (!host) return;
  const now = Date.now();
  const rows = p.tasks.map(t => ({ t, times: projectIntervals(t,
    !active.has(t.id) && (!t.timeline?.length || t.timeline.at(-1).phase === 'writing') ? 0 : now) })).filter(r => r.times.length);
  host.hidden = !rows.length;
  if (host.hidden) return;
  const key = p.id + ':' + (p.scope?.number || '');
  host.activeWriters = active;
  host.project = p;
  if (!host.dataset.bound) {
    host.dataset.bound = key;
    host.open = projectTimeOpen.has(key);
    host.ontoggle = () => {
      if (host.open) projectTimeOpen.add(key);
      else projectTimeOpen.delete(key);
      if (host.open) projectTimeChart(host.project, host.activeWriters);
    };
  }
  const { peak, overlap } = projectParallelStats(rows);
  const summary = host.querySelector('summary');
  const label = '실행 시간표' + (peak ? ' · 동시 작성 최대 ' + peak + '개 · 겹친 시간 ' + fmtPlanElapsed(overlap) : '');
  if (summary.textContent !== label) summary.textContent = label;
  if (!host.open) return;
  showProjectWait(host, rows, p);
  showProjectTotals(host, rows, now);
  const start = Math.min(...rows.map(r => r.times[0].at));
  const end = Math.max(...rows.map(r => r.times.at(-1).end));
  const list = host.querySelector('[data-pj-bars]');
  const current = new Map([...list.children].map(el => [el.dataset.timeTask, el]));
  rows.forEach((row, i) => {
    const id = row.t.id;
    const button = current.get(id) || document.createElement('button');
    button.type = 'button';
    button.className = 'pj-time-row ghost';
    button.dataset.timeTask = id;
    button.onclick = () => openProjectTaskDrawer(p, row.t);
    const html = projectTimeRow(row, start, end);
    if (html !== button.lastHTML) button.innerHTML = button.lastHTML = html;
    if (list.children[i] !== button) list.insertBefore(button, list.children[i] || null);
    current.delete(id);
  });
  current.forEach(el => el.remove());
}
