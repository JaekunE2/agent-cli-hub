function projectAgentField(label, selected, inherited, api = false) {
  const choices = ['claude', 'codex', 'agy', 'cursor'].map(id => [id, providerName(id)]);
  if (api) choices.push(['claude-api', 'Claude API'], ['local', '로컬 LLM']);
  if (inherited !== undefined) choices.unshift(['', inherited ? `Project 기본 · ${providerName(inherited)}` : '자동 배정']);
  return `<label>${label}<select name="agent">${choices.map(([id, name]) => `<option value="${id}" ${selected === id ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></label>`;
}

function projectAISelection(choice) {
  if (!choice?.model || !choice.reason) return '';
  return `<details class="ums"><summary>AI 선택 · ${esc(choice.model)} · 추론 ${esc(choice.effort)}</summary><p>${esc(choice.reason)}</p></details>`;
}

function effectiveTaskConfig(p, task) {
  const parent = task?.parentId ? (p.tasks || []).find((x) => x.id === task.parentId) : null;
  const roleId = String(task?.role || task?.kind || (typeof taskKindOf === 'function' ? taskKindOf(task) : 'dev') || 'dev').toLowerCase();
  const rolePreset = state.projectHarness?.roles?.[roleId] || null;
  const projAgent = p?.agent || 'codex';
  const agent = task?.agent || p?.agent || parent?.agent || rolePreset?.agent || projAgent;
  const sameAsParent = parent && (task?.agent || !p?.agent) && agent === (parent.agent || projAgent);
  const sameAsRole = !task?.agent && !p?.agent && !parent?.agent && rolePreset?.agent;
  const sameAsProject = agent === projAgent;
  const account = task?.account ?? (sameAsParent ? parent.account : null) ?? (sameAsRole && rolePreset?.account ? rolePreset.account : null) ?? (sameAsProject ? p.account : '');
  const model = task?.model || (sameAsParent ? parent.model : '') || (sameAsRole ? rolePreset?.model : '') || (sameAsProject && !p.autoModel ? p.model : '') || '';
  const effort = task?.effort || (sameAsParent ? parent.effort : '') || (sameAsRole ? rolePreset?.effort : '') || (sameAsProject && !p.autoModel ? p.effort : '') || '';
  const autoModel = p?.autoModel && sameAsProject && (p.account || '') === (account || '') &&
    !task?.apiExecution && !task?.model && !task?.effort && !(sameAsParent && (parent.model || parent.effort));
  const choice = autoModel && (task?.lastRun?.autoModel && !task.lastRun.selectionStale ? task.lastRun : task?.aiChoice);
  const aiChoice = choice?.agent === agent ? choice : null;
  return { agent, account: account || '', model: autoModel ? aiChoice?.model || '' : model,
    effort: autoModel ? aiChoice?.effort || '' : effort, aiChoice, autoModel, parent, roleId, rolePreset };
}

function projectTaskTerm(p, task) {
  const { agent } = effectiveTaskConfig(p, task);
  const workspace = p.scope?.version?.workspace;
  const sameTask = (state.terms || []).filter((t) => t.exited === null && t.projectTask?.projectId === p.id && t.projectTask.taskId === task.id
    && (!workspace || sameProjectFolder(t.cwd, workspace) || (task.worktreePath && sameProjectFolder(t.cwd, task.worktreePath))));
  const fallback = task.lastRun?.mcpFallback?.from === agent && task.lastRun.agent === p.mcpFallbackAgent
    && sameTask.find((t) => t.id === task.lastRun.termId && t.agent === task.lastRun.agent);
  return fallback
    || sameTask.find(t => String(t.id) === String(task.lastRun?.termId))
    || sameTask.findLast((t) => t.agent === agent) || (task.stage !== 'planned' ? sameTask.at(-1) : null) || null;
}

function updateProjectWorkers(p) {
  const host = $('.pj-workers');
  const count = $('[data-pj-running]');
  if (!host || !count) return;
  const active = [];
  for (const task of p.tasks) {
    if (task.stage !== 'doing' || task.reviewPaused || task.reviewStatus === 'awaiting-input' || state.hubDown) continue;
    const run = task.lastRun || {};
    const term = run.apiChatId ? null : projectTaskTerm(p, task);
    if (run.apiChatId ? state.structuredStates?.[run.apiChatId] !== 'working'
      : !term || termStateOf(term) !== 'busy' || term.needsInput || terminalStartupLabel(term)) continue;
    const name = [projectApiName(term?.agent || run.agent), run.model || term?.model].filter(Boolean).join(' · ');
    const event = task.timeline?.at(-1);
    active.push({ task, name, start: event?.phase === 'writing' ? event.at : run.startedAt || term?.startedAt });
  }
  const needs=p.tasks.filter(projectAttentionReason).length;
  const pending=p.tasks.filter(t=>t.stage==='doing').length;
  const label = state.hubDown ? '연결 확인 중' : active.length > 1 ? `병렬 실행 ${active.length}개`
    : active.length ? '실행 중 1개' : needs ? '확인 필요 '+needs+'개'
    : pending ? '진행 카드 '+pending+'개 · 실행 확인 중'
    : p.tasks.some(t=>t.stage==='review'||t.stage==='merge')?'검토·병합 단계'
    : !p.tasks.length?'작업 없음':p.tasks.every(t=>t.stage==='done')?'작업 완료':'시작 대기';
  const progress=p.tasks.filter(t=>['doing','review','merge'].includes(t.stage) && !projectAttentionReason(t)).length;
  const done=p.tasks.filter(t=>t.stage==='done').length;
  const compact=matchMedia('(max-width:760px)').matches && p.tasks.length && !state.hubDown;
  const text=compact?`내 확인 ${needs} · ${active.length?label:"진행 "+progress} · 결과 ${done}`:label;
  if(count.textContent!==text)count.textContent=text;
  if(count.title!==label)count.title=label;
  if (typeof projectTimeChart === 'function') projectTimeChart(p, new Set(active.map(row => row.task.id)));
  host.hidden = !active.length;
  const key = JSON.stringify(active.map(({ task, name }) => [task.id, task.title, name]));
  if (host.dataset.workers !== key) {
    host.dataset.workers = key;
    host.innerHTML = active.map(({ task, name }) => `<button type="button" class="btn-sm" title="${esc(name)} · ${esc(task.title)}">
      <b>${esc(name)}</b><span>${esc(task.title)}</span><time title="시작 후 경과"></time></button>`).join('');
    active.forEach(({ task }, i) => { host.children[i].onclick = () => openProjectTaskDrawer(p, task); });
  }
  active.forEach(({ start }, i) => {
    host.children[i].querySelector('time').textContent = start ? fmtPlanElapsed(Date.now() - start) : '';
  });
}

function showProjectWait(host, rows, project) {
  const button = host.querySelector('[data-pj-wait]');
  if (!button) return;
  const wait = longestProjectWait(rows);
  button.hidden = !wait;
  if (!wait) return;
  const label = '가장 긴 대기 · ' + fmtPlanElapsed(wait.ms) + ' · ' + projectTimeLabels[wait.phase] + ' · ' + wait.t.title;
  if (button.textContent !== label) button.textContent = label;
  button.onclick = () => openProjectTaskDrawer(project, wait.t);
}

function projectLastRunHTML(task) {
  const run = task.lastRun;
  const native = task.nativeActivity;
  const block = task.launchBlock;
  const sources = { task: '작업별 지정', project: '프로젝트 기본값', parent: '상위 작업 지정', role: '역할 프리셋' };
  return [
    run && `<span class="badge">${run.apiChatId ? '실제 실행 ·' : '실제 실행 CLI'} ${esc(projectApiName(run.agent))}</span> <span class="badge">선택 근거 ${esc(sources[run.source])}</span>`,
    run?.autoModel && `<span class="badge">자동 · ${esc([run.model || 'CLI 기본 모델',run.effort].filter(Boolean).join(' · '))}</span>`,
    native && `<span class="badge">하위 호출 ${native.observed}개 · 완료 ${native.done}개</span>`,
    native?.peak > 1 && `<span class="badge">하위 동시 실행 최대 ${native.peak}개</span>`,
    run?.mcpFallback && `<span class="badge">MCP 대체 CLI · ${esc(providerName(run.mcpFallback.from))} → ${esc(providerName(run.agent))} · ${esc(run.mcpFallback.reason)}</span>`,
    block && `<span role="status">${esc(projectApiName(block.mcpFallback?.from || block.agent))} · ${esc(sources[block.source])}${block.mcpFallback ? ` → ${esc(providerName(block.agent))}` : ''} · ${esc(block.message)}</span>`,
  ].filter(Boolean).join(' ');
}

function sameProjectFolder(a, b) {
  const normalize = (dir) => String(dir || '').replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
  return normalize(a) === normalize(b);
}

function projectCliBadgeHTML(p, task) {
  if (task.apiExecution) {
    const { agent, model, effort } = task.apiExecution;
    const label = [projectApiName(agent), model, effort].filter(Boolean).join(' · ');
    return `<button class="pj-cli-btn" data-assign-task="${esc(task.id)}" title="${esc(label)}"><span>${esc(label)}</span></button>`;
  }
  const term = projectTaskTerm(p, task);
  const cfg = effectiveTaskConfig(p, task);
  const ag = term?.agent || cfg.agent;
  const name = providerName(ag);
  const meTag = [cfg.model, cfg.effort].filter(Boolean).join('/');
  const label = [name, cfg.autoModel ? (cfg.model ? 'AI · '+cfg.model : '실행 전 AI 선택') : cfg.model || term?.account?.label].filter(Boolean).join(' · ');
  const tip = [name, term?.account?.label, meTag ? `설정: ${meTag}` : '', cfg.aiChoice?.reason, '클릭하여 CLI·모델·추론 성능 변경'].filter(Boolean).join(' · ');
  const ico = typeof agentIcon === 'function' ? agentIcon(ag) : '';
  return `<button class="pj-cli-btn" data-assign-task="${esc(task.id)}" title="${esc(tip)}">${ico}<span>${esc(label)}${cfg.effort ? ` <em class="pj-eff-tag">${esc(cfg.effort)}</em>` : ''}</span></button>`;
}

function projectHandoffBadgeHTML(task) {
  const phase = task?.handoff?.history?.at(-1)?.phase;
  const label = { waiting: '대기', delivered: '전달', confirmed: '실행 확인', received: '결과 수신' }[phase];
  return label ? `<span class="badge">자동 진행 · ${label}</span>` : '';
}

function projectReviewBadgeHTML(task, showHandoff = true) {
  const st = task?.reviewStatus || '';
  const wtBadge = task?.worktreePath ? `<span class="badge" title="${esc(task.worktreePath)}">🌿 격리</span>` : '';
  const versionBadge = (task?.version ? `<span class="badge">v${esc(task.version)}</span>` : '')
    + (showHandoff ? projectHandoffBadgeHTML(task) : '');
  if (!st && task.stage==='review' && !task.reviewPaused)
    return versionBadge + wtBadge + '<span class="badge" role="status">검토 대기</span>';
  if (!st && !task?.retryCount && !task?.reviewPaused) return versionBadge + wtBadge;
  const tip = task?.reviewNote ? ` title="${esc(task.reviewNote)}"` : '';
  let rev = '';
  if (st === 'reviewing' && task.reviewRun && (!task.reviewRun.started || task.reviewRun.retryAt>Date.now()))
    rev = `<span class="badge warn" role="status"${tip}>${task.reviewRun.retryAt>Date.now()?'검토 재시도 대기':'검토 대기'}</span>`;
  else if (st === 'reviewing') rev = `<span class="badge warn"${tip}>${window.UI_ICO.search} 자동 검토 중</span>`;
  else if (st === 'awaiting-input') rev = task.timeline?.at(-1)?.phase === 'reply-queued'
    ? '<span class="badge">답장 접수 · 빈자리 대기</span>' : `<span class="badge warn"${tip}>답변 대기</span>`;
  else if (st === 'retry-queued') rev = `<span class="badge"${tip}>재작업 대기</span>`;
  else if (st === 'merge-pending') rev = `<span class="badge warn"${tip}>병합 대기</span>`;
  else if (st === 'merge-integrating') rev = `<span class="badge warn"${tip}>자동 병합 중</span>`;
  else if (st === 'merge-session') rev = `<span class="badge st-merge"${tip}>병합 세션 실행 중</span>`;
  else if (st === 'merge-blocked') rev = `<span class="badge lim"${tip}>병합 차단</span>`;
  else if (st === 'approved') rev = `<span class="badge ok"${tip}>✓ 검토 승인</span>`;
  else if (st === 'rejected' && task.stage === 'doing' && !task.reviewPaused && task.retryCount > 0) {
    rev = `<span class="badge warn"${tip}>${window.UI_ICO.refresh} 반려 재시도 ${task.retryCount}회</span>`;
  } else if (st === 'rejected') rev = `<span class="badge lim"${tip}>⚠ 검토 반려</span>`;
  else if (st === 'error') rev = `<span class="badge lim"${tip}>⚠ 검토 오류</span>`;
  const target = task.reviewExecution;
  const reasons = { configured:'직접 지정', role:'검토 역할', task:'카드 설정', 'low-quota':'잔여량 5% 이하',
    unavailable:'모델 없음', 'rate-limit':'요청 한도', quota:'사용량 소진', auth:'인증 오류' };
  const why = target && Object.hasOwn(reasons, target.selectionReason) ? reasons[target.selectionReason] : '';
  const reviewer = target ? [`검토 실행 ${projectApiName(target.agent)}`, target.model, target.effort,
    why && (target.fallbackCount > 0 ? `${why}로 대체 ${target.fallbackCount}회` : why)]
    .filter(Boolean).map(label => `<span class="badge">${esc(String(label))}</span>`).join('') : '';
  const pausedLabel = task.stage === 'review' ? '검토 대기' : '수정 대기';
  return `${versionBadge}${rev}${reviewer}${task.reviewPaused && !st.startsWith('merge-') ? `<span class="badge warn">${pausedLabel}</span>` : ''}${wtBadge}`;
}

function projectTaskTextHTML(text) {
  return md(String(text || '')
    .replace(/(?:^|\n)\[(Primary Sources & Assumptions|Methods & Boundaries|Independent Validation)\][ \t]*/g, '\n\n### $1\n')
    .replace(/[ \t]+\((\d{1,2})\)[ \t]+/g, '\n$1. ')
    .replace(/(?<=[.!?。])[ \t]+(?=[^\s])/g, '\n\n'));
}

function projectReviewNoteHTML(task, compact = false) {
  if (!task) return '';
  const st = task.reviewStatus || '';
  let note = String(task.reviewNote || '').trim();
  if (note.startsWith('{') && (note.includes('"conversation_id"') || note.includes('"json_schema"'))) {
    note = '이전 검토에서 원시 CLI 메타데이터만 기록되었습니다. 재검토를 실행하면 사람이 읽을 수 있는 사유로 갱신됩니다.';
  }
  let tone = 'info';
  let label = '';
  let text = note;
  if (st === 'awaiting-input' && task.timeline?.at(-1)?.phase === 'reply-queued') {
    label = '답장 접수 · 빈자리 대기';
    text = '빈자리가 생기면 답장을 자동으로 전달합니다.';
  } else if (st === 'awaiting-input') {
    tone = 'warn';
    label = '답변 대기';
  } else if (st === 'retry-queued') {
    tone = 'warn';
    label = '재작업 대기 · 빈자리에서 자동 재개';
  } else if (st === 'reviewing') {
    tone = 'warn';
    label = '검토 진행';
    if (!text) text = '교차 리뷰 에이전트가 변경 사항과 테스트를 검토 중입니다.';
  } else if (st === 'rejected' && task.stage === 'doing' && !task.reviewPaused) {
    tone = 'warn';
    label = `반려 재작업 (${task.retryCount || 1}회차)`;
  } else if (st === 'rejected') {
    tone = 'danger';
    label = '마지막 검토 반려 사유';
  } else if (st === 'merge-pending') {
    tone = 'warn';
    label = '검토 통과 · 병합 대기';
  } else if (st === 'merge-integrating') {
    tone = 'warn';
    label = '자동 병합 중';
  } else if (st === 'merge-session') {
    tone = 'info';
    label = '병합 세션 진행 중';
  } else if (st === 'merge-blocked') {
    tone = 'danger';
    label = '검토 통과 · 병합 차단';
  } else if (st === 'error') {
    tone = 'danger';
    label = task.stage === 'review' ? '작업 완료 · 검토 실행 오류' : '검토 실행 오류';
  } else if (st === 'approved') {
    tone = 'ok';
    label = '검토 완료 사유';
  } else if (task.stage === 'review') {
    tone = 'info';
    label = '검토 대기';
    if (!text) text = '완료 조건·테스트 통과 여부를 검토하는 단계입니다.';
  }
  if (!label || !text) return '';
  return compact
    ? `<div class="pj-review-note is-${tone} is-compact"><b>${esc(label)}</b> ${esc(text)}</div>`
    : `<section class="pj-review-note is-${tone}"><b>${esc(label)}</b>${projectTaskTextHTML(text)}</section>`;
}

function projectApiStatusLabel(status) {
  return { waiting: '승인·입력 대기', working: 'API 작업 중', stopping: '중단 중' }[status] || '';
}

function projectLiveStatusBadgeHTML(p, task) {
  if (task.reviewStatus === 'awaiting-input' || task.reviewStatus === 'retry-queued') return '';
  const apiChatId = task.lastRun?.apiChatId;
  if (apiChatId && task.stage === 'doing') {
    const label = projectApiStatusLabel(state.structuredStates?.[apiChatId]);
    return `<span class="badge warn" data-pj-api-state="${esc(apiChatId)}"${label ? '' : ' hidden'}>${label}</span>`;
  }
  const term = projectTaskTerm(p, task);
  if (!term) return '';
  const startup = terminalStartupLabel(term);
  if (startup) return `<span class="badge warn">${esc(startup)}</span>`;
  const st = typeof termStateOf === 'function' ? termStateOf(term) : 'idle';
  if (task.reviewPaused && st !== 'busy') return '';
  if (st === 'idle' && task.stage === 'doing') return '<span class="badge">입력 대기</span>';
  return st === 'busy'
    ? `<span class="badge warn" data-pj-live-task="${esc(task.id)}" title="에이전트가 작업 중입니다"><span class="dot busy" style="width:6px;height:6px"></span> 작업 중</span>`
    : `<span class="badge ok" data-pj-live-task="${esc(task.id)}" title="에이전트 응답이 완료되어 대기 중입니다">응답 완료</span>`;
}

function projectStartWait(p, task) {
  if (task.stage !== 'planned') return '';
  const all = p.scope?.allTasks || p.tasks;
  const parent = task.parentId && all.find(t => t.id === task.parentId);
  const needs = task.prerequisites || [...task.after, ...(parent?.after || []).filter(id => id !== task.id)];
  if (needs.some(id => !all.some(t => t.id === id && t.stage === 'done'))) return '선행 작업 대기';
  if (all.some(t => t.parentId === task.id && !t.autoExclude && (p.autopilot || t.leaderTurnId))) return '하위 작업 완료 후 검토';
  if (task.dispatchWait && !task.autoExclude && (p.autopilot || task.leaderTurnId)) return '배정 대기';
  return '';
}

function projectStartBtnHTML(p, task) {
  if (p.scope?.version?.snapshotId && !p.scope.version.workspace) return '';
  const term = projectTaskTerm(p, task);
  const action = projectStageActionHTML(task, p);
  if (action) return projectLiveStatusBadgeHTML(p, task) + action;
  if (!term && task.stage === 'done') return '';
  if (!term && projectStartWait(p, task)) return '';
  if (term) {
    return `${projectLiveStatusBadgeHTML(p, task)}<button class="btn-sm primary" data-start-task="${esc(task.id)}" data-open-task-terminal>터미널 열기 ↗</button>`;
  }
  return `<button class="btn-sm" data-start-task="${esc(task.id)}">작업 시작</button>`;
}

function projectReviewLabel(task) {
  return task.checks?.length ? `재검토 · 전체 ${task.checks.length}개` : '재검토';
}

function projectStageActionHTML(task, p) {
  if (p?.scope?.version?.snapshotId && !p.scope.version.workspace) return '';
  const id = esc(task.id);
  if (task.reviewStatus === 'retry-queued') return '<button type="button" class="btn-sm" disabled>재작업 대기</button>';
  if (task.reviewStatus === 'awaiting-input' && !task.lastRun?.apiChatId && p && projectTaskTerm(p, task)) {
    return `<button type="button" class="btn-sm primary" data-start-task="${id}" data-open-task-terminal>${task.timeline?.at(-1)?.phase === 'reply-queued' ? '작업 대화 열기' : '질문 확인'}</button>`;
  }
  if (task.stage === 'doing' && task.lastRun?.apiChatId && !task.reviewPaused) {
    return `<button type="button" class="btn-sm" data-start-task="${id}" data-open-task-api>작업 대화 열기</button>`;
  }
  if (task.stage === 'doing') return `<button type="button" class="btn-sm primary" data-start-task="${id}">작업 다시 진행</button>`;
  if ((task.stage === 'merge' || task.stage === 'review') && task.reviewStatus === 'merge-integrating') return `<button type="button" class="btn-sm" disabled>자동 병합 중</button>`;
  if ((task.stage === 'merge' || task.stage === 'review') && task.reviewStatus === 'merge-session') return `<button type="button" class="btn-sm" disabled>병합 세션 중</button>`;
  if (task.reviewStatus === 'merge-pending' && !task.reviewPaused) return '<span class="ums">자동 반영 대기</span>';
  if (task.stage === 'merge' || (task.stage === 'review' && task.reviewStatus?.startsWith('merge-'))) return `<button type="button" class="btn-sm" data-start-task="${id}">통합 재시도</button>`;
  if (task.stage === 'review') return `<button type="button" class="btn-sm primary" data-start-task="${id}"${task.reviewStatus === 'reviewing' ? ' disabled' : ''}>${task.reviewStatus === 'reviewing' ? '검토 중…' : projectReviewLabel(task)}</button>`;
  return '';
}

async function requestProjectReview(p, task, button, drawer) {
  if (button?.disabled) return;
  const label = button?.textContent;
  if (button) button.disabled = true;
  const retryMerge = task.reviewStatus?.startsWith('merge-');
  if (button) button.textContent = retryMerge ? '병합 확인 중…' : '검토 요청 중…';
  try {
    const run = extra => api('/api/projects/autopilot/complete', {method:'POST', requireOk:true,
      body:{projectId:p.id, taskId:task.id, force:true, async:true, retryMerge, ...extra}});
    const result = await run();
    const finish = async message => {
      drawer?.close();
      toast(message);
      await refreshProjects();
      if (state.sel.kind === 'projects' && state.sel.id === p.id) openProject(p.id, projectTab);
    };
    if (retryMerge) {
      const v=result.preview;
      if (!v) throw new Error(result.error||'검토한 커밋을 확인하세요.');
      const ready=v.ready && result.confirmMerge;
      const target=esc(v.branch), hash=s=>esc(String(s).slice(0,10));
      const resolver=!ready&&result.resolveMerge&&result.resolver;
      const model=resolver&&[resolver.agent,resolver.model].filter(Boolean).join(' · ');
      const why=resolver?'충돌 파일 '+v.conflicts+'개 · 요청하면 '+model+'에 파일명과 충돌 구간을 보냅니다. 해결안을 확인한 뒤 반영할 수 있습니다.':
        v.reason+(v.conflicts>0?' 충돌 파일 '+v.conflicts+'개':'');
      const picks=ready&&!v.already ? result.mergeCandidates||[] : [];
      const choices=picks.length?`<details><summary>함께 반영할 작업 선택</summary>${picks.map((r,i)=>
        `<label class="row"><input type="checkbox" name="merge" value="${i}"><span>${esc(r.title)} · <code>${hash(r.mergeCommit)}</code></span></label>`).join('')}</details>`:'';
      const describe=row=>{
        const files=(row.files||[]).map(s=>'<li>'+esc(s)+'</li>').join('');
        const batch=row.batch?.map(r=>`<li>${esc(r.title)} · <code>${hash(r.mergeCommit)}</code></li>`).join('');
        const code=s=>'<pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(s||'(비어 있음)')+'</pre>';
        const solutions=(row.sections||[]).map(part=>`<section><strong>${esc(part.file)} · #${Number(part.id)}</strong>
          <details><summary>양쪽 변경 비교</summary>현재 브랜치${code(part.ours)}작업 브랜치${code(part.theirs)}</details>
          해결안${code(part.replacement)}</section>`).join('');
        const summary=row.already?'이 커밋은 이미 반영돼 있습니다. 카드를 완료로 표시합니다.':
          batch?'선택한 작업을 한 커밋으로 반영합니다. 원격 저장소에는 푸시하지 않습니다.':
          '검토한 변경을 현재 브랜치에 반영합니다. 원격 저장소에는 푸시하지 않습니다.';
        const tests=Number(row.testCount);
        const check=tests>0&&row.ready?`<p>승인하면 기존 동작 검증 ${tests}건을 통합 커밋에서 다시 확인합니다. 실패하면 반영하지 않습니다.</p>`:'';
        return `<strong>${target}</strong>${check}
          <p><code>${hash(row.head)} → ${batch?row.batch.length+'개 작업':hash(row.commit)}</code> · 파일 ${Number(row.fileCount)}개</p>
          ${batch?'<ul>'+batch+'</ul>':''}${files?'<ul>'+files+'</ul>':''}<p>${esc(row.ready?summary:why)}</p>${solutions}`;
      };
      const html=`<div data-merge aria-live="polite" style="overflow-wrap:anywhere">${describe(v)}${choices}</div>`;
      let confirmMerge=result.confirmMerge;
      const primary=ready?(v.already?'완료로 표시':'브랜치에 반영'):resolver?'해결안 요청':'닫기';
      const dialog=projectDialog('통합 확인',html,async form=>{
        if(!ready&&!resolver)return;
        const selected=form.getAll('merge').map(i=>picks[i].id);
        const resolve=resolver&&!confirmMerge;
        if(resolve||selected.length){
          const mergeTaskIds=[task.id,...selected];
          if(mergeTaskIds.length>6)throw new Error('한 번에 최대 6개 작업을 선택하세요.');
          const action=dialog.querySelector('.primary');
          const label=action.textContent;
          action.textContent=resolve?'해결안 검토 중…':'통합 확인 중…';
          let next;
          try { next=await run(resolve?{resolveMerge:result.resolveMerge}:{mergeTaskIds}); } finally { action.textContent=label; }
          const row=next.preview;
          if(!next.confirmMerge||!row?.ready||row.branch!==v.branch||row.head!==v.head||
              (resolve?row.commit!==v.commit||!row.sections?.length:
              row.batch?.length!==mergeTaskIds.length||row.batch.some((r,i)=>r.id!==mergeTaskIds[i])))
            throw new Error('작업 목록이 변경됐습니다. 다시 열어 확인하세요.');
          dialog.querySelector('[data-merge]').innerHTML=describe(row);
          dialog.querySelector('[role=alert]').textContent='';
          confirmMerge=next.confirmMerge;
          action.textContent=resolve?'해결안 반영':mergeTaskIds.length+'개 작업 반영';
          dialog.querySelector('[data-merge]').tabIndex=-1;
          dialog.querySelector('[data-merge]').focus();
          return false;
        }
        const done=await run({confirmMerge});
        if(!done.integrated)throw new Error(done.error||'브랜치와 커밋을 다시 확인하세요.');
        await finish('검토한 커밋을 확인하고 카드를 완료했습니다.');
      },'',primary);
      dialog.onchange=()=>{
        const count=dialog.querySelectorAll('[name=merge]:checked').length;
        dialog.querySelector('.primary').textContent=count?(count+1)+'개 미리보기':primary;
      };
      if(button){button.disabled=false;button.textContent=label;}
      return;
    }
    if (!result.queued) throw new Error(result.error || '검토 요청을 시작하지 못했습니다.');
    await finish('자동 재검토를 시작했습니다');
  } catch (error) {
    toast(error.message, 5000, 'danger');
    if (button) {
      button.textContent = label;
      button.disabled = false;
    }
  }
}

function runProjectCardAction(p, task, button) {
  if (task.reviewStatus === 'retry-queued' || (task.reviewStatus === 'merge-pending' && !task.reviewPaused)) return;
  const wait = projectStartWait(p, task);
  if (wait) return toast(wait);
  if (task.reviewStatus === 'awaiting-input') {
    if (task.lastRun?.apiChatId) return select({ kind: 'structured', id: task.lastRun.apiChatId });
    if (projectTaskTerm(p, task)) return startProjectTask(p, task, button, { openTerminal: true });
  }
  if (button?.hasAttribute('data-open-task-api') && task.lastRun?.apiChatId) return select({ kind: 'structured', id: task.lastRun.apiChatId });
  if (p.scope?.version?.snapshotId && !p.scope.version.workspace) return toast('이 버전에서 이어 작업을 먼저 시작하세요.', 5000, 'danger');
  if (task.stage === 'review' || task.stage === 'merge') return requestProjectReview(p, task, button);
  return startProjectTask(p, task, button, { retry: task.stage === 'doing', openTerminal: !!button?.hasAttribute('data-open-task-terminal') });
}

const PJ_COLLAPSE_KEY = 'ach.pjCollapse.v1';
function loadPjCollapse() {
  try { return JSON.parse(localStorage.getItem(PJ_COLLAPSE_KEY) || '{}') || {}; } catch { return {}; }
}
function savePjCollapse(map) {
  try { localStorage.setItem(PJ_COLLAPSE_KEY, JSON.stringify(map)); } catch {}
}
function isTaskCollapsed(projectId, taskId, fallback = false) {
  return !!(loadPjCollapse()[`${projectId}:t:${taskId}`] ?? fallback);
}
function toggleTaskCollapsed(projectId, taskId, collapsed = isTaskCollapsed(projectId, taskId)) {
  const map = loadPjCollapse();
  const k = `${projectId}:t:${taskId}`;
  map[k] = collapsed ? 0 : 1;
  savePjCollapse(map);
  return !!map[k];
}
function isLaneCollapsed(projectId, stage) {
  return !!loadPjCollapse()[`${projectId}:l:${stage}`];
}
function toggleLaneCollapsed(projectId, stage) {
  const map = loadPjCollapse();
  const k = `${projectId}:l:${stage}`;
  if (map[k]) delete map[k]; else map[k] = 1;
  savePjCollapse(map);
  return !!map[k];
}
function collapseBtnHTML(collapsed, taskId) {
  return `<button type="button" class="ghost icon-btn btn-sm pj-col-btn" data-toggle-collapse="${esc(taskId)}" title="${collapsed ? '펼치기' : '접기'}" aria-expanded="${!collapsed}">${collapsed ? '▸' : '▾'}</button>`;
}

async function startProjectTask(p, task, button, { retry = false, openTerminal = false, freshContext = false } = {}) {
  if (p.scope?.version?.snapshotId && !p.scope.version.workspace) return toast('이 버전에서 이어 작업을 먼저 시작하세요.', 5000, 'danger');
  const gen = viewGen;
  if (button?.disabled) return;
  const previous=button?.innerHTML;
  if (button) {
    button.disabled=true;
    button.setAttribute('aria-busy','true');
    const cfg=effectiveTaskConfig(p,task);
    button.textContent=cfg.autoModel && (!cfg.model || retry) ? 'AI 모델 선택 중…' : '실행 준비 중…';
  }
  try {
    const current = retry ? null : projectTaskTerm(p, task);
    const t = current || await api('/api/projects/start', { method: 'POST', body: { projectId: p.id, taskId: task.id, ...(retry ? { retry: true } : {}), ...(freshContext?{freshContext:true,previousTerm:String(task.lastRun.termId)}:{}) } });
    if (t.error || !t.id) throw new Error(t.error || '터미널을 열 수 없습니다.');
    if (t.apiChatId) {
      if (gen === viewGen) select({ kind: 'structured', id: t.apiChatId });
      void refreshProjects();
      return;
    }
    if (t.alreadyRunning) toast('작업이 이미 실행 중입니다.');
    if (gen !== viewGen) return;
    if (!state.terms.some((term) => term.id === t.id)) state.terms = [t, ...state.terms];
    if (!openTerminal) {
      if (t.resultReceived) toast('완료된 응답을 확인했습니다. 검토 상태를 갱신합니다.');
      else if (!t.alreadyRunning) toast(retry ? '작업 재실행을 요청했습니다.' : '작업 시작을 요청했습니다.');
      await refreshOverview();
      await refreshProjects();
      return;
    }
    const tab = getSavedTermTab();
    const terminalTab = tab === 'split' || tab === 'screen' ? tab : 'screen';
    select({ kind: 'term', id: t.id, project: p.id, projectVersion: task.version || '', projectTab }, terminalTab);
    await refreshOverview();
  } catch (e) {
    toast(e.message, 5000, 'danger');
    if (typeof refreshProjects === 'function' && gen === viewGen) {
      await refreshProjects();
      if (gen === viewGen && state.sel.kind === 'projects') openProject(p.id, projectTab);
    }
  }
  finally {
    if (button) {
      button.disabled=false;
      button.removeAttribute('aria-busy');
      button.innerHTML=previous;
    }
  }
}

function projectTerminals(p, gen) {
  const taskFor = (term) => {
    if (term.projectTask) return term.projectTask.projectId === p.id
      ? p.tasks.find((task) => task.id === term.projectTask.taskId) : null;
    const session = resolveTermSessionId(term);
    return session && p.tasks.find((task) => (p.subChats?.[task.id] || []).some((chat) => chat.sessionId === session));
  };
  const workspace = p.scope?.version?.workspace;
  const terms = state.terms.filter(t => {
    const task = t.exited === null && taskFor(t);
    return task && (!workspace || sameProjectFolder(t.cwd, workspace) || (task.worktreePath && sameProjectFolder(t.cwd, task.worktreePath)));
  });
  const host = $('#projectContent');
  const stageMap = new Map(projectStages);
  const nextTask = p.scope?.version?.completedCommit || p.scope?.version?.snapshotId ? null : projectQueueCounts(p).nextTask;
  host.innerHTML = terms.length
    ? `<div class="grid" style="padding:0">${terms.map((t) => {
      const task = taskFor(t);
      const badge = task ? `<span class="badge">${esc(stageMap.get(task.stage) || task.stage)}</span>` : '';
      return termCardHTML(t, badge);
    }).join('')}</div>`
    : `<div class="pj-empty"><p>실행 중인 프로젝트 터미널이 없습니다.</p>
      ${nextTask ? `<p>시작 가능한 작업 · <b>${esc(nextTask.title)}</b></p><button type="button" id="projectNextTask" class="primary">작업 상세 열기</button>` : ''}
      <p class="ums">상단의 칸반 보드에서 전체 작업을 확인할 수 있습니다.</p></div>`;
  if (!terms.length && nextTask) $('#projectNextTask', host).onclick = () => openProjectTaskDrawer(p, nextTask);
  for (const card of host.querySelectorAll('[data-term]')) {
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.onclick = () => select({ kind: 'term', id: card.dataset.term, project: p.id, projectVersion: p.scope?.number || '', projectTab: 'terms' });
    card.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); } };
  }
  bindMiniTerminals(gen, terms, []);
}
