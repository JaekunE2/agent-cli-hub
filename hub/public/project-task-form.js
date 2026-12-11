function taskDescendants(tasks, rootId) {
  const out = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const t of tasks) {
      if (t.parentId && out.has(t.parentId) && !out.has(t.id)) { out.add(t.id); changed = true; }
    }
  }
  return out;
}

function removeTaskCascade(p, taskId) {
  const drop = taskDescendants(p.tasks, taskId);
  return p.tasks.filter((t) => !drop.has(t.id)).map((t) => ({
    ...t,
    after: t.after.filter((id) => !drop.has(id)),
  }));
}

function taskForm(p, task, focusAgent = false, defaultParentId = '', version = '') {
  version = task?.version || version || p.scope?.number || '';
  const blockedParents = task ? taskDescendants(p.tasks, task.id) : new Set();
  const parentChoices = p.tasks.filter((t) => !t.parentId && !blockedParents.has(t.id) && (!version || t.version === version));
  const curParentId = task ? (task.parentId || '') : (defaultParentId || '');
  const curKind = task ? (typeof taskKindOf === 'function' ? taskKindOf(task) : (task.kind || 'dev')) : 'dev';
  const kindsList = typeof projectTaskKinds !== 'undefined'
    ? projectTaskKinds
    : [['plan', '설계·기획'], ['dev', '개발·구현'], ['test', '테스트·검증'], ['ops', '배포·문서']];
  const kindField = `<label>작업 종류<select name="kind">${kindsList.map(([id, label]) => `<option value="${esc(id)}" ${curKind === id ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
  const parentField = `<label>상위 작업 (하위 서브태스크)<select name="parentId"><option value="">최상위 작업</option>${parentChoices.map((t) => `<option value="${esc(t.id)}" ${curParentId === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select></label>`;
  const titleLabel = curParentId ? (task ? '하위 서브태스크 수정' : '새 하위 서브태스크') : (task ? '작업 수정' : '새 작업');
  const canUseApi = typeof bindProjectApiFields === 'function' && (state.features?.projectApiTasks || task?.apiExecution);
  const apiMode = task?.apiExecution?.agent || 'cli';

  const dialog = projectDialog(titleLabel,
    `<label>작업 제목<input name="title" maxlength="240" value="${esc(task?.title || '')}" required></label>
    <div class="pj-me-grid">${kindField}${parentField}</div>
    <label>작업 지시·완료 기준<textarea name="detail" rows="4" maxlength="6000">${esc(task?.detail || '')}</textarea></label>
    ${canUseApi ? `<label>실행 방식<select name="executionMode">${[['cli', 'CLI 터미널'], ['claude-api', 'Claude API'], ['local', '로컬 LLM']].map(([id, label]) => `<option value="${id}"${apiMode === id ? ' selected' : ''}>${label}</option>`).join('')}</select></label>` : ''}
    <div class="pj-leader-options" data-task-cli-options>${projectAgentField('작업 CLI', task?.agent || '', p.agent || '')}${projectAccountField}${projectModelEffortFields}</div>
    ${canUseApi ? projectApiFields : ''}
    <fieldset class="pj-choices"><legend>선행 작업</legend>${p.tasks.filter(t => t.id !== task?.id).map(t => `<label><input type="checkbox" name="after" value="${esc(t.id)}" ${task?.after.includes(t.id) ? 'checked' : ''}><span>${t.parentId ? '↳ ' : ''}${esc(t.title)}</span></label>`).join('') || '<p>선택할 다른 작업이 없습니다.</p>'}</fieldset>`,
    (f, button) => {
      if (button?.value === 'delete') {
        const subCnt = taskDescendants(p.tasks, task.id).size - 1;
        const msg = subCnt > 0
          ? `이 작업과 하위 서브 작업 ${subCnt}개를 함께 삭제할까요?`
          : '이 작업을 삭제하고 다른 카드에 연결된 선행 작업에서도 제거할까요?';
        if (!confirm(msg)) return false;
        return saveProject({ ...p, tasks: removeTaskCascade(p, task.id) });
      }
      const selected = f.get('account');
      const next = {
        ...task,
        version: task?.version || version,
        id: task?.id || newTaskId(),
        stage: task?.stage || 'planned',
        kind: String(f.get('kind') || 'dev'),
        title: f.get('title'),
        detail: f.get('detail'),
        agent: f.get('agent'),
        account: selected === 'inherit' ? null : selected,
        model: String(f.get('model') || '').trim(),
        effort: String(f.get('effort') || ''),
        ...(canUseApi ? { apiExecution: projectApiMode(f.get('executionMode')) ? projectApiFormValue(f, f.get('executionMode')) : null } : {}),
        parentId: String(f.get('parentId') || ''),
        termId: '',
        after: [...f.getAll('after'), ...(task?.after || []).filter((id) => !p.tasks.some((item) => item.id === id))],
      };
      return saveProject({ ...p, tasks: task ? p.tasks.map(t => t.id === task.id ? next : t) : [...p.tasks, next] });
    }, task ? '<button class="danger ghost" value="delete" formnovalidate>작업 삭제</button>' : '');
  bindProjectAccounts(dialog, task?.account ?? undefined, p, task?.model || '', task?.effort || '');
  if (canUseApi) bindProjectApiFields(dialog, dialog.querySelector('[name=executionMode]'), dialog.querySelector('[data-task-cli-options]'), task?.apiExecution);
  if (focusAgent) dialog.querySelector(canUseApi ? '[name=executionMode]' : '[name=agent]').focus();
}

function projectImprovementHTML(p, task) {
  const id = esc(`pj-improve-${task?.id || 'project'}`);
  return `<details class="pj-improvement" data-project-improvement>
    <summary>${task ? '이 작업에 후속 지시' : '개선 요청'}${!task && p.scope?.number ? ` <span class="ums">v${esc(p.scope.number)}</span>` : ''}</summary>
    <form method="post" action="/api/projects/improvement" aria-labelledby="${id}-label">
      <label id="${id}-label" for="${id}">${task ? '추가 지시' : '이 프로젝트에서 개선할 내용'}</label>
      <textarea id="${id}" name="prompt" rows="2" maxlength="6000" required placeholder="수정할 내용과 확인 기준을 적어주세요"></textarea>
      <div class="row pj-improvement-actions">
        ${!task ? `<label>대상 작업 <select name="taskId"><option value="">새 작업</option>${p.tasks.filter(item => !['review', 'merge'].includes(item.stage)).map(item => `<option value="${esc(item.id)}">${esc(item.title)}</option>`).join('')}</select></label>` : ''}
        <button type="submit" name="action" value="run" class="primary btn-sm">${task ? '이어서 실행' : '작업 만들고 실행'}</button>
        ${task ? '' : '<button type="submit" name="action" value="register" class="btn-sm">등록만</button><button type="button" class="btn-sm" data-improvement-plan>여러 카드로 나누기</button>'}
        <span class="ums" role="status" data-improvement-status></span>
        <button type="button" class="btn-sm" data-improvement-open hidden>터미널 열기</button>
        <button type="button" class="btn-sm" data-improvement-card hidden>카드 열기</button>
      </div>
    </form>
  </details>`;
}

function mountProjectImprovement(host, p, task) {
  const section = host?.querySelector('[data-project-improvement]');
  if (!section) return;
  const version = task?.version || p.scope?.number || '';
  const key = `ach.project-improvement:${p.id}:${version}:${task?.id || ''}`;
  let draft = {};
  try { draft = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch {}
  const form = section.querySelector('form');
  const input = form.elements.prompt;
  const status = form.querySelector('[data-improvement-status]');
  const open = form.querySelector('[data-improvement-open]');
  const card = form.querySelector('[data-improvement-card]');
  const target = form.elements.taskId;
  const run = form.querySelector('[value="run"]');
  const register = form.querySelector('[value="register"]');
  const plan = form.querySelector('[data-improvement-plan]');
  const save = () => { try { localStorage.setItem(key, JSON.stringify(draft)); } catch {} };
  const taskIdOf = () => task?.id || target?.value || '';
  const syncButtons = () => {
    run.textContent = taskIdOf() ? '이어서 실행' : '작업 만들고 실행';
    if (register) register.disabled = !!taskIdOf();
    if (plan) plan.hidden = !!taskIdOf();
  };
  input.value = draft.prompt || '';
  if (target && draft.taskId && [...target.options].some(option => option.value === draft.taskId)) target.value = draft.taskId;
  syncButtons();
  if (input.value) section.open = true;
  function updateDraft() {
    draft = { prompt: input.value, taskId: taskIdOf() };
    save();
    status.textContent = '';
    syncButtons();
  }
  input.addEventListener('input', updateDraft);
  target?.addEventListener('change', updateDraft);
  if (plan) plan.onclick = () => {
    if (!form.reportValidity()) return;
    const full = state.projects?.find(project => project.id === p.id);
    const original = input.value;
    if (!full) return;
    projectFollowupForm(full, false, version, { prompt: original, onApplied: () => {
      if (input.value !== original) return;
      input.value = '';
      updateDraft();
    } });
  };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const prompt = input.value.trim();
    if (!prompt || input.readOnly) return;
    const action = e.submitter?.value || 'run';
    const taskId = taskIdOf();
    if (draft.action !== action || draft.taskId !== taskId || !draft.id) draft = { prompt: input.value, taskId, action, id: newTaskId() };
    save();
    const buttons = [...form.querySelectorAll('button[type="submit"]')];
    input.readOnly = true;
    if (target) target.disabled = true;
    if (plan) plan.disabled = true;
    buttons.forEach(button => { button.disabled = true; });
    status.textContent = action === 'register' ? '등록 중…' : '실행 확인 중…';
    open.hidden = card.hidden = true;
    try {
      const result = await api('/api/projects/improvement', { method: 'POST', body: {
        projectId: p.id, taskId, requestId: draft.id, version, action, prompt,
      } });
      if (['registered', 'sent', 'queued'].includes(result.state)) {
        input.value = '';
        draft = { taskId };
        save();
      }
      status.textContent = result.error || ({ registered: '카드에 등록했습니다. 자동 진행에서 제외됩니다.',
        sent: 'CLI에 전달했습니다.', queued: '추가 지시를 대기열에 넣었습니다.',
        starting: '실행 상태를 확인 중입니다. 같은 요청을 다시 확인할 수 있습니다.' }[result.state] || '요청 상태를 확인하세요.');
      section.dispatchEvent(new CustomEvent('project-improvement-updated', { bubbles: true }));
      if (result.taskId) {
        card.hidden = !!task;
        card.onclick = async () => {
          await refreshProjects();
          const fresh = state.projects?.find(project => project.id === p.id);
          const next = fresh?.tasks.find(item => item.id === result.taskId);
          if (next) openProjectTaskDrawer(scopedProject(fresh, version), next);
          else toast('등록된 카드를 찾지 못했습니다.', 4000, 'danger');
        };
        try {
          await refreshProjects();
          const latest = state.projects?.find(project => project.id === p.id);
          if (!task && section.isConnected && latest && state.sel.id === p.id) {
            const scoped = scopedProject(latest, version);
            if (target && ![...target.options].some(option => option.value === result.taskId)) {
              const added = scoped.tasks.find(item => item.id === result.taskId);
              if (added) target.add(new Option(added.title, added.id));
            }
            if (projectTab === 'board') projectBoard(scoped);
            if (projectTab === 'flow') projectFlow(scoped);
            if (projectTab === 'versions') projectVersions(latest);
          }
        } catch {}
      }
      if (result.apiChatId) {
        open.hidden = false;
        open.textContent = '작업 대화 열기';
        open.onclick = () => select({ kind: 'structured', id: result.apiChatId });
      } else if (result.termId) {
        open.hidden = false;
        open.onclick = async () => {
          await refreshOverview();
          select({ kind: 'term', id: result.termId, project: p.id, projectVersion: version, projectTab }, 'screen');
        };
      }
    } catch (error) { status.textContent = error.message || '요청 상태를 확인하지 못했습니다. 다시 확인하세요.'; }
    finally {
      input.readOnly = false;
      if (target) target.disabled = false;
      if (plan) plan.disabled = false;
      buttons.forEach(button => { button.disabled = false; });
      syncButtons();
    }
  });
}
