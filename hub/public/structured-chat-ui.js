'use strict';

const structuredEndpoint = '/api/structured-chat';
const structuredLabels = { codex: 'Codex', claude: 'Claude', agy: 'Antigravity', cursor: 'Cursor', local: '로컬 LLM' };
const structuredGet = (params, signal = AbortSignal.timeout(20000)) => api(structuredEndpoint + '?' + new URLSearchParams(params), { requireOk: true, signal });
const structuredPost = (body, cursor, signal) => api(structuredEndpoint + (cursor ? '?' + new URLSearchParams(cursor) : ''), { method: 'POST', body, requireOk: true, signal });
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
    <p>같은 작업 폴더와 최근 대화를 새 세션에 이어갑니다.${toApi ? ' 선택한 서버로 대화·첨부 내용과 도구 결과를 보냅니다.' : ''}</p>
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
    server.replaceChildren(...servers.map(item => new Option(localServerName(item), item.id)));
    server.onchange = () => {
      const item = servers.find(entry => entry.id === server.value);
      model.replaceChildren(...(item?.models || []).map(id => new Option(id, id)));
      submit.disabled = !model.value;
    };
    server.onchange();
    if (!servers.length) notice.textContent = '등록된 API 서버가 없습니다.';
  }).catch(error => { notice.textContent = error.message; });
}

function fillStructuredAccounts(select, rows, agent, preferred) {
  const choices = structuredChoices(rows,agent,preferred);
  select.replaceChildren(...choices);
  const saved = choices.find(o => o.value === preferred);
  if (preferred) select.selectedIndex = saved && !saved.disabled ? saved.index : -1;
  return saved?.textContent;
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
    <p class="muted" data-run-current></p>
    <label>AI <select name="agent" required></select></label>
    <label>계정 <select name="account" disabled required></select></label>
    <label>서버 <select name="server" required disabled></select></label>
    <label>모델 <select name="model" required disabled></select></label>
    <label>추론 성능 <select name="effort" aria-label="추론 성능" required disabled></select></label>
    <button type="button" class="ghost btn-sm" data-run-sandbox>실행 환경</button>
    <button type="button" class="ghost btn-sm" data-run-cli>CLI로 이어가기</button>
    <p data-run-lock role="status" hidden></p>
    <label><input type="checkbox" name="fullFolderAccess"> 전체 로컬 폴더 접근</label>
    <p class="muted">켜면 현재 작업 폴더 밖의 파일도 읽고 수정할 수 있습니다. 삭제 승인 설정은 별도로 적용됩니다.</p>
    <label hidden><input type="checkbox" name="allowFileChanges"> 현재 폴더에서 파일 생성·수정과 휴지통 이동을 매번 확인</label>
    <label hidden><input type="checkbox" name="allowHostCommands"> 허브 PC에서 프로그램 실행을 매번 확인 (Sandbox 외부)</label>
    <label>추가 작업 폴더 <textarea name="workspaceDirs" rows="2" placeholder="절대 경로를 한 줄에 하나씩"></textarea></label>
    <p data-run-history></p>
    <div class="chat-settings-actions">
      <span role="status" data-run-status></span>
      <button type="button" class="ghost btn-sm" data-run-close>취소</button>
      <button type="submit" class="primary btn-sm" disabled>적용</button>
    </div>
  </form>`;
  composer.before(dialog);
  button.setAttribute('aria-controls', dialog.id);
  button.setAttribute('aria-expanded', 'true');
  const close = () => {
    dialog.remove();
    button.removeAttribute('aria-controls');
    button.setAttribute('aria-expanded', 'false');
    button.focus({ preventScroll: true });
  };
  $('[data-run-close]', dialog).onclick = close;
  $('[data-run-sandbox]', dialog).onclick = event => openSandboxDialog(event.currentTarget, chat.id);
  const cli = $('[data-run-cli]', dialog);
  cli.onclick = () => openChatHandoff({ target: 'cli', sessionId: chat.id });
  dialog.onkeydown = event => { if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229 && !applying) { event.preventDefault(); close(); } };
  $('[data-run-close]', dialog).focus({ preventScroll: true });

  const form = $('form', dialog);
  const { agent, account, server, model, effort, workspaceDirs, fullFolderAccess, allowFileChanges, allowHostCommands } = form.elements;
  const reviewToggle = allowFileChanges.parentElement;
  const commandToggle = allowHostCommands.parentElement;
  const folderToggle = fullFolderAccess.parentElement;
  const folderHelp = folderToggle.nextElementSibling;
  const legacyHelp = folderHelp.textContent;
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
    const local = agent.value === 'local';
    agent.disabled = applying || !!reason;
    account.disabled = agent.disabled || local || !ready;
    server.disabled = model.disabled = agent.disabled || !local || !ready;
    submit.disabled = applying || !!reason || !configured || (!local && !selectedAccountChoice(account));
    effort.disabled = !local || submit.disabled;
    cli.disabled = fullFolderAccess.disabled = applying || !!reason;
    allowFileChanges.disabled = submit.disabled || reviewToggle.hidden;
    allowHostCommands.disabled = submit.disabled || commandToggle.hidden;
    $('[data-run-close]', form).disabled = applying;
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
    const same = server.value === currentServer && model.value === chat.account;
    allowFileChanges.checked = same && !reviewToggle.hidden && chat.allowFileChanges === true;
    allowHostCommands.checked = same && !commandToggle.hidden && chat.allowHostCommands === true;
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
    let loopback = false;
    if (entry?.url) {
      try { loopback = ['localhost','127.0.0.1','[::1]'].includes(new URL(entry.url).hostname); }
      catch { loopback = false; }
    }
    reviewToggle.hidden = !chat.canReviewEdits || !loopback;
    commandToggle.hidden = !chat.canReviewCommands || !loopback;
    fill(model, (entry?.models || []).map(id => [id, id]), server.value === currentServer ? chat.account : '');
    $('[data-run-history]', dialog).textContent = entry ? localServerName(entry) + ' · 다음 요청부터 이 서버로 대화·첨부 내용과 도구 결과를 보냅니다.' : '';
    void loadEfforts();
  };
  server.onchange = loadModels;
  model.onchange = loadEfforts;
  effort.onchange = labelEffort;
  account.onchange = updateControls;
  fullFolderAccess.onchange = updateControls;
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled || (agent.value !== 'local' && !selectedAccountChoice(account))) return;
    applying = true;
    updateControls();
    try {
      if (agent.value !== 'local') await apply({ agent: agent.value, account: account.value });
      else await apply({ agent: 'local', serverId: server.value, account: model.value, effort: effort.value,
        fullFolderAccess: fullFolderAccess.checked,
        ...(!reviewToggle.hidden ? { allowFileChanges: allowFileChanges.checked } : {}),
        ...(!commandToggle.hidden ? { allowHostCommands: allowHostCommands.checked } : {}),
        ...(!fullFolderAccess.checked ? { workspaceDirs: workspaceDirs.value.split(/\r?\n/).map(value => value.trim()).filter(Boolean) } : {}) });
      close();
    } catch (error) {
      notice.textContent = error.message;
      applying = false;
      updateControls();
    }
  };
  fill(agent, Object.entries(structuredLabels), chat.agent);
  const current = $('[data-run-current]', form);
  current.textContent = '현재 · ' + structuredLabels[chat.agent];
  agent.onchange = async () => {
    const seq = ++sequence, local = agent.value === 'local';
    ready = configured = false;
    account.parentElement.hidden = local;
    for (const el of [server.parentElement, model.parentElement, effort.parentElement,
      workspaceDirs.parentElement, cli, $('[data-run-sandbox]', dialog)]) el.hidden = !local;
    folderToggle.hidden = folderHelp.hidden = reviewToggle.hidden = commandToggle.hidden = true;
    notice.textContent = '불러오는 중…';
    $('[data-run-history]', dialog).textContent = '';
    fill(account, []);
    updateControls();
    try {
      if (!local) {
        const { accounts } = await structuredGet({ agent: agent.value });
        if (seq !== sequence || !dialog.isConnected) return;
        const same = chat.agent === agent.value;
        const selected = fillStructuredAccounts(account, accounts, agent.value, same ? chat.account : '');
        if (same) current.textContent = '현재 · ' + structuredLabels[chat.agent] + ' · ' +
          (selected || '계정 확인 필요');
        ready = accounts.length > 0;
        configured = accounts.some(accountChoiceAllowed);
        notice.textContent = configured ? '' : '사용할 계정이 없습니다.';
        $('[data-run-history]', dialog).textContent = same ? '이 대화의 다음 요청부터 적용됩니다.' :
          '다음 요청에 최근 대화 텍스트를 함께 보냅니다(최대 30개 메시지, 12,000자). 첨부 파일은 다시 선택하세요.';
        updateControls();
        return;
      }
      const result = await api(localServerApi, { requireOk: true });
      if (seq !== sequence || !dialog.isConnected) return;
      const scoped = result.toolPolicy?.fullFolderAccess === false;
      if (scoped) fullFolderAccess.checked = false;
      folderToggle.hidden = scoped;
      folderHelp.hidden = false;
      folderHelp.textContent = scoped ? '파일 도구는 기본 읽기 전용이며 추가 폴더는 항상 읽기 전용입니다. 추가 폴더는 최대 ' +
        result.toolPolicy.maxWorkspaceDirs + '개입니다.' : legacyHelp;
      servers = result.servers;
      if (chat.agent === 'local') current.textContent = '현재 · ' + [servers.find(s => s.id === currentServer)?.label || currentServer, chat.account, localEffortLabels[chat.effort] || chat.effort].filter(Boolean).join(' · ');
      fill(server, servers.map(item => [item.id, localServerName(item)]), currentServer);
      ready = !!server.value;
      updateControls();
      loadModels();
      if (!model.value) notice.textContent = '사용할 로컬 서버와 모델을 확인하세요.';
    } catch (error) { if (seq === sequence) notice.textContent = error.message; }
  };
  await agent.onchange();
}

async function viewStructuredChat({ id, cwd = '', agent = '', group = '', preferredAccount = '' }) {
  const gen = viewGen, view = $('#view');
  setBar('<h2>구조화 채팅</h2>');
  view.innerHTML = '<div class="empty" role="status">대화를 불러오는 중…</div>';
  try {
    if (id) {
      const chat = await ChatFeed.openSession(view, structuredEndpoint, id);
      if (chat && gen === viewGen) mountStructuredChat(view, gen, chat);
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
      <label class="chat-me-field">실행 계정 <select name="account" required></select></label>
      <button class="primary btn-sm" type="submit" disabled>새 대화</button>
      <label class="chat-me-field">이전 대화 <select name="history"><option value="">대화 선택</option>
        ${selectOptions(chats.map(chat => ({ id: chat.id, label: chat.title || '새 대화' })))}</select></label>
      <span role="status"></span></form>`;
    const form = $('form', view), status = $('[role=status]', form);
    const { account } = form.elements, button = $('button', form);
    fillStructuredAccounts(account, accounts, agent, preferredAccount);
    account.onchange = () => {
      button.disabled = !selectedAccountChoice(account);
      status.textContent = !accounts.some(accountChoiceAllowed) ? '이 CLI에 등록되었거나 현재 활성인 계정을 확인하세요.' :
        button.disabled ? '이 채팅에서 사용할 계정을 다시 선택하세요.' : '';
    };
    account.onchange();
    form.elements.history.onchange = event => {
      if (event.target.value) select({ kind: 'structured', id: event.target.value });
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (button.disabled || !selectedAccountChoice(account)) return;
      button.disabled = account.disabled = true;
      try {
        const chat = await structuredPost({ action: 'create', cwd, group, agent, account: form.elements.account.value });
        void refreshOverview();
        if (gen === viewGen) select({ kind: 'structured', id: chat.id });
      } catch (error) { status.textContent = error.message; button.disabled = account.disabled = false; }
    };
  } catch (error) { if (gen === viewGen) view.textContent = error.message; }
}

function bindNewLocalSession(d, changed) {
  const root = $('#nLocalOptions',d);
  const server = $('[data-local-server]',root), model = $('[data-local-model]',root), effort = $('[data-local-level]',root);
  const status = $('output',root), label = $('summary b',root);
  const saved = localRunPreference();
  let servers, version = 0, ready = false;
  const fill = (control,options,preferred) => {
    control.replaceChildren(...options.map(([key,name])=>new Option(name,key)));
    if (options.some(([key])=>key===preferred)) control.value = preferred;
  };
  const summarize = () => {
    label.textContent = [server,model,effort].map(s=>s.selectedOptions[0]?.text).filter(Boolean).join(' · ');
    changed();
  };
  const levels = async () => {
    const seq = ++version;
    ready = false;
    effort.replaceChildren();
    summarize();
    status.textContent = '추론 옵션 확인 중…';
    try {
      const query = new URLSearchParams({server:server.value,model:model.value});
      const data = await api(localServerApi+'?'+query,{requireOk:true});
      if (seq!==version || !d.isConnected) return;
      const current = server.value===saved.serverId && model.value===saved.account;
      fill(effort,data.efforts.map(id=>[id,localEffortLabels[id] || id]),current ? saved.effort : 'auto');
      ready = !!effort.value;
      status.textContent = ready ? '' : '이 모델의 추론 옵션을 확인하세요.';
      summarize();
    } catch (error) {
      if (seq===version) { status.textContent = error.message; root.open = true; }
    }
  };
  const models = () => {
    const list = servers.find(item=>item.id===server.value)?.models;
    if (!list?.length) return;
    fill(model,list.map(id=>[id,id]),saved.serverId===server.value ? saved.account : '');
    void levels();
  };
  server.onchange = models;
  model.onchange = levels;
  effort.onchange = summarize;
  const load = async () => {
    ready = false;
    servers = [];
    server.replaceChildren();
    model.replaceChildren();
    effort.replaceChildren();
    changed();
    $('[data-local-register]',root).hidden = true;
    status.textContent = '서버 목록 확인 중…';
    try {
      const r = await api(localServerApi,{requireOk:true});
      if (!d.isConnected) return;
      servers = r.servers.filter(item=>item.models?.length);
      if (!servers.length) {
        root.open = true;
        status.textContent = '사용할 서버와 모델을 먼저 등록하세요.';
        $('[data-local-register]',root).hidden = false;
        return;
      }
      fill(server,servers.map(item=>[item.id,localServerName(item)]),saved.serverId);
      models();
    } catch (e) { status.textContent = e.message; root.open = true; }
  };
  $('[data-local-register]',root).onclick = () => {
    const panel = openDrawer({title:'로컬 LLM 서버',bodyHTML:'<div data-local-settings></div>',width:640,focus:true,onClose:()=>{ servers = null; load(); }});
    mountLocalServerSettings($('[data-local-settings]',panel));
  };
  $('[data-local-reload]',root).onclick = () => { version++; load(); };
  return {
    show() { if (!servers) { servers = []; void load(); } },
    params: () => ready ? {serverId:server.value,account:model.value,effort:effort.value} : null
  };
}

function localServerName(item) {
  if (!item) return '';
  let host = '';
  try { host = new URL(item.url).host; } catch {}
  return [item.label || item.id, host].filter(Boolean).join(' · ');
}
function localApprovalSummary(host) {
  const cmd = $('[data-local-setting=autoApproveCommands]', host);
  const del = $('[data-local-setting=autoApproveDeletes]', host);
  const box = $('[data-local-approval]', host);
  if (!cmd || !del) {
    box.textContent = '기본은 읽기 전용입니다. 이 PC의 로컬 모델 대화에서 파일 변경과 프로그램 실행을 각각 켜면 매번 승인을 요청합니다.';
    return;
  }
  if (cmd.dataset.unknown || del.dataset.unknown) { box.textContent = '승인 정책을 확인할 수 없습니다.'; return; }
  const always = [], auto = [];
  (cmd.checked && del.checked ? auto : always).push('명령 실행');
  (del.checked ? auto : always).push('파일 삭제');
  box.innerHTML = `<div><b>매번 확인</b> · ${always.join(', ') || '없음'}</div><div><b>자동 허용</b> · ${auto.join(', ') || '없음'}</div>
    ${cmd.checked && !del.checked ? '<span>명령으로 파일을 삭제할 수 있어, 삭제 자동 승인이 꺼져 있으면 명령도 확인합니다.</span>' : ''}`;
}

async function mountLocalServerSettings(host) {
  const badge = $('[data-local-count]', host.closest('.settings-group') || host);
  const paint = ({ servers = [], settings, perf = {}, compatibility, toolPolicy }) => {
    if (badge) badge.textContent = servers.length ? `등록 ${servers.length}개` : '미설정';
    host.innerHTML = `<b>대화별 서버 · 실행 설정에서 선택</b>
      <p class="ums">선택한 서버로 대화·첨부 내용과 도구 결과를 보냅니다. 신뢰하는 서버만 등록하고 네트워크 연결에는 HTTPS 또는 SSH 터널을 사용하세요.</p>
      <ul class="local-hosts">${servers.map(server => `<li><span><b>${esc(localServerName(server))}</b><small role="status" data-local-health>연결 미확인</small></span>
        <button type="button" class="btn-sm" data-check-connection="${esc(server.id)}">연결 확인</button>
        ${server.id === 'default' ? '' : `<button type="button" class="ghost btn-sm" data-remove-server="${esc(server.id)}">제거</button>`}</li>`).join('') || '<li>등록된 서버 없음</li>'}</ul>
      <b>공통 실행 설정 · 모든 로컬 LLM 대화</b>
      <label class="row"><input type="checkbox" data-local-setting="limitRounds" ${settings?.limitRounds ? 'checked' : ''} ${typeof settings?.limitRounds !== 'boolean' ? 'disabled' : ''}> 모델 처리 라운드 제한 (24회)</label>
      ${toolPolicy?.readOnly ? '' : `<label class="row"><input type="checkbox" data-local-setting="autoApproveCommands" ${typeof settings?.autoApproveCommands !== 'boolean' ? 'data-unknown="1"' : ''} ${settings?.autoApproveCommands ? 'checked' : ''} ${typeof settings?.autoApproveCommands !== 'boolean' ? 'disabled' : ''}> 명령 실행 자동 승인</label>
      <label class="row"><input type="checkbox" data-local-setting="autoApproveDeletes" ${typeof settings?.autoApproveDeletes !== 'boolean' ? 'data-unknown="1"' : ''} ${settings?.autoApproveDeletes ? 'checked' : ''} ${typeof settings?.autoApproveDeletes !== 'boolean' ? 'disabled' : ''}> 파일 삭제 자동 승인</label>`}
      <div class="settings-summary" data-local-approval aria-live="polite"></div>
      <form class="chat-me-bar">
        <label class="chat-me-field">서버 이름 <input name="label" maxlength="80" required></label>
        <label class="chat-me-field">API 주소 <input name="url" type="url" placeholder="http://127.0.0.1:11434" maxlength="512" required></label>
        <button type="submit" class="primary btn-sm">서버 추가</button>
      </form><p class="ums" role="status" data-local-status></p>`;
    const form = $('form', host), status = $('[data-local-status]', host);
    localApprovalSummary(host);
    for (const test of host.querySelectorAll('[data-check-connection]')) {
      test.onclick = async () => {
        const result = $('[data-local-health]', test.closest('li'));
        test.disabled = true;
        result.textContent = '확인 중…';
        try {
          const query = new URLSearchParams({ server: test.dataset.checkConnection, models: '1' });
          const data = await api(localServerApi + '?' + query, { requireOk:true });
          result.textContent = data.models?.length ? `연결 확인됨 · 모델 ${data.models.length}개` : '모델 없음';
        } catch (e) { result.textContent = e.message; }
        finally { test.disabled = false; }
      };
    }

    if (compatibility) mountLocalCompatibility(host, servers.filter(server => server.models?.length), perf);
    async function save(body, checkbox) {
      const controls = [...host.querySelectorAll('button, [data-local-setting]')].filter(control => !control.disabled);
      controls.forEach(control => { control.disabled = true; });
      if (checkbox) localApprovalSummary(host);
      status.textContent = checkbox ? '설정 저장 중' : '서버 확인 중';
      try {
        const data = await api(localServerApi, { method: 'POST', body, requireOk: true });
        if (checkbox) {
          checkbox.defaultChecked = checkbox.checked = data.settings[checkbox.dataset.localSetting];
          status.textContent = '설정을 저장했습니다.';
        } else {
          paint(data);
          if (body.action === 'remove') {
            const next = $('form', host);
            next.elements.label.value = form.elements.label.value;
            next.elements.url.value = form.elements.url.value;
          }
          $('[data-local-status]', host).textContent = '서버 목록을 저장했습니다.';
          void refreshOverview();
        }
      } catch (error) {
        if (checkbox) checkbox.checked = checkbox.defaultChecked;
        status.textContent = error.message;
      } finally { controls.forEach(control => { control.disabled = false; }); if (checkbox) localApprovalSummary(host); }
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
    host.querySelectorAll('[data-remove-server]').forEach(button => { button.onclick = async () => {
      const id = button.dataset.removeServer;
      if (await confirmHubAction({title:'서버 등록 제거',target:localServerName(servers.find(x => x.id === id)),detail:'Hub의 서버 목록에서 제거합니다. 연결된 대화가 있으면 유지됩니다.',action:'제거'})) save({action:'remove', id});
    }; });
  };
  try { paint(await api(localServerApi, { requireOk: true })); }
  catch (error) { if (badge) badge.textContent = '확인 필요'; host.textContent = error.message; }
}

function mountLocalCompatibility(host, servers, perf) {
  if (!servers.length) return;
  const box = document.createElement('div');
  host.append(box);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    box.textContent = '호환성 검사는 Hub가 설치된 PC에서 시작하세요.';
    return;
  }
  box.innerHTML = `<div class="chat-me-bar">
    <label class="chat-me-field">서버 <select data-check-server></select></label>
    <label class="chat-me-field">모델 <select data-check-model></select></label>
    <button type="button" class="ghost btn-sm" data-check-tools>호환성 검사</button>
  </div><div class="ums">선택한 서버의 모델에 예제만 보냅니다. 실제 파일 변경이나 명령 실행은 없습니다.</div>
  <div role="status" class="ums"></div>
  <div class="chat-me-bar">
    <label class="chat-me-field">서버 컨텍스트 한도 <select data-context-limit></select></label>
    <button type="button" class="ghost btn-sm" data-context-apply>한도 저장</button>
  </div><p class="ums" data-context-note role="status"></p>`;
  const server = $('[data-check-server]', box), model = $('[data-check-model]', box);
  const button = $('button', box), output = $('[role=status]', box);
  server.replaceChildren(...servers.map(s => new Option(s.label, s.id)));
  const limit = $('[data-context-limit]', box), save = $('[data-context-apply]', box);
  const note = $('[data-context-note]', box);
  const describe = () => {
    const entry = servers[server.selectedIndex], detected = entry.contextLengths?.[model.value];
    const source = Number.isSafeInteger(detected) ? `모델 한도 ${detected.toLocaleString()}토큰 · ` : '';
    const scope = entry.protocol === 'openai' ? '대화 기록 분량을 조정합니다.' : '대화 기록과 모델 요청의 num_ctx에 적용합니다.';
    note.textContent = source + '서버의 모든 모델에 적용 · ' + scope;
    save.disabled = server.disabled || Number(limit.value) === (perf[entry.id]?.maxContextTokens || 0);
  };
  limit.onchange = describe;
  model.onchange = () => { output.textContent = ''; describe(); };
  save.onclick = async () => {
    const body = { action:'perf', id:server.value, maxContextTokens:Number(limit.value) || null };
    server.disabled = model.disabled = button.disabled = limit.disabled = save.disabled = true;
    note.textContent = '한도 저장 중…';
    let error;
    try {
      const result = await api(localServerApi, { method:'POST', body, requireOk:true });
      perf = result.perf;
    } catch (e) { error = e.message; }
    server.disabled = model.disabled = button.disabled = limit.disabled = false;
    describe();
    note.textContent = error || ('저장 완료 · ' + note.textContent);
  };
  server.onchange = () => {
    const { models, id } = servers[server.selectedIndex];
    model.replaceChildren(...models.map(name => new Option(name, name)));
    if (models.includes(perf[id]?.model)) model.value = perf[id].model;
    const selected = perf[id]?.maxContextTokens || 0;
    const choices = [...new Set([4096, 8192, 16384, 32768, 65536, 131072, selected])].filter(Boolean).sort((a, b) => a - b);
    limit.replaceChildren(new Option('서버 기본값', '0'), ...choices.map(n => new Option(
      (n === 4096 ? '경량 · ' : '') + n.toLocaleString() + '토큰', String(n))));
    limit.value = String(selected);
    model.onchange();
  };
  server.onchange();
  button.onclick = async () => {
    const body = { action: 'compatibility', id: server.value, model: model.value };
    server.disabled = model.disabled = button.disabled = limit.disabled = save.disabled = true;
    output.textContent = '도구 호출 검사 중… 단계당 15초, 전체 최대 60초';
    try {
      const { steps } = await api(localServerApi, { method: 'POST', body, requireOk: true, signal: AbortSignal.timeout(65000) });
      const labels = { read_file: '읽기', search: '검색', write_file: '쓰기', apply_patch: '패치', run_command: '명령', verify: '결과 재확인' };
      const states = {
        ok: '성공', unsupported: '미지원 · 도구 호출 없음', wrongTool: '오류 · 다른 도구 선택',
        invalidArgs: '오류 · 인수 형식', mismatch: '오류 · 예제와 불일치', format: '오류 · 응답 형식',
        length: '오류 · 출력 한도', server: '오류 · 모델 응답 실패', connection: '오류 · 서버 연결 실패',
        timeout: '오류 · 시간 초과', skipped: '건너뜀', http: '오류 · HTTP',
      };
      output.textContent = steps.map(s => labels[s.name] + ' ' + states[s.status] + (s.http ? ' ' + s.http : '')).join(' / ');
    } catch (error) {
      output.textContent = error.name === 'TimeoutError' ? '검사 시간 초과' : error.message;
    } finally { server.disabled = model.disabled = button.disabled = limit.disabled = false; describe(); }
  };
}

function structuredFileResults(results) {
  if (!results?.length) return '';
  const rows = results.map(({ ok, text }) => `<li>${ok ? '성공' : '실패'} — ${esc(text)}</li>`).join('');
  const failed = results.every(item => !item.ok);
  return `<details${failed ? ' open' : ''}><summary>${failed ? '파일 변경 성공 기록 없음' : '파일 도구 실행 결과'}</summary><ul>${rows}</ul></details>`;
}

function structuredToolRows(tools, asParts = false) {
  const labels = { running: '실행 중', done: '완료', failed: '실패', stopped: '중단', reused: '이전 결과 사용' };
  const reasons = { unavailable: '등록되지 않은 도구', denied: '승인되지 않은 호출', execution: '도구 실행 오류',
    arguments: '도구 입력 형식 오류', 'not-found': '파일 또는 폴더를 찾을 수 없음', access: '경로에 접근할 수 없음' };
  const alternatives = { open_file: 'read_file', apply_patch: 'edit_file' };
  const rows = (tools || []).map(({ name, outcome, reason, detail: recordedDetail }) => {
    const alternative = reason === 'unavailable' && Object.hasOwn(alternatives, name) ? ' · ' + alternatives[name] + ' 사용' : '';
    const recovery = {denied:'승인 상태 확인', arguments:'입력값 확인', 'not-found':'작업 폴더와 경로 확인', access:'접근 권한 확인'};
    const detail = (reasons[reason] || (outcome === 'failed' ? reasons.execution : '')) + alternative +
      (outcome === 'failed' && recovery[reason] ? ' · ' + recovery[reason] : '');
    const tone = outcome === 'failed' ? 'lim' : outcome === 'done' ? 'ok' : outcome === 'running' ? 'warn' : '';
    return `<li><div class="structured-tool-line"><code>${esc(name)}</code><span class="badge ${tone}">${labels[outcome] || '실행 중'}</span></div>
      ${detail ? '<span class="structured-tool-detail">' + esc(detail) + '</span>' : ''}
      ${recordedDetail ? '<details><summary>오류 상세</summary><pre class="structured-tool-detail" tabindex="0" role="region" aria-label="도구 오류 상세">' + esc(recordedDetail.replace(/\x1b\[[0-9;]*m/g, '')) + '</pre></details>' : ''}</li>`;
  });
  return asParts ? rows : rows.join('');
}

function liveToolParts(chat) {
  const all = chat.tools || [];
  if (all.length < 5 && !(chat.toolCount > 5)) return structuredToolRows(all, true);
  const active = all.filter(t => t.outcome === 'running');
  const failed = all.filter(t => t.outcome === 'failed');
  const rest = all.filter(t => !['running','failed'].includes(t.outcome));
  const stopped = rest.filter(t=>t.outcome==='stopped').length;
  const completed = Math.max(0, (chat.toolFinished ?? rest.length + failed.length) - failed.length - stopped);
  const parts = [`<li class="tool-tally">완료 ${completed} · 실패 ${failed.length}${stopped ? ` · 중단 ${stopped}` : ''} · 실행 중 ${active.length}</li>`,
    ...structuredToolRows([...active, ...failed], true)];
  if (rest.length) parts.push(`<li><details data-recent-tools><summary>최근 처리 내역 ${rest.length}건</summary>
    <ul class="structured-tool-list">${structuredToolRows(rest)}</ul></details></li>`);
  return parts;
}

function structuredFailure(error, index) {
  const text = String(error).trim();
  const lead = text.split('\n')[0].slice(0, 130);
  return `<div class="request-failure"><p role="status">요청 실패 · ${esc(lead)}</p>
    ${text !== lead ? `<details><summary>전체 오류 보기</summary><pre>${esc(text)}</pre></details>` : ''}
    ${index >= 0 ? `<button type="button" class="ghost btn-sm" data-structured-retry="${index}">요청 수정 후 분기</button>` : ''}</div>`;
}

function reviewedReceipts(tool) {
  const rows = tool?.recovery;
  return Array.isArray(rows) ? rows : rows ? [rows] : [];
}

function reviewedFiles(message, index) {
  if (message.role !== 'assistant' || !message.tools) return '';
  return message.tools.flatMap((tool, i) => reviewedReceipts(tool).map((r, n) => {
    if (!r?.path || !['restore', 'untrash', 'undo-create'].includes(r.action)) return '';
    const label = r.action === 'untrash' ? '휴지통으로 이동' : r.folder ? '폴더 생성' : r.action === 'undo-create' ? '파일 생성' : '파일 변경';
    const undo = r.id ? ` <button type="button" class="ghost btn-sm" data-reviewed-file="${index}:${i}:${n}">되돌리기</button>` : '';
    return `<p class="structured-tool-detail">${label} · ${esc(r.path)}${undo}</p>`;
  })).join('');
}

async function recoverReviewedFile(button, cwd, receipt) {
  const { action, id, path, hash } = receipt;
  const deleted = action === 'untrash', created = action === 'undo-create';
  if (!id || !cwd || (!deleted && ((!created && action !== 'restore') || !hash)) || button.disabled) return;
  button.disabled = true;
  try {
    const ok = await confirmHubAction({ title: receipt.folder ? '생성한 빈 폴더를 휴지통에 넣을까요?' : created ? '생성한 파일을 휴지통에 넣을까요?' : '이 변경을 되돌릴까요?', target: path,
      detail: deleted ? '같은 이름의 파일이 있으면 복구하지 않습니다.' : '승인한 변경 이후 내용이 바뀌면 복구하지 않습니다.',
      action: '되돌리기' });
    if (!ok || !button.isConnected) { button.disabled = false; return; }
    await api('/api/code/operation', { method: 'POST', requireOk: true, body: { action, id, cwd, path, expectedHash: hash } });
    button.textContent = '복구 완료';
    toast(receipt.folder ? '생성한 빈 폴더를 허브 휴지통에 넣었습니다.' : created ? '생성한 파일을 허브 휴지통에 넣었습니다.' : '원래 상태로 복구했습니다.');
  } catch (error) {
    button.disabled = false;
    toast(error.message, 5000, 'danger');
  }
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
    ...(message.role === 'user' ? [['edit', '수정 후 새 분기에서 재실행', ICO.edit]] : []),
    ['fork', '이 지점에서 분기 만들기', ICO.branch],
    ['copy', message.role === 'user' ? '내 메시지 복사' : '답변 복사', ICO.copy],
  ];
  return '<span class="msg-acts">' + buttons.map(([action, label, icon]) =>
    `<button class="ghost icon-btn btn-sm" type="button" data-structured-msg="${index}" data-msg-action="${action}"
      title="${label}" aria-label="${label}">${icon}</button>`).join('') + '</span>';
}

function structuredAssistant(agent, name, body, live = false, metaHtml = '', index) {
  return `<div class="msg assistant${live ? ' msg-live' : ''}"${index === undefined ? '' : ` data-structured-row="${index}" data-feed-reply`}><div class="msg-av">${agentIcon(agent)}</div>
    <div class="msg-col"><div class="msg-hd"><span class="w-role" title="${esc(name)}">${esc(name)}</span>
      ${live ? '<span class="chat-working-pill"><span class="chat-working-text" data-structured-live role="status">응답 중</span><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span></span>' : ''}</div>
      <div class="msg-bubble"${live ? ' hidden' : ''}>${body}</div>${metaHtml}</div></div>`;
}

function structuredDraft(cwd,local) {
  const toPath=(file,dir,progress)=>local && localImageFile.test(file.name)
    ? uploadChatFile(file,dir,progress) : fileToPath(file,dir,progress);
  return {attached:createAttachmentStrip(null,cwd,null,{toPath}),
    references:new Map(),pendingReferences:new Set()};
}

function mountStructuredChat(view, gen, chat) {
  chat.partial ||= '';
  const label = structuredLabels[chat.agent] || '에이전트', id = chat.id;
  const parent = chat.branch;
  const chatName = () => chat.agent === 'local' ? chat.account || label : label;
  const destination = () => [chat.serverLabel || chat.serverId, chatName(), chat.cwd].filter(Boolean).join(' · ');
  setBar(`<h2><button class="ghost" type="button" data-structured-title aria-expanded="false">${esc(chat.title || label + ' 채팅')}</button></h2><button class="ghost btn-sm" data-structured-list type="button">${chat.agent === 'local' ? '새 대화' : '대화 목록'}</button>
    <button class="ghost btn-sm" type="button" data-structured-verify aria-haspopup="menu">개발 도구</button>`);
  const titleButton=$('[data-structured-title]', $('#bar'));
  titleButton.title=titleButton.textContent;
  titleButton.onclick=()=>titleButton.setAttribute('aria-expanded',String(titleButton.getAttribute('aria-expanded')!=='true'));
  $('[data-structured-list]', $('#bar')).onclick = () => select({ kind: 'structured', agent: chat.agent, cwd: chat.cwd, group: chat.group });
  const verify=$('[data-structured-verify]', $('#bar'));

  const local = chat.agent === 'local';
  const partsKey = 'api-parts:' + JSON.stringify([id,chat.agent,chat.cwd,chat.account,chat.serverId]);
  const draftParts = ChatFeed.position(partsKey) || structuredDraft(chat.cwd,local);
  ChatFeed.remember(partsKey,null);
  view.innerHTML = `<div class="chat-split api-chat-workspace"><div class="chat-shell" data-link-cwd="${esc(chat.cwd)}">
    <div class="chat-scroll"><h2 class="sr-only">대화 내용</h2><div class="chat" data-structured-messages></div>
      <div class="chat-bottom-float" hidden><button type="button" class="scroll-bottom-btn" aria-label="대화 최하단으로 이동">${ICO.chevDown}<span>최하단</span></button></div>
    </div>
    <div class="chat-reply-bar">
      <div class="chat-conn-bar"><span class="chat-conn-pill" title="${esc(chat.cwd)}">${agentIcon(chat.agent)}<span data-structured-model>${esc(chatName())}</span></span>
        ${chat.agent === 'local' ? '<label><span>추론 성능</span> <select aria-label="추론 성능" data-local-effort></select></label>' : ''}</div>
      <div class="chat-me-bar" role="status" data-structured-status></div>
      <div class="chat-me-bar" data-structured-pending hidden>
        <span role="status">전송 미확인 · 자동 재전송을 보류했습니다.</span>
        <button type="button" class="btn-sm" data-check-delivery>접수 확인</button>
        <button type="button" class="ghost btn-sm" data-dismiss-delivery>대기 해제</button>
      </div>
      <div class="chat-me-bar" data-structured-prompt hidden></div>
      <div class="chat-queue-panel" data-structured-queue aria-label="메시지 전송 대기열" hidden></div>
      <div class="att-strip" data-structured-files hidden></div>
      <div class="chat-quote-bar" data-structured-quote hidden>
        <button type="button" class="ghost btn-sm chat-quote-lbl" data-structured-quote-text></button>
        <button type="button" class="ghost icon-btn btn-sm" data-structured-quote-clear aria-label="참조 해제">${ICO.close}</button>
      </div>
      <form class="chat-reply-in chat-comp-host">
        ${HUB_TOOLS_MENU.attachmentButton()}
        <textarea rows="1" aria-label="메시지" placeholder="메시지 입력" maxlength="100000"></textarea>
        <button class="danger btn-sm" type="button" data-structured-stop hidden>중단</button>
        <button class="primary chat-send-btn" aria-label="대화 전송">${ICO.send || '전송'}</button>
      </form>
    </div></div>
    ${chat.agent === 'local' ? `<div class="chat-pv-resizer" hidden role="separator" aria-orientation="vertical" aria-label="미리보기 크기 조절"></div>
    <aside class="chat-pv-pane" hidden aria-label="미리보기"></aside>
    <nav class="pv-rail" aria-label="우측 툴박스">
      <button type="button" class="pv-rail-btn" data-pv-side="preview" aria-pressed="false" aria-label="미리보기">${ICO.eye}</button>
      <button type="button" class="pv-rail-btn" data-pv-side="refs" aria-pressed="false" aria-label="산출물">${ICO.clip}</button>
    </nav>` : ''}
    </div>`;
  const progressView = window.ChatProgress?.mount($('.chat-shell',view),{sessionId:id});
  const host = $('[data-structured-messages]', view), status = $('[data-structured-status]', view);
  if (parent?.parentSessionId && Number.isInteger(parent.atIndex)) {
    const back = document.createElement('button');
    back.className = 'ghost btn-sm chat-parent';
    back.textContent = '← 원본 · ' + (parent.parentTitle || recentSession(parent.parentSessionId)?.title || parent.parentSessionId) + ' · #' + (parent.atIndex + 1);
    back.title = back.textContent;
    back.onclick = () => select({ kind: 'structured', id: parent.parentSessionId });
    $('.chat-scroll', view).before(back);
  }
  const prompt = $('[data-structured-prompt]', view), form = $('form', view), input = $('textarea', form);
  const send = $('.chat-send-btn', form), stop = $('[data-structured-stop]', form);
  const canRun = chat.cwd && typeof openPreviewLab === 'function' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const scope = {sid:id};
  verify.onclick = () => openMoreMenu(verify, [
    {label:'테스트 기기',onClick:()=>openAndroidTestDevice(file => attached.addFiles([file]))},
    ...(canRun ? [
      {label:'새 화면 실행 및 검증',onClick:()=>openPreviewLab(scope)},
      {divider:true},
      {label:'여러 에이전트로 비교',onClick:()=>openProjectCandidates(null,null,scope,input.value.trim(),comparisonSent)},
      {label:'독립 브랜치에서 새 작업',onClick:async()=>{
        if(!await confirmHubMessage('현재 브랜치의 마지막 커밋에서 별도 작업 폴더와 세션을 만들까요? 저장소의 미커밋 변경은 포함되지 않습니다.'))return;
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
    ] : []),
    {divider:true},
    local && {label:'이 대화 삭제',tone:'danger',icon:ICO.trash,disabled:posting || working(),onClick:()=>hideRecentRecord(id,verify,chat)},
  ]);
  const comparisonSent=text=>{
    if(gen!==viewGen || !text || input.value.trim()!==text || quoted || attached.snapshot().length)return;
    inputHistory?.sent(text,{preserveNewerDraft:true});
    ChatFeed.clearSent(input, host);
    render();
  };
  const suggestComparison=chat.cwd && typeof candidateSuggestion==='function' ? candidateSuggestion(form,()=>({sid:id}),comparisonSent) : null;
  const effort = $('[data-local-effort]', view);
  const queuePanel = $('[data-structured-queue]', view);
  const scroll = host.parentElement, bottom = $('.chat-bottom-float', scroll);
  const follow = ChatFeed.follow(scroll, input, bottom);
  const parts = [];
  const historyKey = 'api-page:' + id;
  const savedRow = ChatFeed.position('api:' + id)?.anchor?.id;
  let firstRow = Math.min(ChatFeed.position(historyKey) ?? Infinity,
    savedRow == null ? Infinity : Math.max(0, Number(savedRow) - 20), Math.max(0, chat.messages.length - 120));
  let replies = 0;
  let dirtyFrom = Infinity;
  let queueSignature, shownTools, quoted, branching = false;
  const quoteBar = $('[data-structured-quote]', view);
  const jumpToQuote = quote => {
    const index = quote.id ? chat.messages.findIndex(message => message.id === quote.id) : quote.index;
    if (index >= 0 && index < firstRow) {
      dirtyFrom = firstRow = Math.max(0, index - 20);
      ChatFeed.remember(historyKey, firstRow);
      render();
    }
    const row = $(`:scope > [data-structured-row="${index}"]`, host);
    if (!row) return toast('원본 메시지를 찾을 수 없습니다.');
    row.scrollIntoView({ block: 'nearest' });
    row.classList.add('msg-jump-flash');
    setTimeout(() => row.classList.remove('msg-jump-flash'), 1400);
  };
  const quotePreview = $('[data-structured-quote-text]', view);
  const syncQuote = window.messageQuote.controls(quoteBar,quotePreview,input);
  const setQuote = draftParts.setQuote = (value,focus=true) => {
    quoted = draftParts.quote = value && focus ? { ...value, ...window.messageQuote.normalize(value.text) } : value;
    quoteBar.hidden = !value;
    quotePreview.textContent = quoted ?
      `#${quoted.index + 1} ${chat.messages[quoted.index]?.role === 'user' ? '나' : chat.messages[quoted.index]?.model || label} 참조 · ${quoted.truncated ? '2,400자까지 전송 · ' : ''}“${quoted.text.replace(/\s+/g, ' ').slice(0, 160)}”` : '';
    quotePreview.title = quoted?.text || '';
    syncQuote();
    if (!focus) return;
    if (quoted) window.hubStyleFx?.feedback?.(quoteBar, 'quote');
    input.focus({ preventScroll: true });
  };
  quotePreview.onclick = () => { if (quoted) jumpToQuote(quoted); };
  const quoteMessage = (index, selection) => {
    const message = chat.messages[index];
    if (message && (selection || message.text)) setQuote({ index, id: message.id, text: selection || message.text });
  };
  window.HUB_UX?.bindMessageSwipe?.(host);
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
  const {attached,references,pendingReferences} = draftParts;
  draftParts.updateDraft = updateDraft;
  const showAttachments = (ready, loading, failed) => {
    attachmentReady = ready;
    attachmentLoading = loading;
    attachmentFailed = failed;
    render();
  };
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
      references.set(result.path, result.sessionId || ref.sessionId);
      if (!attached.snapshot().some(item => item.path === result.path)) attached.addPaths([{ path: result.path, name: result.title }]);
      if (form.isConnected) input.focus({ preventScroll: true });
    } catch (error) { if (form.isConnected) toast(error.message, 6000, 'danger', {
        label: '다시 시도', onClick: () => form.isConnected && form._addSessionReference(ref),
      }); }
    finally { pendingReferences.delete(key); draftParts.updateDraft?.(); }
  };
  attachFileInput($('.chat-shell', view), null, chat.cwd, { onFiles: attached.addFiles, onPaths: attached.addPaths });
  HUB_TOOLS_MENU.bindAttachments(form, chat.cwd, () => attached);
  const working = () => ['working', 'waiting', 'stopping'].includes(chat.status);
  const settingsVersion = () => ({ settingsRevision: chat.settingsRevision || 0 });
  const cursor = () => ({ compact: 1, ...settingsVersion(), after: chat.revision, offset: chat.partial.length, status: chat.status, phase: chat.phase || '', prompt: chat.prompt?.id || '', toolSeq: chat.toolSeq || 0, queue: (chat.queue || []).map(item => item.id).join(',') });
  function remount(next) {
    stopStructuredChatView?.();
    mountStructuredChat(view, gen, next);
    const field = $('form[data-review-chat] textarea', view);
    field.value = input.value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function applyUpdate(update) {
    const { messagesFrom, messages, completedFrom, partialFrom, partial, compact, ...fields } = update;
    const incremental = Number.isInteger(messagesFrom);
    // The cursor can advance during a selection. Only reconcile the DOM once it ends.
    let keep = incremental ? messagesFrom : 0;
    if (!incremental) {
      while (keep < Math.min(chat.messages.length, messages.length) &&
        JSON.stringify(chat.messages[keep]) === JSON.stringify(messages[keep])) keep++;
    }
    dirtyFrom = Math.min(dirtyFrom, keep);
    if (!incremental) {
      Object.assign(chat, update, { partial: partial || '', prompt: update.prompt || null });
      return;
    }
    if (completedFrom) messages[0].text = chat.partial.slice(0, completedFrom) + messages[0].text;
    chat.messages.length = messagesFrom;
    for (const message of messages) chat.messages.push(message);
    if (compact !== 1) Object.assign(chat, { tools: undefined, queue: undefined });
    Object.assign(chat, fields, { partial: chat.partial.slice(0, partialFrom) + partial });
  }
  const stopReceiving = () => {
    clearTimeout(updateTimer);
    updateTimer = null;
    receiver?.abort();
    receiver = null;
  };
  let recovering = false;
  const listen = async (refresh = false, once = false) => {
    if (gen !== viewGen || document.hidden || posting || receiver || updateTimer || (!refresh && !working())) return;
    const { signal } = (receiver = new AbortController());
    try {
      do {
        // Each long poll may wait 20s. A deadline belongs to one poll, not the conversation.
        const readSignal = AbortSignal.any([signal, AbortSignal.timeout(once ? 8000 : 30000)]);
        const update = await structuredGet({ id, ...cursor(), wait: !once && working() ? '1' : '0' }, readSignal);
        if (signal.aborted || gen !== viewGen) return;
        if (update.agent && update.agent !== chat.agent) {
          if (!quoted && !attached.snapshot().length && !attachmentLoading && !pendingReferences.size) {
            const latest = await structuredGet({ id }, readSignal);
            if (!signal.aborted && gen === viewGen) remount(latest);
          } else toast('다른 화면에서 AI를 변경했습니다. 첨부와 인용을 확인한 후 다시 열어 주세요.');
          return;
        }
        if (update.changed === false && !recovering) continue;
        const previous = chat.settingsRevision;
        const streamOnly = !recovering && update.compact === 1 && update.messagesFrom === chat.messages.length &&
          !update.messages.length && !('queue' in update || 'prompt' in update) &&
          update.status === chat.status && update.phase === chat.phase && update.settingsRevision === previous;
        recovering = false;
        if (update.changed !== false) applyUpdate(update);
        if (!local && previous !== chat.settingsRevision) toast('다른 화면에서 실행 계정이 변경됐습니다. 실행 설정을 확인하세요.');
        if (chat.agent === 'local' && previous !== chat.settingsRevision) {
          $('[data-structured-model]', view).textContent = chatName();
          loadEffort();
          toast('다른 화면에서 실행 설정이 변경됐습니다. 서버·모델과 폴더 접근 범위를 확인하세요.');
        }
        if (streamOnly) {
          if (!ChatFeed.defer(host, render)) renderMessages();
        } else render();
        if (update.changed === undefined) {
          if (working()) updateTimer = setTimeout(() => { updateTimer = null; void listen(); }, 650);
          break;
        }
      } while (!once && working() && !signal.aborted && gen === viewGen);
    } catch (error) {
      if (gen !== viewGen || signal.aborted) return;
      recovering = true;
      status.classList.remove('sr-only');
      status.textContent = '연결 복구 중 · ' + error.message;
      if (partialNode && !ChatFeed.locked(host)) $('[data-structured-live]', partialNode).textContent = status.textContent;
      updateTimer = setTimeout(() => { updateTimer = null; void listen(refresh); }, 1500);
      return false;
    } finally {
      if (receiver?.signal === signal) receiver = null;
    }
  };
  host.parentElement._refreshSession = async () => {
    if (posting) return 'sending';
    // Replace only the waiting GET. Resume live updates after this snapshot.
    stopReceiving();
    const result = await listen(true, true);
    if (host.isConnected) void listen();
    return posting ? 'sending' : result;
  };
  const lifetime = new AbortController();
  const delivery=chat.deliveryReceipts && typeof structuredDelivery==='function'
    ? structuredDelivery(id,body=>structuredPost(body,cursor(),AbortSignal.timeout(body.action==='receipt'?10000:45000))) : null;
  const pendingBar=$('[data-structured-pending]',view);
  $('[data-dismiss-delivery]',pendingBar).onclick=async()=>{
    const item=delivery?.check();
    if (!item || posting || !await confirmHubMessage('대화와 작업 결과를 직접 확인했나요? 대기를 해제해도 원래 요청은 취소되지 않습니다. 같은 내용을 다시 보내면 중복 실행될 수 있습니다.')) return;
    if (gen!==viewGen || posting || delivery.check()!==item) return;
    delivery.clear(item);
    render();
    input.focus({preventScroll:true});
  };
  const reconnect=()=>{
    if(document.hidden || gen!==viewGen || posting)return;
    stopReceiving();
    const item=delivery?.check();
    if(!item)return void listen(true);
    void request('receipt',item,item.draft,item.attachments,item.reference);
  };
  $('[data-check-delivery]',pendingBar).onclick=reconnect;
  const visibilityChanged = () => document.hidden ? stopReceiving() : reconnect();
  const events = {signal:lifetime.signal};
  window.addEventListener('offline',stopReceiving,events);
  window.addEventListener('online',reconnect,events);
  window.addEventListener('hub-reconnected',reconnect,events);
  document.addEventListener('visibilitychange',visibilityChanged,events);
  stopStructuredChatView = () => {
    stopReceiving();
    lifetime.abort();
    attached.mount(null,null);
    draftParts.setQuote = draftParts.updateDraft = null;
    if (quoted || attached.hasItems() || pendingReferences.size) ChatFeed.remember(partsKey,draftParts);
    if (preview && window.ACH_PREVIEW.getActiveController() === preview) window.ACH_PREVIEW.setActiveController(null);
    stopStructuredChatView = null;
  };
  const request = async (action, params, draft = '', attachments = [], reference = null) => {
    if (posting) return;
    stopReceiving();
    posting = true;
    render();
    if (action === 'stop') stop.textContent = '중단 요청 중…';
    if (action === 'send' || action === 'receipt') {
      status.classList.remove('sr-only');
      status.textContent = action === 'send' ? '전송 중' : '전송 상태 확인 중…';
    }
    let errorText;
    try {
      const message=action==='send'||action==='queue';
      if (message) await progressView?.ready();
      const body={action,id,...settingsVersion(),...params};
      const next=action==='receipt'?await delivery.recover(params)
        : message && delivery?await delivery.send(body,{draft,attachments,reference,draftParts}):await structuredPost(body,cursor());
      if (message || action==='receipt') {
        if (draft) inputHistory?.sent(draft, { preserveNewerDraft: true });
        const source = message ? draftParts : params.draftParts;
        if (attachments.length) source.attached.discard(attachments);
        if (reference && source.quote===reference) {
          source.quote=null;
          source.setQuote?.(null,false);
        }
      }
      if (gen !== viewGen) return;
      if (action === 'stop') window.hubStyleFx?.feedback?.(stop,'stop');
      applyUpdate(next);
      if (message || action==='receipt') {
        const job=next.deliveryReceipt?.jobId;
        if (action==='receipt' && !draft && job) {
          const message=chat.messages.find(m=>m.role==='user'&&m.id===job)||chat.queue?.find(m=>m.id===job);
          if (message && !quoted && !attached.hasItems()) draft=message.text;
        }
        if (input.value.trim() === draft) ChatFeed.clearSent(input, host);
        if (action==='receipt') toast('이전 메시지 · ' + (structuredStatus[next.deliveryReceipt?.state] || (next.deliveryReceipt?.state==='queued' ? '대기 중' : '접수 확인')));
        void refreshOverview();
      }
    } catch (error) {
      errorText = error.message;
      if (error.status === 409 && gen === viewGen) {
        const latest = await structuredGet({ id }).catch(() => null);
        if (latest && latest.agent === chat.agent && gen === viewGen) {
          applyUpdate(latest);
          $('[data-structured-model]', view).textContent = chatName();
          if (local) loadEffort();
        }
      }
    }
    finally {
      posting = false;
      if (gen === viewGen) { render(); if (errorText) { status.classList.remove('sr-only'); status.textContent = errorText; } void listen(); }
    }
  };
  function updateDraft() {
    suggestComparison?.(input.value);
    const busy = working();
    const canQueue = chat.agent === 'local' && Number.isInteger(chat.toolSeq);
    const pending=delivery?.check();
    pendingBar.hidden=!pending||Boolean(pending.sending);
    for (const button of pendingBar.querySelectorAll('button')) button.disabled=posting;
    const disabled = posting || !!pending || (busy && !canQueue) || pendingReferences.size > 0
      || attachmentLoading || attachmentFailed || (!input.value.trim() && !attachmentReady);
    if (send.disabled !== disabled) send.disabled = disabled;
  }
  function render() {
    updateDraft();
    const paused = ChatFeed.defer(host, render);
    if (!paused) renderMessages();
    renderControls();
  }
  function renderMessages() {
    const newAnswer = rendered > 0 && chat.messages.length > rendered && chat.messages.at(-1)?.role === 'assistant';
    if (dirtyFrom < rendered || rendered !== chat.messages.length) {
      replies = chat.messages.filter(m => m.role === 'assistant').length;
    }
    const finish = follow('api:' + id, replies);
    const changed = dirtyFrom < rendered;
    if (changed) {
      firstRow = Math.min(firstRow, Math.max(0, chat.messages.length - 120));
      rendered = Math.max(firstRow, dirtyFrom);
    }
    dirtyFrom = Infinity;
    const showLive = working();
    const chatError = chat.status === 'failed' ? chat.error || structuredStatus.failed : '';
    if (errorNode && (!chatError || chatError !== errorNode._failure || rendered !== chat.messages.length)) {
      errorNode.remove();
      errorNode = null;
    }
    if (changed || rendered < chat.messages.length || shownPartial !== chat.partial || !!partialNode !== showLive || !host.firstChild) {
      $(':scope > .empty', host)?.remove();
      if (changed || rendered < chat.messages.length || !showLive) {
        partialNode?.remove();
        partialNode = null;
        rendered = Math.max(firstRow, rendered);
        const previous = chat.messages.slice(firstRow, rendered).findLast(message => structuredMessageDay(message.ts));
        let lastDay = structuredMessageDay(previous?.ts);
        parts.length = rendered - firstRow;
        parts.push(...chat.messages.slice(rendered).map((message, offset) => {
          const index = rendered + offset;
          const images = (message.imagePaths || []).map(path =>
            `<a href="#" class="badge artlink art-chip" data-apath="${esc(path)}">${esc(base(path))}</a>`).join(' ');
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
          const body = `<div class="msg-body${message.role === 'assistant' ? ' md' : ''}">${reference}${origin}${structuredToolHistory(message.tools)}${chat.canReviewEdits ? reviewedFiles(message, index) : ''}${completion || structuredMessageText(displayed, invalidReply ? '로컬 모델이 사용자에게 표시할 답변을 반환하지 않았습니다.' : '')}${images}${message.error ? structuredFailure(message.error, local ? chat.messages.findLastIndex((m, i) => i < index && m.role === 'user') : -1) : ''}${structuredFileResults(message.fileResults)}</div>`;
          const timeHtml = (message.role === 'assistant' && !message.error && chat.status === 'done' && index === chat.messages.length - 1 ?
            '<span class="ok">완료</span>' : '') + structuredMessageTime(message.ts);
          const actions = chat.agent === 'local' ? structuredMessageActions(index, message) :
            `<span class="msg-acts"><button class="ghost icon-btn btn-sm" type="button" data-structured-msg="${index}" data-msg-action="quote" title="이 메시지 참조" aria-label="이 메시지 참조">${ICO.reply}</button></span>`;
          const meta = timeHtml || actions ? '<div class="msg-meta">' + actions + timeHtml + '</div>' : '';
          return daySep + (message.role === 'assistant' ? structuredAssistant(message.agent || chat.agent, message.model || structuredLabels[message.agent] || label, body, false, meta, index)
            : `<div class="msg user" data-structured-row="${index}"><div class="msg-bubble">${body}</div>${meta}</div>`);
        }));
        const earlier = firstRow && '<button class="ghost btn-sm" type="button" data-api-older>이전 메시지 더 보기</button>';
        ChatFeed.patch(host, [earlier, ...parts]);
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
        if (chat.partial !== shownPartial) {
          if (chat.partial.startsWith(shownPartial)) body.append(document.createTextNode(chat.partial.slice(shownPartial.length)));
          else body.textContent = chat.partial;
          if (chat.partial) window.hubStyleFx?.reply?.(body);
        }
      }
      shownPartial = chat.partial;
      if (!host.firstChild) host.innerHTML = '<div class="empty">첫 메시지를 입력하세요.</div>';
    }
    if (chatError && !errorNode && chat.messages.at(-1)?.error !== chatError) {
      host.insertAdjacentHTML('beforeend', '<div class="msg assistant"><div class="msg-bubble" role="status" data-structured-error></div></div>');
      errorNode = $('[data-structured-error]', host.lastElementChild);
      const lastRequest = chat.messages.findLastIndex(m => m.role === 'user');
      errorNode.innerHTML = structuredFailure(chatError, chat.agent === 'local' ? lastRequest : -1);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'primary btn-sm';
      button.textContent = '실행 설정';
      button.onclick = () => runButton.click();
      errorNode.firstElementChild.append(button);
      if (chat.agent !== 'local' && chat.messages[lastRequest]?.text) {
        errorNode.firstElementChild.insertAdjacentHTML('beforeend',
          '<button type="button" class="ghost btn-sm" data-restore-request>마지막 요청문 불러오기</button>');
      }
      // Track the message row separately from committed messages so retries can append in order.
      errorNode = errorNode.closest('.msg');
      errorNode._failure = chatError;
    }
    const text = chatError ? '' : chat.error || (chat.status === 'working' && localPhaseLabels[chat.phase]) || structuredStatus[chat.status] || '';
    if (partialNode) {
      const progress = chat.toolCount ? '도구 처리' + ' ' + (chat.toolFinished || 0) + '/' + chat.toolCount : '';
      const status = $('[data-structured-live]', partialNode);
      const label = [text, progress].filter(Boolean).join(' · ');
      if (status.textContent !== label) status.textContent = label;
      $('.typing-dots', partialNode).hidden = chat.status !== 'working' && chat.status !== 'stopping';
      window.hubStyleFx?.status(status.closest('.chat-working-pill'), chat.status !== 'working' ? null
        : chat.phase === 'tool' ? 'tool' : chat.phase === 'responding' || chat.partial ? 'streaming' : 'thinking');
      const tools = $('[data-live-tools]', partialNode);
      if (shownTools !== tools || tools.dataset.seq !== String(chat.toolSeq || 0)) {
        shownTools = tools;
        tools.dataset.seq = String(chat.toolSeq || 0);
        const expanded = tools.querySelector('li > details[data-recent-tools]')?.open;
        ChatFeed.patch(tools, liveToolParts(chat));
        if (expanded) {
          const recent = $('[data-recent-tools]', tools);
          if (recent) recent.open = true;
        }
        tools.hidden = !chat.tools?.length;
        $('.msg-bubble', partialNode).hidden = !chat.partial && tools.hidden;
      }
    }
    finish();
    if (newAnswer) window.hubStyleFx?.reply?.(host.querySelector(`[data-structured-row="${chat.messages.length-1}"] .msg-bubble`),true,chat.agent);
  }
  function renderControls() {
    const showLive = working();
    const pill = $('[data-structured-model]', view);
    const endpoint = destination();
    const short = !chat.messages.length && local ? endpoint : chatName();
    if (pill.textContent !== short) pill.textContent = short;
    if (pill.parentElement.title !== endpoint) pill.parentElement.title = endpoint;
    pill.parentElement.classList.toggle('chat-empty-target', local && !chat.messages.length);
    const text = (chat.agent === 'local' && chat.status === 'failed' ? chat.error || structuredStatus.failed : '') ||
      chat.error || (showLive && localPhaseLabels[chat.phase]) || structuredStatus[chat.status] || '';
    const items = chat.queue || [];
    const queueKey = JSON.stringify([showLive, posting, items.map(item => [item.id, item.text.slice(0, 180)])]);
    if (queueSignature !== queueKey) {
      queueSignature = queueKey;
      queuePanel.hidden = !items.length;
      const folded = items.length > 1 && queuePanel.dataset.expanded !== 'true';
      if (!items.length) delete queuePanel.dataset.expanded;
      queuePanel.toggleAttribute('data-folded', folded);
      queuePanel.innerHTML = items.length ? `<p data-queue-note>${showLive ? '완료 후 자동 전송 대기' : '전송 대기'} · ${items.length}건
        ${items.length > 1 ? `<button type="button" class="ghost btn-sm" data-queue-fold aria-expanded="${!folded}">${folded?'모두 보기':'접기'}</button>` : ''}
        ${!showLive ? '<button type="button" class="btn-sm" data-queue-action="queue-resume">이어서 보내기</button>' : ''}</p>
        <ol class="chat-queue-list">${items.map(item => `<li><div class="chat-queue-row">
          <span class="chat-queue-text">${esc(item.text.slice(0, 180))}</span>
          <button type="button" class="ghost btn-sm" data-queue-action="queue-remove" aria-label="${esc(item.text.slice(0, 36) + ' 대기 취소')}" data-id="${esc(item.id)}">취소</button></div></li>`).join('')}</ol>` : '';
      for (const button of queuePanel.querySelectorAll('button')) button.disabled = posting;
    }
    status.classList.toggle('sr-only', showLive || !text || chat.status === 'done' || (chat.agent === 'local' && chat.status === 'failed'));
    status.classList.toggle('status-label-green', !chat.error && chat.status === 'done');
    if (status.textContent !== text) status.textContent = text;
    const queued = chat.agent === 'local' && Number.isInteger(chat.toolSeq) && (showLive || items.length);
    send.setAttribute('aria-label', queued ? '대기 메시지 추가' : '대화 전송');
    send.title = queued ? '대기 메시지 추가' : '대화 전송';
    input.placeholder = queued ? '메시지를 입력하면 대기열에 추가됩니다' : '메시지 입력';
    send.hidden = showLive && !queued;
    stop.hidden = !showLive;
    stop.textContent = chat.status === 'stopping' ? '중단 요청 중' : '중단';
    stop.disabled = posting || chat.status === 'stopping';
    $('[data-local-run-settings]', view)?._syncRunSettings?.();
    if (effort) effort.disabled = posting || working() || effort.options.length < 2;
    if (lastPrompt === chat.prompt?.id) {
      if (chat.prompt?.localOnly) for (const b of prompt.querySelectorAll('button')) b.disabled = posting;
      return;
    }
    lastPrompt = chat.prompt?.id;
    prompt.replaceChildren();
    prompt.hidden = !chat.prompt;
    if (!chat.prompt) return;
    const { id: promptId, title, buttons, suggestions, secret } = chat.prompt;
    const caption = document.createElement('span');
    caption.textContent = chat.prompt.queued ? '답장 접수 · 빈자리 대기' : title;
    if (chat.prompt.localOnly) {
      caption.tabIndex = 0;
      caption.style.maxHeight = '30dvh';
      caption.style.overflow = 'auto';
      caption.style.flexBasis = '100%';
      caption.style.whiteSpace = 'pre-wrap';
      caption.style.overflowWrap = 'anywhere';
      if (chat.prompt.expiresAt) caption.textContent += '\n승인 기한 ' + new Date(chat.prompt.expiresAt).toLocaleTimeString();
    }
    prompt.append(caption);
    if (chat.prompt.persisted) {
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'ghost btn-sm';
      dismiss.textContent = '질문 닫기';
      dismiss.onclick = () => request('dismiss-questions', { promptId });
      prompt.append(dismiss);
    }
    const reply = value => request('answer', { promptId, value });
    for (const { label, value } of [...buttons, ...(suggestions || [])]) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'ghost btn-sm'; button.textContent = chat.prompt.queued ? '답장 취소' : label;
      button.disabled = posting && !!chat.prompt.localOnly;
      button.onclick = () => reply(value);
      prompt.append(button);
    }
    if (suggestions && !chat.prompt.localOnly) {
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
    if (send.disabled || slash?.dispatch()) return;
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
    const queued = chat.agent === 'local' && Number.isInteger(chat.toolSeq) && (working() || chat.queue?.length);
    window.hubMotion?.icon?.(send, queued ? 'queued' : 'send');
    void request(queued ? 'queue' : 'send', { text, revision: chat.revision, ...(images.length ? { imagePaths: images.map(file => file.path) } : {}),
      ...(reference && chat.messageReferences ? { quote: { index: reference.index, id: reference.id, text: reference.text } } : {}),
      ...(effort?.value ? { effort: effort.value } : {}) }, draft, files, reference);
  };
  const forkAt = async (index, text) => {
    if (branching) return;
    branching = true;
    try {
      const next = await structuredPost({ action: text === undefined ? 'fork' : 'fork-replay', id, index, revision: chat.revision, ...settingsVersion(), text });
      if (gen !== viewGen) return;
      void refreshRecent(true);
      void refreshOverview();
      await select({ kind: 'structured', id: next.id });
    } finally { branching = false; }
  };
  host.onclick = event => {
    if (event.target.closest('[data-api-older]')) {
      const anchor = host.querySelector('[data-structured-row]');
      const top = anchor?.getBoundingClientRect().top;
      firstRow = Math.max(0, firstRow - 120);
      ChatFeed.remember(historyKey, firstRow);
      dirtyFrom = firstRow;
      render();
      if (anchor?.isConnected) scroll.scrollTop += anchor.getBoundingClientRect().top - top;
      return;
    }
    const reference = event.target.closest('[data-structured-reference]');
    if (reference) {
      const message = chat.messages[Number(reference.dataset.structuredReference)];
      const legacy = !message?.quote && window.messageQuote.parse(message?.text || '');
      if (message?.quote || legacy) jumpToQuote(message.quote || { index: legacy.index - 1 });
      return;
    }
    if (event.target.closest('[data-restore-request]')) {
      if (working() || posting) return;
      const last = chat.messages.findLast(m => m.role === 'user');
      if (input.value.trim()) return toast('작성 중인 메시지를 먼저 확인하세요.');
      if (last?.text && form._stageReview(last.text)) input.focus();
      else toast('요청문을 불러오지 못했습니다.');
      return;
    }
    const restore = event.target.closest('[data-reviewed-file]');
    if (restore && chat.canReviewEdits && !working() && !posting) {
      const [message, tool, item] = restore.dataset.reviewedFile.split(':').map(Number);
      const receipt = reviewedReceipts(chat.messages[message]?.tools?.[tool])[item];
      if (receipt) void recoverReviewedFile(restore, chat.cwd, receipt);
      return;
    }
    const retry = event.target.closest('[data-structured-retry]');
    if (retry) {
      const index = Number(retry.dataset.structuredRetry);
      if (index < firstRow) jumpToQuote({index});
      const edit = $(`[data-structured-msg="${index}"][data-msg-action="edit"]`,host);
      if (edit) edit.click();
      else toast('원본 요청을 찾을 수 없습니다.');
      return;
    }
    const button = event.target.closest('[data-structured-msg]');
    if (!button) return;
    const index = Number(button.dataset.structuredMsg), message = chat.messages[index];
    if (!message) return;
    const text = message.text || '';
    const report = error => toast(error.message, 4000, 'danger');
    switch (button.dataset.msgAction) {
      case 'copy': void copyText(text, button); break;
      case 'quote': quoteMessage(index, window.messageQuote.selection(button.closest('[data-structured-row]'))); break;
      case 'fork': void forkAt(index).catch(report); break;
      case 'edit': {
        const bubble = $('.msg-bubble', button.closest('.msg'));
        if ($('.msg-edit-box', bubble)) return;
        const editor = document.createElement('form');
        editor.className = 'msg-edit-box';
        editor.innerHTML = `<textarea aria-label="수정할 메시지" maxlength="100000" required></textarea>
          <p class="muted">원본은 그대로 두고 수정한 메시지로 새 분기를 시작합니다.</p>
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
          render();
        };
        $('[data-cancel-edit]', editor).onclick = cancel;
        editor.onkeydown = ke => { if (!ke.isComposing && ke.keyCode !== 229 && ke.key === 'Escape') { ke.preventDefault(); cancel(); } };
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
    const toggle = event.target.closest('[data-queue-fold]');
    if (toggle) {
      const folded = queuePanel.toggleAttribute('data-folded');
      queuePanel.dataset.expanded = toggle.ariaExpanded = String(!folded);
      toggle.textContent = folded ? '모두 보기' : '접기';
      return;
    }
    const button = event.target.closest('[data-queue-action]');
    if (button) void request(button.dataset.queueAction, { queueId: button.dataset.id });
  };
  const slash = local && typeof bindSlashPicker === 'function' ? bindSlashPicker(input, () => ({
    agent: chat.agent, cwd: chat.cwd, sid: id,
    openChatAction: action => {
      if (action === 'android') return openAndroidTestDevice(file => attached.addFiles([file]));
      if (action === 'settings' && runButton?.getAttribute('aria-expanded') === 'false') runButton.click();
    },
  }), () => form.requestSubmit(), {showButton:false, hubOnly:true}) : null;
  input.oninput = updateDraft;
  const inputHistory = window.bindPromptHistory?.(input, id, {
    onChange: updateDraft, lifetime: lifetime.signal,
    getHistory: () => chat.messages.filter(message => message.role === 'user' && !message.origin && message.text)
      .slice(-100).reverse().map(message => message.text),
  });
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
    if (!chat.messages.length) void api(localServerApi, {requireOk:true}).then(({servers}) => {
      if (seq !== effortRequest || gen !== viewGen) return;
      chat.serverLabel = servers?.find(s => s.id === (chat.serverId || 'default'))?.label;
      renderControls();
    }).catch(() => {});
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
  }
  {
    runButton = document.createElement('button');
    runButton.type = 'button';
    runButton.className = 'ghost btn-sm';
    runButton.textContent = '실행 설정';
    runButton.title = '실행 설정 (AI / 계정 / 모델)';
    runButton.setAttribute('aria-label', '실행 설정');
    runButton.setAttribute('aria-expanded', 'false');
    const runLock = () => working() ? '작업 종료 후 설정을 변경할 수 있습니다.'
      : chat.prompt ? '대기 중인 질문에 먼저 답하세요.'
      : chat.queue?.length ? '대기 메시지를 처리하거나 취소한 뒤 설정을 변경할 수 있습니다.'
      : posting ? '요청 처리 중입니다.' : '';
    runButton.onclick = () => {
      const version = { ...settingsVersion(), previousAccount: chat.account, revision: chat.revision };
      return openRunSettings({ ...chat, effort: effort?.value }, runButton, form, runLock, async settings => {
        if (settings.agent !== chat.agent && (quoted || attached.snapshot().length || attachmentLoading || pendingReferences.size))
          throw Error('AI 전환 전에 첨부와 인용을 해제하세요.');
        stopReceiving();
        posting = true;
        render();
        try {
          const next = await structuredPost({ action: 'configure', id, ...version, ...settings });
          if (gen !== viewGen) return;
          void refreshOverview();
          if (next.agent !== chat.agent) {
            remount(next);
            return;
          }
          applyUpdate(next);
          if (!local) {
            toast('실행 설정을 적용했습니다. 다음 메시지부터 사용합니다.');
            return;
          }
          localRunPreference({ serverId: chat.serverId, account: chat.account, effort: chat.effort });
          $('[data-structured-model]', view).textContent = chatName();
          loadEffort();
        } finally {
          posting = false;
          if (gen === viewGen && form.isConnected) { render(); void listen(true); }
        }
      });
    };
    $('.chat-conn-bar', view).append(runButton);
  }
  if (draftParts.quote) setQuote(draftParts.quote,false);
  attached.mount($('[data-structured-files]',view),showAttachments);
  if(delivery?.check())reconnect();
  else void listen();
}
