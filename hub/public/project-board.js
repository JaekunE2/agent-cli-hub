function projectStartLabel(phase) {
  return ({selecting:'AI 모델·추론 선택 중',preparing:'실행 준비 중',launching:'터미널 연결 중'})[phase] || '';
}

function openProjectTaskMenu(p, task, anchor, onMove) {
  if (!task) return;
  const ico = window.UI_ICO || {};
  const running = projectTaskTerm(p, task);
  const next = projectStages[projectStages.findIndex(([id]) => id === task.stage) + 1];
  const moveItems = projectStages
    .filter(([st]) => st !== task.stage)
    .map(([st, label]) => ({
      label, step:true,
      onClick: () => {
        if (onMove) return onMove(task.id, st);
        saveProject({ ...p, tasks: p.tasks.map((t) => (t.id === task.id ? { ...t, stage: st } : t)) }).catch((e) => toast(e.message, 5000, 'danger'));
      },
    }));
  const forward = next && moveItems.find(item => item.label === next[1]);
  openMoreMenu(anchor, [
    forward ? { label: `다음 단계 · ${next[1]}`, onClick:forward.onClick } : null,
    task.lastRun?.apiChatId ? { label: '작업 대화 열기', icon: ico.chat || '', onClick: () => select({ kind: 'structured', id: task.lastRun.apiChatId }) } : null,
    running ? { label: '터미널 열기', icon: ico.play || '', onClick: () => startProjectTask(p, task, null, { openTerminal: true }) } : null,
    task.stage !== 'done' && task.reviewStatus !== 'retry-queued' ? { label: task.reviewStatus === 'awaiting-input' ? '질문 확인' : task.stage === 'merge' ? (task.reviewStatus === 'merge-session' ? '병합 세션 진행 중' : '통합 재시도') : task.stage === 'review' ? (task.reviewStatus?.startsWith('merge-') ? '통합 재시도' : projectReviewLabel(task)) : task.stage === 'doing' ? '작업 다시 진행' : '작업 시작',
      icon: ico.play || '', onClick: () => runProjectCardAction(p, task) } : null,
    { label: '별도 개발 대화 열기', icon: ico.chat || '', onClick: () => openProjectTaskDrawer(p, task, true) },
    { heading: '단계 변경' },
    ...moveItems,
    { divider: true },
    !task.parentId ? { label: '하위 작업 추가', icon: ico.plus || '', onClick: () => taskForm(p, null, false, task.id) } : null,
    { label: '담당 CLI·모델 변경', icon: ico.settings || '', onClick: () => taskForm(p, task, true) },
    { label: '작업 수정', icon: ico.edit || '', onClick: () => taskForm(p, task) },
    { divider: true },
    {
      label: '작업 삭제',
      icon: ico.trash || '',
      tone: 'danger',
      onClick: async () => {
        const subCnt = typeof taskDescendants === 'function' ? taskDescendants(p.tasks, task.id).size - 1 : 0;
        const msg = subCnt > 0
          ? `이 작업과 하위 서브 작업 ${subCnt}개를 함께 삭제할까요?`
          : '이 작업을 삭제하고 다른 카드에 연결된 선행 작업에서도 제거할까요?';
        if (!await confirmHubMessage(msg)) return;
        const tasks = typeof removeTaskCascade === 'function'
          ? removeTaskCascade(p, task.id)
          : p.tasks.filter((t) => t.id !== task.id).map((t) => ({ ...t, after: t.after.filter((id) => id !== task.id) }));
        saveProject({ ...p, tasks }).catch((e) => toast(e.message, 5000, 'danger'));
      },
    },
  ], 'pj-task-steps');
}

function projectScopeAlert(task) {
  const alert = task.scopeAlert;
  if (!alert) return '';
  const path = alert.file ? esc(alert.file) : '보호 경로 또는 프로젝트 외부';
  return `<small class="pj-scope-alert" role="status">담당 외 변경 감지 · ${path} · 반영 전 확인 필요</small>`;
}

function projectScopeHTML(task, expanded) {
  const paths = task?.writePaths;
  const base = task?.startBase;
  const forecast = task?.mergePreview;
  const text = paths?.length ? '담당 ' + paths.slice(0, expanded ? paths.length : 2).join(', ')
    + (!expanded && paths.length > 2 ? ' 외 ' + (paths.length - 2) + '개' : '') : paths ? '읽기 전용' : '';
  const from = base?.commit ? '기준 ' + base.commit.slice(0, 8)
    + (base.localChanges ? ' · 로컬 변경 ' + base.localChanges + '개 제외' : '') : base?.current ? '현재 작업 폴더' : '';
  const merge = forecast && (forecast.clean ? '사전 병합 가능' : forecast.dependency ? '선행 충돌'
    : '사전 충돌 ' + forecast.count + '개' + (expanded ? ' · ' + forecast.files.join(', ') : ''));
  return projectScopeAlert(task) + [text, from, merge].filter(Boolean).map(s => '<small class="pj-scope">' + esc(s) + '</small>').join('');
}

function projectChecksHTML(task, expanded = false) {
  const scope = projectScopeHTML(task, expanded);
  if (!task?.checks?.length) return scope;
  const items = task.reviewRun?.verification?.items || task.checkResults || [];
  const early = task.stage === 'doing' && task.earlyReview;
  const running = task.reviewStatus === 'reviewing' && !task.reviewPaused;
  const checks = task.checks.map((text,i) => {
    const id = i+1;
    const group = early && early.find(g => g.items.some(row => row.id === id));
    const result = group ? group.items.find(row => row.id === id) :
      items.find(row => row.id === id) || (!items[i]?.id && items[i]) || {};
    const state = group ? !group.finishedAt ? group.startedAt ? 'active' : 'waiting' : group.ok ? 'pre' : 'unknown'
      : {APPROVE:'passed', REJECT:'rejected', UNVERIFIED:'unknown'}[result.verdict]
        || (running ? result.startedAt ? 'active' : 'waiting' : items.length || task.stage === 'done' ? 'unknown' : 'waiting');
    return {id, text, state, result};
  });
  const labels = {rejected:'반려',unknown:'미확인',active:early?.length ? '구현 중 검증' : '검토 중',waiting:'대기',pre:'사전 통과',passed:'통과'};
  const totals = Object.keys(labels).map(key => {
    const count = checks.filter(row => row.state === key).length;
    return count && labels[key] + ' ' + count;
  }).filter(Boolean).join(' · ');
  const order = {rejected:0,unknown:1};
  checks.sort((a,b)=>(order[a.state] ?? 2) - (order[b.state] ?? 2));
  return scope + `<details class="pj-checks"${expanded ? ' open' : ''}>
    <summary>세부 검증 ${checks.length}개 · ${esc(totals)}</summary>
    <ol>${checks.map(({id,text,state,result}) => {
      const tone = ['pre','passed'].includes(state) ? 'ok' : state === 'rejected' ? 'lim' : '';
      const label = result.reused && state === 'passed' ? '통과 · 근거 재사용' : labels[state];
      return `<li value="${id}"><span class="badge ${tone}">${esc(label)}</span> ${esc(text)}${result.reason ? `<small>${esc(result.reason)}</small>` : ''}</li>`;
    }).join('')}</ol>
  </details>`;
}

function projectWaitHTML(p, t, subs) {
  if (t.reviewStatus === 'merge-pending' && (p.scope?.allTasks || p.tasks).some(x => x.reviewStatus === 'merge-session'
    || (!x.worktreePath && ['doing', 'review'].includes(x.stage) && !p.versions?.some(v => v.number === x.version && v.snapshotId)))) {
    return '<small class="pj-wait">기본 폴더 사용 중 · 종료 후 자동 병합</small>';
  }
  if (t.stage !== 'planned' || t.launchBlock || t.autoExclude) return '';
  const all = p.scope?.allTasks || p.tasks;
  const deps = (t.prerequisites || t.after).filter(id => all.find(x => x.id === id)?.stage !== 'done');
  const dep = all.find(x => x.id === deps[0]);
  if (dep && p.tasks.includes(dep)) {
    return `<button type="button" class="ghost btn-sm pj-wait" data-plan-applied-task="${esc(dep.id)}" title="${esc(dep.title)}">선행 대기 ${deps.length}개 · ${esc(dep.title)}</button>`;
  }
  if (!deps.length && t.dispatchWait && (p.autopilot || t.leaderTurnId)) {
    const wait = t.dispatchWait;
    const message = wait.type === 'owner' ? '같은 경로를 수정하는 작업을 기다리고 있습니다.'
      : wait.type === 'worktree' ? '지정한 격리 작업 폴더를 먼저 연결하세요.'
      : wait.type === 'limit' ? '동시 실행 한도 대기' : wait.message;
    if (wait.taskId && p.tasks.some(x => x.id === wait.taskId)) {
      return '<button type="button" class="ghost btn-sm pj-wait" data-plan-applied-task="' + esc(wait.taskId) + '">' + esc(message) + '</button>';
    }
    return '<small class="pj-wait">' + esc(message) + '</small>';
  }
  const reason = deps.length ? '선행 작업 대기'
    : p.scope?.version?.snapshotId && !p.scope.version.workspace ? '버전 작업 폴더 열기 필요'
    : !p.autopilot && !t.leaderTurnId ? '수동 시작'
    : subs.some(x => !x.autoExclude && (p.autopilot || x.leaderTurnId)) ? '하위 작업 완료 후 검토'
    : p.scope?.version?.workspace && p.tasks.some(x => ['doing', 'review'].includes(x.stage)) ? '같은 버전 폴더 사용 중'
    : all.filter(x => x.stage === 'doing' && (!x.autoExclude || x.lastRun) && !x.reviewPaused && x.reviewStatus !== 'awaiting-input').length >= (p.maxConcurrent || 2) ? '동시 실행 한도 대기'
    : '시작 대기';
  return `<small class="pj-wait">${reason}</small>`;
}

const openProjectChecks = new Set();

function projectBoard(p) {
  const ico = window.UI_ICO || {};
  const marks = projectRecentPlan.get(JSON.stringify([p.id, p.scope?.number || '']));
  const applied = marks ? p.tasks.filter(task => marks.has(task.id)) : [];
  const taskIds = new Set(p.tasks.map((t) => t.id));
  // Show ONLY top-level tasks on the Kanban board; subtasks are shown inside the parent task's Detail Drawer when clicked!
  const topTasks = p.tasks.filter((t) => !(t.parentId && taskIds.has(t.parentId)));
  const compactDone = topTasks.filter(t => t.stage === 'done').length > 5;
  const card = (t) => {
    const subs = p.tasks.filter((x) => x.parentId === t.id);
    const subDone = subs.filter((x) => x.stage === 'done').length;
    const k = typeof taskKindOf === 'function' ? taskKindOf(t) : 'dev';
    const chatCnt = (p.subChats?.[t.id] || []).length;
    const menuAria = `${t.title} 메뉴`;
    const collapsed = typeof isTaskCollapsed === 'function' && isTaskCollapsed(p.id, t.id, compactDone && t.stage === 'done' && !marks?.has(t.id));
    const mark = marks?.get(t.id);
    const startKey=p.id+':'+t.id;
    const progress=projectStartLabel(state.projectStarts?.[startKey]);
    const auto=p.autoModel && !t.lastRun && effectiveTaskConfig(p,t);
    return `<article class="pj-task${t.autoExclude ? ' is-auto-off' : ''}${collapsed ? ' is-collapsed' : ''}${mark ? ' is-plan-applied' : ''}" draggable="true" data-task="${esc(t.id)}" data-kind="${esc(k)}">
      <div class="pj-task-head">
        ${typeof collapseBtnHTML === 'function' ? collapseBtnHTML(collapsed, t.id) : ''}
        <button data-edit="${esc(t.id)}" class="pj-title">${esc(t.title)}</button>
        <button class="ghost icon-btn btn-sm" data-task-more="${esc(t.id)}" aria-label="${esc(menuAria)}" aria-haspopup="menu" aria-expanded="false">${ico.more || '⋯'}</button>
      </div>
      <div class="row pj-card-meta">
        ${kindBadgeHTML(t,true)}
        <button type="button" class="pj-auto-sw${t.autoExclude ? ' off' : ' on'}" data-toggle-auto="${esc(t.id)}" aria-pressed="${!t.autoExclude}" title="${t.autoExclude ? '자동 진행에 포함' : '자동 진행에서 제외'}">${t.autoExclude ? '자동 제외' : '자동 대상'}</button>
        ${mark ? `<span class="badge">초안 ${mark}</span>` : ''}
        <span data-project-start="${esc(startKey)}" class="badge warn" role="status" ${progress?'':'hidden'}>${progress}</span>
        ${projectReviewBadgeHTML(t)}
        ${subs.length ? `<span class="badge">하위 ${subDone}/${subs.length}</span>` : ''}
        ${typeof taskTokenBadgeHTML === 'function' ? taskTokenBadgeHTML(p,t,true) : ''}
      </div>
      ${auto?.autoModel ? `<small class="pj-scope">${auto.aiChoice ? 'AI · '+esc(auto.model)+' · 추론 '+esc(auto.effort) : '실행 전 AI가 모델·추론 선택'}</small>` : ''}
      <span class="row" data-subchat-status-list></span>
      ${t.detail ? `<p class="pj-card-desc">${esc(typeof cleanTaskPreview === 'function' ? cleanTaskPreview(t.detail) : t.detail)}</p>` : ''}
      ${projectWaitHTML(p, t, subs)}
      ${subs.filter(sub => sub.scopeAlert).map(sub =>
        `<button type="button" class="ghost btn-sm pj-wait" data-plan-applied-task="${esc(sub.id)}">담당 외 변경 감지 · ${esc(sub.title)}</button>`).join('')}
      ${projectChecksHTML(t, openProjectChecks.has(p.id + ':' + t.id))}
      <button type="button" class="ghost btn-sm" data-task-proof${t.behavior ? '' : ' hidden'}>${esc(projectProofLabel(t.behavior))}</button>
      ${t.lastRun || t.launchBlock ? `<div class="row">${projectLastRunHTML(t)}</div>`
        : t.apiExecution ? `<span class="badge">${esc(projectApiName(t.apiExecution.agent))} · ${esc(t.apiExecution.model || '기본 모델')}</span>` : ''}
      ${typeof projectReviewNoteHTML === 'function' ? projectReviewNoteHTML(t, true) : ''}
      <div class="pj-task-foot">
        <button class="ghost btn-sm" data-subchat-task="${esc(t.id)}" title="서브 개발 채팅 열기" aria-label="서브 개발 채팅">${ico.chat || ''}${chatCnt ? ` ${chatCnt}` : ''}</button>
        ${projectStartBtnHTML(p, t)}
      </div>
    </article>`;
  };
  const host = $('#projectContent');
  host.innerHTML = projectTab === 'flow'
    ? projectFlow(p)
    : `${applied.length ? `<details class="pj-plan-applied" open><summary>이번 초안에서 적용한 카드 ${applied.length}개</summary>
        <ul>${applied.map(task => `<li><button type="button" class="ghost btn-sm" data-plan-applied-task="${esc(task.id)}">${marks.get(task.id)} · ${esc(task.title)}</button></li>`).join('')}</ul></details>` : ''}
      <nav class="pj-lane-nav" aria-label="칸반 열 이동" hidden>
        <button class="ghost btn-sm" data-pj-prev>‹ 이전 열</button><button class="ghost btn-sm" data-pj-next>다음 열 ›</button>
      </nav>
      <div class="pj-board">${projectStages.map(([stage, label]) => {
      const items = topTasks.filter((t) => t.stage === stage);
      const laneCol = typeof isLaneCollapsed === 'function' && isLaneCollapsed(p.id, stage);
      return `<section data-drop="${stage}" class="${laneCol ? 'is-lane-collapsed' : ''}"><h2 class="pj-lane-hd"><button type="button" class="ghost icon-btn btn-sm pj-lane-col" data-toggle-lane="${stage}" title="${laneCol ? '열 펼치기' : '열 접기'}" aria-expanded="${!laneCol}">${laneCol ? '▸' : '▾'}</button><span>${label}</span> <span class="badge">${items.length}</span></h2>${items.map(card).join('') || '<div class="pj-lane-empty">작업을 여기로 이동</div>'}</section>`;
    }).join('')}</div>`;
  if (projectTab === 'flow') bindProjectFlow(p, viewGen);
  const board = host.querySelector('.pj-board');
  board?.addEventListener('toggle', event => {
    const details = event.target;
    if (!details.matches('.pj-checks')) return;
    const key = p.id + ':' + details.closest('[data-task]').dataset.task;
    if (details.open) openProjectChecks.add(key);
    else openProjectChecks.delete(key);
  }, true);
  if (board) {
    projectStrip(board,'section[data-drop]');
    updateProjectWorkers(p);
  }
  if (board) void updateBoardSubChats(p, board);
  let saving = false;
  const move = async (id, stage) => {
    const task = p.tasks.find((t) => t.id === id);
    if (!task || task.stage === stage || saving) return;
    saving = true;
    try { await saveProject({ ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, stage } : t)) }); }
    catch (e) { toast(e.message, 5000, 'danger'); }
    finally { saving = false; }
  };
  host.onclick = (e) => {
    const checks = e.target.closest('.pj-checks');
    if (checks) {
      if (e.isTrusted && e.target.closest('summary') && !checks.open) requestAnimationFrame(() => {
        if (checks.isConnected && checks.open) checks.querySelector('li')?.scrollIntoView({block:'nearest',inline:'nearest'});
      });
      return;
    }
    const proof = e.target.closest('[data-task-proof]');
    if (proof) {
      const task = p.tasks.find(row => row.id === proof.closest('[data-task]').dataset.task);
      const drawer = openProjectTaskDrawer(p, task);
      void drawer?.querySelector('[data-task-verification]')?.openEvidence?.();
      return;
    }
    const chatStatus = e.target.closest('[data-subchat-status]');
    if (chatStatus) {
      const task = p.tasks.find(item => item.id === chatStatus.closest('[data-task]')?.dataset.task);
      if (task) openProjectTaskDrawer(p, task, true, chatStatus.dataset.chatId);
      return;
    }
    const appliedId = e.target.closest('[data-plan-applied-task]')?.dataset.planAppliedTask;
    if (appliedId) {
      const task = p.tasks.find(item => item.id === appliedId);
      if (task) openProjectTaskDrawer(p, task);
      return;
    }
    const laneColBtn = e.target.closest('[data-toggle-lane]');
    if (laneColBtn) {
      e.stopPropagation();
      const stage = laneColBtn.dataset.toggleLane;
      const next = toggleLaneCollapsed(p.id, stage);
      const secEl = laneColBtn.closest('section[data-drop]');
      if (secEl) secEl.classList.toggle('is-lane-collapsed', next);
      laneColBtn.textContent = next ? '▸' : '▾';
      laneColBtn.title = next ? '열 펼치기' : '열 접기';
      laneColBtn.setAttribute('aria-expanded', String(!next));
      return;
    }
    const colBtn = e.target.closest('[data-toggle-collapse]');
    if (colBtn) {
      e.stopPropagation();
      const tid = colBtn.dataset.toggleCollapse;
      const next = toggleTaskCollapsed(p.id, tid, colBtn.getAttribute('aria-expanded') === 'false');
      const cardEl = colBtn.closest('[data-task]');
      if (cardEl) cardEl.classList.toggle('is-collapsed', next);
      colBtn.textContent = next ? '▸' : '▾';
      colBtn.title = next ? '펼치기' : '접기';
      colBtn.setAttribute('aria-expanded', String(!next));
      return;
    }
    const autoSw = e.target.closest('[data-toggle-auto]');
    if (autoSw) {
      e.stopPropagation();
      const tid = autoSw.dataset.toggleAuto;
      saveProject({ ...p, tasks: p.tasks.map((t) => (t.id === tid ? { ...t, autoExclude: !t.autoExclude } : t)) }).catch((er) => toast(er.message, 5000, 'danger'));
      return;
    }
    const scBtn = e.target.closest('[data-subchat-task]');
    if (scBtn) { e.stopPropagation(); return openProjectTaskDrawer(p, p.tasks.find((x) => x.id === scBtn.dataset.subchatTask), true); }
    const more = e.target.closest('[data-task-more]');
    if (more) { e.stopPropagation(); return openProjectTaskMenu(p, p.tasks.find((x) => x.id === more.dataset.taskMore), more, move); }
    const assign = e.target.closest('[data-assign-task]');
    if (assign) { e.stopPropagation(); return taskForm(p, p.tasks.find((x) => x.id === assign.dataset.assignTask), true); }
    const b = e.target.closest('[data-start-task]');
    if (b) { e.stopPropagation(); return runProjectCardAction(p, p.tasks.find((x) => x.id === b.dataset.startTask), b); }
    const cardEl = e.target.closest('[data-task]');
    if (cardEl) openProjectTaskDrawer(p, p.tasks.find((x) => x.id === cardEl.dataset.task));
  };
  const dragType = 'application/x-hub-task';
  const clearDragUI = () => {
    host.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    host.querySelectorAll('.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
  };
  host.ondragstart = (e) => {
    const t = e.target.closest('[data-task]');
    if (!t) return;
    e.dataTransfer.setData(dragType, t.dataset.task);
    t.classList.add('is-dragging');
  };
  host.ondragend = clearDragUI;
  host.ondragover = (e) => {
    const col = e.target.closest('[data-drop]');
    if (!col || !e.dataTransfer.types.includes(dragType)) return;
    e.preventDefault();
    host.querySelectorAll('.drag-over').forEach((el) => { if (el !== col) el.classList.remove('drag-over'); });
    col.classList.add('drag-over');
  };
  host.ondragleave = (e) => {
    const col = e.target.closest('[data-drop]');
    if (col && !col.contains(e.relatedTarget)) col.classList.remove('drag-over');
  };
  host.ondrop = (e) => {
    const col = e.target.closest('[data-drop]');
    clearDragUI();
    if (!col || !e.dataTransfer.types.includes(dragType)) return;
    e.preventDefault();
    move(e.dataTransfer.getData(dragType), col.dataset.drop);
  };
}

async function updateBoardSubChats(project, board) {
  const labels = { running: '응답 중', failed: '실패', unconfirmed: '응답 확인 불가', reply: '새 응답' };
  async function refresh() {
    if (!board.isConnected) return;
    try {
      const { states } = await api('/api/projects/task-chat-status?' + new URLSearchParams({ projectId: project.id }), { requireOk: true });
      if (!board.isConnected || !Array.isArray(states)) return;
      const byTask = new Map(), recent = new Map();
      for (const item of states) {
        if (!labels[item.state]) continue;
        const ts = Date.parse(item.ts);
        if (Number.isFinite(ts) && ts > (recent.get(item.taskId) || 0)) recent.set(item.taskId,ts);
        if (item.state === 'reply') {
          try { if (localStorage.getItem(subChatSeenKey(project.id, item.taskId, item.chatId)) === item.ts) continue; } catch {}
        }
        if (!byTask.has(item.taskId)) byTask.set(item.taskId, []);
        byTask.get(item.taskId).push(item);
      }
      for (const host of board.querySelectorAll('[data-subchat-status-list]')) {
        const taskId = host.closest('[data-task]').dataset.task;
        const items = byTask.get(taskId) || [];
        const latestAt = recent.get(taskId);
        const html = Object.entries(labels).map(([state, label]) => {
          const matches = items.filter(item => item.state === state);
          if (!matches.length) return '';
          const latest = matches.sort((a, b) => Date.parse(b.ts || 0) - Date.parse(a.ts || 0))[0];
          return `<button type="button" class="badge" data-subchat-status data-chat-id="${esc(latest.chatId)}">${label}${matches.length > 1 ? ` ${matches.length}` : ''}</button>`;
        }).join('') + (latestAt ? `<small class="ums">별도 대화 · ${esc(new Date(latestAt).toLocaleString(uiLocale(), {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}))}</small>` : '');
        if (host.dataset.statusHTML !== html) host.innerHTML = host.dataset.statusHTML = html;
      }
    } catch (error) {
      if (error.status === 404) return;
    }
    if (board.isConnected) setTimeout(refresh, 4000);
  }
  await refresh();
}

function projectStrip(strip, selector) {
  const tabs = strip.matches('[role=tablist]');
  const nav = tabs ? strip.parentElement : strip.previousElementSibling;
  const prev = nav.querySelector('[data-pj-prev]'), next = nav.querySelector('[data-pj-next]');
  const items = [...strip.querySelectorAll(selector)];
  function update() {
    const x = strip.scrollLeft;
    prev.disabled = x < 1;
    next.disabled = strip.scrollWidth - strip.clientWidth - x < 1;
    if (tabs) {
      strip.classList.toggle('pj-prev', !prev.disabled);
      strip.classList.toggle('pj-next', !next.disabled);
    }
  }
  const show = item => {
    if (!item) return;
    const box = strip.getBoundingClientRect(), target = item.getBoundingClientRect();
    if (target.left < box.left + 12) strip.scrollLeft += target.left - box.left - 12;
    else if (target.right > box.right - 12) strip.scrollLeft += target.right - box.right + 12;
  };
  function move(forward) {
    const box = strip.getBoundingClientRect();
    show(forward ? items.find(el => el.getBoundingClientRect().right > box.right + 1)
      : items.findLast(el => el.getBoundingClientRect().left < box.left - 1));
    update();
  }
  prev.onclick = () => move(false);
  next.onclick = () => move(true);
  strip.addEventListener('scroll', update, {passive:true});
  const resize = new ResizeObserver(() => {
    if (!strip.isConnected) return resize.disconnect();
    if (tabs) {
      const total = nav.clientWidth;
      const overflow = strip.scrollWidth > total + 1;
      prev.hidden = next.hidden = !overflow;
      show(strip.querySelector('[aria-selected=true]'));
    } else nav.hidden = strip.scrollWidth <= strip.clientWidth + 1;
    update();
  });
  resize.observe(tabs ? nav : strip);
  for (const item of items) resize.observe(item);
}
