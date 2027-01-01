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
  const parentField = `<label>상위 작업<select name="parentId"><option value="">최상위 작업</option>${parentChoices.map((t) => `<option value="${esc(t.id)}" ${curParentId === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select></label>`;
  const titleLabel = focusAgent ? '담당자 설정' : curParentId ? (task ? '하위 작업 수정' : '하위 작업 추가') : (task ? '작업 수정' : '새 작업');
  const canReply = task?.stage === 'doing' && !task.reviewPaused && (task.lastRun?.termId || task.lastRun?.apiChatId);
  const current = task && (task.apiExecution || effectiveTaskConfig(p, task));
  let settingsChanged = false;
  const canUseApi = typeof bindProjectApiFields === 'function' && (state.features?.projectApiTasks || task?.apiExecution);
  const preset = !task && p.execution?.card;
  const apiSettings = task?.apiExecution || (preset && projectApiMode(preset.agent) ? preset : null);
  const cliSettings = task || (!apiSettings && preset);
  const apiMode = apiSettings?.agent || 'cli';

  const dialog = projectDialog(titleLabel,
    `<p class="pj-parent-note ums" data-parent-info hidden></p>
    ${focusAgent ? `<details class="pj-task-fields"><summary>${esc(task.title)} · 작업 내용 보기</summary>` : ''}
    <label>작업 제목<input name="title" maxlength="240" value="${esc(task?.title || '')}" required></label>
    <label>작업 지시·완료 기준<textarea name="detail" rows="4" maxlength="6000">${esc(task?.detail || '')}</textarea></label>
    <div class="pj-me-grid">${kindField}${parentField}</div>
    ${!task || task.stage === 'planned' || (task.reviewPaused && task.stage !== 'merge') ? `<details${task?.writePaths ? ' open' : ''}><summary>담당 파일·폴더</summary>
      <label>상대 경로 한 줄에 하나 · 최대 24개<textarea name="writePaths" rows="3" maxlength="5800" placeholder="src/search.js&#10;tests/search.test.js">${esc((task?.writePaths || []).join('\n'))}</textarea></label>
      <label class="row"><input type="checkbox" name="readOnlyTask"${task?.writePaths?.length === 0 ? ' checked' : ''}>읽기 전용</label>
      <small>겹치는 경로는 앞선 작업이 반영된 후 시작합니다. 경로를 비우면 담당 범위를 지정하지 않습니다.</small></details>` : ''}
    ${!task || task.stage === 'planned' ? `<details${task?.checks ? ' open' : ''}><summary>세부 검증 항목 <span class="ums" aria-live="polite" data-check-count></span></summary>
      <label>한 줄에 한 항목 · 최대 12개<textarea name="checks" rows="4" aria-describedby="taskCheckInfo" placeholder="검색어를 비우면 전체 결과가 다시 나타난다">${esc((task?.checks || []).join('\n'))}</textarea></label>
      <ol class="pj-task-preview" data-check-preview></ol>
      <small id="taskCheckInfo">한 파일만 읽어 확인할 수 있으면 맨 앞에 [src/search.js]처럼 담당 파일을 적으세요. 실행 검사는 경로 없이 적으세요.</small></details>` : ''}
    ${focusAgent ? '</details>' : ''}
    ${task ? `<div class="ums" data-task-diff></div>
      <details data-task-original hidden><summary>기존 지시와 검증 항목</summary><pre>${esc([task.detail,...(task.checks||[])].filter(Boolean).join('\n') || '등록된 내용 없음')}</pre></details>` : ''}
    ${current ? `<small class="ums">현재 설정 · ${esc([projectApiName(current.agent),current.serverId,task.accountLabel || (current.account && '지정 계정'),current.model,current.effort].filter(Boolean).join(' · '))}</small>` : ''}
    <details class="pj-task-fields" data-task-options${focusAgent ? ' open' : ''}>
    <summary>${task ? '다음 실행' : '실행 설정'} · <span data-task-summary></span> · 변경</summary>
    ${canUseApi ? `<label>실행 방식<select name="executionMode">${[['cli', 'CLI 터미널'], ['claude-api', 'Claude API'], ['local', '로컬 LLM']].map(([id, label]) => `<option value="${id}"${apiMode === id ? ' selected' : ''}>${label}</option>`).join('')}</select></label>` : ''}
    <div class="pj-leader-options" data-task-cli-options>${projectAgentField('작업 CLI', cliSettings?.agent || '', p.agent || '')}${projectAccountField}${projectModelEffortFields}</div>
    ${canUseApi ? projectApiFields : ''}
    </details>
    <details class="pj-task-fields"${task?.after?.length ? ' open' : ''}><summary>선행 작업 선택</summary>
    <fieldset class="pj-choices"><legend>선행 작업</legend>${p.tasks.filter(t => t.id !== task?.id).map(t => `<label><input type="checkbox" name="after" value="${esc(t.id)}" ${task?.after.includes(t.id) ? 'checked' : ''}><span>${t.parentId ? '↳ ' : ''}${esc(t.title)}</span></label>`).join('') || '<p>선택할 다른 작업이 없습니다.</p>'}</fieldset></details>
    ${canReply ? `<label class="pj-send-edit"><input type="checkbox" name="prepareReply">현재 작업자에게 전달할 답장 준비</label>
    <small>기본은 기록만 변경합니다. 선택하면 변경된 지시를 답장에서 확인한 뒤 직접 전송합니다.</small>` : ''}`,
    async (f, button) => {
      if (button?.value === 'delete') {
        const subCnt = taskDescendants(p.tasks, task.id).size - 1;
        const msg = subCnt > 0
          ? `이 작업과 하위 서브 작업 ${subCnt}개를 함께 삭제할까요?`
          : '이 작업을 삭제하고 다른 카드에 연결된 선행 작업에서도 제거할까요?';
        if (!await confirmHubMessage(msg)) return false;
        return saveProject({ ...p, tasks: removeTaskCascade(p, task.id) });
      }
      const selected = f.get('account');
      const checks = f.has('checks') ? f.get('checks').split(/\r?\n/).map(line => line.trim()).filter(Boolean) : task?.checks;
      const files = f.has('writePaths') ? f.get('writePaths').split(/\r?\n/).map(s => s.trim()).filter(Boolean) : null;
      if (files?.length && f.has('readOnlyTask')) throw new Error('읽기 전용 작업은 담당 파일·폴더를 비워 주세요.');
      const next = {
        ...task,
        writePaths: files === null ? task?.writePaths : f.has('readOnlyTask') ? [] : files.length ? files : undefined,
        checks: checks?.length ? checks : undefined,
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
        serviceTier: projectServiceTier(dialog,f.get('agent') || p.agent),
        ...(canUseApi ? { apiExecution: projectApiMode(f.get('executionMode')) ? projectApiFormValue(f, f.get('executionMode')) : null } : {}),
        parentId: String(f.get('parentId') || ''),
        termId: task?.termId || '',
        after: [...f.getAll('after'), ...(task?.after || []).filter((id) => !p.tasks.some((item) => item.id === id))],
      };
      if (next.apiExecution) delete next.serviceTier;
      if (next.serviceTier && !next.agent) next.agent = 'codex';
      if (task && !settingsChanged) {
        for (const key of ['agent','account','model','effort','serviceTier','apiExecution']) next[key] = task[key];
      }
      return saveProject({ ...p, tasks: task ? p.tasks.map(t => t.id === task.id ? next : t) : [...p.tasks, next] }, undefined, undefined, saved => {
        if (!canReply || !f.has('prepareReply')) return;
        dialog.addEventListener('close', () => {
          const owner = scopedProject(saved,version);
          const updated = owner.tasks.find(t => t.id === next.id);
          if (!updated || state.sel.id !== p.id || updated.stage !== 'doing'
              || updated.lastRun?.termId !== task.lastRun.termId || updated.lastRun?.apiChatId !== task.lastRun.apiChatId) {
            return toast('기록만 저장했습니다. 현재 작업자를 다시 확인하세요.');
          }
          openProjectTaskDrawer(owner, updated, false, null, null, next.detail);
        },{once:true});
      });
    }, task ? '<button type="button" data-dialog-action class="danger ghost" value="delete">작업 삭제</button>' : '');
  bindProjectDependencies(dialog, p, task);
  bindProjectAccounts(dialog, cliSettings?.account ?? undefined, p, cliSettings?.model || '', cliSettings?.effort || '', { initServiceTier: cliSettings?.serviceTier });
  const options = dialog.querySelector('[data-task-options]');
  options.addEventListener('input', () => { settingsChanged = true; });
  options.addEventListener('change', () => { settingsChanged = true; });
  if (canUseApi) bindProjectApiFields(dialog, dialog.querySelector('[name=executionMode]'), dialog.querySelector('[data-task-cli-options]'), apiSettings,
    () => !!task?.apiExecution && !settingsChanged);
  bindProjectSummary(dialog, p, dialog.querySelector('[data-task-summary]'), task || {});
  bindTaskChecklist(dialog);
  bindTaskEdit(dialog, p, task);
  if (focusAgent) dialog.querySelector(canUseApi ? '[name=executionMode]' : '[name=agent]').focus();
}

function bindTaskChecklist(dialog) {
  const field = dialog.querySelector('[name=checks]');
  if (!field) return;
  const summary = dialog.querySelector('[data-check-count]');
  const preview = dialog.querySelector('[data-check-preview]');
  function refresh() {
    const seen = new Map();
    const list = [];
    let firstError = '', valid = 0;
    for (const [index, line] of field.value.split('\n').entries()) {
      const value = line.trim();
      if (!value) continue;
      const error = list.length >= 12 ? '최대 12개' : value.length > 240 ? '240자 초과'
        : seen.has(value) ? `${seen.get(value)}행과 중복` : '';
      if (error) firstError ||= `${index + 1}행 · ${error}`;
      else valid++;
      if (!seen.has(value)) seen.set(value, index + 1);
      list.push(`<li>${error ? `<strong>${index + 1}행 · ${esc(error)}</strong> ` : ''}${esc(value.slice(0,240))}</li>`);
      if (list.length > 12) break;
    }
    summary.textContent = `유효한 항목 ${valid}/12` + (firstError ? ' · ' + firstError : '');
    field.setCustomValidity(firstError);
    preview.innerHTML = list.join('');
  }
  field.addEventListener('input', refresh);
  refresh();
}

function bindTaskEdit(dialog, p, task) {
  const form = dialog.querySelector('form');
  const parentInfo = form.querySelector('[data-parent-info]');
  const compare = form.querySelector('[data-task-diff]');
  const handoff = form.querySelector('[name=prepareReply]');
  const submit = form.querySelector('.dlg-foot .primary');
  function update() {
    const parent = p.tasks.find(t => t.id === form.elements.parentId.value);
    parentInfo.hidden = !parent;
    if (parent) {
      const hint = parent.stage === 'done' || parent.autoExclude || parent.reviewPaused
        ? '상위 작업 상태를 확인한 뒤 자동으로 시작할 수 있습니다.' : '자동 진행 시 하위 작업을 먼저 처리합니다.';
      parentInfo.textContent = ['상위 작업',parent.title,parent.detail?.slice(0,90),hint].filter(Boolean).join(' · ');
    }
    if (!compare) return;
    const changed = form.elements.detail.value !== (task.detail || '');
    const checks = form.elements.checks?.value.split('\n').map(v=>v.trim()).filter(Boolean) || task.checks;
    const criteria = JSON.stringify(checks || []) === JSON.stringify(task.checks || []) ? '세부 검증 유지' : '세부 검증 변경';
    const title = form.elements.title.value.trim() === task.title ? '제목 유지' : '제목 변경';
    compare.textContent = [title, changed ? '작업 지시 변경' : '작업 지시 유지', criteria].join(' · ');
    const original = form.querySelector('[data-task-original]');
    original.hidden = !changed && criteria === '세부 검증 유지';
    if (!handoff) return;
    handoff.disabled = !changed || !form.elements.detail.value.trim();
    if (handoff.disabled) handoff.checked = false;
    submit.textContent = handoff.checked ? '저장 후 답장 확인' : '저장';
  }
  dialog.addEventListener('invalid', event => {
    for (let node = event.target; node && node !== dialog; node = node.parentElement) {
      if (node.tagName === 'DETAILS') node.open = true;
    }
  },true);
  form.addEventListener('input',update);
  form.addEventListener('change',update);
  update();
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
        ${p.planFirst ? '<label class="row" hidden data-same-scope><input type="checkbox" name="sameScope"><span></span></label>' : ''}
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
  const scopeLabel = form.querySelector('[data-same-scope]');
  const syncButtons = () => {
    const item=task || p.tasks.find(t=>t.id===taskIdOf());
    if(scopeLabel) {
      scopeLabel.hidden=!item?.writePaths;
      scopeLabel.querySelector('span').textContent='기존 범위에서만 실행 · '+(item?.writePaths?.join(', ') || '읽기 전용');
    }
    run.textContent = p.planFirst && (!item?.writePaths || !form.elements.sameScope.checked)
      ? '계획 검토' : taskIdOf() ? '이어서 실행' : '작업 만들고 실행';
    if (register) register.disabled = !!taskIdOf();
    if (plan) plan.hidden = !!taskIdOf() || !!p.planFirst;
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
  target?.addEventListener('change', () => {
    if(scopeLabel)form.elements.sameScope.checked=false;
    updateDraft();
  });
  form.elements.sameScope?.addEventListener('change',syncButtons);
  const requestPlan = () => {
    if (!form.reportValidity()) return;
    const full = state.projects?.find(project => project.id === p.id);
    const original = input.value;
    if (!full) return;
    const item = task || p.tasks.find(t=>t.id===taskIdOf());
    const prompt = item ? '['+item.title+' · 변경 계획]\n'+original : original;
    projectFollowupForm(full, false, version, { prompt, onApplied: () => {
      if (input.value !== original) return;
      input.value = '';
      updateDraft();
    } });
  };
  if (plan) plan.onclick=requestPlan;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const prompt = input.value.trim();
    if (!prompt || input.readOnly) return;
    const action = e.submitter?.value || 'run';
    const taskId = taskIdOf();
    if (p.planFirst && action==='run' && (!taskId || scopeLabel.hidden || !form.elements.sameScope.checked)) return requestPlan();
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
        ...(p.planFirst && taskId && {sameScopeRevision:p.revision}),
      } });
      if (['registered', 'sent', 'queued'].includes(result.state)) {
        input.value = '';
        if (scopeLabel) form.elements.sameScope.checked=false;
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

function bindProjectRequestMode(panel, direct, manual) {
  const main = panel.querySelector('form');
  const text = direct.querySelector('textarea');
  const prompt = main.elements.prompt;
  const section = text.closest('details');
  const apply = () => {
    main.hidden = manual;
    direct.hidden = !manual;
    panel.toggleAttribute('data-manual', manual);
    panel.querySelector('[data-leader-settings]').disabled = manual;
  };
  apply();
  return () => {
    const [from, to] = manual ? [text, prompt] : [prompt, text];
    if (from.readOnly || (!manual && main.querySelector('[type=submit]').disabled)) {
      toast('전달 결과를 확인한 뒤 요청 방식을 변경하세요.');
      return manual;
    }
    if (from.value && to.value && from.value !== to.value) {
      toast('다른 초안이 있어 두 입력을 각각 보존했습니다.');
    } else if (from.value) {
      if (to.value !== from.value) {
        to.value = from.value;
        to.dispatchEvent(new Event('input',{bubbles:true}));
      }
      from.value = '';
      from.dispatchEvent(new Event('input',{bubbles:true}));
    }
    manual = !manual;
    apply();
    if (manual) section.open = true;
    to.focus();
    return manual;
  };
}
