function openProjectTaskMenu(p, task, anchor, onMove) {
  if (!task) return;
  const ico = window.UI_ICO || {};
  const running = projectTaskTerm(p, task);
  const moveItems = projectStages
    .filter(([st]) => st !== task.stage)
    .map(([st, label]) => ({
      label: `${label}(으)로 이동`,
      onClick: () => {
        if (onMove) return onMove(task.id, st);
        saveProject({ ...p, tasks: p.tasks.map((t) => (t.id === task.id ? { ...t, stage: st } : t)) }).catch((e) => toast(e.message, 5000, 'danger'));
      },
    }));
  openMoreMenu(anchor, [
    task.lastRun?.apiChatId ? { label: '작업 대화 열기', icon: ico.chat || '', onClick: () => select({ kind: 'structured', id: task.lastRun.apiChatId }) } : null,
    running ? { label: '터미널 열기', icon: ico.play || '', onClick: () => startProjectTask(p, task, null, { openTerminal: true }) } : null,
    task.stage !== 'done' ? { label: task.stage === 'merge' ? (task.reviewStatus === 'merge-session' ? '병합 세션 진행 중' : '통합 재시도') : task.stage === 'review' ? (task.reviewStatus?.startsWith('merge-') ? '통합 재시도' : '재검토') : task.stage === 'doing' ? '작업 다시 진행' : '작업 시작',
      icon: ico.play || '', onClick: () => runProjectCardAction(p, task) } : null,
    ...moveItems,
    { divider: true },
    { label: '서브 개발 채팅 열기', icon: ico.chat || '', onClick: () => openProjectTaskDrawer(p, task, true) },
    !task.parentId ? { label: '하위 서브태스크 추가', icon: ico.plus || '', onClick: () => taskForm(p, null, false, task.id) } : null,
    { label: '담당 CLI·모델 변경', icon: ico.settings || '', onClick: () => taskForm(p, task, true) },
    { label: '작업 수정', icon: ico.edit || '', onClick: () => taskForm(p, task) },
    { divider: true },
    {
      label: '작업 삭제',
      icon: ico.trash || '',
      tone: 'danger',
      onClick: () => {
        const subCnt = typeof taskDescendants === 'function' ? taskDescendants(p.tasks, task.id).size - 1 : 0;
        const msg = subCnt > 0
          ? `이 작업과 하위 서브 작업 ${subCnt}개를 함께 삭제할까요?`
          : '이 작업을 삭제하고 다른 카드에 연결된 선행 작업에서도 제거할까요?';
        if (!confirm(msg)) return;
        const tasks = typeof removeTaskCascade === 'function'
          ? removeTaskCascade(p, task.id)
          : p.tasks.filter((t) => t.id !== task.id).map((t) => ({ ...t, after: t.after.filter((id) => id !== task.id) }));
        saveProject({ ...p, tasks }).catch((e) => toast(e.message, 5000, 'danger'));
      },
    },
  ]);
}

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
    return `<article class="pj-task${t.autoExclude ? ' is-auto-off' : ''}${collapsed ? ' is-collapsed' : ''}${mark ? ' is-plan-applied' : ''}" draggable="true" data-task="${esc(t.id)}" data-kind="${esc(k)}">
      <div class="row" style="justify-content:space-between;gap:6px">
        <div class="row" style="gap:5px;min-width:0;flex-wrap:wrap">${typeof collapseBtnHTML === 'function' ? collapseBtnHTML(collapsed, t.id) : ''}${typeof kindBadgeHTML === 'function' ? kindBadgeHTML(t) : ''}${typeof projectReviewBadgeHTML === 'function' ? projectReviewBadgeHTML(t) : ''}${subs.length ? `<span class="badge" title="클릭해 하위 서브태스크 확인">하위 ${subDone}/${subs.length}</span>` : ''}</div>
        <div class="row" style="gap:4px;flex-shrink:0">
          <button type="button" class="pj-auto-sw${t.autoExclude ? ' off' : ' on'}" data-toggle-auto="${esc(t.id)}" aria-pressed="${!t.autoExclude}" title="${t.autoExclude ? '자동 진행에서 제외됨 (클릭해 포함)' : '자동 진행에 포함됨 (클릭해 제외)'}">${t.autoExclude ? '자동 OFF' : '자동 ON'}</button>
          <button class="ghost icon-btn btn-sm" data-task-more="${esc(t.id)}" aria-label="${esc(menuAria)}" aria-haspopup="menu" aria-expanded="false">${ico.more || '⋯'}</button>
        </div>
      </div>
      <div class="pj-task-head">
        <button data-edit="${esc(t.id)}" class="pj-title">${esc(t.title)}</button>${mark ? ` <span class="badge">초안 ${mark}</span>` : ''}
        <span class="row" data-subchat-status-list></span>
      </div>
      ${t.detail ? `<p class="pj-card-desc">${esc(typeof cleanTaskPreview === 'function' ? cleanTaskPreview(t.detail) : t.detail)}</p>` : ''}
      ${t.lastRun || t.launchBlock ? `<div class="row">${projectLastRunHTML(t)}</div>` : ''}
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
      <div class="pj-board">${projectStages.map(([stage, label]) => {
      const items = topTasks.filter((t) => t.stage === stage);
      const laneCol = typeof isLaneCollapsed === 'function' && isLaneCollapsed(p.id, stage);
      return `<section data-drop="${stage}" class="${laneCol ? 'is-lane-collapsed' : ''}"><h2 class="pj-lane-hd"><button type="button" class="ghost icon-btn btn-sm pj-lane-col" data-toggle-lane="${stage}" title="${laneCol ? '열 펼치기' : '열 접기'}" aria-expanded="${!laneCol}">${laneCol ? '▸' : '▾'}</button><span>${label}</span> <span class="badge">${items.length}</span></h2>${items.map(card).join('') || '<div class="pj-lane-empty">작업을 여기로 이동</div>'}</section>`;
    }).join('')}</div>`;
  if (projectTab === 'flow') bindProjectFlow(p, viewGen);
  const board = host.querySelector('.pj-board');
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
      const byTask = new Map();
      for (const item of states) {
        if (!labels[item.state]) continue;
        if (item.state === 'reply') {
          try { if (localStorage.getItem(subChatSeenKey(project.id, item.taskId, item.chatId)) === item.ts) continue; } catch {}
        }
        if (!byTask.has(item.taskId)) byTask.set(item.taskId, []);
        byTask.get(item.taskId).push(item);
      }
      for (const host of board.querySelectorAll('[data-subchat-status-list]')) {
        const items = byTask.get(host.closest('[data-task]').dataset.task) || [];
        const html = Object.entries(labels).map(([state, label]) => {
          const matches = items.filter(item => item.state === state);
          if (!matches.length) return '';
          const latest = matches.sort((a, b) => Date.parse(b.ts || 0) - Date.parse(a.ts || 0))[0];
          return `<button type="button" class="badge" data-subchat-status data-chat-id="${esc(latest.chatId)}">${label}${matches.length > 1 ? ` ${matches.length}` : ''}</button>`;
        }).join('');
        if (host.dataset.statusHTML !== html) host.innerHTML = host.dataset.statusHTML = html;
      }
    } catch (error) {
      if (error.status === 404) return;
    }
    if (board.isConnected) setTimeout(refresh, 4000);
  }
  await refresh();
}
