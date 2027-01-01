function mountProjectRunHistory(host, project, task) {
  const runs = new Map((project.sessionRuns || []).filter(run => run.taskId === task.id)
    .map(run => [run.sessionId || `term:${run.termId}`, run]));
  for (const term of state.terms || []) {
    if (term.projectTask?.projectId !== project.id || term.projectTask.taskId !== task.id) continue;
    const known = [...runs.values()].find(run => run.termId === String(term.id) &&
      (!run.startedAt || run.startedAt === term.startedAt));
    const sessionId = term.sessionId || known?.sessionId;
    const key = sessionId || `term:${term.id}`;
    if (sessionId) runs.delete(`term:${term.id}`);
    runs.set(key, { ...runs.get(key), termId: String(term.id), sessionId, agent: term.agent,
      accountLabel: term.account?.label, model: term.model, startedAt: term.startedAt,
      status: term.exited === null ? termStateOf(term) : 'exited' });
  }
  const current = projectTaskTerm(project, task);
  const currentTerm = task.lastRun?.termId || current?.id;
  const isCurrent = run => task.lastRun?.apiChatId ? run.sessionId === task.lastRun.apiChatId
    : currentTerm ? run.termId === String(currentTerm) : !!task.lastSessionId && run.sessionId === task.lastSessionId;
  const rows = [...runs.values()].sort((a, b) => Number(isCurrent(b)) - Number(isCurrent(a))
    || (b.startedAt || b.updatedAt || 0) - (a.startedAt || a.updatedAt || 0));
  const attempts = (project.attempts || []).filter(a => a.taskId === task.id).sort((a,b) => b.startedAt - a.startedAt);
  if (!rows.length && !attempts.length) return;
  const handoff = [
    ['최근 결과', task.lastOutput], ['검토 메모', task.reviewNote], ['작업 지시', task.detail],
  ].filter(([,text]) => typeof text === 'string' && text.trim());
  const phases = {waiting:'대기', delivered:'전달', confirmed:'실행 확인', received:'결과 수신'};
  const steps = (task.handoff?.history || []).filter(e => phases[e.phase] && e.at)
    .map(e => phases[e.phase]+' '+new Date(e.at).toLocaleTimeString(uiLocale())).join(' → ');
  const summary = (steps || (rows.length > 1 && handoff.length)) ? `<details data-run-handoff>
    <summary>작업 인수인계</summary><div class="ums">${esc(steps)}</div>
    ${handoff.map(([label,text]) => `<b>${label}</b><div class="pj-task-instructions">${esc(text)}</div>`).join('')}
  </details>` : '';
  const history = attempts.map(a => {
    if(a.apiAttemptId || (a.apiState && !a.termId)){
      const active=a.apiAttemptId && state.structuredStates?.[a.sessionId];
      const result={started:'시작 요청',waiting:'입력 대기',done:'응답 완료',failed:'실패',uncertain:'완료 확인 필요'}[a.apiState];
      const label=active && task.lastRun?.apiAttemptId===a.apiAttemptId && !a.endedAt
        ? projectApiStatusLabel(active) : result;
      return '<li>'+esc([new Date(a.startedAt).toLocaleString(),'API',providerName(a.agent),a.model,label].filter(Boolean).join(' · '))+'</li>';
    }
    const live = state.terms.find(t => String(t.id) === a.termId && t.startedAt === a.startedAt);
    const result = a.failedLaunch ? '시작 실패' : a.exitCode != null ? '종료 코드 ' + a.exitCode
      : live?.exited === null ? '연결됨' : '종료 상태 미확인';
    return '<li>' + esc([new Date(a.startedAt).toLocaleString(), providerName(a.agent), a.model, 't:' + a.termId, result].filter(Boolean).join(' · ')) + '</li>';
  }).join('');
  const status = { busy: '실행 중', idle: '대기', waiting: '입력 대기', exited: '종료됨', record: '대화 기록' };
  const differences = (run, previous) => {
    if (!previous) return '';
    const fields = [['agent','담당자'],['account','계정'],['model','모델'],['status','상태']];
    function value(row,key) {
      if (key === 'account') return row.accountLabel || (typeof row.account === 'string' && row.account.slice(0,8)) || '기본 로그인';
      if (key === 'agent') return row.agent && projectApiName(row.agent);
      if (key === 'status') return status[row.status] || row.status;
      return row[key];
    }
    return fields.map(([key,label]) => {
      const now = value(run,key), before = value(previous,key);
      return now && before && now !== before ? `<small>${label} · ${esc(before)} → ${esc(now)}</small>` : '';
    }).join('');
  };
  host.innerHTML = `<details class="drw-sec pj-run-history"><summary>실행 이력 · ${rows.length}개</summary>${summary}<ul>${rows.map((run, i) => {
    const when = run.startedAt || run.updatedAt;
    const actionLabel = '대화 열기';
    const timeLabel = when ? new Date(when).toLocaleString(uiLocale()) : '시각 미상';
    const meta = [run.agent && projectApiName(run.agent), run.accountLabel || (typeof run.account === 'string' && run.account ? `계정 ${run.account.slice(0, 8)}` : ''), run.model].filter(Boolean).join(' · ');
    return `<li><div class="row"><span class="badge${isCurrent(run) ? ' ok' : ''}">${isCurrent(run) ? '현재 실행' : '이전 실행'}</span><span>${esc(status[run.status] || run.status || '대화 기록')}</span></div>
      <div class="ums">${esc(meta)}</div>${when ? `<time class="ums">${run.startedAt ? '시작' : '마지막 활동'} ${esc(new Date(when).toLocaleString())}</time>` : ''}
      ${!i && isCurrent(run) ? differences(run,rows[1]) : ''}${i && run.agent && rows[i+1]?.agent && rows[i+1].agent !== run.agent
        ? `<small>담당자 · ${esc(projectApiName(rows[i+1].agent))} → ${esc(projectApiName(run.agent))}</small>` : ''}
      <button type="button" class="btn-sm" aria-label="${esc(actionLabel)} · ${esc(meta)} · ${esc(timeLabel)} · ${i+1}" data-run-term="${esc(run.termId || '')}" data-run-start="${esc(run.startedAt || '')}" data-run-session="${esc(run.sessionId || '')}">대화 열기</button></li>`;
  }).join('')}</ul>${history ? `<details><summary>실행 시도 · ${attempts.length}회</summary><ol class="ums">${history}</ol></details>` : ''}</details>`;
  const live=(state.terms||[]).some(t=>t.exited===null && t.projectTask?.projectId===project.id && t.projectTask.taskId===task.id);
  if(state.features?.freshProjectRetry && !live && task.stage==='doing' && !task.apiExecution &&
      task.lastRun?.termId && !task.lastRun.apiChatId && !['awaiting-input','retry-queued'].includes(task.reviewStatus)){
    const fresh=document.createElement('button');
    fresh.type='button';
    fresh.className='btn-sm';
    fresh.textContent='새 대화로 다시 실행';
    fresh.onclick=async()=>{
      if(!await confirmHubMessage('기존 대화는 이력에 보존됩니다. 같은 작업 폴더와 카드 지시로 새 CLI 대화를 시작할까요?'))return;
      await startProjectTask(project,task,fresh,{retry:true,freshContext:true});
    };
    host.querySelector('.pj-run-history').append(fresh);
  }
  host.addEventListener('click', event => {
    const button = event.target.closest('[data-run-session]');
    if (!button) return;
    const term = state.terms.find(term => String(term.id) === button.dataset.runTerm && term.exited === null &&
      (button.dataset.runSession ? term.sessionId === button.dataset.runSession :
        button.dataset.runStart && String(term.startedAt) === button.dataset.runStart));
    if (!term && !button.dataset.runSession) return toast('이 실행에는 저장된 대화 기록이 없습니다.');
    host.closest('.drw-backdrop')?.close();
    const returnCard = { project: project.id, task: task.id, tab: projectTab, version: task.version || '',
      session:button.dataset.runSession, term:button.dataset.runTerm };
    select(term ? { kind:'term', id:term.id, returnCard } : { kind:'recent', id:button.dataset.runSession, returnCard }, 'chat');
  });
}

function bindCardReturn(bar, source) {
  const header = bar.querySelector('.session-head') || bar;
  const btn = header.querySelector('.session-back') || document.createElement('button');
  if (!btn.isConnected) header.prepend(btn);
  btn.className = 'ghost btn-sm session-back';
  btn.dataset.backCard = '';
  btn.setAttribute('aria-label', '작업 카드로 돌아가기');
  btn.innerHTML = `${ICO.chevLeft}<span>작업 카드</span>`;
  btn.onclick = async e => {
    e.stopPropagation();
    await openProject(source.project,source.tab,source.version);
    if (state.sel.id !== source.project || state.sel.kind !== 'projects') return;
    const full = state.projects.find(p => p.id === source.project);
    const p = full && scopedProject(full,source.version);
    const task = p?.tasks.find(t => t.id === source.task);
    if (!task) return toast('작업 카드를 찾을 수 없습니다.');
    openProjectTaskDrawer(p,task);
    const history = $('.drw-backdrop .pj-run-history');
    if (!history) return;
    history.open = true;
    const back = [...history.querySelectorAll('[data-run-session]')].find(el => source.session ?
      el.dataset.runSession === source.session : el.dataset.runTerm === source.term);
    (back || history.querySelector('summary')).focus();
  };
}
