'use strict';

function openChatTerminalControls(term, id, addTrace, diagnose = false) {
  if (!id) { toast('이 대화에 연결된 터미널이 없습니다.'); return; }
  const controls = [['up', '↑'], ['down', '↓'], ['left', '←'], ['right', '→'],
    ['tab', 'Tab'], ['enter', 'Enter'], ['esc', 'Esc'], ['ctrl+c', 'Ctrl+C']];
  const gen = viewGen;
  const drawer = openDrawer({ title: diagnose ? '전송 원인 추적' : '터미널 조작', focus: true,
    bodyHTML: `<strong data-control-target>${esc(term ? termLabel(term) : "터미널")} · t:${esc(id)}</strong><p role="status" data-terminal-control-status></p>
      ${diagnose ? '<p>최근 채팅 입력의 전달 단계를 확인합니다.</p><ol data-delivery-steps></ol><button type="button" class="btn-sm" data-trace-quote disabled>이 내역을 채팅에 넣기</button>'
        : `<div class="review-controls" data-key-controls>${controls.map(([key, label]) =>
          `<button type="button" class="btn-sm" disabled data-terminal-key="${key}">${label}</button>`).join('')}</div>
          <pre class="mdpre" data-terminal-tail aria-label="최근 터미널 화면"></pre>`}
      <button type="button" class="ghost btn-sm" data-terminal-control-refresh>연결 다시 확인</button>
      ${!diagnose && addTrace ? '<button type="button" class="ghost btn-sm" data-terminal-trace aria-label="마지막 전송 확인 · 전송 원인 추적">마지막 전송 확인</button>' : ''}` });
  $('[data-terminal-trace]', drawer)?.addEventListener('click', () => {
    drawer.close();
    openChatTerminalControls(term, id, addTrace, true);
  });
  const status = $('[data-terminal-control-status]', drawer);
  const query = new URLSearchParams({ id, lines: '15' });
  const label = { received: 'Hub 접수', 'terminal-found': '터미널 확인', 'workspace-ok': '작업 폴더 확인',
    'pty-write': '터미널 입력 전달', 'pty-submit': 'CLI에 제출', 'cli-confirmed': 'CLI 접수 확인',
    accepted: '요청 처리', queued: '전송 대기열 등록', blocked: '전달 확인 필요' };
  let traceText = '';
  const summary = row => row.steps.map(item => (label[item.step] || item.step) +
    (item.code ? ` (${item.code})` : '')).join(' → ') + (row.outputObserved ? ' · 이후 터미널 출력 있음' : '');
  let ticket = 0, sending = false, startedAt = term?.startedAt;
  const keys = drawer.querySelectorAll('[data-terminal-key]');
  function lock(value) { keys.forEach(button => { button.disabled = value; }); }
  async function load(beforeSend = false) {
    const seq = ++ticket;
    lock(true);
    status.textContent = '연결 확인 중…';
    if (diagnose) {
      const { rows } = await api('/api/term/send-trace?' + query, { requireOk: true });
      if (!drawer.isConnected) return;
      const client = (typeof clientIncidents === 'undefined' ? [] : clientIncidents)
        .filter(row => (!row.id || row.id === String(id)) && Date.now() - row.at < 900000).slice(0, 10)
        .map(row => new Date(row.at).toLocaleTimeString(uiLocale()) + ' · ' + row.kind + ' · ' + row.detail);
      $('[data-delivery-steps]', drawer).innerHTML = rows.map(row =>
        `<li><time>${esc(new Date(row.at).toLocaleTimeString(uiLocale()))}</time>
          ${esc(summary(row))}</li>`).join('') + client.map(line => '<li>' + esc(line) + '</li>').join('');
      traceText = [...rows.slice(0, 5).map(summary), ...client].join('\n');
      $('[data-trace-quote]', drawer).disabled = !traceText;
      status.textContent = rows.length || client.length ? '' : '기록된 요청이 없습니다.';
      return;
    }
    const current = await api('/api/term/read?' + query, { requireOk: true });
    if (!drawer.isConnected || seq !== ticket) return false;
    if (gen !== viewGen || (startedAt && current.startedAt !== startedAt) ||
        (current.id != null && String(current.id) !== String(id))) throw new Error('연결된 터미널이 바뀌었습니다. 대화에서 다시 열어 주세요.');
    startedAt ??= current.startedAt;
    $('[data-terminal-tail]', drawer).textContent = (current.lines || []).join('\n');
    const ready = current.exited === null;
    lock(beforeSend || !ready);
    status.textContent = ready ? '터미널 연결됨' : '이 터미널이 종료되었습니다.';
    return ready;
  }
  const refresh = () => { if (!sending) load().catch(error => { if (drawer.isConnected) status.textContent = error.message; }); };
  $('[data-terminal-control-refresh]', drawer).onclick = refresh;
  $('[data-trace-quote]', drawer)?.addEventListener('click', () => {
    if (traceText) { drawer.close(); addTrace('[터미널 전송 내역]\n' + traceText); }
  });
  drawer.onclick = async event => {
    const key = event.target.closest('[data-terminal-key]');
    if (!key || key.disabled || sending) return;
    if (key.dataset.terminalKey === 'ctrl+c' && !await confirmHubMessage('현재 터미널 작업을 중단할까요?')) return;
    sending = true;
    try {
      if (!await load(true)) return;
      status.textContent = '키 입력 전달 중…';
      await api('/api/term/send', { method: 'POST', requireOk: true,
        body: { id, keys: [key.dataset.terminalKey], expectedStartedAt: startedAt } });
      if (await load()) status.textContent = '터미널에 키를 전달했습니다.';
    } catch (error) { status.textContent = error.message; }
    finally { sending = false; }
  };
  void refresh();
}
