function scheduleTargetFields() {
  return `<fieldset><legend>실행 대상</legend>
    <div class="seg sm" role="group" aria-label="대상 구분" data-sch-target-tabs>
      <button type="button" data-sch-mode="session">일반 세션</button>
      <button type="button" data-sch-mode="project">프로젝트</button>
      <button type="button" data-sch-mode="app">앱</button>
    </div>
    <div data-sch-pane="session">
      <label>실행 세션
        <select name="sessionPick"></select>
      </label>
      <p class="sch-help" data-sch-session-hint hidden></p>
      <label>작업 폴더
        <div class="sch-cwd-row">
          <input name="cwd" list="schCwdList" placeholder="예: D:\\Gitsource\\project">
          <button type="button" class="btn-sm" data-sch-pick-cwd>폴더 선택</button>
        </div>
      </label>
      <datalist id="schCwdList"></datalist>
    </div>
    <div data-sch-pane="project">
      <label>작업 방식<select name="projectMode">
        <option value="new">새 작업 · 새 세션</option>
        <option value="card">기존 카드로 작업</option>
        <option value="session">기존 세션 이어서 작업</option>
        <option value="both">기존 카드와 세션 지정</option>
      </select></label>
      <div class="sch-grid-2">
        <label>프로젝트 <select name="projectId"></select></label>
        <label>버전 <select name="version"></select></label>
      </div>
      <div class="sch-grid-2">
        <label>작업 카드 <select name="taskId"></select></label>
        <label>실행 세션 <select name="projectSessionPick"></select></label>
      </div>
      <p class="sch-help" data-sch-proj-session-hint hidden></p>
    </div>
    <div class="sch-grid-2" data-sch-pane="app" hidden>
      <label>예약할 앱 <select name="appId"></select></label>
      <label>실행 동작 <select name="appActionId"></select></label>
      <p class="sch-help" data-sch-app-info></p>
    </div>
    <div class="sch-grid-2" data-sch-cli>
      <label>CLI <select name="cli" required></select></label>
      <label><span data-sch-account-label>계정</span> <select name="accountId" required></select></label>
      <label hidden>한도 소진 시 대체 계정 <select name="fallbackAccountId"></select></label>
      <label data-sch-local-model hidden>모델 <select name="localModel"></select></label>
    </div>
  </fieldset>`;
}

function bindScheduleTarget(fields, projects, capabilities, previous = {}, apps = [], liveOnly = false) {
  const { projectId, version, taskId, cwd, sessionPick, projectSessionPick, cli, accountId, referenceDirs,
    appId, appActionId, prompt } = fields;
  const form = projectId.form;
  const {projectMode} = fields;
  projectMode.value = previous.taskId ? previous.sessionId || previous.termId ? 'both' : 'card'
    : previous.projectId && (previous.sessionId || previous.termId) ? 'session' : 'new';
  const localModel = form.elements.localModel;
  const modelField = $('[data-sch-local-model]', form);
  const sessionPane = $('[data-sch-pane="session"]', form);
  const projectPane = $('[data-sch-pane="project"]', form);
  const sessionHint = $('[data-sch-session-hint]', form);
  const projSessionHint = $('[data-sch-proj-session-hint]', form);
  const modeBtns = [...form.querySelectorAll('[data-sch-mode]')];
  let mode = 'session';
  if (previous.projectId) mode = 'project';
  if (previous.appId || (!previous.projectId && !capabilities.length && apps.length)) mode = 'app';

  const supportedCliIds = new Set(capabilities.map(c => c.id));
  const fill = (select, choices, current) => {
    select.replaceChildren(...choices.map(([id, name]) => new Option(name, id)));
    if (current !== undefined) select.value = current;
  };
  const selectedProject = () => projects.find(item => item.id === projectId.value);
  const backup=form.elements.fallbackAccountId;
  let restoreBackup=previous.fallbackAccountId;
  function backupOptions() {
    const primary=accountId.value;
    const runner=capabilities.find(c=>c.id===cli.value);
    const choices=runner?.fallbackAccounts===false ? [] : runner?.accounts?.filter(a=>a.id!=='default'
      && a.id!==primary && !(primary==='default' && a.id==='auto-codex')) || [];
    const off=mode==='app' || hasPickedSession || !['codex','claude'].includes(cli.value) || !choices.length;
    backup.parentElement.hidden=backup.disabled=off;
    const desired=restoreBackup || backup.value;
    restoreBackup='';
    fill(backup,[['','사용 안 함'],...choices.map(a=>[a.id,a.label])],
      !off && choices.some(a=>a.id===desired)?desired:'');
  }
  const models = (current = '', useExisting = false) => {
    backupOptions();
    const local = cli.value === 'local' && mode !== 'app';
    $('[data-sch-account-label]', form).textContent = local ? '서버' : '계정';
    const server = capabilities.find(item => item.id === 'local')?.accounts?.find(item => item.id === accountId.value);
    const options = server?.models || [];
    modelField.hidden = !local || useExisting;
    localModel.disabled = !local || useExisting;
    localModel.required = local && !useExisting;
    fill(localModel, options.map(id => [id, id]), options.includes(current) ? current : options[0]);
  };
  const accounts = current => {
    const capability = capabilities.find(item => item.id === cli.value);
    const defaultLabel = cli.value === 'agy' ? '현재 로그인 계정' : '기본 계정';
    const choices = new Map((capability?.accountIds || ['default']).map(id => [id, id === 'default' ? defaultLabel : id]));
    for (const item of capability?.accounts || []) choices.set(item.id, item.label);
    if (current && !choices.has(current)) choices.set(current, '세션에 저장된 계정');
    fill(accountId, [...choices], choices.has(current) ? current : [...choices.keys()][0]);
    models(previous.model);
  };

  // Build selectable session entries (open terminals + recent sessions)
  const sessionMap = new Map();
  const buildSessionPicker = (selectEl, { liveItems = [], recentItems = [], emptyLabel, initialValue = '', preservedLabel = '' }) => {
    selectEl.replaceChildren();
    selectEl.append(new Option(emptyLabel, ''));
    const appendGroup = (label, list) => {
      if (!list.length) return;
      const grp = document.createElement('optgroup');
      grp.label = label;
      for (const item of list) {
        sessionMap.set(item.value, item);
        grp.append(new Option(item.optionText, item.value));
      }
      selectEl.append(grp);
    };
    appendGroup('열려 있는 세션', liveItems);
    appendGroup('기존 대화 세션', recentItems);
    if (initialValue && ![...selectEl.options].some(option => option.value === initialValue)) {
      const fallbackText = preservedLabel || previous.sessionId || previous.termId || initialValue;
      const item = {
        value: initialValue,
        sessionId: previous.sessionId || '',
        termId: previous.termId || '',
        unavailable: liveOnly,
        label: fallbackText,
        cwd: previous.cwd || '',
        cli: previous.cli || '',
        accountId: previous.accountId || '',
        optionText: fallbackText,
      };
      sessionMap.set(initialValue, item);
      const stale = new Option(`기존 연결 · ${fallbackText}`, initialValue);
      stale.disabled = liveOnly;
      selectEl.append(stale);
    }
    selectEl.value = initialValue || '';
  };

  const agentTag = (ag) => ({ codex: 'Codex', claude: 'Claude', agy: 'AGY' }[ag] || ag || 'CLI');
  const liveTerms = (state.terms || []).filter(t => !isEphemeralTerm(t) && (liveOnly ? scheduleLiveTerm(t) : t.exited === null && ['codex', 'claude', 'agy'].includes(t.agent)));
  const recentList = liveOnly ? [] : visibleRecentSessions().filter(r => !isProjectSubRecent(r) && (r.structured || ['codex', 'claude', 'agy'].includes(r.agent || 'claude')));

  const makeTermItem = (t) => {
    const sid = t.sessionId || '';
    const value = liveOnly ? JSON.stringify([String(t.id),sid]) : sid ? `sid:${sid}` : `term:${t.id}`;
    const lbl = termLabel(t);
    const st = termStateOf(t) === 'busy' ? '실행 중' : '대기';
    const dir = t.cwd ? base(t.cwd) : '';
    return {
      value,
      sessionId: sid,
      termId: String(t.id),
      label: lbl,
      cwd: t.cwd || '',
      cli: t.agent || '',
      accountId: t.accountId || t.account?.id || 'default',
      accountLabel: t.account?.label || '기본 계정',
      optionText: `[${st}] ${lbl} · ${agentTag(t.agent)}${dir ? ` · ${dir}` : ''}`,
    };
  };
  const makeRecentItem = (r) => {
    const sid = r.sessionId;
    const lbl = sessionLabel(r);
    const ag = r.agent || 'claude';
    const dir = r.cwd ? base(r.cwd) : '';
    return {
      value: `sid:${sid}`,
      sessionId: sid,
      termId: '',
      label: lbl,
      cwd: r.cwd || '',
      cli: ag,
      accountId: r.accountId || '',
      structured: !!r.structured,
      optionText: `${lbl} · ${agentTag(ag)}${dir ? ` · ${dir}` : ''}`,
    };
  };

  // General sessions dropdown
  const genLive = liveTerms.filter(t => !t.projectTask).map(makeTermItem);
  const genLiveSids = new Set(genLive.map(x => x.sessionId).filter(Boolean));
  const genRecent = recentList.filter(r => !genLiveSids.has(r.sessionId)).slice(0, 30).map(makeRecentItem);
  const prevKey = liveOnly && (previous.sessionId || previous.termId)
    ? JSON.stringify([String(previous.termId || ''),previous.sessionId || ''])
    : previous.sessionId ? `sid:${previous.sessionId}` : (previous.termId ? `term:${previous.termId}` : '');
  buildSessionPicker(sessionPick, {
    liveItems: genLive,
    recentItems: genRecent,
    emptyLabel: '새 세션으로 실행 (작업 폴더 지정)',
    initialValue: !previous.projectId ? prevKey : '',
    preservedLabel: !previous.projectId ? (previous.sessionLabel || '') : '',
  });

  const populateProjectSessions = (initialValue = '') => {
    const pj = selectedProject();
    if (!pj) {
      buildSessionPicker(projectSessionPick, { liveItems: [], recentItems: [], emptyLabel: '새 세션으로 실행 (기본)' });
      return;
    }
    const tasks = pj.tasks || [];
    const belongs = task => !task || task.version === version.value;
    const pjLive = liveTerms.filter(t => projectOfTerm(t)?.id === pj.id
      && belongs(tasks.find(task => task.id === t.projectTask?.taskId))).map(makeTermItem);
    const pjLiveSids = new Set(pjLive.map(x => x.sessionId).filter(Boolean));
    const pjRecent = [];
    for (const sid of liveOnly ? [] : (pj.sessionIds || [])) {
      if (pjLiveSids.has(sid) || !belongs(tasks.find(task=>task.sessionId===sid))) continue;
      const r = recentSession(sid);
      if (r) pjRecent.push(makeRecentItem(r));
      else pjRecent.push({
        value: `sid:${sid}`,
        sessionId: sid,
        termId: '',
        label: sid.slice(0, 8),
        cwd: pj.cwd || '',
        cli: '',
        accountId: '',
        optionText: `세션 ${sid.slice(0, 8)}`,
      });
    }
    buildSessionPicker(projectSessionPick, {
      liveItems: pjLive,
      recentItems: pjRecent.slice(0, 30),
      emptyLabel: '이어갈 세션 선택',
      initialValue,
      preservedLabel: previous.projectId === pj.id ? (previous.sessionLabel || '') : '',
    });
  };

  const tasks = (current) => {
    const choices = (selectedProject()?.tasks || []).filter(task => task.version === version.value);
    fill(taskId, [['', '작업 선택'], ...choices.map(task => [task.id, task.title])], current);
  };
  const versions = (current, task) => {
    const choices = selectedProject()?.versions || [];
    fill(version, [['', '버전 선택'], ...choices.map(item => [item.number, item.number])],
      current ?? (choices.length === 1 ? choices[0].number : ''));
    tasks(task);
  };

  const recentCwds = [...new Set([
    ...(state.terms || []).map(t => t.cwd),
    ...(state.recent || []).map(r => r.cwd),
  ].filter(Boolean))].slice(0, 15);
  const cwdList = $('#schCwdList', form);
  if (cwdList) cwdList.replaceChildren(...recentCwds.map(dir => Object.assign(document.createElement('option'), { value: dir })));
  cwd.value = previous.cwd || recentCwds[0] || '';

  let hasPickedSession = false;
  let newFolder = cwd.value;
  cwd.addEventListener('input',()=>{if (!hasPickedSession) newFolder = cwd.value;});
  const applyPickedSession = (pickEl, hintEl) => {
    const picked = sessionMap.get(pickEl.value);
    if (liveOnly && mode === 'session') {
      cwd.readOnly = pickBtn.disabled = Boolean(picked);
      if (!picked) cwd.value = newFolder;
    }
    const temporary = cli.querySelector('[data-session-cli]');
    if (temporary && temporary.value !== picked?.cli) temporary.remove();
    if (picked?.structured && !supportedCliIds.has(picked.cli) && !temporary?.isConnected) {
      const option = new Option(agentTag(picked.cli), picked.cli);
      option.dataset.sessionCli = 'true';
      cli.add(option);
    }
    cli.disabled = Boolean(picked?.structured || (picked?.cli && supportedCliIds.has(picked.cli)));
    accountId.disabled = Boolean(picked?.termId || picked?.structured);
    if (!picked) {
      if (hasPickedSession) accounts('default');
      hasPickedSession = false;
      models(previous.model);
      if (hintEl) {
        hintEl.hidden = !liveOnly && (mode !== 'project' || projectMode.value !== 'new');
        hintEl.textContent = liveOnly && (mode === 'session' || projectSessionPick.required)
          ? '기존 세션은 열려 있는 Codex, Claude 또는 Antigravity 세션만 연결할 수 있습니다.'
          : projectMode.value==='card' ? '선택한 카드로 새 세션을 실행합니다.'
          : '프로젝트 폴더에서 새 세션을 실행합니다. 보드에는 카드를 추가하지 않습니다.';
      }
      return;
    }
    hasPickedSession = true;
    if (mode === 'session' && picked.cwd) cwd.value = picked.cwd;
    if (picked.structured) {
      cli.value = picked.cli;
      accountId.replaceChildren(new Option('대화 설정 사용', picked.accountId || 'default'));
      models('', true);
    } else if (picked.cli && supportedCliIds.has(picked.cli)) {
      cli.value = picked.cli;
      accounts(picked.accountId || (previous.sessionId === picked.sessionId ? previous.accountId : '') || 'default');
    }
    if (hintEl) {
      hintEl.hidden = false;
      const policy = picked.unavailable ? '이전 연결을 사용할 수 없습니다. 열린 세션을 선택하거나 새 세션으로 변경하세요.'
        : liveOnly ? '선택한 터미널에만 전달합니다. 닫히면 실행되지 않으므로 다른 열린 세션을 다시 선택하세요.'
        : picked.structured ? '대화에 저장된 설정으로 이어갑니다.'
        : picked.termId && !picked.sessionId ? '터미널이 닫히면 이어갈 대화가 없어 실행이 실패합니다.'
        : picked.termId ? '실행 중이면 기다리고 창이 닫히면 대화를 재개합니다.'
        : '이전 대화를 재개합니다. 계정을 선택할 수 있습니다.';
      hintEl.textContent = [picked.label, picked.cwd, agentTag(picked.cli), picked.accountLabel || accountId.selectedOptions[0]?.text, policy].filter(Boolean).join(' · ');
    }
  };

  const syncMode = () => {
    const isProj = mode === 'project';
    const isApp = mode === 'app';
    sessionPane.hidden = mode !== 'session';
    projectPane.hidden = !isProj;
    $('[data-sch-pane="app"]', form).hidden = !isApp;
    $('[data-sch-cli]', form).hidden = isApp;
    sessionPick.disabled = cwd.disabled = mode !== 'session';
    cwd.required = mode === 'session';
    projectId.required = isProj;
    projectId.disabled = !isProj;
    version.required = isProj;
    version.disabled = !isProj;
    projectMode.disabled = !isProj;
    taskId.required = isProj && ['card','both'].includes(projectMode.value);
    projectSessionPick.required = isProj && ['session','both'].includes(projectMode.value);
    for (const select of [taskId,projectSessionPick]) {
      select.closest('label').hidden = select.disabled = !select.required;
      if (isProj && select.disabled) select.value = '';
    }
    cli.disabled = accountId.disabled = prompt.disabled = referenceDirs.disabled = isApp;
    prompt.required = !isApp;
    prompt.closest('label').hidden = referenceDirs.closest('label').hidden = isApp;
    appId.disabled = appActionId.disabled = !isApp;
    appId.required = appActionId.required = isApp;
    for (const btn of modeBtns) {
      const active=btn.dataset.schMode===mode;
      btn.classList.toggle('on',active);
      btn.setAttribute('aria-pressed',String(active));
    }
    if (isProj) applyPickedSession(projectSessionPick, projSessionHint);
    else if (mode === 'session') applyPickedSession(sessionPick, sessionHint);
    else models();
  };
  projectMode.onchange = syncMode;
  for (const btn of modeBtns) btn.onclick = () => { mode = btn.dataset.schMode; syncMode(); };
  const pickBtn = $('[data-sch-pick-cwd]', form);
  if (pickBtn) pickBtn.onclick = async () => {
    if (typeof pickNativeFolder === 'function') {
      const picked = await pickNativeFolder({ title: '스케줄 작업 폴더 선택', defaultPath: cwd.value.trim() || undefined });
      if (picked) { cwd.value = picked; cwd.dispatchEvent(new Event('input',{bubbles:true})); return; }
    }
    if (typeof openFolderPickerDialog === 'function') {
      openFolderPickerDialog(cwd.value.trim(), (chosen) => { if (chosen) {cwd.value = chosen; cwd.dispatchEvent(new Event('input',{bubbles:true}));} });
    }
  };

  fill(projectId, [['', '프로젝트 선택'], ...projects.map(item => [item.id, item.name])],
    previous.projectId ?? (projects.length === 1 ? projects[0].id : ''));
  versions(previous.version, previous.taskId || '');
  populateProjectSessions(previous.projectId ? prevKey : '');
  const cliLabel = item => {
    const baseName = item.label || ({ codex: 'Codex', claude: 'Claude', agy: 'Antigravity' }[item.id] || item.id);
    return item.available === false ? `${baseName} (실행기 비활성)` : baseName;
  };
  fill(cli, capabilities.map(item => [item.id, cliLabel(item)]), previous.cli);
  function appInfo() {
    const action = apps.find(a=>a.id===appId.value)?.actions?.find(a=>a.id===appActionId.value);
    const text = !action ? '예약할 앱과 동작을 선택하세요.'
      : [action.kind==='local' ? '앱에 저장된 로컬 LLM · ' + action.model : action.kind==='command' ? '앱 명령 실행' : '앱에 저장된 동작 실행',
        action.inputs?.length ? '앱 기본값 사용 · ' + action.inputs.join(', ') : action.inputs ? '추가 입력 없음' : '앱에 저장된 기본값을 사용합니다.'].join(' · ');
    $('[data-sch-app-info]',form).textContent=text;
  }
  appActionId.onchange=appInfo;
  const appActions = current => {
    const selected = apps.find(app => app.id === appId.value);
    const choices = selected?.actions || [];
    fill(appActionId, [['', '실행 동작 선택'], ...choices.map(action => [action.id, action.label])],
      current ?? (choices.length === 1 ? choices[0].id : ''));
    appInfo();
  };
  fill(appId, [['', '앱 선택'], ...apps.map(app => [app.id, app.name])], previous.appId || '');
  appActions(previous.actionId);
  appId.onchange = () => appActions();
  accounts(previous.accountId);
  referenceDirs.value = (previous.referenceDirs || []).join('\n');
  projectId.onchange = () => { versions(); populateProjectSessions(''); applyPickedSession(projectSessionPick, projSessionHint); };
  version.onchange = () => {tasks('');populateProjectSessions('');applyPickedSession(projectSessionPick,projSessionHint);};
  cli.onchange = () => { backup.value=''; accounts(); };
  accountId.onchange = () => {
    backup.value=''; models();
    const pick = sessionMap.get((mode==='session'?sessionPick:projectSessionPick).value);
    if (pick && !pick.termId && !pick.structured) {
      const hint = mode==='session'?sessionHint:projSessionHint;
      hint.textContent=[pick.label,pick.cwd,agentTag(pick.cli),accountId.selectedOptions[0]?.text,'이전 대화를 재개합니다.'].filter(Boolean).join(' · ');
    }
  };
  sessionPick.onchange = () => applyPickedSession(sessionPick, sessionHint);
  projectSessionPick.onchange = () => applyPickedSession(projectSessionPick, projSessionHint);
  syncMode();

  return () => {
    if (mode === 'app') return { appId: appId.value, actionId: appActionId.value };
    const activePick = mode === 'project' ? sessionMap.get(projectSessionPick.value) : sessionMap.get(sessionPick.value);
    const sameCli = previous.cli === cli.value && (!liveOnly || !activePick || activePick.value===prevKey);
    const sessionFields = activePick
      ? {
        ...(activePick.sessionId ? { sessionId: activePick.sessionId } : {}),
        ...(activePick.termId ? { termId: activePick.termId } : {}),
        ...(activePick.label ? { sessionLabel: activePick.label.slice(0, 140) } : {}),
      }
      : {};
    return {
      ...(mode === 'project'
        ? { projectId: projectId.value, version: version.value, taskId: taskId.value || null }
        : { cwd: cwd.value.trim() }),
      ...sessionFields,
      cli: activePick?.structured ? activePick.cli : cli.value,
      ...(!activePick && !backup.disabled && backup.value ? {fallbackAccountId:backup.value} : {}),
      accountId: activePick?.structured || activePick?.termId ? (activePick.accountId || accountId.value) : accountId.value,
      referenceDirs: referenceDirs.value.split(/\r?\n/).map(path => path.trim()).filter(Boolean),
      model: !activePick && cli.value === 'local' ? localModel.value : sameCli ? previous.model : undefined,
      effort: sameCli ? previous.effort : undefined,
    };
  };
}
