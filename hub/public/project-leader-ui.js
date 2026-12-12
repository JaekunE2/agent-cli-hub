const projectLeaderOpen = new Set();
const projectLeaderSending = new Set();
const projectLeaderPending = new Map();
const projectLeaderExpanded = new Map();
const projectLeaderRead = new Map();
let projectLeaderCaret;
let reopenProjectLeaderHistory;

function preserveProjectLeaderFocus(id) {
  const input = document.getElementById('projectLeaderInput');
  const history = document.getElementById('projectLeaderHistory');
  reopenProjectLeaderHistory = state.sel.id === id && (history?.open || history?.matches(':popover-open')) ? id : null;
  projectLeaderCaret = input && state.sel.id === id && input === document.activeElement
    ? { id, start: input.selectionStart, end: input.selectionEnd } : null;
}

function projectLeaderHTML() {
  return `<aside class="pj-leader" id="projectLeaderPanel" aria-labelledby="projectLeaderTitle" hidden>
    <header class="row"><strong id="projectLeaderTitle">메인 에이전트</strong><span class="ums" data-leader-version></span>
      <div class="row pj-leader-actions"><span class="ums pj-leader-config" data-leader-config aria-live="polite"></span><button type="button" class="ghost btn-sm" data-leader-settings hidden>실행 설정</button>
      <button type="button" class="ghost btn-sm pj-leader-history-button" popovertarget="projectLeaderHistory" aria-controls="projectLeaderHistory">대화 기록</button>
      <button type="button" class="ghost btn-sm" data-close-leader>접기</button></div></header>
    <span class="sr-only" role="status" data-leader-unread></span>
    <form aria-label="메인 에이전트에게 요청">
      <label class="sr-only" for="projectLeaderInput">프로젝트 요청</label>
      <textarea id="projectLeaderInput" rows="2" name="prompt" required maxlength="6000" placeholder="예. 검색을 고치고 모바일도 확인해줘"></textarea>
      <button class="primary btn-sm" type="submit">보내기</button>
      <span class="ums" role="status" data-leader-status></span>
    </form>
    <dialog class="pj-leader-history" id="projectLeaderHistory" popover aria-labelledby="projectLeaderHistoryTitle">
      <header class="drw-head"><h2 id="projectLeaderHistoryTitle">프로젝트 대화 기록</h2>
        <button type="button" class="ghost btn-sm" popovertarget="projectLeaderHistory" popovertargetaction="hide" autofocus>닫기</button>
      </header>
      <p class="ums pj-leader-empty" data-leader-empty>아직 대화 기록이 없습니다.</p>
      <div class="pj-leader-log" role="log" aria-label="프로젝트 대화" tabindex="0" hidden></div>
    </dialog>
  </aside>`;
}

const projectApiName = agent => agent === 'claude-api' ? 'Claude API' : providerName(agent);
const projectApiMode = agent => agent === 'local' || agent === 'claude-api';
const projectApiFields = `<div class="pj-leader-options" data-project-api-options hidden>
  <label data-project-local-server>서버<select name="apiServer"></select></label>
  <div class="pj-me-grid"><label>API 모델<select name="apiModel"></select></label>
  <label>API 추론 성능<select name="apiEffort"></select></label></div><small class="ums" data-project-api-status role="status"></small>
</div>`;

function bindProjectApiFields(dialog, mode, cliOptions, initial) {
  const host = dialog.querySelector('[data-project-api-options]');
  const serverLabel = host.querySelector('[data-project-local-server]');
  const server = host.querySelector('[name=apiServer]');
  const model = host.querySelector('[name=apiModel]');
  const effort = host.querySelector('[name=apiEffort]');
  const status = host.querySelector('[role=status]');
  const option = (id, label = id) => new Option(label, id);
  const submit = dialog.querySelector('.dlg-foot .primary') || {};
  let epoch = 0, effortsEpoch = 0;
  const syncEffort = async (desired, current) => {
    const request = ++effortsEpoch;
    effort.replaceChildren(option('auto', '자동'));
    if (!model.value) return;
    try {
      const result = await api(`${localServerApi}?${new URLSearchParams({ server: server.value, model: model.value })}`, { requireOk: true });
      if (epoch !== current || request !== effortsEpoch) return;
      effort.replaceChildren(...(result.efforts || ['auto']).map(id => option(id, localEffortLabels[id] || id)));
      if ([...effort.options].some(item => item.value === desired)) effort.value = desired;
    } catch (error) { if (epoch === current && request === effortsEpoch) status.textContent = error.message; }
  };
  const sync = async () => {
    const current = ++epoch;
    server.onchange = model.onchange = null;
    const type = mode.value;
    const isApi = projectApiMode(type);
    host.hidden = !isApi;
    cliOptions.hidden = isApi;
    serverLabel.hidden = type !== 'local';
    server.required = type === 'local';
    model.required = type === 'local';
    submit.disabled = type === 'local';
    status.textContent = '';
    if (!isApi) return;
    if (type === 'claude-api') {
      const models = FALLBACK_CLI_OPTIONS.claude.models;
      const configured = initial?.agent === type ? initial : null;
      model.replaceChildren(option('', 'API 기본 모델'), ...models.map(item => option(item.id, item.label)));
      if (configured?.model && !models.some(item => item.id === configured.model)) model.add(option(configured.model));
      model.value = configured?.model || '';
      effort.replaceChildren(option('', 'API 기본값'), ...['low', 'medium', 'high', 'xhigh', 'max'].map(id => option(id, localEffortLabels[id] || id)));
      effort.value = configured?.effort || '';
      status.textContent = 'Hub에 설정된 Anthropic API 키를 사용합니다.';
      return;
    }
    status.textContent = '등록된 서버를 불러오는 중…';
    try {
      const { servers = [] } = await api(localServerApi, { requireOk: true });
      if (epoch !== current || !dialog.isConnected) return;
      const configured = initial?.agent === type ? initial : null;
      server.replaceChildren(...servers.map(item => option(item.id, item.label || item.id)));
      if (servers.some(item => item.id === configured?.serverId)) server.value = configured.serverId;
      const fillModels = (desired, desiredEffort) => {
        const models = servers.find(item => item.id === server.value)?.models || [];
        model.replaceChildren(...models.map(id => option(id)));
        if (models.includes(desired)) model.value = desired;
        submit.disabled = !model.value;
        status.textContent = model.value ? '' : '설정에서 모델이 등록된 로컬 LLM 서버를 추가하세요.';
        void syncEffort(desiredEffort, current);
      };
      server.onchange = () => fillModels();
      model.onchange = () => void syncEffort('', current);
      fillModels(configured?.model, configured?.effort);
    } catch (error) { if (epoch === current) status.textContent = error.message; }
  };
  mode.addEventListener('change', sync);
  void sync();
}

function projectApiFormValue(form, agent) {
  return { agent, model: String(form.get('apiModel') || ''), effort: String(form.get('apiEffort') || ''),
    ...(agent === 'local' ? { serverId: String(form.get('apiServer') || '') } : {}) };
}

function projectLeaderCardHTML(turn, card, expanded) {
  const { activity } = card;
  const status = card.blocked ? `· 확인 필요${card.reason ? ` — ${esc(card.reason)}` : ''}` : stageBadgeHTML(card.stage);
  const title = `${esc(card.title)} ${status}`;
  if (!activity) return `<li>${title}</li>`;
  const key = `${turn.id}:${card.id}`;
  const lastReply = activity.messages.findLast(message => message.role === 'assistant');
  const destination = activity.destination;
  return `<li class="pj-leader-card">
    <details data-leader-card="${esc(key)}"${expanded.has(key) ? ' open' : ''}>
      <summary>${title}</summary>
      ${activity.messages.map(message => `<div class="pj-leader-card-message"><strong>${message.role === 'assistant' ? '작업 에이전트' : '전달된 지시'}</strong><p>${esc(message.text)}${message.truncated ? '…' : ''}</p></div>`).join('')}
      ${destination ? `<button type="button" class="ghost btn-sm" data-leader-conversation="${esc(destination.kind)}" data-leader-session="${esc(destination.id)}">전체 대화 열기</button>` : ''}
    </details>
    ${lastReply ? `<p class="pj-leader-card-preview"><strong>작업 에이전트</strong> ${esc(lastReply.text)}${lastReply.truncated ? '…' : ''}</p>` : ''}
    ${activity.question ? `<p class="pj-leader-card-question">${esc(activity.question)}</p>` : ''}
  </li>`;
}

function projectLeaderSettingsForm(project, settings, onSaved, supportsApi) {
  const inherited = ['claude', 'codex', 'agy'].includes(project.agent) ? project : { agent: 'codex' };
  const selected = settings?.agent || '';
  const agents = ['', 'codex', 'claude', 'agy', ...(supportsApi ? ['claude-api', 'local'] : [])];
  const dialog = projectDialog('메인 에이전트 실행 설정', `
    <label>메인 에이전트 실행 방식<select name="agent">${agents.map(agent => `<option value="${agent}"${agent === selected ? ' selected' : ''}>${esc(agent ? projectApiName(agent) : `Project 기본 · ${providerName(inherited.agent)}`)}</option>`).join('')}</select></label>
    <div class="pj-leader-options" data-leader-options>${projectAccountField}${projectModelEffortFields}</div>${projectApiFields}`, async form => {
    const agent = form.get('agent');
    const next = projectApiMode(agent) ? projectApiFormValue(form, agent) : agent
      ? { agent, account: String(form.get('account') || ''), model: String(form.get('model') || '').trim(), effort: String(form.get('effort') || '') } : null;
    const result = await api('/api/projects/leader', { method: 'PUT', body: { projectId: project.id, settings: next }, requireOk: true });
    onSaved(result);
  });
  dialog.querySelector('[data-cli-opt-hint]').remove();
  const cli = projectApiMode(selected) ? null : settings;
  bindProjectAccounts(dialog, cli?.account, inherited, cli?.model, cli?.effort, { autoPickAccount: false, ignoreAgent: projectApiMode });
  const agent = dialog.querySelector('[name=agent]');
  const options = dialog.querySelector('[data-leader-options]');
  bindProjectApiFields(dialog, agent, options, settings);
  const sync = () => { options.hidden = !agent.value || projectApiMode(agent.value); };
  agent.addEventListener('change', sync);
  sync();
}

function mountProjectLeader(project, button, panel) {
  const { id, scope } = project;
  const version = scope.number;
  const draftKey = `ach.leader.draft:${id}`;
  const requestKey = `ach.leader.request:${id}`;
  const openKey = `ach.leader.open:${id}`;
  const form = panel.querySelector('form');
  const input = form.elements.prompt;
  const log = panel.querySelector('[role=log]');
  const history = panel.querySelector('#projectLeaderHistory');
  const historyButton = panel.querySelector('.pj-leader-history-button');
  const historyClose = history.querySelector('button');
  const unreadStatus = panel.querySelector('[data-leader-unread]');
  const popoverSupported = typeof history.showPopover === 'function' && 'popoverTargetElement' in historyButton;
  const historyOpen = () => history.open || (popoverSupported && history.matches(':popover-open'));
  const expanded = projectLeaderExpanded.get(id) || new Set();
  projectLeaderExpanded.set(id, expanded);
  log.addEventListener('toggle', event => {
    const details = event.target;
    const key = details.dataset?.leaderCard;
    if (key) details.open ? expanded.add(key) : expanded.delete(key);
  }, true);
  const status = panel.querySelector('[data-leader-status]');
  const send = form.querySelector('button');
  const settingsButton = panel.querySelector('[data-leader-settings]');
  let settings, settingsRevision = 0, supportsApi;
  const syncSettings = result => {
    if (!Object.hasOwn(result, 'settings')) return;
    settings = result.settings;
    supportsApi = !!result.effectiveSettings;
    settingsButton.hidden = false;
    const effective = result.effectiveSettings || { agent: result.effectiveAgent };
    const config = panel.querySelector('[data-leader-config]');
    const label = [projectApiName(effective.agent), effective.accountLabel || effective.serverLabel, effective.model,
      effective.effort && (localEffortLabels[effective.effort] || effective.effort)].filter(Boolean).join(' · ');
    if (config.textContent !== label) { config.textContent = label; config.title = label; }
  };
  settingsButton.onclick = () => projectLeaderSettingsForm(project, settings, result => {
    settingsRevision++;
    syncSettings(result);
  }, supportsApi);
  const title = value => value ? `v${value}` : '기본 작업';
  panel.querySelector('[data-leader-version]').textContent = title(version);
  try { input.value = sessionStorage.getItem(draftKey) || ''; } catch {}
  const saveDraft = () => { try { sessionStorage.setItem(draftKey, input.value); } catch {} };
  input.addEventListener('input', saveDraft);
  let timer, signature = '', latestTurns = [];
  const markBusy = busy => { send.disabled = busy; status.textContent = busy ? '요청 처리 중…' : ''; };
  const render = turns => {
    const next = JSON.stringify(turns);
    if (signature === next) return;
    const atEnd = !signature || log.scrollHeight - log.scrollTop - log.clientHeight < 30;
    signature = next;
    log.hidden = !turns.length;
    panel.querySelector('[data-leader-empty]').hidden = !!turns.length;
    log.innerHTML = turns.map(turn => `<article><strong>나 · ${esc(title(turn.version))}</strong><p>${esc(turn.prompt)}</p>
      <strong>메인 에이전트</strong><p>${esc(turn.state === 'planning' ? '요청을 살펴보고 있습니다…' : turn.state === 'interrupted' ? '이전 요청이 중단되었습니다. 다시 보내주세요.' : turn.reply || '')}</p>
      ${turn.targetVersion ? `<p>v${esc(turn.targetVersion)} 작업 폴더 생성</p>` : turn.versionProposal ? `<p>제안 버전 v${esc(turn.versionProposal)}</p>` : ''}
      ${turn.proposals?.length ? `<ul>${turn.proposals.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
      ${turn.cards?.length ? `<ul class="pj-leader-cards">${turn.cards.map(card => projectLeaderCardHTML(turn, card, expanded)).join('')}</ul>` : ''}</article>`).join('');
    if (atEnd) log.scrollTop = log.scrollHeight;
  };
  const updateHistory = () => {
    const replies = new Set();
    for (const turn of latestTurns) {
      if (turn.reply) replies.add(JSON.stringify([turn.id, turn.reply]));
      for (const card of turn.cards || []) {
        const activity = card.activity;
        const reply = activity?.messages.findLast(message => message.role === 'assistant');
        if (reply || activity?.question) replies.add(JSON.stringify([card.id, reply?.text, activity.question]));
      }
    }
    const open = historyOpen();
    if (open || !projectLeaderRead.has(id)) projectLeaderRead.set(id, replies);
    const seen = projectLeaderRead.get(id);
    const unread = !open && [...replies].some(reply => !seen.has(reply));
    if (historyButton.hasAttribute('data-unread') !== unread) {
      historyButton.toggleAttribute('data-unread', unread);
      historyButton.textContent = unread ? '새 답변' : '대화 기록';
      historyButton.setAttribute('aria-label', unread ? '대화 기록 · 새 답변' : '대화 기록');
      unreadStatus.textContent = unread ? '프로젝트 대화에 새 답변이 있습니다.' : '';
    }
    if (open) render(latestTurns);
  };
  if (popoverSupported) history.addEventListener('toggle', updateHistory);
  else {
    history.removeAttribute('popover');
    historyButton.setAttribute('aria-expanded', 'false');
    historyButton.onclick = () => {
      if (history.open) history.close();
      else { history.show(); historyButton.setAttribute('aria-expanded', 'true'); updateHistory(); }
    };
    historyClose.onclick = () => history.close();
    history.addEventListener('close', () => {
      historyButton.setAttribute('aria-expanded', 'false');
      if (!panel.hidden) historyButton.focus();
    });
  }
  log.addEventListener('click', event => {
    const open = event.target.closest('[data-leader-conversation]');
    if (!open) return;
    const kind = open.dataset.leaderConversation;
    select({ kind, id: open.dataset.leaderSession, project: id, projectVersion: version, projectTab }, kind === 'term' ? 'chat' : undefined);
  });
  async function refresh() {
    clearTimeout(timer);
    if (!panel.isConnected || panel.hidden) return;
    const revision = settingsRevision;
    try {
      const result = await api(`/api/projects/leader?projectId=${encodeURIComponent(id)}`, { requireOk: true });
      if (!panel.isConnected || panel.hidden) return;
      latestTurns = result.turns;
      updateHistory();
      if (revision === settingsRevision) syncSettings(result);
      markBusy(projectLeaderSending.has(id) || result.turns.some(turn => turn.state === 'planning'));
    } catch (error) { status.textContent = error.message; }
    if (panel.isConnected && !panel.hidden) timer = setTimeout(refresh, 2500);
  }
  const setOpen = (open, focus = false) => {
    if (!open && historyOpen()) popoverSupported ? history.hidePopover() : history.close();
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    try { sessionStorage.setItem(openKey, open ? '1' : '0'); } catch {}
    if (open) {
      projectLeaderOpen.add(id);
      void refresh();
      if (focus) input.focus();
    } else {
      projectLeaderOpen.delete(id);
      clearTimeout(timer);
      if (focus) button.focus();
    }
  };
  button.onclick = () => setOpen(panel.hidden, true);
  panel.querySelector('[data-close-leader]').onclick = () => setOpen(false, true);
  panel.onkeydown = event => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
    if (historyOpen()) { if (!popoverSupported) history.close(); }
    else setOpen(false, true);
  };
  input.onkeydown = event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229 || send.disabled) return;
    event.preventDefault();
    form.requestSubmit();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const prompt = input.value.trim();
    if (!prompt || send.disabled || projectLeaderSending.has(id)) return;
    let previous = projectLeaderPending.get(id);
    try { previous ||= JSON.parse(sessionStorage.getItem(requestKey)); } catch {}
    const request = previous?.prompt === prompt && previous.version === version ? previous : { projectId: id, id: newTaskId(), version, prompt };
    projectLeaderPending.set(id, request);
    try { sessionStorage.setItem(requestKey, JSON.stringify(request)); } catch {}
    projectLeaderSending.add(id);
    markBusy(true);
    let error;
    try {
      const result = await api('/api/projects/leader', { method: 'POST', body: request, requireOk: true });
      projectLeaderPending.delete(id);
      try { sessionStorage.removeItem(requestKey); } catch {}
      if (!['failed', 'interrupted'].includes(result.turn.state)) {
        if (panel.isConnected && input.value.trim() === prompt) { input.value = ''; saveDraft(); }
        else if (!panel.isConnected) {
          try {
            if (sessionStorage.getItem(draftKey)?.trim() === prompt) sessionStorage.removeItem(draftKey);
          } catch {}
          const currentInput = state.sel.id === id && document.getElementById('projectLeaderInput');
          if (currentInput?.value.trim() === prompt) currentInput.value = '';
        }
      }
      if ((result.turn.taskIds?.length || result.turn.targetVersion) && state.sel.kind === 'projects' && state.sel.id === id) {
        await refreshProjects();
        if (state.sel.kind === 'projects' && state.sel.id === id) {
          openProject(id, undefined, (state.sel.version || '') === version ? result.turn.targetVersion : undefined);
        }
      }
    } catch (err) { error = err.message; }
    finally {
      projectLeaderSending.delete(id);
      if (panel.isConnected) {
        markBusy(false);
        if (error) status.textContent = error;
        else void refresh();
      }
    }
  };
  let openByDefault = true;
  try { openByDefault = sessionStorage.getItem(openKey) !== '0'; } catch {}
  setOpen(projectLeaderOpen.has(id) || openByDefault);
  if (reopenProjectLeaderHistory === id && !panel.hidden) {
    reopenProjectLeaderHistory = null;
    if (popoverSupported) history.showPopover({ source: historyButton });
    else historyButton.click();
  }
  if (!panel.hidden && projectLeaderCaret?.id === id) {
    input.focus({ preventScroll: true });
    input.setSelectionRange(projectLeaderCaret.start, projectLeaderCaret.end);
    projectLeaderCaret = null;
  }
}
