const projectLeaderOpen = new Set();
const projectLeaderSending = new Set();
const projectLeaderPending = new Map();
window.addEventListener('online',()=>document.getElementById('projectLeaderPanel')?.refreshDelivery?.());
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
    <button type="button" class="ghost btn-sm ums pj-leader-target" data-plan-target></button>
    <span class="sr-only" role="status" data-leader-unread></span>
    <form aria-label="메인 에이전트에게 요청">
      <label class="sr-only" for="projectLeaderInput">프로젝트 요청</label>
      <textarea id="projectLeaderInput" rows="1" name="prompt" required maxlength="6000" placeholder="작업 요청 입력"></textarea>
      <button class="primary btn-sm" type="submit">보내기</button>
      <div class="pj-compose-tools">${projectTaskSizeField()}<label class="row ums"><input name="planFirst" type="checkbox"><span data-plan-label>CLI 계획 기능 사용</span></label><button type="button" class="ghost btn-sm" data-leader-direct>직접 작업 요청</button>
        <button type="button" class="ghost btn-sm" data-leader-review></button>
        <small class="ums" data-leader-breakdown></small></div>
      <button type="button" class="btn-sm ghost" data-continue-task hidden></button>
      <span class="ums" role="status" data-leader-status></span>
    </form>
    <dialog class="pj-leader-history" id="projectLeaderHistory" popover aria-labelledby="projectLeaderHistoryTitle">
      <header class="drw-head"><h2 id="projectLeaderHistoryTitle" aria-label="프로젝트 대화 기록">대화 기록</h2>
        <div class="chat-bottom-float" data-leader-bottom hidden><button type="button" class="scroll-bottom-btn" aria-label="대화 최하단으로 이동">최하단 ↓</button></div>
        <button type="button" class="ghost btn-sm" popovertarget="projectLeaderHistory" popovertargetaction="hide" autofocus>닫기</button>
      </header>
      <button hidden type="button" class="ghost btn-sm" data-next-plan></button>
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

function bindProjectApiFields(dialog, mode, cliOptions, initial, keepSaved = () => false) {
  const host = dialog.querySelector('[data-project-api-options]');
  const serverLabel = host.querySelector('[data-project-local-server]');
  const server = host.querySelector('[name=apiServer]');
  const model = host.querySelector('[name=apiModel]');
  const effort = host.querySelector('[name=apiEffort]');
  const status = host.querySelector('[role=status]');
  const option = (id, label = id) => new Option(label, id);
  const submit = dialog.querySelector('.dlg-foot .primary') || {};
  const requireSelection = () => {
    const required = mode.value === 'local' && !keepSaved();
    server.required = model.required = effort.required = required;
    submit.disabled = required && !model.value;
  };
  if (keepSaved()) {
    const fields = mode.closest('[data-task-options]') || dialog;
    fields?.addEventListener('input', requireSelection);
    fields?.addEventListener('change', requireSelection);
  }
  let epoch = 0, effortsEpoch = 0;
  const syncEffort = async (desired, current) => {
    const request = ++effortsEpoch;
    effort.replaceChildren(option('', '불러오는 중…'));
    if (!model.value) return;
    try {
      const result = await api(`${localServerApi}?${new URLSearchParams({ server: server.value, model: model.value })}`, { requireOk: true });
      if (epoch !== current || request !== effortsEpoch) return;
      const values = result.efforts?.length ? result.efforts : ['auto'];
      effort.replaceChildren(...values.map(id => option(id, localEffortLabels[id] || id)));
      if (desired && !values.includes(desired)) {
        effort.prepend(option('', '기존 추론 성능을 확인하세요.'));
        effort.value = '';
      } else if (desired) effort.value = desired;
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
    requireSelection();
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
    server.replaceChildren();
    model.replaceChildren();
    effort.replaceChildren();
    requireSelection();
    status.textContent = '등록된 서버를 불러오는 중…';
    try {
      const { servers = [] } = await api(localServerApi, { requireOk: true });
      if (epoch !== current || !dialog.isConnected) return;
      const configured = initial?.agent === type ? initial : null;
      server.replaceChildren(...servers.map(item => option(item.id, item.label || item.id)));
      if (configured?.serverId) server.value = configured.serverId;
      if (configured && !server.value) {
        server.prepend(option('', '기존 서버를 확인하세요.'));
        server.value = '';
      }
      const fillModels = (desired, desiredEffort) => {
        const models = servers.find(item => item.id === server.value)?.models || [];
        model.replaceChildren(...models.map(id => option(id)));
        if (desired && !models.includes(desired)) model.prepend(option('', '기존 모델을 확인하세요.'));
        if (desired) model.value = models.includes(desired) ? desired : '';
        requireSelection();
        status.textContent = model.value ? '' : '설정에서 모델이 등록된 로컬 LLM 서버를 추가하세요.';
        void syncEffort(desiredEffort, current);
      };
      server.onchange = () => fillModels();
      model.onchange = () => {
        requireSelection();
        status.textContent = '';
        void syncEffort('', current);
      };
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
  const status = card.reviewStatus === 'retry-queued' ? '· 재작업 대기'
    : card.blocked ? `· 확인 필요${card.reason ? ` — ${esc(card.reason)}` : ''}` : card.reason ? '· ' + esc(card.reason) : stageBadgeHTML(card.stage);
  const title = `${esc(card.title)} ${status}`;
  const link = `<button type="button" class="ghost btn-sm" data-related-card="${esc(card.id)}" aria-label="${esc(card.title)} · 관련 카드 보기">관련 카드 보기</button>`;
  if (!activity) return `<li>${title}${link}${projectChecksHTML(card)}</li>`;
  const key = `${turn.id}:${card.id}`;
  const lastReply = activity.messages.findLast(message => message.role === 'assistant');
  const destination = activity.destination;
  return `<li class="pj-leader-card">
    <details data-leader-card="${esc(key)}"${expanded.has(key) ? ' open' : ''}>
      <summary>${title}</summary>
      ${activity.messages.map(message => `<div class="pj-leader-card-message"><strong>${message.role === 'assistant' ? '작업 에이전트' : '전달된 지시'}</strong><p>${esc(message.text)}${message.truncated ? '…' : ''}</p></div>`).join('')}
      ${destination ? `<button type="button" class="ghost btn-sm" data-leader-conversation="${esc(destination.kind)}" data-leader-session="${esc(destination.id)}">전체 대화 열기</button>` : ''}
    </details>
    ${link}${projectChecksHTML(card)}
    ${lastReply ? `<p class="pj-leader-card-preview"><strong>작업 에이전트</strong> ${esc(lastReply.text)}${lastReply.truncated ? '…' : ''}</p>` : ''}
    ${activity.question ? `<p class="pj-leader-card-question">${esc(activity.question)}</p>` : ''}
  </li>`;
}

function projectLeaderSettingsForm(project, settings, onSaved, supportsApi, cursorPlan) {
  const inherited = project.agent ? project : { agent: 'codex' };
  const choose = inherited.agent === 'cursor' && !cursorPlan && (inherited.execution?.plan?.agent || 'cursor') === 'cursor';
  const defaultLabel = choose ? '설계용 CLI 또는 API 선택' : `Project 기본 · ${projectApiName(inherited.agent==='cursor' && inherited.execution?.plan?.agent || inherited.agent)}`;
  const selected = settings?.agent || '';
  const agents = ['', 'codex', 'claude', 'agy', ...(cursorPlan?['cursor']:[]), ...(supportsApi ? ['claude-api', 'local'] : [])];
  const dialog = projectDialog('메인 에이전트 실행 설정', `
    <p class="ums pj-settings-summary" data-pj-summary role="status"></p>
    <label>메인 에이전트 실행 방식<select name="agent"${choose ? ' required' : ''}>${agents.map(agent => `<option value="${agent}"${agent === selected ? ' selected' : ''}>${esc(agent ? projectApiName(agent) : defaultLabel)}</option>`).join('')}</select></label>
    <div class="pj-leader-options" data-leader-options>${projectAccountField}${projectModelEffortFields}</div>${projectApiFields}`, async form => {
    const agent = form.get('agent');
    const next = projectApiMode(agent) ? projectApiFormValue(form, agent) : agent
      ? { agent, account: String(form.get('account') || ''), model: String(form.get('model') || '').trim(), effort: String(form.get('effort') || ''), serviceTier: projectServiceTier(dialog,agent) } : null;
    const result = await api('/api/projects/leader', { method: 'PUT', body: { projectId: project.id, settings: next }, requireOk: true });
    onSaved(result);
  });
  dialog.querySelector('[data-cli-opt-hint]').remove();
  const cli = projectApiMode(selected) ? null : settings;
  bindProjectAccounts(dialog, cli?.account, inherited, cli?.model, cli?.effort, { ignoreAgent: projectApiMode, initServiceTier:cli?.serviceTier });
  const agent = dialog.querySelector('[name=agent]');
  const options = dialog.querySelector('[data-leader-options]');
  bindProjectApiFields(dialog, agent, options, settings);
  bindProjectSummary(dialog, inherited, dialog.querySelector('[data-pj-summary]'));
  const sync = () => { options.hidden = !agent.value || projectApiMode(agent.value); };
  agent.addEventListener('change', sync);
  sync();
}

function mountProjectLeader(project, button, panel) {
  const { id, scope } = project;
  const version = scope.number;
  const draftKey = `ach.leader.draft:${id}${version ? ':' + version : ''}`;
  const requestKey = `ach.leader.request:${id}${version ? ':' + version : ''}`;
  const openKey = `ach.leader.open:${id}`;
  const form = panel.querySelector('form');
  const input = form.elements.prompt;
  const size = form.elements.taskSize;
  const planFirst = form.elements.planFirst;
  planFirst.checked = planFirst.disabled = !!project.planFirst;
  planFirst.title = project.planFirst ? '프로젝트 작업 설계에서 변경' : '계획을 승인한 후 실행';
  let approvalReady = false, planSelection=false, planEditing = false, cursorPlan = false, turnsRevision = '';
  try { size.value = sessionStorage.getItem(draftKey + ':size') || 'detailed'; } catch {}
  size.onchange = () => { try { sessionStorage.setItem(draftKey + ':size', size.value); } catch {} };
  const log = panel.querySelector('[role=log]');
  const history = panel.querySelector('#projectLeaderHistory');
  const historyButton = panel.querySelector('.pj-leader-history-button');
  const historyClose = history.querySelector('[popovertargetaction="hide"]');
  const nextPlan=history.querySelector('[data-next-plan]');
  let focusPlan=state.sel.id===id ? state.sel.plan : null;
  let currentPlan;
  function jumpToPlan(key) {
    const plans=[...log.querySelectorAll('[data-plan-id]')];
    const i=plans.findIndex(el=>el.dataset.planId===(key||currentPlan));
    const target=plans[key?i:(i+1)%plans.length];
    if (!target) {
      const row=key && [...log.querySelectorAll('[data-feed-row]')].find(el=>el.dataset.feedRow===key);
      if(row){row.tabIndex=-1;row.focus({preventScroll:true});row.scrollIntoView({block:'start',behavior:'instant'})}
      return;
    }
    currentPlan=target.dataset.planId;
    const row=target.closest('article');
    row.tabIndex=-1;
    row.focus({preventScroll:true});
    row.scrollIntoView({block:'start',behavior:'instant'});
    nextPlan.textContent='검토할 계획 '+(plans.indexOf(target)+1)+'/'+plans.length+' · 다음';
    const alert=state.attention?.find(a=>a.plan===currentPlan && a.id===id);
    if(alert && !window.isAttentionAcked?.(alert))window.acknowledgeAttention?.(alert);
  }
  nextPlan.onclick=()=>jumpToPlan();
  historyButton.addEventListener('click',()=>{
    if(historyOpen() || focusPlan || history.querySelector('[data-plan-editor]'))return;
    const pending=latestTurns.findLast(t=>t.pendingApproval && !t.stale) || latestTurns.findLast(t=>t.pendingApproval);
    focusPlan=summary?.pending.at(-1) || pending?.id;
  });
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
  const send = form.querySelector('button[type=submit]');
  const sizeNote = form.querySelector('[data-leader-breakdown]');
  const reviewButton = form.querySelector('[data-leader-review]');
  reviewButton.dataset.leaderReview = id;
  paintProjectReviewButton(reviewButton, project.reviewSettings);
  reviewButton.onclick = () => projectReviewSettingsForm(state.projects.find(p => p.id === id && !p.summaryOnly) || project);
  const explainSize = () => {
    const text = { detailed:'카드마다 최대 12개 기준으로 검증', auto:'결과별로 자동 분해',
      single:'카드 한 개로 진행', parallel:'독립적인 작업부터 병렬 진행' };
    sizeNote.textContent = text[size.value];
  };
  size.addEventListener('change', explainSize);
  explainSize();
  const settingsButton = panel.querySelector('[data-leader-settings]');
  let settings, settingsRevision = 0, supportsApi, needsChoice = false;
  let planner;
  function updateTarget() {
    const target=panel.querySelector('[data-plan-target]');
    const mode=planFirst.checked?'승인 후 실행':'작업 지시 시 실행';
    const worker=project.execution?.leaderCards ? planner : project.agent;
    const info=[project.name, title(version), planner && '설계 '+projectApiName(planner),
      worker && '기본 실행 '+projectApiName(worker), mode].filter(Boolean).join(' · ');
    const short=project.name.length>10?project.name.slice(0,9)+'…':project.name;
    const compact=[short,title(version),mode].join(' · ');
    if(target.textContent!==compact)target.textContent=compact;
    target.onclick=()=>toast(target.title,6500);
    target.title=[info,scope.version?.workspace || (scope.version?.snapshotId?'보관본':project.cwd)].join('\n');
  }
  const syncSettings = result => {
    if (!Object.hasOwn(result, 'settings')) return;
    approvalReady = result.planApproval === true;
    planEditing = result.planEditing === true;
    planSelection = result.planSelection === true;
    cursorPlan = result.cursorPlan === true;
    settings = result.settings;
    supportsApi = !!result.effectiveSettings;
    settingsButton.hidden = false;
    const effective = result.effectiveSettings || { agent: result.effectiveAgent };
    const config = panel.querySelector('[data-leader-config]');
    planner=effective.agent === 'cursor' && !cursorPlan ? '' : effective.agent;
    const planLabel=panel.querySelector('[data-plan-label]');
    const caption=['local','claude-api'].includes(planner)?'API 계획 승인 요청':'CLI 계획 기능 사용';
    if(planLabel.textContent!==caption)planLabel.textContent=caption;
    updateTarget();
    needsChoice = !planner;
    const account = effective.accountLabel ? accountDisplayLabel(effective.accountLabel, effective.agent) : effective.serverLabel;
    const label = needsChoice ? '설계용 CLI 또는 API 선택' : [projectApiName(effective.agent), !settings && project.autoModel && '자동', account, effective.model,
      effective.effort && (localEffortLabels[effective.effort] || effective.effort)].filter(Boolean).join(' · ');
    if (config.textContent !== label) { config.textContent = label; config.title = label; }
  };
  settingsButton.onclick = () => projectLeaderSettingsForm(project, settings, result => {
    settingsRevision++;
    syncSettings(result);
  }, supportsApi,cursorPlan);
  const title = value => value ? `v${value}` : '기본 작업';
  panel.querySelector('[data-leader-version]').textContent = title(version);
  const planKey=draftKey+':plan';
  try {
    input.value=sessionStorage.getItem(draftKey)||'';
    if(input.value && sessionStorage.getItem(planKey)==='1')planFirst.checked=true;
  } catch {}
  const saveDraft = () => {
    try {
      if(input.value && planFirst.checked)sessionStorage.setItem(planKey,'1');
      else sessionStorage.removeItem(planKey);
      sessionStorage.setItem(draftKey,input.value);
    } catch {}
  };
  updateTarget();
  planFirst.addEventListener('change',()=>{saveDraft();updateTarget()});
  input.addEventListener('input', saveDraft);
  form.addEventListener('focusin', () => form.classList.add('writing'));
  form.addEventListener('focusout', event => {
    if (form.contains(event.relatedTarget)) return;
    requestAnimationFrame(() => {
      if (!form.contains(document.activeElement)) form.classList.remove('writing');
    });
  });
  let timer, signature = '', latestTurns = [], summary, replyKeys;
  let delivery='',lastContact;
  function pendingRequest(){
    try{return projectLeaderPending.get(requestKey)||JSON.parse(sessionStorage.getItem(requestKey));}catch{return null;}
  }
  function recordDelivery(receipt){
    lastContact=new Date().toLocaleTimeString('ko-KR');
    const pending=pendingRequest();
    if(pending && receipt?.id!==pending.id)return;
    const labels={unknown:'접수 미확인 · 초안 보존',accepted:'Hub 접수 · 처리 중',interrupted:'접수 후 중단 · 기록 확인',
      queued:'Hub 접수 · 배정 대기',delivered:'실행기에 전달',responding:'응답 시작',approval:'계획 승인 대기',
      attention:'확인 필요 · 대화 기록',failed:'요청 실패 · 기록 확인',discarded:'계획 취소',done:'작업 완료',answered:'응답 완료'};
    delivery=labels[receipt?.state]||'';
    if(pending && receipt.state!=='unknown' && !projectLeaderSending.has(id)){
      projectLeaderPending.delete(requestKey);
      try{sessionStorage.removeItem(requestKey);}catch{}
      if(!['failed','interrupted'].includes(receipt.state) && input.value.trim()===pending.prompt){
        ChatFeed.clearSent(input,log);
        saveDraft();
      }
    }
  }
  const markBusy = busy => {
    send.disabled=busy;
    const msg=busy ? delivery==='Hub 접수 · 처리 중'?delivery:'요청 처리 중…' : delivery;
    if(status.textContent!==msg)status.textContent=msg;
  };
  const linked=(project.linkedProjects||[]).map(key=>state.projects.find(p=>p.id===key)).filter(Boolean);
  if (linked.length) {
    const multi=document.createElement('details');
    multi.style.gridColumn='1/-1';
    multi.innerHTML=`<summary>여러 프로젝트에 계획 요청</summary>
      <small class="ums">현재 입력한 문장을 선택한 프로젝트의 설계 에이전트에 전달합니다. 각 프로젝트에서 승인해야 실행됩니다.</small>
      ${[project,...linked].map(p=>{
        const selected=p.id===id ? version : projectVersionPreference(p.id);
        return `<div class="row pj-multi-target"><label class="row"><input type="checkbox" value="${esc(p.id)}"><span title="${esc(p.cwd)}">${esc(p.name)}</span></label>
          <select aria-label="${esc(p.name)} 대상 버전">${['',...(p.versions||[]).map(v=>v.number)].map(n=>`<option value="${esc(n)}"${n===selected?' selected':''}>${esc(title(n))}</option>`).join('')}</select>
          <small role="status"></small></div>`;
      }).join('')}
      <button type="button" class="btn-sm" data-multi>선택한 프로젝트에 계획 요청</button>`;
    form.append(multi);
    multi.ontoggle=()=>{send.textContent=multi.open?'계획 요청':'보내기';followup.hidden=true; if(!multi.open)suggest();};
    const button=multi.querySelector('button');
    button.onclick=async()=>{
      const prompt=input.value.trim();
      const list=[...multi.querySelectorAll('input:checked')];
      if(!prompt || !list.length)return toast('요청과 대상 프로젝트를 확인하세요.');
      const targets=list.map(box=>({box,version:box.closest('.pj-multi-target').querySelector('select').value}));
      const controls=multi.querySelectorAll('select,input');
      if(!approvalReady || send.disabled)return toast('메인 에이전트 준비 후 다시 시도하세요.');
      controls.forEach(c=>c.disabled=true);
      button.disabled=true;
      projectLeaderSending.add(id);
      markBusy(true);
      const taskSize=size.value;
      try {
        for(const {box,version:targetVersion} of targets) {
          if(!panel.isConnected)break;
          const row=box.closest('.pj-multi-target');
          const note=row.querySelector('small');
          const key=requestKey+':multi:'+box.value;
          note.textContent='계획 생성 중…';
          try{
            const old=JSON.parse(sessionStorage.getItem(key)||'null');
            const body=old?.prompt===prompt && old.taskSize===taskSize && old.version===targetVersion ?
              old:{projectId:box.value,version:targetVersion,prompt,taskSize,id:newTaskId(),planFirst:true};
            sessionStorage.setItem(key,JSON.stringify(body));
            const result=await api('/api/projects/leader',{method:'POST',body,requireOk:true});
            sessionStorage.removeItem(key);
            note.textContent=result.turn.pendingApproval?'승인 대기':result.turn.reply||'대화 확인';
            box.checked=false;
          }catch(e){note.textContent=e.message}
        }
      }finally{controls.forEach(c=>c.disabled=false);projectLeaderSending.delete(id);button.disabled=false;markBusy(false);void refresh()}
    };
  }
  const followup = form.querySelector('[data-continue-task]');
  const running = (project.tasks||[]).filter(t=>t.stage==='doing' && !t.reviewPaused && !t.launchBlock);
  function suggest() {
    const value = input.value.trim().toLowerCase();
    const words=value.match(/[가-힣a-z0-9_-]{2,}/g)||[];
    const hits=running.filter(t=>{
      if(!value || (t.version||'')!==version)return false;
      const origin=latestTurns.findLast(turn=>turn.taskIds?.includes(t.id))?.prompt||'';
      const hint=[t.title,...(t.writePaths||[]),origin].join(' ').toLowerCase();
      return value.includes(t.title.toLowerCase()) || t.writePaths?.some(path=>value.includes(path.toLowerCase()))
        || words.some(w=>hint.includes(w)) || /아까|이어서|방금|다시/.test(value) && t.lastRun;
    }).sort((a,b)=>(b.lastRun?.startedAt||0)-(a.lastRun?.startedAt||0));
    followup.hidden = !hits.length || planFirst.checked || !!form.querySelector('details[open] [data-multi]');
    if (followup.hidden) return;
    followup.textContent = hits.length===1 ? hits[0].title+'에 이어서 보내기' : '이어갈 작업 선택 · '+hits.length;
    followup.onclick = ()=>hits.length===1 ? deliver(hits[0]) : openMoreMenu(followup,
      hits.map(t=>({label:t.title+' · '+(t.writePaths?.[0]||title(version)),onClick:()=>deliver(t)})));
    async function deliver(task){
      if (planFirst.checked || followup.disabled || send.disabled || !input.value.trim()) return;
      const text = input.value.trim();
      const route = '/api/projects/task-reply';
      const key = draftKey+':followup';
      let last;
      try { last=JSON.parse(sessionStorage.getItem(key)); } catch {}
      const requestId=last?.taskId===task.id && last.text===text ? last.requestId : newTaskId();
      followup.disabled=true;
      send.disabled=true;
      projectLeaderSending.add(id);
      status.textContent='작업 연결 확인 중…';
      try {
        const target=await api(route+'?'+new URLSearchParams({projectId:id,taskId:task.id}),{requireOk:true});
        if (!target.canDefer || !panel.isConnected) throw new Error('현재 연결에서 예약할 수 없습니다. 카드에서 확인하세요.');
        const body={projectId:id,taskId:task.id,text,requestId,mode:'after',termId:target.termId,sessionId:target.sessionId};
        if(last?.requestId===requestId && (last.termId!==body.termId || last.sessionId!==body.sessionId))
          throw new Error('세션이 변경됐습니다. 이전 접수를 먼저 확인하세요.');
        sessionStorage.setItem(key,JSON.stringify(body));
        const r=await api(route,{method:'POST',body,requireOk:true});
        if(r.requestId!==requestId || !['sent','queued','submitted','delivered'].includes(r.state))
          throw new Error(r.error || '카드에서 접수 상태를 확인하세요.');
        sessionStorage.removeItem(key);
        if(input.value.trim()===text) { input.value=''; saveDraft(); suggest(); }
        toast('기존 작업에 후속 요청을 전달했습니다.');
      } catch(e){toast(e.message)}
      finally { followup.disabled=false; projectLeaderSending.delete(id); markBusy(false); }
    };
  }
  input.addEventListener('input',suggest);
  planFirst.addEventListener('change',suggest);
  suggest();
  const follow = ChatFeed.follow(log, input,history.querySelector('[data-leader-bottom]'));
  function reviewStats(turn) {
    const cards=turn.cards;
    const done=cards.filter(c=>c.stage==='done').length;
    const blocked=cards.filter(c=>c.blocked).length;
    const missing=(turn.taskIds?.length||cards.length)-cards.length;
    const waiting=cards.filter(c=>c.needs?.length).length;
    let total=0,passed=0,rejected=0;
    for(const card of cards){
      for(const [i] of (card.checks||[]).entries()){
        const items=card.checkResults||[];
        const item=items.find(t=>t.id===i+1) || (!items[i]?.id && items[i]);
        total++;
        if(item?.verdict==='APPROVE')passed++;
        if(item?.verdict==='REJECT')rejected++;
      }
    }
    const status=['완료 '+done+'/'+(cards.length+missing),missing && '카드 없음 '+missing,blocked && '확인 필요 '+blocked,
      waiting && '선행 작업 대기 '+waiting].filter(Boolean).join(' · ');
    const remaining=total-passed-rejected;
    const verification=[total && '검증 통과 '+passed+'/'+total+'건',rejected && '반려 '+rejected,
      remaining && '확인 전 '+remaining].filter(Boolean).join(' · ');
    return {status,verification,blocked,done};
  }
  function leaderProgress(cards,turn) {
    const {status,verification,blocked,done}=reviewStats(turn);
    return `<section class="pj-work-result" aria-label="요청별 결과">
      <div class="row"><strong>${esc(status)}</strong><button type="button" class="ghost btn-sm" data-report>결과 복사</button></div>
      <progress value="${done}" max="${turn.taskIds?.length||cards.length}" aria-label="완료한 작업"></progress>
      ${verification?'<small>'+esc(verification)+'</small>':''}
      ${turn.dispatchError?'<div role="alert">배정 실패 · '+esc(turn.dispatchError)+
        '</div><button class="btn-sm" type="button" data-retry-dispatch>시작하지 않은 작업만 다시 배정</button>':''}
      ${blocked && (turn.targetVersion||turn.version)===version ?
        '<button type="button" class="ghost btn-sm" data-replan="'+esc(turn.id)+'">막힌 작업 수정 계획 작성</button>':''}
      </section>`;
  }
  function copyReport(t,b){
    const {status,verification}=reviewStats(t);
    const lines=[project.name+' · '+title(t.targetVersion||t.version),status,verification];
    if(t.dispatchError)lines.push('배정 실패 · '+t.dispatchError);
    for(const c of t.cards){
      const stage=projectStages.find(([s])=>s===c.stage)?.[1]||c.stage;
      lines.push(['- '+c.title,c.blocked?'확인 필요':stage,c.reason,c.commit].filter(Boolean).join(' · '));
      for(const [i,check] of (c.checks||[]).entries()){
        const rows=c.checkResults||[];
        const verdict=(rows.find(r=>r.id===i+1)||(!rows[i]?.id&&rows[i]))?.verdict;
        lines.push('  '+(verdict==='APPROVE'?'통과':verdict==='REJECT'?'반려':'확인 전')+' · '+check);
      }
    }
    return copyText(lines.filter(Boolean).join('\n'),b);
  }
  const pickKey=t=>'ach.plan.pick:'+id+':'+t.id;
  const planTasks=t=>t.proposals.map((title,i)=>({title,id:t.proposalIds?.[i],after:t.proposalAfter?.[i]||[],
    detail:t.details?.[i],aiChoice:t.choices?.[i],checks:t.proposalChecks?.[i],writePaths:t.proposalPaths?.[i],planTarget:t.before?.[i]}));
  function proposal(t) {
    if (t.state==='delegated')return t.omitted?.length?'<details><summary>실행에서 제외한 작업 '+t.omitted.length+'개</summary><p>'+esc(t.omitted.join(', '))+'</p></details>':'';
    if (!t.proposals?.length)return '';
    if (t.state==='discarded')return '<details><summary>이전 초안</summary><p>'+esc(t.proposals.join(', '))+'</p></details>';
    const tasks=planTasks(t), canEdit=planEditing && t.pendingApproval && !t.stale;
    const pick=canEdit && planSelection && tasks.length>1;
    let saved;
    try { saved=JSON.parse(sessionStorage.getItem(pickKey(t))); } catch {}
    return '<details class="pj-plan-facts"><summary>작업 '+tasks.length+'개 · 실행 순서 보기</summary><div data-plan-summary>'+projectPlanSummary(tasks,project.maxConcurrent)+'</div></details>'+
      '<ol class="pj-review-list">'+tasks.map((task,i)=>{
        const check=pick?'<input type="checkbox" data-pick-task value="'+esc(task.id)+'"'+
          (Array.isArray(saved)&&!saved.includes(task.id)?'':' checked')+'>':'';
        const before=task.planTarget;
        const edit=canEdit?' <button type="button" class="ghost btn-sm" data-edit-task="'+i+'" aria-label="'+esc('작업 {n} 수정'.replace('{n}',i+1))+'">수정</button>':'';
        const deps=task.after.map(dep=>tasks.find(x=>x.id===dep)?.title).filter(Boolean);
        return '<li><div class="pj-plan-line"><label class="pj-plan-choice">'+check+'<span>'+esc(task.title)+'</span></label>'+edit+'</div>'+
          (deps.length?'<div class="ums">선행 작업 · '+esc(deps.join(', '))+'</div>':'')+
          (before?'<details><summary>기존 카드 변경 · '+esc(before.title)+'</summary><p>'+esc(before.detail)+'</p>'+projectChecksHTML(before)+'</details>':'')+
          (task.detail?'<p>'+esc(task.detail)+'</p>':'')+projectAISelection(task.aiChoice)+projectChecksHTML(task)+'</li>';
      }).join('')+'</ol>'+(pick?'<div class="ums" role="status" data-plan-pick-note></div><button type="button" class="btn-sm ghost" data-add-required hidden>선행 작업 함께 선택</button>':'');
  }
  function syncPick(row,t,action){
    const boxes=[...row.querySelectorAll('[data-pick-task]')];
    if(!boxes.length || !t?.pendingApproval)return;
    const ids=()=>boxes.filter(b=>b.checked).map(b=>b.value);
    const tasks=planTasks(t);
    let scope=projectPlanSelection(tasks,ids());
    if(action==='required'){
      const needed=new Set(scope.missing.map(x=>x.id));
      for(const b of boxes)if(needed.has(b.value))b.checked=true;
      scope=projectPlanSelection(tasks,ids());
    }
    const {selected,missing}=scope;
    const run=row.querySelector('[data-decision=approve]');
    const all=boxes.length===selected.length;
    run.disabled=!selected.length || !!missing.length;
    run.textContent=all?'이 계획대로 실행':selected.length?'선택한 '+selected.length+'개 실행':'작업 선택 필요';
    row.querySelector('[data-add-required]').hidden=!missing.length;
    row.querySelector('[data-plan-pick-note]').textContent=missing.length?'필요한 선행 작업 · '+missing.map(t=>t.title).join(', '):
      all?'':selected.length?'선택하지 않은 '+(boxes.length-selected.length)+'건은 이번 실행에서 제외됩니다.':'실행할 작업을 선택하세요.';
    if(action || !all)row.querySelector('[data-plan-summary]').innerHTML=projectPlanSummary(selected,project.maxConcurrent);
    if(action)try{sessionStorage.setItem(pickKey(t),JSON.stringify(ids()))}catch{}
    return all?undefined:ids();
  }
  log.addEventListener('change',e=>{
    if(!e.target.matches('[data-pick-task]'))return;
    const row=e.target.closest('article');
    syncPick(row,latestTurns.find(t=>t.id===row.dataset.feedRow),'change');
  });
  const rowMarkup=new WeakMap();
  const render = turns => {
    const next = turnsRevision || JSON.stringify(turns);
    if (signature === next) return;
    if (ChatFeed.defer(log, () => render(latestTurns))) return;
    const finish = follow('leader:' + id, turns.filter(t => t.reply).length);
    signature = next;
    log.hidden = !turns.length;
    panel.querySelector('[data-leader-empty]').hidden = !!turns.length;
    ChatFeed.patch(log, turns.map(turn => {
      if(rowMarkup.has(turn))return rowMarkup.get(turn);
      const heading=turn.pendingApproval?'계획 검토':turn.state==='delegated'?'등록한 작업':turn.state==='failed'?'요청 실패':'메인 에이전트';
      const reply=turn.state==='planning'?'요청을 살펴보고 있습니다…':turn.state==='interrupted'?'이전 요청이 중단되었습니다. 다시 보내주세요.':turn.reply;
      const autoReply=['계획을 검토하고 승인하면 실행합니다.','승인한 계획을 등록했습니다.'].includes(reply);
      const html=`<article data-feed-row="${esc(turn.id)}">
      <div class="pj-turn-meta"><span>나 · ${esc(title(turn.version))}${turn.decisionVersion?' · 결정 '+esc(turn.decisionVersion):''}${turn.planRevision?' · 수정 '+turn.planRevision+'회':''}</span>
        <time>${turn.at?esc(new Date(turn.at).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})):''}</time></div>
      <p class="pj-turn-goal">${esc(turn.prompt)}</p>
      <strong class="pj-turn-status"${reply?' data-feed-reply':''}>${heading}</strong>${reply&&!autoReply?'<p>'+esc(reply)+'</p>':''}
      ${turn.targetVersion ? `<p>v${esc(turn.targetVersion)} 작업 폴더 생성</p>` : turn.versionProposal ? `<p>제안 버전 v${esc(turn.versionProposal)}</p>` : ''}
      ${proposal(turn)}
      ${turn.pendingApproval ? `<div class="row" data-plan-id="${esc(turn.id)}" data-plan-revision="${turn.planRevision||0}">
        ${turn.stale ? '<span>'+esc(turn.changes?.join(', ')||'작업')+' 변경됨</span>'+(turn.version===version?'<button type="button" class="ghost btn-sm" data-redraft>다시 계획하기</button>':'') : '<button type="button" class="primary btn-sm" data-decision="approve">이 계획대로 실행</button>'}
        <button type="button" class="ghost btn-sm" data-decision="discard">계획 취소</button></div>` :
          turn.state === 'discarded' ? '<span>취소한 계획</span>' : ''}
      ${turn.taskIds?.length ? leaderProgress(turn.cards,turn) : ''}
      ${turn.cards?.length ? `<ul class="pj-leader-cards">${turn.cards.map(card => projectLeaderCardHTML(turn, card, expanded)).join('')}</ul>` : ''}</article>`;
      if(!turn.pendingApproval)rowMarkup.set(turn,html);
      return html;
    }));
    for(const el of log.querySelectorAll('[data-plan-pick-note]')){
      const row=el.closest('article');
      syncPick(row,turns.find(t=>t.id===row.dataset.feedRow));
    }
    finish();
    const pending=turns.filter(t=>t.pendingApproval);
    nextPlan.hidden=pending.length<2;
    if (!nextPlan.hidden)nextPlan.textContent='검토할 계획 '+pending.length+'건 · 다음';
  };
  const updateHistory = () => {
    const replies = new Set(replyKeys);
    if(!replyKeys)for (const turn of latestTurns) {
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
    const count = open ? 0 : [...replies].filter(reply => !seen.has(reply)).length;
    const unread = count > 0;
    const awaiting = summary?.pending.length ?? latestTurns.filter(t=>t.pendingApproval).length;
    const label = panel.hidden && awaiting ? '계획 검토 '+awaiting : panel.hidden && count ? '메인 채팅 · 새 답변 ' + count : '메인 채팅';
    if (button.textContent !== label) button.textContent = label;
    if (historyButton.dataset.count !== String(count) || historyButton.dataset.awaiting !== String(awaiting)) {
      historyButton.dataset.awaiting = String(awaiting);
      historyButton.dataset.count = String(count);
      historyButton.toggleAttribute('data-unread', unread);
      historyButton.textContent = awaiting ? '계획 검토 '+awaiting : unread ? '새 답변 ' + count : '대화 기록';
      historyButton.setAttribute('aria-label', awaiting ? '대화 기록 · 계획 검토 '+awaiting : unread ? '대화 기록 · 새 답변' : '대화 기록');
      unreadStatus.textContent = unread ? '프로젝트 대화에 새 답변이 있습니다.' : '';
    }
    if (!open || summary) return;
    render(latestTurns);
    if(focusPlan && latestTurns.some(t=>t.id===focusPlan)){
      const key=focusPlan;
      focusPlan=null;
      if(state.sel.plan===key)delete state.sel.plan;
      requestAnimationFrame(()=>{if(historyOpen() && panel.isConnected)jumpToPlan(key)});
    }
  };
  if (popoverSupported) history.addEventListener('toggle', () => {
    updateHistory();
    if(historyOpen()) void refresh();
  });
  else {
    history.removeAttribute('popover');
    historyButton.setAttribute('aria-expanded', 'false');
    historyButton.onclick = () => {
      if (history.open) history.close();
      else { history.show(); historyButton.setAttribute('aria-expanded', 'true'); updateHistory(); void refresh(); }
    };
    historyClose.onclick = () => history.close();
    history.addEventListener('close', () => {
      historyButton.setAttribute('aria-expanded', 'false');
      if (!panel.hidden) historyButton.focus();
    });
  }
  function editPlan(turn,i,origin) {
    if (history.querySelector('[data-plan-editor]')) return;
    const editor=document.createElement('form');
    editor.dataset.planEditor=turn.id;
    const checks=turn.proposalChecks?.[i];
    editor.innerHTML=`<strong>계획 수정 · 작업 ${i+1}/${turn.proposals.length}</strong>
      <label>제목<input name="title" maxlength="240" required></label>
      <label>작업 설명<textarea rows="5" name="detail" maxlength="6000"></textarea></label>
      ${checks?'<label>완료 기준 · 한 줄에 하나씩<textarea rows="4" name="checks" required></textarea></label>':''}
      <span class="ums">저장 후 계획을 승인하면 실행합니다. 선행 작업과 파일 범위는 유지됩니다.</span>
      <span role="status"></span><div class="row">
      <button class="primary btn-sm" type="submit">수정 저장</button>
      <button class="ghost btn-sm" type="button">돌아가기</button></div>`;
    const fields=editor.elements;
    const note=editor.querySelector('[role=status]');
    const checkHint='세부 검증 항목은 카드당 1~12개, 각 항목은 한 줄 240자 이내로 작성하세요.';
    fields.title.value=turn.proposals[i];
    fields.detail.value=turn.details[i];
    if(checks){
      fields.checks.value=checks.join('\n');
      fields.checks.oninvalid=()=>{note.textContent=checkHint};
    }
    const close=()=>{
      editor.remove();
      if(origin.isConnected)origin.focus();
      else log.focus();
    };
    const back=editor.querySelector('[type=button]');
    back.onclick=close;
    editor.onkeydown=e=>{
      if(e.key==='Escape' && !e.isComposing){e.preventDefault();if(!back.disabled)close()}
    };
    editor.onsubmit=async e=>{
      e.preventDefault();
      if(projectLeaderSending.has(id))return;
      const edit={id:turn.proposalIds[i],title:fields.title.value,detail:fields.detail.value};
      if(checks){
        const list=fields.checks.value.split('\n').map(s=>s.trim());
        if(list.length>12||list.some(s=>!s||s.length>240))note.textContent=checkHint;
        else if(new Set(list).size!==list.length)note.textContent='중복된 세부 검증 항목이 있습니다.';
        else edit.checks=list;
        if(!edit.checks)return fields.checks.focus();
      }
      projectLeaderSending.add(id);
      markBusy(true);
      note.textContent='저장 중…';
      for(const el of fields)el.disabled=true;
      try {
        const result=await api('/api/projects/leader',{method:'POST',requireOk:true,
          body:{projectId:id,id:turn.id,version:turn.version,decision:'edit',planRevision:turn.planRevision,edit}});
        close();
        turnsRevision='';
        latestTurns=latestTurns.map(t=>t.id===turn.id?result.turn:t);
        updateHistory();
        log.querySelector('[data-feed-row="'+turn.id+'"] [data-edit-task="'+i+'"]')?.focus();
        toast('수정한 계획을 저장했습니다.');
      } catch(err) { note.textContent=err.message; }
      finally {
        for(const el of fields)el.disabled=false;
        projectLeaderSending.delete(id);
        markBusy(false);
        void refresh();
      }
    };
    history.insertBefore(editor,log);
    fields.title.focus();
  }
  log.addEventListener('click', async event => {
    const report=event.target.closest('[data-report],[data-retry-dispatch]');
    if(report){
      const t=latestTurns.find(t=>t.id===report.closest('article').dataset.feedRow);
      if(!t)return;
      if(report.hasAttribute('data-report'))return copyReport(t,report);
      if(send.disabled||projectLeaderSending.has(id)||!t.dispatchError)return;
      projectLeaderSending.add(id);
      markBusy(true);
      report.disabled=true;
      report.textContent='배정 확인 중…';
      try{
        const r=await api('/api/projects/leader',{method:'POST',requireOk:true,body:{
          projectId:id,id:t.id,version:t.version,revision:t.retryRevision,decision:'dispatch'}});
        toast(r.turn.dispatchError || '대기 중인 작업의 배정 상태를 갱신했습니다.');
        if(panel.isConnected)void refreshOverview();
      } catch(e){toast(e.message)}
      finally {
        report.disabled=false;
        report.textContent='시작하지 않은 작업만 다시 배정';
        projectLeaderSending.delete(id);
        markBusy(false);
        void refresh();
      }
      return;
    }
    if(event.target.closest('[data-add-required]')){
      const row=event.target.closest('article');
      syncPick(row,latestTurns.find(t=>t.id===row.dataset.feedRow),'required');
      row.querySelector('[data-decision=approve]')?.focus();
      return;
    }
    const edit=event.target.closest('[data-edit-task]');
    const redraft=event.target.closest('[data-redraft]');
    if(edit || redraft){
      const row=event.target.closest('[data-feed-row]');
      const t=latestTurns.find(t=>t.id===row.dataset.feedRow);
      if(!t?.pendingApproval || projectLeaderSending.has(id))return;
      if(Number(row.querySelector('[data-plan-id]').dataset.planRevision)!==(t.planRevision||0))
        return toast('계획이 변경됐습니다. 최신 내용을 확인하세요.');
      if(edit)return editPlan(t,Number(edit.dataset.editTask),edit);
      if(input.value.trim())return toast('입력 중인 내용을 먼저 보관하세요.');
      const multi=form.querySelector('details[open] [data-multi]');
      if(multi)multi.closest('details').open=false;
      planFirst.checked=true;updateTarget();
      input.value=t.prompt;
      size.value=t.taskSize||'auto';
      size.dispatchEvent(new Event('change'));
      input.dispatchEvent(new Event('input',{bubbles:true}));
      historyClose.click();
      input.focus();
      return;
    }
    const correction = event.target.closest('[data-replan]');
    if (correction) {
      if(input.value.trim())return toast('입력 중인 내용을 먼저 보관하세요.');
      const turn=latestTurns.find(t=>t.id===correction.dataset.replan);
      const issues=turn?.cards.filter(c=>c.blocked).map(c=>[c.title,c.reason,
        ...(c.checkResults||[]).filter(r=>r.verdict==='REJECT').map(r=>r.reason)].filter(Boolean).join(' · '));
      if(!issues?.length)return;
      const multi=form.querySelector('details[open] [data-multi]');
      if(multi)multi.closest('details').open=false;
      planFirst.checked=true;updateTarget();
      input.value=('아래 작업이 막힌 원인을 확인하고, 완료한 작업과 중복되지 않게 수정 범위와 담당 작업, 재검증 계획을 제안해줘.\n'+issues.join('\n')).slice(0,6000);
      input.dispatchEvent(new Event('input',{bubbles:true}));
      historyClose.click();
      input.focus();
      return;
    }
    const decision = event.target.closest('[data-decision]')?.dataset.decision;
    if (decision) {
      const group = event.target.closest('[data-plan-id]');
      const t = latestTurns.find(t=>t.id===group.dataset.planId);
      if (!t?.pendingApproval || send.disabled || projectLeaderSending.has(id)) return;
      const row=group.closest('article');
      const selectedIds=decision==='approve'?syncPick(row,t):undefined;
      if(decision==='approve' && group.querySelector('[data-decision=approve]')?.disabled)return;
      projectLeaderSending.add(id);
      markBusy(true);
      group.querySelectorAll('button').forEach(b=>b.disabled=true);
      try {
        const result = await api('/api/projects/leader',{method:'POST',requireOk:true,
          body:{projectId:id,id:t.id,version:t.version,decision:selectedIds?'approve-selected':decision,
            selectedIds,planRevision:Number(group.dataset.planRevision)}});
        try {sessionStorage.removeItem(pickKey(t))} catch {}
        if (result.turn.state==='delegated') {
          if(result.turn.dispatchError)toast('작업은 등록됐지만 배정하지 못했습니다. 대화 기록을 확인하세요.');
          await refreshProjects();
          if (state.sel.kind==='projects' && state.sel.id===id && panel.isConnected)
            openProject(id,undefined,result.turn.targetVersion || t.version);
        }
      } catch (e) { toast(e.message); }
      finally {
        projectLeaderSending.delete(id);
        group.querySelectorAll('button').forEach(b=>b.disabled=false);
        if(row.isConnected)syncPick(row,t);
        markBusy(false);
        void refresh();
      }
      return;
    }
    const link = event.target.closest('[data-related-card]');
    if (link) {
      const source = state.projects.find(item => item.id === id) || project;
      const task = source.tasks.find(t => t.id === link.dataset.relatedCard);
      if (!task) return toast('관련 카드를 찾지 못했습니다.');
      const top = log.scrollTop;
      if (popoverSupported) history.hidePopover();
      else history.close();
      return openProjectTaskDrawer(scopedProject(source, task.version), task, false, null, () => {
        requestAnimationFrame(() => {
          if (!panel.isConnected || panel.hidden || $('.drw-backdrop')) return;
          if (popoverSupported) history.showPopover({ source: historyButton });
          else historyButton.click();
          log.scrollTop = top;
          link.focus({preventScroll:true});
        });
      });
    }
    const open = event.target.closest('[data-leader-conversation]');
    if (!open) return;
    const kind = open.dataset.leaderConversation;
    select({ kind, id: open.dataset.leaderSession, project: id, projectVersion: version, projectTab }, kind === 'term' ? 'chat' : undefined);
  });
  let generation = 0;
  async function refresh() {
    const serial = ++generation;
    clearTimeout(timer);
    if(document.hidden && panel.isConnected) {
      timer=setTimeout(refresh,12000);
      return;
    }
    if (!panel.isConnected) return;
    const revision = settingsRevision;
    try {
      const compact=!historyOpen();
      if(!compact && summary?.count && !latestTurns.length){
        panel.querySelector('[data-leader-empty]').textContent='대화 기록 불러오는 중…';
      }
      const lookup=new URLSearchParams({version,receipt:pendingRequest()?.id||''});
      const result = await api(`/api/projects/leader?projectId=${encodeURIComponent(id)}&${lookup}${compact?'&compact=1':'&delta=1'}${turnsRevision ? '&since='+encodeURIComponent(turnsRevision) : ''}`, { requireOk: true,signal:AbortSignal.timeout(20000) });
      if (!panel.isConnected || generation !== serial) return;
      recordDelivery(result.receipt);
      if (revision === settingsRevision) syncSettings(result);
      if (!result.unchanged) {
        summary=result.summary;
        replyKeys=result.replyKeys;
        if(!summary) {
          if(result.delta){
            const previous=new Map(latestTurns.map(t=>[t.id,t]));
            for(const t of result.turns)previous.set(t.id,t);
            if(!result.order.every(key=>previous.has(key))){
              turnsRevision='';
              return void refresh();
            }
            latestTurns=result.order.map(key=>previous.get(key));
          }else latestTurns=result.turns||[];
          panel.querySelector('[data-leader-empty]').textContent='아직 대화 기록이 없습니다.';
        }
        turnsRevision = result.turnsRevision || '';
        updateHistory();
      }
      markBusy(projectLeaderSending.has(id) || (summary?.planning ?? latestTurns.some(turn => turn.state === 'planning')));
    } catch (error) {
      if(generation===serial){
        status.textContent=(navigator.onLine?'허브 연결 확인 중':'오프라인')+(lastContact?' · 마지막 확인 '+lastContact:'')+' · 작업 상태 미확인';
        if(historyOpen() && !latestTurns.length)panel.querySelector('[data-leader-empty]').textContent='기록을 읽지 못했습니다. 자동으로 다시 시도합니다.';
      }
    }
    if (panel.isConnected && generation === serial) timer = setTimeout(refresh, panel.hidden ? 12000 : 2500);
  }
  panel.refreshDelivery=refresh;
  const setOpen = (open, focus = false) => {
    if (!open && historyOpen()) popoverSupported ? history.hidePopover() : history.close();
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    try { sessionStorage.setItem(openKey, open ? '1' : '0'); } catch {}
    if (open) {
      projectLeaderOpen.add(id);
      button.textContent = '메인 채팅';
      void refresh();
      if (focus) (form.hidden ? $('[data-project-direct-request] textarea') : input)?.focus();
    } else {
      projectLeaderOpen.delete(id);
      if (!projectLeaderRead.has(id)) void refresh();
      else {
        updateHistory();
        clearTimeout(timer);
        timer = setTimeout(refresh, 12000);
      }
      if (focus) button.focus();
    }
  };
  button.onclick = () => setOpen(panel.hidden, true);
  form.querySelector('[data-leader-direct]').hidden = !$('[data-project-direct-request]');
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
    const multi = form.querySelector('details[open] [data-multi]');
    if (multi) return multi.click();
    if (needsChoice) return settingsButton.click();
    if (planFirst.checked && !approvalReady) return toast('서버의 계획 승인 지원을 확인한 뒤 다시 보내세요.');
    let previous = projectLeaderPending.get(requestKey);
    try { previous ||= JSON.parse(sessionStorage.getItem(requestKey)); } catch {}
    const taskSize = size.value || 'auto';
    const request = previous?.prompt === prompt && !!previous.planFirst === planFirst.checked && previous.version === version && (previous.taskSize || 'auto') === taskSize
      ? previous : { projectId: id, id: newTaskId(), version, prompt, ...(planFirst.checked && {planFirst:true}), ...(taskSize !== 'auto' && { taskSize }) };
    projectLeaderPending.set(requestKey, request);
    try { sessionStorage.setItem(requestKey, JSON.stringify(request)); } catch {}
    projectLeaderSending.add(id);
    markBusy(true);
    let error;
    try {
      const result = await api('/api/projects/leader', { method: 'POST', body: request, requireOk: true });
      if(result.turn.dispatchError)toast('작업은 등록됐지만 배정하지 못했습니다. 대화 기록을 확인하세요.');
      if (result.turn.pendingApproval && planFirst.checked && panel.isConnected && !historyOpen()) {
        focusPlan=result.turn.id;
        historyButton.click();
      }
      projectLeaderPending.delete(requestKey);
      try { sessionStorage.removeItem(requestKey); } catch {}
      if (!['failed', 'interrupted'].includes(result.turn.state)) {
        if (panel.isConnected && input.value.trim() === prompt) { ChatFeed.clearSent(input, log); saveDraft(); }
        else if (!panel.isConnected) {
          try {
            if (sessionStorage.getItem(draftKey)?.trim() === prompt) {
              sessionStorage.removeItem(draftKey);
              sessionStorage.removeItem(planKey);
            }
          } catch {}
          const currentInput = state.sel.id === id && (state.sel.version||'')===version && document.getElementById('projectLeaderInput');
          if (currentInput?.value.trim() === prompt) currentInput.value = '';
        }
      }
      if ((result.turn.taskIds?.length || result.turn.targetVersion) && state.sel.kind === 'projects' && state.sel.id === id) {
        await refreshProjects();
        if (state.sel.kind === 'projects' && state.sel.id === id) {
          openProject(id, undefined, (state.sel.version || '') === version ? result.turn.targetVersion : undefined);
        }
      }
    } catch (err) { error = err.message; void refresh(); }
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
  setOpen(!!focusPlan || projectLeaderOpen.has(id) || openByDefault);
  if ((focusPlan || reopenProjectLeaderHistory === id) && !panel.hidden) {
    reopenProjectLeaderHistory = null;
    if (popoverSupported) history.showPopover({ source: historyButton });
    else historyButton.click();
  }
  if (!panel.hidden && projectLeaderCaret?.id === id) {
    input.focus({ preventScroll: true });
    input.setSelectionRange(projectLeaderCaret.start, projectLeaderCaret.end);
    projectLeaderCaret = null;
  }
  return () => setOpen(true);
}

function bindProjectSummary(dialog, project, output, task) {
  const find = name => dialog.querySelector(`[name="${name}"]`);
  const selected = name => find(name)?.selectedOptions?.[0]?.textContent;
  const label = () => {
    const mode = find('executionMode')?.value;
    const choice = mode && mode !== 'cli' ? mode : find('agent')?.value;
    const selectedAccount = find('account')?.value;
    const inheritedTask = task && !projectApiMode(choice) && effectiveTaskConfig(project, {
      ...task, kind: find('kind').value, parentId: find('parentId').value, agent: choice,
      model: find('model').value, effort: find('effort').value, account: selectedAccount === 'inherit' ? null : selectedAccount,
    });
    const agent = choice || inheritedTask?.agent || project?.agent;
    if (!agent) return '실행 방식을 선택하세요.';
    const local = agent === 'local', api = projectApiMode(agent);
    const inherited = project && agent === project.agent;
    const account = find('account');
    const same = inherited && ((!task && !choice) || account?.value === 'inherit');
    const alias = same && project.account && [...(account?.options || [])].find(o => o.value === project.account)?.textContent;
    const target = api ? (local ? selected('apiServer') : 'Hub API') :
      inheritedTask?.account && inheritedTask.account !== project?.account ? [...account.options].find(o => o.value === inheritedTask.account)?.textContent || '지정 계정' :
      same ? alias || (project.accountLabel ? accountDisplayLabel(project.accountLabel, agent) : project.account ? '프로젝트 계정' : '기본 로그인') : selected('account');
    const auto = find('autoModel');
    if (!api && (inheritedTask?.autoModel || (!task && !choice && project?.autoModel) || (auto?.checked && !auto.disabled)))
      return [projectApiName(agent),target,'모델·추론 자동'].filter(Boolean).join(' · ');
    const model = inheritedTask?.model || find(api ? 'apiModel' : 'model')?.value || (inherited && project.model);
    const effort = inheritedTask?.effort || find(api ? 'apiEffort' : 'effort')?.value || (inherited && project.effort);
    return [!choice && '프로젝트 기본값',projectApiName(agent),target,
      model || '기본 모델', localEffortLabels[effort] || effort || '기본 추론'].filter(Boolean).join(' · ');
  };
  function sync() {
    const text = label();
    if (output.textContent !== text) output.textContent = text;
  }
  const changes = new MutationObserver(sync);
  for (const box of dialog.querySelectorAll('select')) changes.observe(box,{childList:true});
  dialog.addEventListener('input',sync);
  dialog.addEventListener('change',sync);
  dialog.addEventListener('close',()=>changes.disconnect(),{once:true});
  sync();
}
