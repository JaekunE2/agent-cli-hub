'use strict';

const structuredEndpoint = '/api/structured-chat';
const structuredLabels = { codex: 'Codex', claude: 'Claude', agy: 'Antigravity', cursor: 'Cursor', local: '로컬 LLM' };
const structuredGet = (params, signal) => api(structuredEndpoint + '?' + new URLSearchParams(params), { requireOk: true, signal });
const structuredPost = (body, cursor) => api(structuredEndpoint + (cursor ? '?' + new URLSearchParams(cursor) : ''), { method: 'POST', body, requireOk: true });
const localServerApi = '/api/local-llm/servers';
const localImageFile = /\.(?:apng|png|jpe?g|webp|gif)$/i;
const localPhaseLabels = { history: '세션 기록 불러오는 중', connecting: '모델 연결 중', thinking: '추론 중', responding: '답변 생성 중', tool: '도구 실행 중', retry: '최종 답변 재요청 중' };
const localEffortLabels = { auto: '자동', off: '끄기', on: '켜기', low: '낮음', medium: '보통', high: '높음', xhigh: '매우 높음', max: '최대' };
let stopStructuredChatView = null;
function localRunPreference(value) {
  try {
    if (value) localStorage.setItem('ach.localRunPreference', JSON.stringify(value));
    return value || JSON.parse(localStorage.getItem('ach.localRunPreference') || '{}') || {};
  } catch { return {}; }
}

function structuredMessageTime(ts) {
  if (typeof ts !== 'number' && typeof ts !== 'string') return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  const label = date.toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' });
  return '<time datetime="' + date.toISOString() + '" title="' + esc(date.toLocaleString(uiLocale())) + '">' + esc(label) + '</time>';
}
function structuredMessageDay(ts) {
  if (typeof ts !== 'number' && typeof ts !== 'string') return '';
  const date = new Date(ts);
  return Number.isNaN(date.getTime()) ? '' : date.toDateString();
}
const structuredStatus = {
  working: '작업 중', waiting: '입력 대기', stopping: '중단 요청 중', stopped: '중단됨',
  done: '완료', // 라벨 텍스트를 '완료' 로 지정
  failed: '실패', uncertain: '연결이 종료됐습니다. 최근 작업 결과를 확인하세요.',
};

function openChatHandoff({ target, sessionId, termId }) {
  if (document.querySelector('[data-chat-handoff-dialog]')) return;
  const toApi = target === 'api';
  const dialog = document.createElement('dialog');
  dialog.className = 'pj-dialog';
  dialog.dataset.chatHandoffDialog = '';
  dialog.setAttribute('aria-labelledby', 'handoff-title');
  dialog.innerHTML = `<form>
    <h3 id="handoff-title">${toApi ? 'API로 이어가기' : 'CLI로 이어가기'}</h3>
    <p>같은 작업 폴더와 최근 대화를 새 세션에 이어갑니다.${toApi ? ' 이후 요청에서 선택한 서버에 대화 내용이 전달됩니다.' : ''}</p>
    ${toApi ? '<label>서버<select name="server" required></select></label><label>모델<select name="model" required></select></label>'
      : '<label>CLI<select name="agent" required><option value="codex">Codex</option><option value="claude">Claude Code</option><option value="agy">Antigravity</option></select></label>'}
    <p role="status" data-handoff-status></p>
    <div class="row"><button type="button" class="ghost btn-sm" data-cancel>취소</button>
    <button class="primary btn-sm" type="submit" ${toApi ? 'disabled' : ''}>이어가기</button></div>
  </form>`;
  document.body.append(dialog);
  const form = $('form', dialog), submit = $('button[type=submit]', dialog);
  const notice = $('[data-handoff-status]', dialog);
  const { server, model, agent } = form.elements;
  let pending = false;
  dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  const cancel = $('[data-cancel]', dialog);
  cancel.onclick = () => dialog.close();
  form.onsubmit = async event => {
    event.preventDefault();
    if (pending || submit.disabled) return;
    pending = submit.disabled = cancel.disabled = true;
    try {
      const payload = toApi ? { serverId: server.value, model: model.value } : { agent: agent.value };
      const result = await api('/api/chat/handoff', { method: 'POST', requireOk: true, body: { target, sessionId, termId, ...payload } });
      if (toApi) { dialog.close(); void refreshOverview(); return select({ kind: 'structured', id: result.id }); }
      if (result.term && !state.terms.some(t => String(t.id) === String(result.term.id))) state.terms.push(result.term);
      if (result.deliveryError) throw new Error(result.deliveryError);
      dialog.close();
      openResumedTerm(result.term, { kind: payload.agent, resume: result.convertedSessionId }, 'chat');
    } catch (error) { notice.textContent = error.message; }
    finally { pending = submit.disabled = cancel.disabled = false; }
  };
  dialog.showModal();
  if (toApi) void api(localServerApi, { requireOk: true }).then(({ servers = [] }) => {
    if (!dialog.open) return;
    server.replaceChildren(...servers.map(item => new Option(item.label || item.id, item.id)));
    server.onchange = () => {
      const item = servers.find(entry => entry.id === server.value);
      model.replaceChildren(...(item?.models || []).map(id => new Option(id, id)));
      submit.disabled = !model.value;
    };
    server.onchange();
    if (!servers.length) notice.textContent = '등록된 API 서버가 없습니다.';
  }).catch(error => { notice.textContent = error.message; });
}

async function openRunSettings(chat, button, composer, lockReason, apply) {
  const previous = $('[data-local-run-settings]', composer.parentElement);
  if (previous) { $('[data-run-close]', previous).click(); return; }
  const dialog = document.createElement('section');
  dialog.className = 'chat-me-bar';
  dialog.dataset.localRunSettings = '';
  dialog.id = 'local-run-settings';
  dialog.setAttribute('aria-label', '실행 설정');
  dialog.innerHTML = `<form class="run-settings-inline">
    <label>서버 <select name="server" required disabled></select></label>
    <label>모델 <select name="model" required disabled></select></label>
    <label>추론 성능 <select name="effort" aria-label="추론 성능" required disabled></select></label>
    <button type="button" class="ghost btn-sm" data-run-sandbox>실행 환경</button>
    <button type="button" class="ghost btn-sm" data-run-cli>CLI로 이어가기</button>
    <button type="button" class="ghost btn-sm" data-run-close>취소</button>
    <button type="submit" class="primary btn-sm" disabled>적용</button>
    <p data-run-lock role="status" hidden></p>
    <label><input type="checkbox" name="fullFolderAccess"> 전체 로컬 폴더 접근</label>
    <label>추가 작업 폴더 <textarea name="workspaceDirs" rows="2" placeholder="절대 경로를 한 줄에 하나씩"></textarea></label>
    <p data-run-history hidden>다음 요청부터 기존 대화 기록이 선택한 서버로 전송됩니다.</p>
    <p role="status" data-run-status></p>
  </form>`;
  composer.before(dialog);
  button.setAttribute('aria-expanded', 'true');
  const close = () => {
    dialog.remove();
    button.setAttribute('aria-expanded', 'false');
    button.focus({ preventScroll: true });
  };
  $('[data-run-close]', dialog).onclick = close;
  $('[data-run-sandbox]', dialog).onclick = event => openSandboxDialog(event.currentTarget, chat.id);
  const cli = $('[data-run-cli]', dialog);
  cli.onclick = () => openChatHandoff({ target: 'cli', sessionId: chat.id });
  dialog.onkeydown = event => { if (event.key === 'Escape') { event.preventDefault(); close(); } };
  $('[data-run-close]', dialog).focus({ preventScroll: true });

  const form = $('form', dialog);
  const { server, model, effort, workspaceDirs, fullFolderAccess } = form.elements;
  fullFolderAccess.checked = chat.fullFolderAccess === true;
  workspaceDirs.value = (chat.workspaceDirs || []).join('\n');
  const submit = $('button[type=submit]', form);
  const notice = $('[data-run-status]', form);
  const currentServer = chat.serverId || 'default';
  let servers = [], sequence = 0, ready = false, configured = false, applying = false;
  const lock = $('[data-run-lock]', dialog);
  const updateControls = () => {
    const reason = lockReason();
    lock.hidden = !reason;
    if (lock.textContent !== reason) lock.textContent = reason;
    server.disabled = model.disabled = applying || !!reason || !ready;
    effort.disabled = submit.disabled = applying || !!reason || !configured;
    cli.disabled = fullFolderAccess.disabled = applying || !!reason;
    workspaceDirs.disabled = fullFolderAccess.disabled || fullFolderAccess.checked;
  };
  dialog._syncRunSettings = updateControls;
  const labelEffort = () => {
    const label = localEffortLabels[effort.value] || effort.value;
    effort.title = label ? '현재 선택: ' + label : '';
    effort.setAttribute('aria-label', label ? '추론 성능, 현재 선택 ' + label : '추론 성능');
  };
  updateControls();
  const fill = (select, entries, value) => {
    select.replaceChildren(...entries.map(([id, label]) => new Option(label, id)));
    if (entries.some(([id]) => id === value)) select.value = value;
  };
  const loadEfforts = async () => {
    const seq = ++sequence;
    configured = false;
    updateControls();
    fill(effort, [], '');
    labelEffort();
    notice.textContent = '';
    if (!model.value) return;
    try {
      const query = new URLSearchParams({ server: server.value, model: model.value });
      const data = await api(localServerApi + '?' + query, { requireOk: true });
      if (seq !== sequence || !dialog.isConnected) return;
      fill(effort, data.efforts.map(value => [value, localEffortLabels[value] || value]),
        server.value === currentServer && model.value === chat.account ? chat.effort : 'auto');
      configured = !!effort.value;
      labelEffort();
      updateControls();
    } catch (error) { if (seq === sequence) notice.textContent = error.message; }
  };
  const loadModels = () => {
    const entry = servers.find(item => item.id === server.value);
    fill(model, (entry?.models || []).map(id => [id, id]), server.value === currentServer ? chat.account : '');
    $('[data-run-history]', dialog).hidden = server.value === currentServer;
    void loadEfforts();
  };
  server.onchange = loadModels;
  model.onchange = loadEfforts;
  effort.onchange = labelEffort;
  fullFolderAccess.onchange = updateControls;
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    applying = true;
    updateControls();
    try {
      await apply({ serverId: server.value, account: model.value, effort: effort.value,
        fullFolderAccess: fullFolderAccess.checked,
        ...(!fullFolderAccess.checked ? { workspaceDirs: workspaceDirs.value.split(/\r?\n/).map(value => value.trim()).filter(Boolean) } : {}) });
      close();
    } catch (error) {
      notice.textContent = error.message;
      applying = false;
      updateControls();
    }
  };
  try {
    ({ servers } = await api(localServerApi, { requireOk: true }));
    if (!dialog.isConnected) return;
    fill(server, servers.map(item => [item.id, item.label || item.id]), currentServer);
    ready = !!server.value;
    updateControls();
    loadModels();
  } catch (error) { notice.textContent = error.message; }
}

async function viewStructuredChat({ id, cwd = '', agent = '', group = '' }) {
  const gen = viewGen, view = $('#view');
  setBar('<h2>구조화 채팅</h2>');
  view.innerHTML = '<div class="empty" role="status">대화를 불러오는 중…</div>';
  try {
    if (id) {
      const chat = await structuredGet({ id });
      if (gen === viewGen) mountStructuredChat(view, gen, chat);
      return;
    }
    if (agent === 'local') {
      const { servers = [] } = await api(localServerApi, { requireOk: true });
      if (gen !== viewGen) return;
      const saved = localRunPreference();
      const server = servers.find(item => item.id === saved.serverId && item.models?.length) || servers.find(item => item.models?.length);
      if (!server) {
        setBar('<h2>로컬 LLM 채팅</h2>');
        view.innerHTML = '<div class="empty"><p>로컬 LLM 서버를 등록한 뒤 채팅을 시작하세요.</p><button type="button" class="ghost btn-sm">서버 설정</button></div>';
        $('button', view).onclick = () => select({ kind: 'appearance', focusSection: 'local-llm' });
        return;
      }
      const account = server.models.includes(saved.account) ? saved.account : server.models[0];
      const effort = server.id === saved.serverId && account === saved.account ? saved.effort : undefined;
      const request = { action: 'create', cwd, group, agent, serverId: server.id, account };
      if (effort && effort !== 'auto') {
        const query = new URLSearchParams({ server: server.id, model: account });
        const modelOptions = await api(localServerApi + '?' + query).catch(() => null);
        if (gen !== viewGen) return;
        if (modelOptions?.efforts?.includes(effort)) request.effort = effort;
      }
      const chat = await structuredPost(request);
      void refreshOverview();
      if (gen === viewGen) return select({ kind: 'structured', id: chat.id });
      return;
    }
    const { chats, accounts } = await structuredGet({ agent, ...(group ? { group } : {}) });
    if (gen !== viewGen) return;
    const selectOptions = entries => entries.map(({ id, label }) => `<option value="${esc(id)}">${esc(label)}</option>`).join('');
    const label = structuredLabels[agent] || '에이전트';
    setBar(`<h2>${label} 채팅</h2>`);
    view.innerHTML = `<form class="chat-me-bar" data-structured-start>
      <label class="chat-me-field">실행 계정 <select name="account">${selectOptions(accounts)}</select></label>
      <button class="primary btn-sm" type="submit" ${accounts.length ? '' : 'disabled'}>새 대화</button>
      <label class="chat-me-field">이전 대화 <select name="history"><option value="">대화 선택</option>
        ${selectOptions(chats.map(chat => ({ id: chat.id, label: chat.title || '새 대화' })))}</select></label>
      <span role="status"></span></form>`;
    const form = $('form', view), status = $('[role=status]', form);
    if (!accounts.length) status.textContent = '이 CLI에 등록되었거나 현재 활성인 계정을 확인하세요.';
    form.elements.history.onchange = event => {
      if (event.target.value) select({ kind: 'structured', id: event.target.value });
    };
    form.onsubmit = async event => {
      event.preventDefault();
      const button = $('button', form);
      button.disabled = true;
      try {
        const chat = await structuredPost({ action: 'create', cwd, group, agent, account: form.elements.account.value });
        void refreshOverview();
        if (gen === viewGen) select({ kind: 'structured', id: chat.id });
      } catch (error) { status.textContent = error.message; button.disabled = false; }
    };
  } catch (error) { if (gen === viewGen) view.textContent = error.message; }
}

async function mountLocalServerSettings(host) {
  const paint = ({ servers, settings }) => {
    host.innerHTML = `<ul>${servers.map(server => `<li>${esc(server.label)} · ${esc(server.url)}
      ${server.id === 'default' ? '' : `<button type="button" class="ghost btn-sm" data-remove-server="${esc(server.id)}">제거</button>`}</li>`).join('')}</ul>
      <p class="ums">대화 내용과 도구 결과가 선택한 서버로 전송됩니다. 신뢰하는 서버만 등록하세요. 네트워크 연결에는 HTTPS 또는 SSH 터널을 사용하세요.</p>
      <label class="row"><input type="checkbox" data-local-setting="limitRounds" ${settings?.limitRounds ? 'checked' : ''} ${typeof settings?.limitRounds !== 'boolean' ? 'disabled' : ''}> 모델 처리 라운드 제한 (24회)</label>
      <label class="row"><input type="checkbox" data-local-setting="autoApproveCommands" ${settings?.autoApproveCommands ? 'checked' : ''} ${typeof settings?.autoApproveCommands !== 'boolean' ? 'disabled' : ''}> 로컬 LLM 명령 실행 자동 승인</label>
      <label class="row"><input type="checkbox" data-local-setting="autoApproveDeletes" ${settings?.autoApproveDeletes ? 'checked' : ''} ${typeof settings?.autoApproveDeletes !== 'boolean' ? 'disabled' : ''}> 로컬 LLM 삭제 자동 승인</label>
      <p class="muted">명령은 파일을 삭제할 수 있으므로 자동 실행에는 두 자동 승인 옵션이 모두 필요합니다.</p>
      <form class="chat-me-bar">
        <label class="chat-me-field">서버 이름 <input name="label" maxlength="80" required></label>
        <label class="chat-me-field">API 주소 <input name="url" type="url" placeholder="http://127.0.0.1:11434" maxlength="512" required></label>
        <button type="submit" class="primary btn-sm">서버 추가</button>
      </form><p class="ums" role="status"></p>`;
    const form = $('form', host), status = $('[role=status]', host);
    async function save(body, checkbox) {
      const controls = [...host.querySelectorAll('button, [data-local-setting]')].filter(control => !control.disabled);
      controls.forEach(control => { control.disabled = true; });
      status.textContent = checkbox ? '설정 저장 중' : '서버 확인 중';
      try {
        const data = await api(localServerApi, { method: 'POST', body, requireOk: true });
        if (checkbox) {
          checkbox.defaultChecked = checkbox.checked = data.settings[checkbox.dataset.localSetting];
          status.textContent = '설정을 저장했습니다.';
        } else {
          paint(data);
          $('[role=status]', host).textContent = '서버 목록을 저장했습니다.';
          void refreshOverview();
        }
      } catch (error) {
        if (checkbox) checkbox.checked = checkbox.defaultChecked;
        status.textContent = error.message;
      } finally { controls.forEach(control => { control.disabled = false; }); }
    }
    for (const checkbox of host.querySelectorAll('[data-local-setting]')) {
      const action = { limitRounds: 'round-limit', autoApproveCommands: 'command-auto-approve',
        autoApproveDeletes: 'delete-auto-approve' }[checkbox.dataset.localSetting];
      checkbox.onchange = () => void save({ action, enabled: checkbox.checked }, checkbox);
    }
    form.onsubmit = event => {
      event.preventDefault();
      void save({ action: 'add', label: form.elements.label.value, url: form.elements.url.value });
    };
    host.querySelectorAll('[data-remove-server]').forEach(button => { button.onclick = () => save({ action: 'remove', id: button.dataset.removeServer }); });
  };
  try { paint(await api(localServerApi, { requireOk: true })); }
  catch (error) { host.textContent = error.message; }
}

function structuredFileResults(results) {
  if (!results?.length) return '';
  const rows = results.map(({ ok, text }) => `<li>${ok ? '성공' : '실패'} — ${esc(text)}</li>`).join('');
  const failed = results.every(item => !item.ok);
  return `<details${failed ? ' open' : ''}><summary>${failed ? '파일 변경 성공 기록 없음' : '파일 도구 실행 결과'}</summary><ul>${rows}</ul></details>`;
}

function structuredToolRows(tools) {
  const labels = { running: '실행 중', done: '완료', failed: '실패', stopped: '중단', reused: '이전 결과 사용' };
  const reasons = { unavailable: '등록되지 않은 도구', denied: '승인되지 않은 호출', execution: '도구 실행 오류',
    arguments: '도구 입력 형식 오류', 'not-found': '파일 또는 폴더를 찾을 수 없음', access: '경로에 접근할 수 없음' };
  const alternatives = { open_file: 'read_file', apply_patch: 'edit_file' };
  return (tools || []).map(({ name, outcome, reason, detail: recordedDetail }) => {
    const alternative = reason === 'unavailable' && Object.hasOwn(alternatives, name) ? ' · ' + alternatives[name] + ' 사용' : '';
    const detail = (reasons[reason] || (outcome === 'failed' ? reasons.execution : '')) + alternative;
    const tone = outcome === 'failed' ? 'lim' : outcome === 'done' ? 'ok' : outcome === 'running' ? 'warn' : '';
    return `<li><div class="structured-tool-line"><code>${esc(name)}</code><span class="badge ${tone}">${labels[outcome] || '실행 중'}</span></div>
      ${detail ? '<span class="structured-tool-detail">' + esc(detail) + '</span>' : ''}
      ${recordedDetail ? '<details><summary>오류 상세</summary><pre class="structured-tool-detail" tabindex="0" role="region" aria-label="도구 오류 상세">' + esc(recordedDetail.replace(/\x1b\[[0-9;]*m/g, '')) + '</pre></details>' : ''}</li>`;
  }).join('');
}

function structuredToolHistory(tools) {
  if (!tools?.length) return '';
  const failed = tools.filter(tool => tool.outcome === 'failed');
  const remaining = tools.filter(tool => tool.outcome !== 'failed');
  const failures = failed.length ? `<p class="structured-input-warning">도구 실패 ${failed.length}건</p>
    <ul class="structured-tool-list">${structuredToolRows(failed)}</ul>` : '';
  if (!remaining.length) return failures;
  const done = remaining.filter(tool => tool.outcome === 'done').length;
  const reused = remaining.filter(tool => tool.outcome === 'reused').length;
  const stopped = remaining.filter(tool => tool.outcome === 'stopped').length;
  return `${failures}<details class="structured-tool-history">
    <summary>${failed.length ? '나머지' : '실제'} 도구 호출 ${remaining.length}건 · 완료 ${done}건${reused ? ' · 재사용 ' + reused + '건' : ''}${stopped ? ' · 중단 ' + stopped + '건' : ''}</summary>
    <ul class="structured-tool-list">${structuredToolRows(remaining)}</ul>
  </details>`;
}

function structuredMessageActions(index, message) {
  const buttons = [
    ['quote', '이 메시지 참조', ICO.reply],
    ...(message.role === 'user' ? [['edit', '메시지 수정 후 재실행', ICO.edit]] : []),
    ['fork', '이 지점에서 분기 만들기', ICO.branch],
    ['copy', '이 메시지 복사', ICO.copy],
  ];
  return '<span class="msg-acts">' + buttons.map(([action, label, icon]) =>
    `<button class="ghost icon-btn btn-sm" type="button" data-structured-msg="${index}" data-msg-action="${action}"
      title="${label}" aria-label="${label}">${icon}</button>`).join('') + '</span>';
}

function structuredAssistant(agent, name, body, live = false, metaHtml = '', index) {
  return `<div class="msg assistant${live ? ' msg-live' : ''}"${index === undefined ? '' : ` data-structured-row="${index}"`}><div class="msg-av">${agentIcon(agent)}</div>
    <div class="msg-col"><div class="msg-hd"><span class="w-role" title="${esc(name)}">${esc(name)}</span>
      ${live ? '<span class="chat-working-pill"><span data-structured-live role="status"></span><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span></span>' : ''}</div>
      <div class="msg-bubble"${live ? ' hidden' : ''}>${body}</div>${metaHtml}</div></div>`;
}

function mountStructuredChat(view, gen, chat) {
  chat.partial ||= '';
  const label = structuredLabels[chat.agent] || '에이전트', id = chat.id;
  const chatName = () => chat.agent === 'local' ? chat.account || label : label;
  setBar(`<h2>${esc(chat.title || label + ' 채팅')}</h2><button class="ghost btn-sm" data-structured-list type="button">${chat.agent === 'local' ? '새 대화' : '대화 목록'}</button>
    <button class="ghost btn-sm" type="button" data-structured-verify>동작 검증</button>
    <button class="ghost btn-sm" type="button" data-structured-device>테스트 기기</button>
    ${chat.agent === 'local' ? `<button class="ghost danger icon-btn btn-sm" type="button" data-delete-local-chat aria-label="대화 삭제" title="대화 삭제">${ICO.trash}</button>` : ''}`);
  $('[data-structured-list]', $('#bar')).onclick = () => select({ kind: 'structured', agent: chat.agent, cwd: chat.cwd, group: chat.group });
  const verify=$('[data-structured-verify]', $('#bar'));
  verify.onclick=()=>openSessionVerification(id);
  const remove = $('[data-delete-local-chat]', $('#bar'));
  if (remove) remove.onclick = () => hideRecentRecord(id, remove, chat);
  view.innerHTML = `<div class="chat-split api-chat-workspace"><div class="chat-shell" data-link-cwd="${esc(chat.cwd)}">
    <div class="chat-scroll"><div class="chat" data-structured-messages></div>
      <div class="chat-bottom-float" hidden><button type="button" class="scroll-bottom-btn" aria-label="대화 최하단으로 이동">${ICO.chevDown}<span>최하단</span></button></div>
    </div>
    <div class="chat-reply-bar">
      <div class="chat-conn-bar"><span class="chat-conn-pill" title="${esc(chat.cwd)}">${agentIcon(chat.agent)}<span data-structured-model>${esc(chatName())}</span></span>
        ${chat.agent === 'local' ? '<label>추론 성능 <select data-local-effort></select></label>' : ''}</div>
      <div class="chat-me-bar" role="status" data-structured-status></div>
      <div class="chat-me-bar" data-structured-prompt hidden></div>
      <div class="chat-queue-panel" data-structured-queue aria-label="메시지 전송 대기열" hidden></div>
      <div class="att-strip" data-structured-files hidden></div>
      <div class="chat-quote-bar" data-structured-quote hidden>
        <button type="button" class="ghost btn-sm chat-quote-lbl" data-structured-quote-text></button>
        <button type="button" class="ghost icon-btn btn-sm" data-structured-quote-clear aria-label="참조 해제">${ICO.close}</button>
      </div>
      <form class="chat-reply-in chat-comp-host">
        <label class="ghost icon-btn btn-sm filebtn" title="파일 첨부">${ICO.clip}<input type="file" class="fpick sr-only" aria-label="파일 첨부" multiple></label>
        <textarea rows="1" aria-label="메시지" placeholder="메시지 입력" maxlength="100000"></textarea>
        <button class="primary chat-send-btn" aria-label="대화 전송">${ICO.send || '전송'}</button>
        <button class="ghost btn-sm" type="button" data-structured-stop hidden>중단</button>
      </form>
    </div></div>
    ${chat.agent === 'local' ? `<div class="chat-pv-resizer" hidden role="separator" aria-orientation="vertical" aria-label="미리보기 크기 조절"></div>
    <aside class="chat-pv-pane" hidden aria-label="미리보기"></aside>
    <nav class="pv-rail" aria-label="우측 툴박스">
      <button type="button" class="pv-rail-btn" data-pv-side="preview" aria-pressed="false" aria-label="미리보기">${ICO.eye}</button>
      <button type="button" class="pv-rail-btn" data-pv-side="refs" aria-pressed="false" aria-label="산출물">${ICO.clip}</button>
    </nav>` : ''}
    </div>`;
  const host = $('[data-structured-messages]', view), status = $('[data-structured-status]', view);
  const prompt = $('[data-structured-prompt]', view), form = $('form', view), input = $('textarea', form);
  const send = $('.chat-send-btn', form), stop = $('[data-structured-stop]', form);
  if(chat.cwd && typeof openPreviewLab==='function' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)) {
    verify.textContent='개발 도구';
    verify.setAttribute('aria-haspopup','menu');
    const scope={sid:id};
    verify.onclick=()=>openMoreMenu(verify,[
      {label:'동작 검증',onClick:()=>openSessionVerification(id)},
      {label:'화면 실행 및 검증',onClick:()=>openPreviewLab(scope)},
      {label:'여러 에이전트로 비교',onClick:()=>openProjectCandidates(null,null,scope,input.value.trim(),comparisonSent)},
      {label:'독립 브랜치에서 새 작업',onClick:async()=>{
        if(!confirm('현재 브랜치의 마지막 커밋에서 별도 작업 폴더와 세션을 만들까요? 저장소의 미커밋 변경은 포함되지 않습니다.'))return;
        let workspace;
        try {
          workspace=await previewRequest({...scope,op:'isolate'});
          const {agent,account,group,serverId}=chat;
          const next=await structuredPost({action:'create',agent,account,group,serverId,cwd:workspace.cwd,
            ...(agent==='local' && {effort:effort.value})});
          if(gen===viewGen) select({kind:'structured',id:next.id});
          void refreshOverview();
          toast(workspace.branch+'에서 시작했습니다.');
        } catch(e){toast([workspace?.cwd,e.message].filter(Boolean).join(' · '),6000,'danger');}
      }},
    ]);
  }
  const comparisonSent=text=>{
    if(gen!==viewGen || !text || input.value.trim()!==text || quoted || attached.snapshot().length)return;
    inputHistory?.sent(text,{preserveNewerDraft:true});
    input.value='';
    render();
  };
  const suggestComparison=chat.cwd && typeof candidateSuggestion==='function' ? candidateSuggestion(form,()=>({sid:id}),comparisonSent) : null;
  const effort = $('[data-local-effort]', view);
  const queuePanel = $('[data-structured-queue]', view);
  const scroll = host.parentElement, bottom = $('.chat-bottom-float', scroll);
  const syncBottom = () => { bottom.hidden = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 48; };
  scroll.onscroll = syncBottom;
  $('button', bottom).onclick = () => { scroll.scrollTop = scroll.scrollHeight; syncBottom(); };
  let queueSignature, shownTools, quoted, branching = false;
  const quoteBar = $('[data-structured-quote]', view);
  const jumpToQuote = quote => {
    const index = quote.id ? chat.messages.findIndex(message => message.id === quote.id) : quote.index;
    const row = $(`:scope > [data-structured-row="${index}"]`, host);
    if (!row) return toast('원본 메시지를 찾을 수 없습니다.');
    row.scrollIntoView({ block: 'nearest' });
    row.classList.add('msg-jump-flash');
    setTimeout(() => row.classList.remove('msg-jump-flash'), 1400);
  };
  const quotePreview = $('[data-structured-quote-text]', view);
  const setQuote = value => {
    quoted = value ? { ...value, ...window.messageQuote.normalize(value.text) } : null;
    quoteBar.hidden = !value;
    quotePreview.textContent = quoted ?
      `#${quoted.index + 1} 참조 · ${quoted.truncated ? '2,400자까지 전송 · ' : ''}“${quoted.text.replace(/\s+/g, ' ').slice(0, 160)}”` : '';
    quotePreview.title = quoted?.text || '';
    input.focus({ preventScroll: true });
  };
  quotePreview.onclick = () => { if (quoted) jumpToQuote(quoted); };
  const quoteMessage = (index, selection) => {
    const message = chat.messages[index];
    if (message && (selection || message.text)) setQuote({ index, id: message.id, text: selection || message.text });
  };
  window.messageQuote.bind(host, '[data-structured-row]', (row, selected) => quoteMessage(Number(row.dataset.structuredRow), selected));
  $('[data-structured-quote-clear]', quoteBar).onclick = () => setQuote(null);
  let runButton, effortRequest = 0;
  let posting = false, updateTimer, receiver, lastPrompt;
  let rendered = 0, shownPartial = '', partialNode, errorNode;
  let attachmentReady = false, attachmentLoading = false, attachmentFailed = false;
  const preview = chat.agent === 'local' ? window.ACH_PREVIEW?.mountPreviewPane({
    rootEl: $('.chat-pv-pane', view), splitEl: $('.chat-split', view),
    resizerEl: $('.chat-pv-resizer', view), getSessionId: () => id,
    getContext: () => ({ sid: id, cwd: chat.cwd }), movable: true,
  }) : null;
  if (preview) {
    window.ACH_PREVIEW.setActiveController(preview);
    for (const button of view.querySelectorAll('[data-pv-side]')) {
      button.onclick = () => { if (preview.togglePanel(button.dataset.pvSide)) void preview.refresh(false); };
    }
  }
  const references = new Map(), pendingReferences = new Set();
  const attached = createAttachmentStrip($('[data-structured-files]', view), chat.cwd, (ready, loading, failed) => {
    attachmentReady = ready;
    attachmentLoading = loading;
    attachmentFailed = failed;
    render();
  }, { toPath: (file, cwd) => chat.agent === 'local' && localImageFile.test(file.name) ? uploadChatFile(file) : fileToPath(file, cwd) });
  form.dataset.reviewChat=id;
  form._stageReview = text => {
    const next=input.value+(input.value?'\n\n':'')+text;
    if(gen!==viewGen || input.disabled || next.length>input.maxLength)return false;
    input.value=next;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    return true;
  };
  form._addSessionReference = async ref => {
    const key = ref.sessionId || ref.termId;
    if (pendingReferences.has(key)) return;
    pendingReferences.add(key);
    render();
    try {
      const result = await api('/api/session/reference', { method: 'POST', body: ref, requireOk: true });
      if (!form.isConnected) return;
      references.set(result.path, result.sessionId || ref.sessionId);
      if (!attached.snapshot().some(item => item.path === result.path)) attached.addPaths([{ path: result.path, name: result.title }]);
      input.focus({ preventScroll: true });
    } catch (error) { if (form.isConnected) toast(error.message, 4000, 'danger'); }
    finally { pendingReferences.delete(key); if (form.isConnected) render(); }
  };
  attachFileInput($('.chat-shell', view), null, chat.cwd, { onFiles: attached.addFiles, onPaths: attached.addPaths });
  $('[data-structured-device]', $('#bar')).onclick = () => openAndroidTestDevice(file => attached.addFiles([file]));
  bindFilePick(form, null, chat.cwd, { onFiles: attached.addFiles });
  const working = () => ['working', 'waiting', 'stopping'].includes(chat.status);
  const cursor = () => ({ after: chat.revision, offset: chat.partial.length, status: chat.status, phase: chat.phase || '', prompt: chat.prompt?.id || '', toolSeq: chat.toolSeq || 0, queue: (chat.queue || []).map(item => item.id).join(',') });
  function applyUpdate(update) {
    const { messagesFrom, messages, completedFrom, partialFrom, partial, ...fields } = update;
    const incremental = Number.isInteger(messagesFrom);
    const keep = incremental ? messagesFrom : messages.length < rendered ? 0 : rendered;
    if (keep < rendered) {
      errorNode?.remove();
      errorNode = null;
      rendered = keep;
      const lastKept = keep ? $(`:scope > [data-structured-row="${keep - 1}"]`, host) : null;
      while (host.lastChild && host.lastChild !== lastKept) host.lastChild.remove();
      partialNode = null;
      shownPartial = '';
    }
    if (!incremental) {
      Object.assign(chat, update, { partial: partial || '', prompt: update.prompt || null });
      return;
    }
    if (completedFrom) messages[0].text = chat.partial.slice(0, completedFrom) + messages[0].text;
    chat.messages.length = messagesFrom;
    for (const message of messages) chat.messages.push(message);
    Object.assign(chat, { tools: undefined, queue: undefined }, fields, { partial: chat.partial.slice(0, partialFrom) + partial });
  }
  const stopReceiving = () => {
    clearTimeout(updateTimer);
    updateTimer = null;
    receiver?.abort();
    receiver = null;
  };
  const listen = async (refresh = false) => {
    if (gen !== viewGen || document.hidden || posting || receiver || updateTimer || (!refresh && !working())) return;
    const { signal } = (receiver = new AbortController());
    try {
      do {
        const update = await structuredGet({ id, ...cursor(), wait: working() ? '1' : '0' }, signal);
        if (signal.aborted || gen !== viewGen) return;
        if (update.changed !== false) applyUpdate(update);
        render();
        if (update.changed === undefined) {
          if (working()) updateTimer = setTimeout(() => { updateTimer = null; void listen(); }, 650);
          break;
        }
      } while (working() && !signal.aborted && gen === viewGen);
    } catch (error) {
      if (gen !== viewGen || signal.aborted) return;
      status.classList.remove('sr-only');
      status.textContent = error.message;
      if (partialNode) $('[data-structured-live]', partialNode).textContent = error.message;
      updateTimer = setTimeout(() => { updateTimer = null; void listen(refresh); }, 1500);
    } finally {
      if (receiver?.signal === signal) receiver = null;
    }
  };
  const delivery=chat.deliveryReceipts && typeof structuredDelivery==='function'
    ? structuredDelivery(id,body=>structuredPost(body,cursor())) : null;
  const reconnect=()=>{
    if(document.hidden || gen!==viewGen || posting)return;
    const item=delivery?.check();
    if(!item)return void listen(true);
    void request('receipt',item,item.draft,item.attachments,item.reference);
  };
  const visibilityChanged = () => document.hidden ? stopReceiving() : reconnect();
  window.addEventListener('online',reconnect);
  document.addEventListener('visibilitychange', visibilityChanged);
  stopStructuredChatView = () => {
    stopReceiving();
    window.removeEventListener('online',reconnect);
    document.removeEventListener('visibilitychange', visibilityChanged);
    if (preview && window.ACH_PREVIEW.getActiveController() === preview) window.ACH_PREVIEW.setActiveController(null);
    stopStructuredChatView = null;
  };
  const request = async (action, params, draft = '', attachments = [], reference = null) => {
    if (posting) return;
    stopReceiving();
    posting = true;
    render();
    if (action === 'send') { status.classList.remove('sr-only'); status.textContent = '전송 중'; }
    let errorText;
    try {
      const message=action==='send'||action==='queue';
      const body={action,id,...params};
      const next=action==='receipt'?await delivery.recover(params)
        : message && delivery?await delivery.send(body,{draft,attachments,reference}):await structuredPost(body,cursor());
      if (message || action==='receipt') inputHistory?.sent(draft, { preserveNewerDraft: true });
      if (gen !== viewGen) return;
      applyUpdate(next);
      if (message || action==='receipt') {
        if (input.value.trim() === draft) input.value = '';
        attached.discard(attachments);
        if (reference && quoted === reference) setQuote(null);
        void refreshOverview();
      }
    } catch (error) { errorText = error.message; }
    finally {
      posting = false;
      if (gen === viewGen) { render(); if (errorText) { status.classList.remove('sr-only'); status.textContent = errorText; } void listen(); }
    }
  };
  function render() {
    suggestComparison?.(input.value);
    const showLive = working();
    const chatError = chat.agent === 'local' && chat.status === 'failed' ? chat.error || structuredStatus.failed : '';
    if (errorNode && (!chatError || chatError !== errorNode.textContent || rendered !== chat.messages.length)) {
      errorNode.remove();
      errorNode = null;
    }
    if (rendered < chat.messages.length || shownPartial !== chat.partial || !!partialNode !== showLive || !host.firstChild) {
      const scroller = host.parentElement;
      const stick = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 80;
      $(':scope > .empty', host)?.remove();
      if (rendered < chat.messages.length || !showLive) {
        partialNode?.remove();
        partialNode = null;
        const previous = chat.messages.slice(0, rendered).findLast(message => structuredMessageDay(message.ts));
        let lastDay = structuredMessageDay(previous?.ts);
        host.insertAdjacentHTML('beforeend', chat.messages.slice(rendered).map((message, offset) => {
          const index = rendered + offset;
          const images = (message.imagePaths || []).map(path => `<span class="badge">${esc(path.split(/[\\/]/).pop())}</span>`).join(' ');
          const reply = message.text || '';
          const invalidReply = chat.agent === 'local' && message.role === 'assistant' &&
            (/^\s*<\|start\|>assistant<\|channel\|>(?:analysis|commentary)\b/.test(reply) ||
             (!reply.trim() && !message.error && !chatError));
          const origin = message.origin === 'schedule' ? '' : message.origin ? '<strong>' + (message.origin === 'dot' ? 'Dot 작업' : message.origin === 'operator' ? '관제 점검' : esc(message.origin)) + '</strong>' : '';
          const day = structuredMessageDay(message.ts);
          let daySep = '';
          if (day && day !== lastDay) {
            lastDay = day;
            daySep = `<div class="chat-day">${esc(new Date(message.ts).toLocaleDateString(uiLocale(), { month: 'long', day: 'numeric', weekday: 'short' }))}</div>`;
          }
          const completion = chat.agent === 'codex' && message.role === 'assistant' ? codexBrowserCompletionHTML(reply.trim()) : '';
          const legacy = !message.quote && message.role === 'user' && window.messageQuote.parse(reply);
          const quote = message.quote ? { ...message.quote, index: message.quote.index + 1 } : legacy;
          const reference = quote ? window.messageQuote.html(quote, `data-structured-reference="${index}"`) : '';
          const displayed = legacy ? { ...message, text: legacy.rest } : message;
          const body = `<div class="msg-body${message.role === 'assistant' ? ' md' : ''}">${reference}${origin}${structuredToolHistory(message.tools)}${completion || structuredMessageText(displayed, invalidReply ? '로컬 모델이 사용자에게 표시할 답변을 반환하지 않았습니다.' : '')}${images}${message.error ? '<p role="status">' + esc(message.error) + '</p>' : ''}${structuredFileResults(message.fileResults)}</div>`;
          const timeHtml = structuredMessageTime(message.ts);
          const actions = chat.agent === 'local' ? structuredMessageActions(index, message) :
            `<span class="msg-acts"><button class="ghost icon-btn btn-sm" type="button" data-structured-msg="${index}" data-msg-action="quote" title="이 메시지 참조" aria-label="이 메시지 참조">${ICO.reply}</button></span>`;
          const meta = timeHtml || actions ? '<div class="msg-meta">' + actions + timeHtml + '</div>' : '';
          return daySep + (message.role === 'assistant' ? structuredAssistant(chat.agent, message.model || label, body, false, meta, index)
            : `<div class="msg user" data-structured-row="${index}"><div class="msg-bubble">${body}</div>${meta}</div>`);
        }).join(''));
        rendered = chat.messages.length;
        hydrateSessionReferenceLinks(host);
        preview?.scanChatBlocks(host);
        if (preview && chat.messages.at(-1)?.role === 'assistant') void preview.refresh(true);
      }
      if (showLive) {
        if (!partialNode) {
          host.insertAdjacentHTML('beforeend', structuredAssistant(chat.agent, chatName(), '<div class="msg-body structured-live-text"></div><ul class="structured-tool-list" data-live-tools aria-label="실행 도구" hidden></ul>', true));
          partialNode = host.lastElementChild;
          shownPartial = '';
        }
        const body = $('.msg-body', partialNode);
        $('.msg-bubble', partialNode).hidden = !chat.partial && !chat.tools?.length;
        if (chat.partial.startsWith(shownPartial)) body.append(document.createTextNode(chat.partial.slice(shownPartial.length)));
        else body.textContent = chat.partial;
      }
      shownPartial = chat.partial;
      if (!host.firstChild) host.innerHTML = '<div class="empty">첫 메시지를 입력하세요.</div>';
      if (stick) scroller.scrollTop = scroller.scrollHeight;
    }
    if (chatError && !errorNode && chat.messages.at(-1)?.error !== chatError) {
      const scroller = host.parentElement;
      const stick = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 80;
      host.insertAdjacentHTML('beforeend', '<div class="msg assistant"><div class="msg-bubble" role="status" data-structured-error></div></div>');
      errorNode = $('[data-structured-error]', host.lastElementChild);
      errorNode.textContent = chatError;
      // Track the message row separately from committed messages so retries can append in order.
      errorNode = errorNode.closest('.msg');
      if (stick) scroller.scrollTop = scroller.scrollHeight;
    }
    const text = chatError ? '' : chat.error || (chat.status === 'working' && localPhaseLabels[chat.phase]) || structuredStatus[chat.status] || '';
    if (partialNode) {
      const progress = chat.toolCount ? '도구 처리' + ' ' + (chat.toolFinished || 0) + '/' + chat.toolCount : '';
      const status = $('[data-structured-live]', partialNode);
      const label = [text, progress].filter(Boolean).join(' · ');
      if (status.textContent !== label) status.textContent = label;
      $('.typing-dots', partialNode).hidden = chat.status !== 'working' && chat.status !== 'stopping';
      const tools = $('[data-live-tools]', partialNode);
      if (shownTools !== tools || tools.dataset.seq !== String(chat.toolSeq || 0)) {
        const stick = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < 80;
        shownTools = tools;
        tools.dataset.seq = String(chat.toolSeq || 0);
        tools.innerHTML = structuredToolRows(chat.tools);
        tools.hidden = !chat.tools?.length;
        $('.msg-bubble', partialNode).hidden = !chat.partial && tools.hidden;
        if (stick) scroll.scrollTop = scroll.scrollHeight;
      }
    }
    syncBottom();
    const items = chat.queue || [];
    const queueKey = JSON.stringify([showLive, posting, items.map(item => item.id)]);
    if (queueSignature !== queueKey) {
      queueSignature = queueKey;
      queuePanel.hidden = !items.length;
      queuePanel.innerHTML = items.length ? `<p data-queue-note>${showLive ? '완료 후 자동 전송 대기' : '전송 대기'}
        ${!showLive ? '<button type="button" class="btn-sm" data-queue-action="queue-resume">이어서 보내기</button>' : ''}</p>
        <ol class="chat-queue-list">${items.map(item => `<li><div class="chat-queue-row">
          <span class="chat-queue-text">${esc(item.text.slice(0, 180))}</span>
          <button type="button" class="ghost btn-sm" data-queue-action="queue-remove" data-id="${esc(item.id)}">취소</button></div></li>`).join('')}</ol>` : '';
      for (const button of queuePanel.querySelectorAll('button')) button.disabled = posting;
    }
    status.classList.toggle('sr-only', showLive || !text);
    status.classList.toggle('status-label-green', !chat.error && chat.status === 'done');
    if (status.textContent !== text) status.textContent = text;
    const queued = chat.agent === 'local' && Number.isInteger(chat.toolSeq) && (showLive || items.length);
    send.setAttribute('aria-label', queued ? '대기 메시지 추가' : '대화 전송');
    send.title = queued ? '대기 메시지 추가' : '대화 전송';
    input.placeholder = queued ? '메시지를 입력하면 대기열에 추가됩니다' : '메시지 입력';
    send.disabled = posting || (showLive && !queued) || pendingReferences.size > 0 || attachmentLoading || attachmentFailed || (!input.value.trim() && !attachmentReady);
    stop.hidden = !working();
    stop.disabled = posting || chat.status === 'stopping';
    if (remove) remove.disabled = posting || showLive;
    $('[data-local-run-settings]', view)?._syncRunSettings?.();
    if (effort) effort.disabled = posting || working() || effort.options.length < 2;
    if (lastPrompt === chat.prompt?.id) return;
    lastPrompt = chat.prompt?.id;
    prompt.replaceChildren();
    prompt.hidden = !chat.prompt;
    if (!chat.prompt) return;
    const { id: promptId, title, buttons, suggestions, secret } = chat.prompt;
    const caption = document.createElement('span');
    caption.textContent = title;
    prompt.append(caption);
    const reply = value => request('answer', { promptId, value });
    for (const { label, value } of [...buttons, ...(suggestions || [])]) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'ghost btn-sm'; button.textContent = label;
      button.onclick = () => reply(value);
      prompt.append(button);
    }
    if (suggestions) {
      const field = document.createElement('input'), button = document.createElement('button');
      field.type = secret ? 'password' : 'text';
      field.setAttribute('aria-label', '직접 답변');
      button.type = 'button'; button.className = 'ghost btn-sm'; button.textContent = '답변';
      button.onclick = () => reply(field.value);
      field.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) reply(field.value); };
      prompt.append(field, button);
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    if (send.disabled) return;
    const draft = input.value.trim(), files = attached.snapshot();
    const images = chat.agent === 'local' ? files.filter(file => !file.isDir && localImageFile.test(file.path)) : [];
    const reference = quoted;
    const promptText = draft || (images.length ? '첨부한 이미지를 설명해 주세요.' : '');
    const legacyQuote = reference && !chat.messageReferences ? window.messageQuote.block({ ...reference, index: reference.index + 1 }) + '\n\n' : '';
    const text = legacyQuote + [...files.filter(file => !images.includes(file)).map(file => {
      const referenceId = chat.agent === 'local' && references.get(file.path);
      return referenceId ? `Hub 세션 ${referenceId} 기록 참조` : quotePath(file.path);
    }), promptText].filter(Boolean)
      .join(chat.agent === 'local' ? '\n' : ' ');
    void request(chat.agent === 'local' && Number.isInteger(chat.toolSeq) && (working() || chat.queue?.length) ? 'queue' : 'send', { text, revision: chat.revision, ...(images.length ? { imagePaths: images.map(file => file.path) } : {}),
      ...(reference && chat.messageReferences ? { quote: { index: reference.index, id: reference.id, text: reference.text } } : {}),
      ...(effort?.value ? { effort: effort.value } : {}) }, draft, files, reference);
  };
  const forkAt = async (index, text) => {
    if (branching) return;
    branching = true;
    try {
      const next = await structuredPost({ action: text === undefined ? 'fork' : 'fork-replay', id, index, revision: chat.revision, text });
      if (gen !== viewGen) return;
      void refreshRecent(true);
      void refreshOverview();
      await select({ kind: 'structured', id: next.id });
    } finally { branching = false; }
  };
  host.onclick = event => {
    const reference = event.target.closest('[data-structured-reference]');
    if (reference) {
      const message = chat.messages[Number(reference.dataset.structuredReference)];
      const legacy = !message?.quote && window.messageQuote.parse(message?.text || '');
      if (message?.quote || legacy) jumpToQuote(message.quote || { index: legacy.index - 1 });
      return;
    }
    const button = event.target.closest('[data-structured-msg]');
    if (!button) return;
    const index = Number(button.dataset.structuredMsg), message = chat.messages[index];
    if (!message) return;
    const text = message.text || '';
    const report = error => toast(error.message, 4000, 'danger');
    switch (button.dataset.msgAction) {
      case 'copy': void copyText(text); break;
      case 'quote': quoteMessage(index, window.messageQuote.selection(button.closest('[data-structured-row]'))); break;
      case 'fork': void forkAt(index).catch(report); break;
      case 'edit': {
        const bubble = $('.msg-bubble', button.closest('.msg'));
        if ($('.msg-edit-box', bubble)) return;
        const editor = document.createElement('form');
        editor.className = 'msg-edit-box';
        editor.innerHTML = `<textarea aria-label="수정할 메시지" maxlength="100000" required></textarea>
          <div class="msg-edit-foot"><button type="button" class="ghost btn-sm" data-cancel-edit>취소</button>
          <button type="submit" class="primary btn-sm">분기해서 재실행</button></div>`;
        const original = [...bubble.children];
        for (const node of original) node.hidden = true;
        bubble.append(editor);
        const field = $('textarea', editor);
        field.value = text;
        field.focus();
        const cancel = () => {
          editor.remove();
          for (const node of original) node.hidden = false;
          button.focus({ preventScroll: true });
        };
        $('[data-cancel-edit]', editor).onclick = cancel;
        editor.onkeydown = ke => { if (ke.key === 'Escape') { ke.preventDefault(); cancel(); } };
        editor.onsubmit = async e => {
          e.preventDefault();
          if (!field.value.trim()) return;
          const submit = $('button[type=submit]', editor);
          submit.disabled = true;
          try { await forkAt(index, field.value.trim()); } catch (error) { report(error); }
          finally { submit.disabled = false; }
        };
        break;
      }
    }
  };
  queuePanel.onclick = event => {
    const button = event.target.closest('[data-queue-action]');
    if (button) void request(button.dataset.queueAction, { queueId: button.dataset.id });
  };
  input.oninput = render;
  const inputHistory = chat.agent === 'local' ? window.bindPromptHistory?.(input, id, {
    onChange: render,
    getHistory: () => chat.messages.filter(message => message.role === 'user' && !message.origin && message.text)
      .slice(-100).reverse().map(message => message.text),
  }) : null;
  window.bindEnterSubmit(input, () => {
    if (!send.disabled) form.requestSubmit();
  });
  stop.onclick = () => request('stop', { revision: chat.revision });
  function labelCurrentEffort() {
    const label = localEffortLabels[effort.value] || effort.value;
    effort.title = label ? '현재 추론 성능: ' + label : '';
    effort.setAttribute('aria-label', effort.title || '추론 성능');
  }
  function loadEffort() {
    const seq = ++effortRequest;
    const query = new URLSearchParams({ server: chat.serverId || 'default', model: chat.account });
    const options = values => {
      effort.replaceChildren(...values.map(value => new Option(localEffortLabels[value] || value, value)));
      effort.value = values.includes(chat.effort) ? chat.effort : 'auto';
      labelCurrentEffort();
      render();
    };
    options(['auto', ...(chat.effort && chat.effort !== 'auto' ? [chat.effort] : [])]);
    void api(localServerApi + '?' + query, { requireOk: true }).then(result => { if (seq === effortRequest) options(result.efforts); }).catch(error => {
      effort.title = error.message;
    });
  }
  if (chat.agent === 'local') {
    effort.onchange = labelCurrentEffort;
    loadEffort();
    runButton = document.createElement('button');
    runButton.type = 'button';
    runButton.className = 'ghost btn-sm';
    runButton.textContent = '실행 설정';
    runButton.title = '실행 설정 (서버 / 모델 / 추론 성능)';
    runButton.setAttribute('aria-label', '실행 설정');
    runButton.setAttribute('aria-expanded', 'false');
    runButton.setAttribute('aria-controls', 'local-run-settings');
    const runLock = () => working() ? '작업 종료 후 설정을 변경할 수 있습니다.'
      : chat.queue?.length ? '대기 메시지를 처리하거나 취소한 뒤 설정을 변경할 수 있습니다.'
      : posting ? '요청 처리 중입니다.' : '';
    runButton.onclick = () => openRunSettings({ ...chat, effort: effort.value }, runButton, form, runLock, async settings => {
      stopReceiving();
      posting = true;
      render();
      try {
        const next = await structuredPost({ action: 'configure', id, revision: chat.revision, ...settings });
        if (gen !== viewGen) return;
        applyUpdate(next);
        localRunPreference({ serverId: chat.serverId, account: chat.account, effort: chat.effort });
        $('[data-structured-model]', view).textContent = chatName();
        loadEffort();
        void refreshOverview();
      } finally {
        posting = false;
        if (gen === viewGen) { render(); void listen(true); }
      }
    });
    $('.chat-conn-bar', view).append(runButton);
  }
  render();
  if(delivery?.check())reconnect();
  else void listen();
}
