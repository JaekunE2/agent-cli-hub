function projectProofLabel(status) {
  const label = {pass:'통과',fail:'실패',unknown:'미확인',running:'실행 중'}[status];
  return label ? '동작 검증 · ' + label : '';
}
function mountTaskVerification(host, project, task) {
  const area = host.closest('.drw-panel');
  const version = project.scope?.version;
  const context = {projectVersion:task.version || '', taskStartedAt:task.lastRun?.startedAt || 0,
    attempt:task.lastRun?.apiAttemptId || task.lastRun?.fileRunId || task.lastRun?.termId || '',
    versionCreatedAt:version?.createdAt || 0, completedCommit:version?.completedCommit || ''};
  const run = context.taskStartedAt && new Date(context.taskStartedAt).toLocaleString(uiLocale());
  const label = [task.title,context.projectVersion ? `v${context.projectVersion}` : '기본 작업',run || '시작 시각 없음'].join(' · ');
  const ready = mountBehaviorVerification(host,'/api/projects/behavior-verification',{project:project.id,task:task.id},null,label,context);
  const evidence = area?.querySelector('[data-open-evidence]');
  host.openEvidence = async () => {
    await ready;
    if (!host.isConnected) return;
    const target = host.querySelector('[data-behavior-runs] details') || host.querySelector('[data-new-behavior]');
    if (target) {
      target.open = true;
      target.querySelector('summary').focus();
    } else host.scrollIntoView({block:'nearest'});
  };
  if (evidence) evidence.onclick = host.openEvidence;
}
function openSessionVerification(sid, scheduleRunId) {
  if (!sid) { toast('대화가 연결된 후 검증을 열 수 있습니다.'); return; }
  const drawer = openDrawer({ title: '동작 검증', focus: true, bodyHTML: '<section data-session-verification></section>' });
  const scope = scheduleRunId ? { sid, scheduleRunId } : { sid };
  mountBehaviorVerification($('[data-session-verification]', drawer), '/api/transcript/behavior-verification', scope);
}

function bindVerificationInput(form, scope, isRunning) {
  const picker = $('[data-test-options]',form);
  const path = form.elements.path;
  const field = form.elements.behavior;
  const note = $('[data-path-feedback]',form);
  const submit = $('button',form);
  const details = form.closest('details');
  let files = [], revision = 0, timer;
  const notify = (text,valid=false) => {
    note.textContent = text;
    path.setCustomValidity(valid ? '' : text);
    submit.disabled = !valid || !field.value.trim() || isRunning();
  };
  function check() {
    clearTimeout(timer);
    const token = ++revision;
    const file = path.value.replaceAll('\\','/');
    if (!file) return notify('먼저 테스트 파일을 선택하거나 경로를 입력하세요.');
    if (!/\.test\.[cm]?js$/i.test(file) || /(?:^\/|:|[\x00-\x1f])/.test(file)) {
      return notify('작업 폴더 안의 .test.js, .test.cjs, .test.mjs 상대 경로만 지원합니다.');
    }
    if (files.includes(file)) return notify('테스트 파일 확인됨',true);
    notify('파일 확인 중…');
    timer = setTimeout(async () => {
      if (!form.isConnected) return;
      try {
        const r = await previewRequest({...scope,op:'test-files',path:file});
        if (token !== revision) return;
        const found = r.valid || r.files?.includes(file);
        if (found) notify('테스트 파일 확인됨',true);
        else if (Array.isArray(r.files) && (r.files.length >= 100 || !/^(?:(?:test|tests)\/)?[^/]+$/.test(file))) {
          notify('목록 밖의 경로입니다. 실행 직전에 한 번 더 확인합니다.',true);
        } else notify('작업 폴더에서 테스트 파일을 찾지 못했습니다.');
      } catch(e) { if (token === revision) notify(e.message); }
    },250);
  }
  field.oninput = () => { submit.disabled = isRunning() || !field.value.trim() || !path.validity.valid; };
  path.oninput = () => { picker.value = ''; check(); };
  picker.onchange = () => {
    path.value = picker.value;
    path.parentElement.hidden = !!picker.value;
    if (!picker.value) path.focus();
    check();
  };
  details.ontoggle = async () => {
    if (!details.open) return;
    check();
    try {
      const result = await previewRequest({...scope,op:'test-files'});
      if (!form.isConnected || !details.open) return;
      files = result.files || [];
      picker.replaceChildren(new Option('직접 입력',''),...files.map(file=>new Option(file,file)));
      picker.value = files.includes(path.value) ? path.value : '';
      picker.parentElement.hidden = files.length === 0;
      path.parentElement.hidden = !!picker.value;
      check();
    } catch {
      picker.parentElement.hidden = true;
      path.parentElement.hidden = false;
    }
  };
  return check;
}

function mountBehaviorVerification(host, endpoint, scope, selectedRun, title, taskScope) {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  host.innerHTML = `<div class="drw-lbl">사용자 동작 검증</div>
    ${taskScope ? '<strong data-behavior-scope>'+esc(title)+'</strong><span class="ums" data-behavior-summary></span> <span class="badge" data-evidence-tier hidden></span><span class="ums" data-completion-warning hidden>완료 문구에 대응하는 검증 통과 기록이 없습니다.</span>' : ''}
    ${local ? `<div class="review-controls"><button type="button" class="btn-sm" data-preview-lab>화면 실행 및 검증</button>
      <button type="button" class="btn-sm" data-screen-history hidden>화면 검증 기록</button></div>
      <p class="ums">화면 실행은 PC·모바일에서 보이는 결과를 확인합니다. 화면 결과 저장을 켜면 검증 기록에 남습니다.</p>
      <p class="ums">반복 검증은 테스트 파일을 실행합니다. 최근 결과에서 같은 검증을 다시 실행할 수 있습니다.</p>
      <details data-new-behavior><summary>새 동작 검증</summary>
      <p class="ums">작업 폴더에 있는 .test.js, .test.cjs 또는 .test.mjs 파일을 실행하면 기록이 추가됩니다. 기대 동작은 기록 제목이며 실제 판정은 테스트 코드가 합니다.</p>
      <form class="review-controls">
        <label hidden>테스트 파일 선택<select data-test-options></select></label>
        <label>작업 폴더의 테스트 파일<input name="path" required maxlength="260" placeholder="tests/save.test.js"></label>
        <span class="ums" role="status" data-path-feedback></span>
        <label>기대 동작 (기록 제목)<input name="behavior" required maxlength="500" placeholder="저장 후 새로고침해도 값이 유지됨"></label>
        <button class="btn-sm" type="submit" disabled>검증 실행</button>
      </form></details>` : '<p class="ums">Hub가 설치된 PC에서 검증을 실행하세요. 여기서는 테스트 이력을 확인할 수 있습니다.</p>'}
    <details class="behavior-help"><summary>기록은 언제 추가되나요?</summary>
      <p>앱이나 대화를 열거나 일반 작업을 완료해도 검증 기록은 생기지 않습니다. 검증 실행을 누르면 테스트를 시작하고 통과·실패·확인 불가로 표시합니다.</p>
      <p>같은 검증 실행을 누르면 기존 항목의 실행 이력에 쌓입니다. 파일이나 작업 폴더를 바꿨다면 새 동작 검증으로 등록하세요.</p>
      ${scope.appId ? '<p>이 앱의 작업 폴더에서 실행한 검증만 표시합니다. 다른 앱의 기록과 섞이지 않습니다.</p>' :
        scope.project ? '<p>현재 프로젝트 카드에 연결된 테스트 이력을 표시합니다.</p>' :
        '<p>세션 실행 후 자동 검증을 설정한 예약은 세션 작업에 성공한 뒤 테스트를 실행합니다.</p>'}
    </details>
    <p role="status" class="ums" data-behavior-status></p><div data-behavior-runs></div>`;
  if (local) {
    const button = $('[data-preview-lab]', host);
    const history = $('[data-screen-history]',host);
    const term = scope.sid && !scope.scheduleRunId && state.terms?.find(t =>
      t.sessionId === scope.sid && t.exited === null && t.startedAt && !t.remoteRun);
    const screenScope = term ? {term:term.id, startedAt:term.startedAt, linkedSid:scope.sid} : scope;
    const refresh = async () => {
      if (!host.isConnected || typeof previewRequest !== 'function') return;
      try {
        const {reports,total,resumable} = await previewRequest({...screenScope,op:'history'});
        const latest = reports?.[0];
        history.hidden = !latest && !resumable?.length;
        if (resumable?.length) history.textContent='미리보기 이어서 열기';
        else if (latest) history.textContent = '화면 검증 기록' + ' (' + (total ?? reports.length) + ') · ' + (latest.videoOnly ? '녹화' : latest.passed ? '통과' : '실패');
      } catch { history.hidden = true; }
    };
    if (typeof openPreviewLab === 'function') {
      button.onclick = () => openPreviewLab(screenScope, [], null, null, {onClose:refresh, title});
      history.onclick = () => openPreviewLab(screenScope, [], null, null, {onClose:refresh, history:true, title});
      void refresh();
    } else button.remove();
  }
  const items = $('[data-behavior-runs]', host), status = $('[data-behavior-status]', host);
  const form = $('form', host);
  let running = false;
  const check = form && bindVerificationInput(form, scope, () => running);
  const label = run => ({ pass: '통과', fail: '실패', running: '실행 중', unknown: '확인 불가' })[run.status];
  async function load() {
    const { runs, taskScope: current, behavior, evidenceTier, completionWarning } = await api(endpoint + '?' + new URLSearchParams(scope), { requireOk: true });
    if (!host.isConnected) return;
    if (taskScope) {
      if (current && Object.keys(taskScope).some(k => current[k] !== taskScope[k])) {
        items.textContent = '작업 실행 또는 버전이 변경됐습니다. 카드를 다시 여세요.';
        if (form) form.hidden = true;
        return;
      }
      const summary = projectProofLabel(behavior);
      $('[data-behavior-summary]',host).textContent = summary;
      const tier = $('[data-evidence-tier]',host);
      tier.textContent = {prepared:'검증 준비',observed:'결과 보고 · 미검증',verified:'검증 통과'}[evidenceTier] || '';
      tier.hidden = !tier.textContent;
      $('[data-completion-warning]',host).hidden = !completionWarning;
      if (summary && state.sel.id === scope.project) {
        const proof = [...document.querySelectorAll('[data-task] [data-task-proof]')].find(b => b.closest('[data-task]').dataset.task === scope.task);
        if (proof && runs.length) { proof.textContent = summary; proof.hidden = false; }
      }
    }
    const behaviorRuns = runs.filter(run => run.kind === 'behavior');
    const latest = behaviorRuns.filter((run, i) => behaviorRuns.findIndex(row => row.group === run.group) === i);
    if (selectedRun) latest.sort((a,b) => Number(b.scheduleRunId === selectedRun) - Number(a.scheduleRunId === selectedRun));
    if (!running && latest.some(run => run.status === 'running')) setTimeout(() => {
      if (host.isConnected) void load().catch(error => { status.textContent = error.message; });
    }, 2500);
    const older = run => run.workspaceChanged || (taskScope && (run.older || run.createdAt < Math.max(taskScope.taskStartedAt,taskScope.versionCreatedAt)));
    if (taskScope) latest.sort((a,b) => Number(older(a)) - Number(older(b)));
    const expanded = new Set([...items.querySelectorAll('details[open]')].map(d=>d.parentElement.dataset.runGroup));
    const focus = items.contains(document.activeElement) && document.activeElement.closest('[data-run-group]')?.dataset.runGroup;
    items.innerHTML = latest.map(run => `<div class="chat-work-observations" data-run-group="${esc(run.group)}"${older(run) ? ' data-older' : ''}>
      <small class="muted">${selectedRun && run.scheduleRunId === selectedRun ? '선택한 예약 · ' : ''}${run.automatic ? '예약 후 자동 검증' : '테스트 파일'} · ${esc(new Date(run.createdAt).toLocaleString(uiLocale()))}</small><br>
      ${older(run) ? `<small class="ums">${run.workspaceChanged ? '작업 폴더 변경 또는 확인 불가' : '이전 실행'} · 현재 판정 제외</small> ` : ''}
      <strong>${esc(run.criteria.behavior)}</strong> <span class="badge ${older(run) ? '' : run.status === 'pass' ? 'ok' : run.status === 'fail' ? 'lim' : 'warn'}">${label(run)}</span>
      ${run.failureOrigin ? `<span class="badge" data-failure-origin>${run.failureOrigin === 'introduced' ? '이전 통과 후 발생' : '이전부터 실패'}</span>` : ''}
      ${run.workingTree ? `<small class="ums" data-tree-stamp>미커밋 파일 ${esc(run.workingTree.files)}개 · <code>${esc(run.workingTree.fingerprint.slice(0, 10))}</code></small>` : ''}
      ${local && run.status !== 'running' ? `<button type="button" class="ghost btn-sm" data-behavior-repeat="${esc(run.id)}" data-verification-schedule="${esc(run.scheduleRunId || '')}">같은 검증 실행</button>` : ''}
      ${scope.project && run.status === 'fail' ? `<button type="button" class="ghost btn-sm" data-behavior-fix="${esc(run.id)}">이 실패 수정 요청</button>` : ''}
      ${run.status === 'fail' && run.evidence?.failedChecks?.length ? `<ul>${run.evidence.failedChecks.map(name => `<li>${esc(name)}</li>`).join('')}</ul>` : ''}
      <details${expanded.has(run.group) ? ' open' : ''}><summary>검증 실행 이력</summary>${behaviorRuns.filter(row => row.group === run.group && row.status !== 'running').map(row =>
        `<p>${older(row) ? '이전 실행 · ' : ''}${esc(new Date(row.createdAt).toLocaleString(uiLocale()))} · ${label(row)} · ${row.commit ? `<code title="${esc(row.commit)}">${esc(row.commit.slice(0, 8))}</code>` : '작업 폴더 기준'}</p>
          <p><code title="${esc(row.version)}">${esc(row.evidence?.command || row.path)}</code>${Number.isInteger(row.evidence?.exitCode) ? ` · 종료 코드 ${row.evidence.exitCode}` : ''}</p>
          ${row.evidence?.summary ? `<pre class="mdpre">${esc(row.evidence.summary)}</pre>` : ''}`).join('')}</details></div>`).join('');
    if (focus) [...items.children].find(el => el.dataset.runGroup === focus)?.querySelector('summary')?.focus({preventScroll:true});
    if (!latest.length) items.textContent = '아직 테스트 파일 실행 이력이 없습니다.';
    for (const button of items.querySelectorAll('[data-behavior-fix]')) {
      const run = latest.find(row => row.id === button.dataset.behaviorFix);
      button.onclick = () => {
        const drawer = host.closest('.drw-panel');
        const composer = drawer?.querySelector('[data-project-improvement]');
        const input = composer?.querySelector('textarea') || drawer?.querySelector('#subChatIn');
        if (!input) return;
        if (composer) composer.open = true;
        input.value = [input.value, `실패한 사용자 동작을 수정해 주세요.\n기대 동작: ${run.criteria.behavior}\n검증 파일: ${run.path}`,
          ...(run.evidence?.failedChecks || [])].filter(Boolean).join('\n\n');
        input.focus();
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
    }
  }
  async function execute(input) {
    if (running) return;
    running = true;
    if (form) $('button', form).disabled = true;
    status.textContent = '검증 실행 중…';
    try {
      await api(endpoint, { method: 'POST', requireOk: true, body: { ...scope, ...input, ...(taskScope && {taskScope}) } });
      await load();
      status.textContent = '';
      void refreshOverview();
    } catch (error) { status.textContent = error.message; }
    finally {
      running = false;
      if (form) check();
    }
  }
  items.onclick = event => {
    const button = event.target.closest('[data-behavior-repeat]');
    if (button) {
      const scheduleRunId = button.dataset.verificationSchedule;
      void execute({ previousId: button.dataset.behaviorRepeat, ...(scheduleRunId ? { scheduleRunId } : {}) });
    }
  };
  if (form) form.onsubmit = event => {
    event.preventDefault();
    if (!$('button',form).disabled) void execute(Object.fromEntries(new FormData(form)));
  };
  return load().catch(error => {
    if (scope.appId && error.status === 404) {
      host.textContent = '앱 검증을 불러오지 못했습니다. 앱 등록 상태와 Hub 서버 업데이트를 확인하세요.';
    } else status.textContent = error.message;
  });
}

function mountProjectTaskResult(drawer, project, task) {
  const host = drawer.querySelector('[data-project-task-result]');
  if (!host) return;
  host.innerHTML = `<div class="drw-lbl">최근 실행 결과</div>
    <p class="ums" role="status" data-result-state>실행 상태를 확인 중…</p>
    <details data-result-response hidden><summary>최근 응답 보기</summary><pre class="mdpre"></pre></details>
    <div data-result-queue></div>
    <button type="button" class="btn-sm" data-result-changes>변경 파일 보기</button>
    <button type="button" class="btn-sm" data-result-ci>PR · CI 확인</button>
    <button type="button" class="btn-sm" data-result-candidates>후보 비교</button>
    <div data-result-files></div>`;
  const stateLine = host.querySelector('[data-result-state]');
  const response = host.querySelector('[data-result-response]');
  const output = response.querySelector('pre');
  const queue = host.querySelector('[data-result-queue]');
  const changes = host.querySelector('[data-result-changes]');
  host.querySelector('[data-result-ci]').onclick = () => openProjectCi(project.id, task.id);
  host.querySelector('[data-result-candidates]').onclick = () => openProjectCandidates(project.id, task.id);
  const files = host.querySelector('[data-result-files]');
  const url = '/api/projects/task-result?' + new URLSearchParams({ projectId: project.id, taskId: task.id });
  const queueUrl = '/api/term/chat-queue';
  let view, viewScope, changed, loading = false;
  const stage = { planned: '작업 시작 대기', doing: '작업 진행', review: '검토', merge: '병합', done: '완료' };
  const queueState = { queued: '대기', submitting: '전송 중', uncertain: '전송 확인 필요', 'not-sent': '전송하지 못함' };
  const fileState = { A: '추가', M: '수정', D: '삭제', '?': '새 파일', R: '이동' };
  async function load() {
    if (!host.isConnected || loading) return;
    loading = true;
    try {
      const latest = await api(url, { requireOk: true });
      if (!host.isConnected || !latest.stage) return;
      const status = latest.responseReceived ? 'CLI 응답 확인' : stage[latest.stage] || '';
      const verification = latest.verification;
      const check = verification && ({ pass: '통과', fail: '실패', running: '실행 중', unknown: '확인 불가' }[verification.status]);
      const summary = [status, latest.reviewStatus === 'approved' ? '프로젝트 검토 승인' : latest.note,
        check ? `${verification.older ? '이전 실행 검증' : '사용자 동작 검증'} ${check}` : '별도 사용자 동작 검증 기록 없음'].filter(Boolean).join(' · ');
      if (stateLine.textContent !== summary) stateLine.textContent = summary;
      response.hidden = !latest.output;
      if (output.textContent !== (latest.output || '')) output.textContent = latest.output || '';
      if (changed && changed !== String(latest.startedAt || 0)) {
        changed = '';
        files.textContent = '새 실행이 시작됐습니다. 변경 파일을 다시 확인하세요.';
      }
      const scope = latest.termId && latest.startedAt && task.lastSessionId &&
        latest.termId === task.lastRun?.termId && latest.startedAt === task.lastRun.startedAt
        ? { expectedStartedAt: latest.startedAt, expectedSessionId: task.lastSessionId } : null;
      try {
        view = scope ? await api(queueUrl + '?' + new URLSearchParams({ term: latest.termId, ...scope }), { requireOk: true }) : null;
      }
      catch { view = null; }
      viewScope = view && { termId: latest.termId, ...scope };
      if (!host.isConnected) return;
      const pending = (view?.items || []).filter(item => item.projectFollowup);
      const html = pending.length ? `<p class="ums">추가 지시 ${pending.length}건</p><ul>${pending.map(item => `<li>
        <span class="badge">${esc(queueState[item.state] || item.state)}</span> ${esc(item.text)}
        ${item.error ? `<span class="ums">${esc(item.error)}</span>` : ''}
        ${['queued', 'not-sent'].includes(item.state) ? `<button type="button" class="btn-sm" data-result-cancel="${esc(item.id)}">대기 취소</button>` : ''}</li>`).join('')}</ul>` : '';
      if (queue.dataset.html !== html) { queue.innerHTML = html; queue.dataset.html = html; }
    } catch (error) { if (host.isConnected) stateLine.textContent = error.message; }
    finally { loading = false; }
  }
  queue.addEventListener('click', async event => {
    const button = event.target.closest('[data-result-cancel]');
    const item = view?.items?.find(value => value.id === button?.dataset.resultCancel && value.projectFollowup);
    if (!item || button.disabled) return;
    button.disabled = true;
    try {
      await api(queueUrl, { method: 'POST', requireOk: true, body: {
        ...viewScope, id: item.id, action: 'skip', expectedState: item.state, startedAt: item.startedAt, revision: item.revision,
      } });
      await load();
    } catch (error) { toast(error.message, 5000, 'danger'); }
    finally { button.disabled = false; }
  });
  changes.onclick = async () => {
    changes.disabled = true;
    files.textContent = '변경 파일을 확인 중…';
    try {
      const result = await api(url + '&changes=1', { requireOk: true });
      if (!host.isConnected) return;
      changed = String(result.startedAt || 0);
      const heading = { snapshot: '시작·완료 스냅샷 비교', 'working-tree': '현재 작업 폴더의 Git 변경' }[result.source];
      if (!heading) { files.textContent = result.fileError || '이 실행에서 비교할 파일 기록이 아직 없습니다.'; return; }
      files.innerHTML = `<p class="ums">${heading} · ${result.total}개</p>${result.files.length ? `<ul>${result.files.map((file, i) => `<li>
        <span class="badge">${esc(fileState[file.status] || file.status)}</span>
        ${file.status === 'D' || !(result.previewCwd || result.snapshotId) ? `<code>${esc(file.path)}</code>` : `<button type="button" class="ghost btn-sm" data-result-preview="${i}">${esc(file.path)}</button>`}</li>`).join('')}</ul>` : ''}
        ${result.total > result.files.length ? '<p class="ums">앞의 100개 파일을 표시합니다.</p>' : ''}`;
      files.onclick = async event => {
        const button = event.target.closest('[data-result-preview]');
        const file = button && result.files[Number(button.dataset.resultPreview)];
        if (!file) return;
        const path = result.snapshotId ? '/api/projects/task-result-file?' + new URLSearchParams({ projectId: project.id,
          taskId: task.id, run: result.snapshotId, path: file.path }) : '/api/code/preview?' + new URLSearchParams({ cwd: result.previewCwd, path: file.path });
        button.disabled = true;
        try {
          const item = await api(path, { requireOk: true });
          if (host.isConnected) await openArtifact(null, item, hubAuthUrl(`${path}&raw=1`));
        } catch (error) { toast(error.message, 5000, 'danger'); }
        finally { button.disabled = false; }
      };
    } catch (error) { files.textContent = error.message; }
    finally { changes.disabled = false; }
  };
  drawer.addEventListener('project-improvement-updated', () => void load());
  async function poll() {
    await load();
    if (host.isConnected) setTimeout(poll, 3000);
  }
  void poll();
}
