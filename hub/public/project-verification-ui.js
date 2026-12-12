function mountTaskVerification(host, project, task) {
  mountBehaviorVerification(host, '/api/projects/behavior-verification', { project, task });
}

function openSessionVerification(sid, scheduleRunId) {
  if (!sid) { toast('대화가 연결된 후 검증을 열 수 있습니다.'); return; }
  const drawer = openDrawer({ title: '동작 검증', focus: true, bodyHTML: '<section data-session-verification></section>' });
  const scope = scheduleRunId ? { sid, scheduleRunId } : { sid };
  mountBehaviorVerification($('[data-session-verification]', drawer), '/api/transcript/behavior-verification', scope);
}

function mountBehaviorVerification(host, endpoint, scope) {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  host.innerHTML = `<div class="drw-lbl">사용자 동작 검증</div>
    ${local ? `<div class="review-controls"><button type="button" class="btn-sm" data-preview-lab>화면 실행 및 검증</button>
      <button type="button" class="btn-sm" data-screen-history hidden>화면 검증 기록</button></div>
      <p class="ums">화면 결과 저장을 켜고 PC·모바일에서 재생하면 결과가 여기에 남습니다.</p>
      <details data-new-behavior><summary>새 동작 검증</summary>
      <p class="ums">작업 폴더에 있는 .test.js, .test.cjs 또는 .test.mjs 파일을 실행하면 기록이 추가됩니다. 기대 동작은 기록 제목이며 실제 판정은 테스트 코드가 합니다.</p>
      <form class="review-controls">
        <label>기대 동작<input name="behavior" required maxlength="500" placeholder="저장 후 새로고침해도 값이 유지됨"></label>
        <label hidden>테스트 파일 선택<select data-test-options></select></label>
        <label>작업 폴더의 테스트 파일<input name="path" required maxlength="260" placeholder="tests/save.test.js"></label>
        <button class="btn-sm" type="submit">검증 실행</button>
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
        const {reports} = await previewRequest({...screenScope,op:'history'});
        const latest = reports?.[0];
        history.hidden = !latest;
        if (latest) history.textContent = '화면 검증 기록' + ' (' + reports.length + ') · ' + (latest.passed ? '통과' : '실패');
      } catch { history.hidden = true; }
    };
    if (typeof openPreviewLab === 'function') {
      button.onclick = () => openPreviewLab(screenScope, [], null, null, {onClose:refresh});
      history.onclick = () => openPreviewLab(screenScope, [], null, null, {onClose:refresh, history:true});
      void refresh();
    } else button.remove();
  }
  const items = $('[data-behavior-runs]', host), status = $('[data-behavior-status]', host);
  const form = $('form', host);
  if (form) {
    const details = form.closest('details');
    const picker = $('[data-test-options]',form);
    const path = form.elements.path;
    let revision = 0;
    details.ontoggle = async () => {
      const request = ++revision;
      if (!details.open || typeof previewRequest !== 'function') return;
      try {
        const {files} = await previewRequest({...scope,op:'test-files'});
        if (request !== revision || !form.isConnected) return;
        if (!files?.length) {
          picker.parentElement.hidden = true;
          path.parentElement.hidden = false;
          return;
        }
        picker.replaceChildren(new Option('직접 입력',''), ...files.map(file=>new Option(file,file)));
        picker.value = files.includes(path.value) ? path.value : '';
        picker.parentElement.hidden = false;
        path.parentElement.hidden = !!picker.value;
        path.oninput = () => { picker.value = ''; };
        picker.onchange = () => {
          path.value = picker.value;
          path.parentElement.hidden = !!picker.value;
          if (!picker.value) path.focus();
        };
      } catch { picker.parentElement.hidden = true; path.parentElement.hidden = false; }
    };
  }
  let running = false;
  const label = run => ({ pass: '통과', fail: '실패', running: '실행 중', unknown: '확인 불가' })[run.status];
  async function load() {
    const { runs } = await api(endpoint + '?' + new URLSearchParams(scope), { requireOk: true });
    if (!host.isConnected) return;
    const behaviorRuns = runs.filter(run => run.kind === 'behavior');
    const latest = behaviorRuns.filter((run, i) => behaviorRuns.findIndex(row => row.group === run.group) === i);
    if (!running && latest.some(run => run.status === 'running')) setTimeout(() => {
      if (host.isConnected) void load().catch(error => { status.textContent = error.message; });
    }, 2500);
    items.innerHTML = latest.map(run => `<div class="chat-work-observations">
      <small class="muted">${run.automatic ? '예약 후 자동 검증' : '테스트 파일'} · ${esc(new Date(run.createdAt).toLocaleString(uiLocale()))}</small><br>
      <strong>${esc(run.criteria.behavior)}</strong> <span class="badge ${run.status === 'pass' ? 'ok' : run.status === 'fail' ? 'lim' : 'warn'}">${label(run)}</span>
      ${local && run.status !== 'running' ? `<button type="button" class="ghost btn-sm" data-behavior-repeat="${esc(run.id)}" data-verification-schedule="${esc(run.scheduleRunId || '')}">같은 검증 실행</button>` : ''}
      ${scope.project && run.status === 'fail' ? `<button type="button" class="ghost btn-sm" data-behavior-fix="${esc(run.id)}">이 실패 수정 요청</button>` : ''}
      ${run.status === 'fail' && run.evidence?.failedChecks?.length ? `<ul>${run.evidence.failedChecks.map(name => `<li>${esc(name)}</li>`).join('')}</ul>` : ''}
      <details><summary>검증 실행 이력</summary>${behaviorRuns.filter(row => row.group === run.group && row.status !== 'running').map(row =>
        `<p>${esc(new Date(row.createdAt).toLocaleString(uiLocale()))} · ${label(row)} · ${row.commit ? `<code title="${esc(row.commit)}">${esc(row.commit.slice(0, 8))}</code>` : '작업 폴더 기준'}</p>
          <p><code title="${esc(row.version)}">${esc(row.evidence?.command || row.path)}</code>${Number.isInteger(row.evidence?.exitCode) ? ` · 종료 코드 ${row.evidence.exitCode}` : ''}</p>
          ${row.evidence?.summary ? `<pre class="mdpre">${esc(row.evidence.summary)}</pre>` : ''}`).join('')}</details></div>`).join('');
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
      await api(endpoint, { method: 'POST', requireOk: true, body: { ...scope, ...input } });
      await load();
      status.textContent = '';
      void refreshOverview();
    } catch (error) { status.textContent = error.message; }
    finally {
      running = false;
      if (form) $('button', form).disabled = false;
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
    void execute(Object.fromEntries(new FormData(form)));
  };
  void load().catch(error => {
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
  let view, viewTermId, changed, loading = false;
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
      try { view = latest.termId ? await api(queueUrl + '?term=' + encodeURIComponent(latest.termId), { requireOk: true }) : null; }
      catch { view = null; }
      viewTermId = view && latest.termId;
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
    const termId = viewTermId;
    const item = view?.items?.find(value => value.id === button?.dataset.resultCancel && value.projectFollowup);
    if (!item || button.disabled) return;
    button.disabled = true;
    try {
      await api(queueUrl, { method: 'POST', requireOk: true, body: { termId, id: item.id, action: 'skip', expectedState: item.state } });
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
          if (host.isConnected) await openArtifact(null, item, `${path}&raw=1&t=${encodeURIComponent(TOKEN)}`);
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
