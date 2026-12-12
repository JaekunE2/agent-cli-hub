// Compare the same plan in equal-length rounds. Only declared owners are
// comparable. These are dependency and file constraints, never elapsed time.
function projectRounds(tasks, limit) {
  if (!limit || limit < 1 || tasks.length > 32 || tasks.some(t => !t.id || !Array.isArray(t.writePaths)
    || t.planTarget || t.parentId || t.autoExclude) || new Set(tasks.map(t => t.id)).size !== tasks.length) return;
  const done = new Set(), rounds = [];
  const key = file => file.replaceAll('\\', '/').replace(/\/$/, '').normalize('NFC').toLowerCase() + '/';
  const paths = new Map(tasks.map(t => [t.id, t.writePaths.map(key)]));
  while (done.size < tasks.length) {
    const batch = [], owners = [];
    for (const t of tasks) {
      if (done.has(t.id) || !t.after.every(id => done.has(id))) continue;
      const files = paths.get(t.id);
      if (files.some(f => owners.some(s => s.startsWith(f) || f.startsWith(s)))) continue;
      owners.push(...files);
      batch.push(t);
      if (batch.length >= limit) break;
    }
    if (!batch.length) return;
    rounds.push(batch);
    batch.forEach(t => done.add(t.id));
  }
  return rounds;
}

function projectRoundComparison(tasks, limit = 2) {
  if (tasks.length < 2) return '';
  const current = projectRounds(tasks, limit);
  if (!current) return '';
  const widths = [1, 2, 3, 4, 5, 6].map(n => projectRounds(tasks, n).length);
  const best = Math.min(...widths);
  const first = widths.indexOf(best) + 1;
  const advice = best === tasks.length
    ? '동시 한도를 늘려도 단계가 줄지 않습니다. 선행 조건과 공통 파일을 확인하세요.'
    : '가장 적은 단계로 나뉘는 최소 한도 ' + first + '개';
  return '<details class="pj-checks pj-rounds"><summary>동시 실행 한도 비교 · ' + limit + '개씩 ' + current.length +
    '단계</summary><b>' + advice + '</b><div class="pj-round-values">' +
    widths.map((n,i) => '<span>' + (i + 1) + '개씩 ' + n + '단계</span>').join('') +
    '</div><p>모든 카드가 같은 시간이 걸린다고 가정하고 초안 순서로 배정했습니다. 선행 조건과 담당 경로만 반영한 모의 결과입니다.</p>' +
    current.map((batch,i) => '<div class="pj-round"><b>' + (i + 1) + '단계</b><span>' + batch.map(t => esc(t.title)).join(' / ') + '</span></div>').join('') +
    '</details>';
}
