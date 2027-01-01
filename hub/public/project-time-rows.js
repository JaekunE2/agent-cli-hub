const projectTimeLabels = {
  planned: '계획', ready: '배정 대기', waiting: '인계 대기', dependency: '선행 대기', children: '하위 작업 대기',
  limit: '한도 대기', workspace: '폴더 사용 중', local: '로컬 변경', owner: '담당 경로 대기', worktree: '격리 확인',
  starting: '시작 준비', delivered: '지시 전달', writing: '작성', received: '결과 수신', repair: '수정 준비',
  review: '검토', 'review-queued': '검토 대기', backoff: '재검토 대기', 'awaiting-input': '답변 대기', 'retry-queued': '재작업 대기',
  'merge-pending': '반영 대기', 'merge-integrating': '통합', 'merge-session': '충돌 해결', 'merge-blocked': '통합 중단',
  paused: '확인 필요', done: '완료',
  'reply-queued': '답장 접수 · 빈자리 대기', precheck: '구현 중 검증',
};

function projectTimeRow({ t, times }, start, end) {
  const length = times.filter(e => e.phase === 'writing').reduce((n, e) => n + e.end - e.at, 0);
  const pct = n => (n * 100 / (end - start)).toFixed(3) + '%';
  const early = projectCheckTimes(t, end).filter(x => x.end > start && x.at < end).map(x =>
    ({ at: Math.max(start, x.at), end: Math.min(end, x.end), phase: 'precheck' }));
  const bars = [...times, ...early].map(e => '<i data-phase="' + esc(e.phase) + '" title="' +
    esc(projectTimeLabels[e.phase] + ' · ' + fmtPlanElapsed(e.end - e.at)) +
    '" style="left:' + pct(e.at - start) + ';width:' + pct(e.end - e.at) + '"></i>').join('');
  const last = t.timeline?.at(-1)?.phase || (t.stage === 'done' ? 'done' : times.at(-1).phase);
  return '<span title="' + esc(t.title) + '">' + esc(t.title) +
    '</span><span class="pj-time-track" aria-hidden="true">' + bars + '</span><span>' +
    (early.length ? '<span class="sr-only">' + projectTimeLabels.precheck + ' · </span>' : '') +
    esc(projectTimeLabels[last] || '') + (last === 'writing' ? ' ' : ' · 작성 ') + fmtPlanElapsed(length) + '</span>';
}

function projectTaskTimingHTML(t) {
  if (!t.timeline?.length) return '';
  const tests = [['사전 테스트', t.testTimes?.before], ['통합 테스트', t.testTimes?.integration],
    ['통합 동작 테스트', t.testTimes?.integrationBehavior],
    ['통합 변경 검사 (git diff --check)', t.testTimes?.integrationDiff],
    ['반영 후 최종 검토 (읽기 전용)', t.testTimes?.finalReview]].map(([name, test]) => {
    if (!test) return '';
    const result = !test.finishedAt ? '실행 중' : test.ran === false ? '미실행' : test.ok ? '통과' : '실패';
    const elapsed = test.finishedAt && test.ran ? ' · ' + fmtPlanElapsed(test.finishedAt - test.startedAt) : '';
    return '<p>' + name + ' · ' + result + elapsed + '</p>';
  }).join('');
  const stamp = at => new Date(at).toLocaleString([], { month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  return '<details class="pj-times"><summary>단계별 실행 기록</summary>' + tests + '<ol>' + t.timeline.map((e,i) => {
    const next = t.timeline[i + 1];
    const duration = next ? ' · ' + fmtPlanElapsed(next.at - e.at) : '';
    return '<li><time>' + esc(stamp(e.at)) + '</time> ' + esc(projectTimeLabels[e.phase] || e.phase)
      + (e.agent ? ' · ' + esc(projectApiName(e.agent)) : '') + duration + '</li>';
  }).join('') + '</ol></details>';
}
