function mountTaskVerification(host, project, task) {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const endpoint = '/api/projects/behavior-verification';
  host.innerHTML = `<div class="drw-lbl">사용자 동작 검증</div>
    <div data-behavior-runs></div><p role="status" class="ums" data-behavior-status></p>
    ${local ? `<details><summary>새 동작 검증</summary>
      <form class="review-controls">
        <label>기대 동작<input name="behavior" required maxlength="500" placeholder="저장 후 새로고침해도 값이 유지됨"></label>
        <label>프로젝트의 테스트 파일<input name="path" required maxlength="260" placeholder="tests/save.test.js"></label>
        <button class="btn-sm" type="submit">검증 실행</button>
      </form></details>` : ''}`;
  const items = $('[data-behavior-runs]', host), status = $('[data-behavior-status]', host);
  const form = $('form', host);
  let running = false;
  const label = run => ({ pass: '통과', fail: '실패', running: '실행 중', unknown: '확인 불가' })[run.status];
  async function load() {
    const { runs } = await api(endpoint + '?' + new URLSearchParams({ project, task }), { requireOk: true });
    if (!host.isConnected) return;
    const latest = runs.filter((run, i) => runs.findIndex(row => row.group === run.group) === i);
    if (!running && latest.some(run => run.status === 'running')) setTimeout(() => {
      if (host.isConnected) void load().catch(error => { status.textContent = error.message; });
    }, 2500);
    items.innerHTML = latest.map(run => `<div class="chat-work-observations">
      <strong>${esc(run.criteria.behavior)}</strong> <span class="badge ${run.status === 'pass' ? 'ok' : run.status === 'fail' ? 'lim' : 'warn'}">${label(run)}</span>
      ${local && run.status !== 'running' ? `<button type="button" class="ghost btn-sm" data-behavior-repeat="${esc(run.id)}">같은 검증 실행</button>` : ''}
      ${run.status === 'fail' ? `<button type="button" class="ghost btn-sm" data-behavior-fix="${esc(run.id)}">이 실패 수정 요청</button>` : ''}
      ${run.status === 'fail' && run.evidence?.failedChecks?.length ? `<ul>${run.evidence.failedChecks.map(name => `<li>${esc(name)}</li>`).join('')}</ul>` : ''}
      <details><summary>검증 실행 이력</summary>${runs.filter(row => row.group === run.group && row.status !== 'running').map(row =>
        `<p>${esc(new Date(row.createdAt).toLocaleString(uiLocale()))} · ${label(row)} · <code title="${esc(row.version)}">${esc(row.path)}</code></p>
          ${row.evidence?.summary ? `<pre class="mdpre">${esc(row.evidence.summary)}</pre>` : ''}`).join('')}</details></div>`).join('');
    for (const button of items.querySelectorAll('[data-behavior-fix]')) {
      const run = latest.find(row => row.id === button.dataset.behaviorFix);
      button.onclick = () => {
        const input = host.closest('.drw-panel')?.querySelector('#subChatIn') || document.getElementById('subChatIn');
        if (!input) return;
        input.value = [input.value, `실패한 사용자 동작을 수정해 주세요.\n기대 동작: ${run.criteria.behavior}\n검증 파일: ${run.path}`,
          ...(run.evidence?.failedChecks || [])].filter(Boolean).join('\n\n');
        input.focus();
      };
    }
  }
  async function execute(input) {
    if (running) return;
    running = true;
    if (form) $('button', form).disabled = true;
    status.textContent = '검증 실행 중…';
    try {
      await api(endpoint, { method: 'POST', requireOk: true, body: { project, task, ...input } });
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
    if (button) void execute({ previousId: button.dataset.behaviorRepeat });
  };
  if (form) form.onsubmit = event => {
    event.preventDefault();
    void execute(Object.fromEntries(new FormData(form)));
  };
  void load().catch(error => { status.textContent = error.message; });
}
