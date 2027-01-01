let stopSchedulesView = () => {};

function viewSchedules() {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  setBar(`<div class="tablist" role="tablist" data-keyboard-tabs aria-label="일정 메뉴">
    <button type="button" role="tab" data-go-calendar aria-selected="false">${ICO.calendar || ''} <span>캘린더</span></button>
    <button type="button" role="tab" class="on" aria-selected="true">${ICO.clock || ''} <span>스케줄</span></button>
  </div><button type="button" class="primary btn-sm" data-schedule-create disabled>스케줄 만들기</button>`);
  $('[data-go-calendar]', $('#bar'))?.addEventListener('click', () => select({ kind: 'calendar' }));
  const view = $('#view');
  view.innerHTML = `<section class="schedules-page"><h1 class="sr-only">스케줄</h1><h2 class="sr-only">등록된 스케줄</h2><p role="status" data-schedule-error>스케줄 불러오는 중…</p>
    <p class="schedule-notice" data-schedule-note></p><div data-schedule-list></div></section>`;
  const list = $('[data-schedule-list]', view);
  const notice = $('[data-schedule-note]', view);
  const error = $('[data-schedule-error]', view);
  const create = $('[data-schedule-create]', $('#bar'));
  let items = [], capabilities = [], apps = [], activateOnSave = false, support = {};
  let writable=false;
  let requestedHistory = state.sel.id;
  let history, editor, stopped, busy, refreshTask, queued;
  let filterState = 'all', filterQuery = '';
  const runKeys = new Map();

  const tick = () => {
    if (document.hidden) return;
    for (const time of list.querySelectorAll('time[datetime]')) {
      const seconds = Math.max(0, Math.ceil((Date.parse(time.dateTime) - Date.now()) / 1000));
      const days = Math.floor(seconds / 86400);
      const units = [Math.floor((seconds % 86400) / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
      const hms = units.map(value => String(value).padStart(2, '0')).join(':');
      const label = days > 0 ? `${days}일 ${hms} 남음` : `${hms} 남음`;
      if (time.nextElementSibling.textContent !== label) time.nextElementSibling.textContent = label;
    }
  };
  const render = () => {
    const focused = document.activeElement;
    const prevSearch = focused?.matches('[data-sch-search]') ? focused.selectionStart : null;
    const filtered = items.filter((it) => {
      if (filterState === 'failed' && !scheduleRequiresReview(it)) return false;
      if (filterState === 'active' && !scheduleIsActive(it)) return false;
      if (filterState === 'paused' && it.state === 'active') return false;
      if (filterState === 'held' && !it.held) return false;
      if (filterQuery) {
        const app = apps.find(app => app.id === it.target?.appId);
        const hay = `${it.name} ${it.target?.cwd || ''} ${it.target?.sessionLabel || ''} ${it.target?.cli || ''} ${app?.name || ''}`.toLowerCase();
        if (!hay.includes(filterQuery.toLowerCase())) return false;
      }
      return true;
    });
    const filter = (value, title, count) => `<button type="button" data-sch-filt="${value}" aria-pressed="${filterState === value}" class="${filterState === value ? 'on' : ''}">${title} <span class="seg-cnt">${count}</span></button>`;
    const activeCount = items.filter(scheduleIsActive).length;
    const pausedCount = items.filter(x => x.state !== 'active').length;
    const heldCount = items.filter(x => x.held).length;
    const toolbar = items.length ? `<div class="schedule-toolbar">
      <div class="seg" role="group" aria-label="스케줄 상태 필터">
        ${filter('all', '전체', items.length)}
        ${filter('active', '활성', activeCount)}
        ${filter('paused', '일시정지', pausedCount)}
        ${filter('held', '보류 중', heldCount)}
        ${items.some(scheduleRequiresReview) ? filter('failed','확인',items.filter(scheduleRequiresReview).length) : ''}
      </div>
      <input type="search" class="btn-sm" data-sch-search placeholder="스케줄 이름 · 경로 검색…" value="${esc(filterQuery)}" aria-label="스케줄 검색">
    </div>` : '';
    const closed = new Set([...list.querySelectorAll('[data-flow]:not([open])')].map(x=>x.dataset.flow));
    const html = toolbar + scheduleRows(filtered, capabilities, writable, busy, state.projects, items.length > 0, apps, items, support);
    if (list._html === html) return;
    const previousSearch = list.querySelector('[data-sch-search]');
    list.innerHTML = html;
    list._html = html;
    if (previousSearch && prevSearch !== null) list.querySelector('[data-sch-search]')?.replaceWith(previousSearch);
    for (const group of list.querySelectorAll('[data-flow]')) {
      if (closed.has(group.dataset.flow)) group.open = false;
      if (focused?.parentElement?.dataset.flow === group.dataset.flow) group.querySelector('summary').focus({preventScroll:true});
    }
    const searchEl = $('[data-sch-search]', list);
    if (searchEl) {
      searchEl.oninput = (ev) => {
        if (!ev.isComposing) { filterQuery = ev.target.value; render(); }
      };
      searchEl.oncompositionend = () => { filterQuery = searchEl.value; render(); };
      if (prevSearch !== null) { searchEl.focus({ preventScroll: true }); searchEl.setSelectionRange(prevSearch, prevSearch); }
    }
    if (focused?.matches('[data-sch-filt]')) {
      list.querySelector(`[data-sch-filt="${CSS.escape(focused.dataset.schFilt)}"]`)?.focus({ preventScroll: true });
    } else if (focused?.matches('[data-schedule-action]')) {
      focusAction(focused.dataset.id, focused.dataset.scheduleAction);
    }
    tick();
  };
  const focusAction = (id, action) => {
    const row = `[data-id="${CSS.escape(id)}"]`;
    (list.querySelector(`${row}[data-schedule-action="${action}"]:not(:disabled)`)
      || list.querySelector(`${row}[data-schedule-action="history"]`))?.focus({ preventScroll: true });
  };

  function refresh() {
    if (stopped) return;
    queued = true;
    refreshTask ??= (async () => {
      while (!stopped && queued) {
        queued = false;
        try {
          const result = await scheduleRequest();
          if (stopped) break;
          if (!Array.isArray(result?.items)) throw Error('스케줄 응답을 확인할 수 없습니다.');
          items = result.items;
          writable=local && result.capabilities?.readOnly===false;
          support = result.capabilities || {};
          capabilities = support.cli || [];
          activateOnSave = result.capabilities?.activateOnSave === true;
          apps = result.capabilities?.apps || [];
          create.disabled = !writable || !(capabilities.length || apps.length) || Boolean(busy);
          notice.textContent = !writable ? '읽기 전용으로 스케줄과 이력을 볼 수 있습니다.'
            : items.some(it=>it.confirmationRequired) ? '확인이 필요한 작업이 있습니다. 실행 이력에서 종료 여부를 확인하세요.'
            : capabilities.some(cli => cli.available) || apps.length ? '' : '스케줄 실행기를 사용할 수 없습니다.';
          render();
          if (requestedHistory) {
            const id = requestedHistory;
            requestedHistory = '';
            list.querySelector(`[data-id="${CSS.escape(id)}"][data-schedule-action="history"]`)?.click();
          }
          notice.hidden = !notice.textContent;
          error.textContent = '';
          await history?.load();
        } catch (cause) {
          if (!stopped) {
            error.textContent = items.length ? '이전 목록을 표시 중입니다. ' : '';
            error.append(cause.message+' ');
            const retry = document.createElement('button');
            retry.className = 'btn-sm';
            retry.textContent = '다시 불러오기';
            retry.onclick = () => { retry.disabled = true; void refresh(); };
            error.append(retry);
          }
        }
      }
    })().finally(() => { refreshTask = null; });
    return refreshTask;
  }

  const edit = async (item, defaults) => {
    try {
      const { projects } = await api('/api/projects', { requireOk: true });
      if (stopped) return;
      editor?.close();
      history?.close();
      editor = openScheduleForm({ item, defaults, projects, capabilities, support, apps, schedules:items, activateOnSave, onSaved: refresh, onClose: () => { editor = null; } });
    } catch (cause) { if (!stopped) error.textContent = cause.message; }
  };

  create.onclick = () => edit();
  list.onclick = async event => {
    const filtBtn = event.target.closest('[data-sch-filt]');
    if (filtBtn) { filterState = filtBtn.dataset.schFilt; render(); return; }
    if (event.target.closest('[data-schedule-create-inline]')) {
      return edit(null, { name:'아침 점검', trigger:{ kind:'cron', expression:'0 9 * * *' } });
    }
    const blueprintBtn = event.target.closest('[data-schedule-blueprint]');
    if (blueprintBtn && Array.isArray(SCHEDULE_BLUEPRINTS)) {
      const bp = SCHEDULE_BLUEPRINTS.find(x => x.id === blueprintBtn.dataset.scheduleBlueprint);
      if (bp) return edit(null, { name: bp.name, prompt: bp.prompt, trigger: { kind: 'cron', expression: bp.expression } });
    }
    const button = event.target.closest('[data-schedule-action]');
    const item = items.find(row => row.id === button?.dataset.id);
    if (!item) return;
    const { scheduleAction: action } = button.dataset;
    if (action === 'edit') return edit(item);
    if (action === 'follow' && local) return edit(null, {
      target: { appId: item.target.appId, actionId: '' },
      trigger: { kind:'event', event:'succeeded', target:item.id },
    });
    if (action === 'history') {
      history?.close();
      history = openScheduleHistory(item, () => {
        history = null;
        if (!stopped) focusAction(item.id, 'history');
      }, items);
      return history.load();
    }
    if (action === 'delete') {
      if (!writable || !await confirmHubMessage(`"${item.name}" 스케줄을 삭제(보관)할까요?${item.target.appId?' 앱은 삭제되지 않습니다.':''}`)) return;
      if (busy) return;
      busy = item.id;
      create.disabled = true;
      render();
      try {
        await scheduleRequest(schedulePath(item.id), { method: 'DELETE', body: { revision: item.revision } });
        toast('스케줄을 삭제했습니다.');
        await refresh();
      } catch (cause) {
        if (!stopped) error.textContent = cause.message;
      } finally {
        busy = null;
        if (!stopped) { render(); create.disabled = !writable || !(capabilities.length || apps.length); }
      }
      return;
    }
    if (busy) return;
    busy = item.id;
    create.disabled = true;
    render();
    const body = { revision: item.revision };
    if (action === 'hold') {
      body.held = !item.held;
      body.holdUntil = null;
    }
    if (action === 'run') {
      if (!runKeys.has(item.id)) runKeys.set(item.id, crypto.randomUUID());
      body.requestId = runKeys.get(item.id);
    }
    let failure;
    try {
      await scheduleRequest(schedulePath(item.id) + '/' + action, { method: 'POST', body });
      runKeys.delete(item.id);
      if (action === 'hold') toast(body.held ? '전달을 일시 보류했습니다.' : '보류를 해제했습니다.');
      await refresh();
    } catch (cause) {
      if (cause.code && cause.code !== 'SCHEDULE_UNAVAILABLE') runKeys.delete(item.id);
      failure = cause.message;
      if (['SCHEDULE_CONFLICT','SCHEDULE_DUE','SCHEDULE_HELD','SCHEDULE_IN_FLIGHT'].includes(cause.code)) await refresh();
    } finally {
      busy = null;
      if (!stopped) {
        render();
        create.disabled = !writable || !(capabilities.length || apps.length);
        if (failure) error.textContent = failure;
        // The user may already be on History or editing the filter when the run returns.
        if (document.activeElement === document.body) focusAction(item.id, action);
      }
    }
  };
  const stop = watchSchedules(refresh);
  void refresh();
  const clock = setInterval(tick, 1000);
  stopSchedulesView = () => {
    stopped = true;
    stop();
    clearInterval(clock);
    history?.close();
    editor?.close();
    stopSchedulesView = () => {};
  };
}

function formatScheduleCadence(trigger) {
  if (trigger.kind === 'event') return scheduleEvents[trigger.event] || '이벤트 발생';
  if (trigger.kind === 'interval') {
    const m = Number(trigger.everyMinutes || 0);
    if (m === 1440) return '매일 (24시간마다)';
    if (m >= 60 && m % 60 === 0) return `${m / 60}시간마다`;
    return `${m}분마다`;
  }
  const expr = String(trigger.expression || '').trim();
  const parts = expr.split(/\s+/);
  let human = expr;
  if (parts.length === 5 && /^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1]) && parts[2] === '*' && parts[3] === '*') {
    const hhmm = `${parts[1].padStart(2, '0')}:${parts[0].padStart(2, '0')}`;
    if (parts[4] === '*') human = `매일 ${hhmm}`;
    else if (parts[4] === '1-5') human = `평일 ${hhmm}`;
    else if (parts[4] === '0,6' || parts[4] === '6,0') human = `주말 ${hhmm}`;
    else if (/^[0-6](,[0-6])*$/.test(parts[4])) {
      const days=[...new Set(parts[4].split(','))];
      const names=document.documentElement.lang==='en' ? ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'] : ['일','월','화','수','목','금','토'];
      human = (days.length===7?'매일':days.map(d=>names[d]).join('·'))+' '+hhmm;
    }
  }
  return `${human} · ${trigger.timeZone}`;
}

function scheduleGroups(items, card) {
  const children = new Map(), seen = new Set();
  const follows = s => ['succeeded','failed'].includes(s.trigger.event);
  for (const item of items.filter(follows)) {
    const id = item.trigger.target;
    if (!children.has(id)) children.set(id, []);
    children.get(id).push(item);
  }
  const walk = item => {
    if (seen.has(item.id)) return [];
    seen.add(item.id);
    return [item, ...(children.get(item.id) || []).flatMap(walk)];
  };
  const ids = new Set(items.map(s=>s.id));
  const roots = items.filter(s=>!follows(s) || !ids.has(s.trigger.target));
  return [...roots,...items].map(root=>{
    const group = walk(root);
    if (!group.length) return '';
    if (group.length===1) return card(root);
    const failed = group.filter(s=>['failed','interrupted'].includes(s.lastRun?.status));
    return `<li><details class="schedule-flow" data-flow="${esc(root.id)}" open>
      <summary>${esc(root.name)} · ${group.length}단계
        ${failed.length ? `<span class="schedule-badge danger">실패·확인 ${failed.length}</span>` : ''}</summary>
      <ol class="schedule-list">${group.map(card).join('')}</ol></details></li>`;
  }).join('');
}

function scheduleNeedsCheck(run) {
  return run && (['failed','interrupted'].includes(run.status) || run.verificationStatus==='fail');
}

function scheduleNeedsSetup(item) {
  return item.setupRequired || item.activationRequired || item.settingsReviewRequired;
}

function scheduleIsActive(item) {
  return item.state === 'active' && !scheduleNeedsSetup(item);
}

function scheduleRequiresReview(item) {
  return scheduleNeedsSetup(item) || item.confirmationRequired || scheduleNeedsCheck(item.lastRun);
}

function scheduleFailureLabel(run) {
  if (!scheduleNeedsCheck(run)) return '';
  if (run.verificationStatus==='fail') return '자동 검증 실패';
  return run.failureHint || ({
    TIMEOUT:'제한 시간 초과', ACCOUNT_UNAVAILABLE:'계정 확인 필요', TARGET_MISSING:'실행 대상 확인 필요',
    WORKER_UNCERTAIN:'실행 종료 여부 확인 필요', CAPABILITY_UNSUPPORTED:'실행기 확인 필요',
    APP_FAILED:'앱 실행 실패', INPUT_TOO_LARGE:'입력 크기 초과',
  })[run.reason] || '자세한 원인은 실행 이력에서 확인하세요.';
}

function scheduleRows(items, capabilities, local, busy, projects, hasAny = false, apps = [], schedules = items, support = {}) {
  const awaiting=schedules.some(item=>item.confirmationRequired);
  const soonest=items.filter(item=>scheduleIsActive(item) && !item.held && item.nextRunAt)
    .sort((a,b)=> Date.parse(a.nextRunAt)-Date.parse(b.nextRunAt))[0];
  if (!items.length) {
    if (hasAny) return '<div class="h-empty-card"><b>조건에 맞는 스케줄이 없습니다</b><span class="ums">필터나 검색어를 변경해 보세요.</span></div>';
    const canCreate = local && (capabilities.length || apps.length);
    const blueprintChips = canCreate && Array.isArray(SCHEDULE_BLUEPRINTS)
      ? `<div class="sch-blueprints sch-blueprints-empty" role="group" aria-label="빠른 스케줄 템플릿">
          ${SCHEDULE_BLUEPRINTS.map(bp => `<button type="button" class="sch-blueprint-chip" data-schedule-blueprint="${esc(bp.id)}" title="${esc(bp.expression)}">${esc(bp.name)} <small>${esc(bp.cadence)}</small></button>`).join('')}
        </div>` : '';
    return `<div class="h-empty-card">
      <b>등록된 스케줄이 없습니다</b>
      <span class="ums">예시로 이름과 주기를 채운 뒤 실행 대상과 작업 지시를 확인하고 저장하세요.</span>
      ${canCreate ? '<button type="button" data-schedule-create-inline>예시 · 매일 오전 9시 점검</button>' : ''}
      ${blueprintChips}
    </div>`;
  }
  return `<ul class="schedule-list">${scheduleGroups(items, item => {
    const active = item.state === 'active';
    const isApp = Boolean(item.target.appId);
    const app = apps.find(app => app.id === item.target.appId);
    const action = app?.actions.find(action => action.id === item.target.actionId);
    const bound = support.sessionTargets==='live' && (item.target.sessionId || item.target.termId);
    const runner = isApp ? Boolean(action) : bound ? (state.terms || []).some(t=>scheduleLiveTerm(t)
      && t.sessionId===item.target.sessionId && String(t.id)===String(item.target.termId) && t.agent===item.target.cli)
      : capabilities.some(cli => cli.id === item.target.cli && cli.available);
    const noRunnerTip = runner ? '' : isApp ? '예약에 지정된 앱 또는 실행 동작을 찾을 수 없습니다.'
      : bound ? '이전 연결을 사용할 수 없습니다. 열린 세션을 선택하거나 새 세션으로 변경하세요.'
      : '현재 스케줄 실행기가 비활성 상태여서 실행할 수 없습니다.';
    const button = (action, label, disabled = false, extraCls = '', title = '') => `<button type="button" class="${extraCls}" data-schedule-action="${action}"
      data-id="${esc(item.id)}" ${disabled ? 'disabled' : ''}${title ? ` title="${esc(title)}"` : ''}>${label}</button>`;
    const sessName = item.target.sessionLabel || (item.target.sessionId ? `세션 ${item.target.sessionId.slice(0, 8)}` : (item.target.termId ? `터미널 t:${item.target.termId}` : ''));
    const appName = app?.name || item.target.appId;
    const target = isApp ? [appName === item.name ? '' : appName, action?.label || item.target.actionId].filter(Boolean).join(' · ') : item.target.projectId
      ? `${projects.find(project => project.id === item.target.projectId)?.name || item.target.projectId} · ${item.target.version}${sessName ? ` · ${sessName}` : ''}`
      : (sessName ? `${sessName}${item.target.cwd ? ` (${base(item.target.cwd)})` : ''}` : (base(item.target.cwd) || '일반 세션'));
    const parent = ['succeeded','failed'].includes(item.trigger.event) && schedules.find(s => s.id === item.trigger.target);
    const cadence = parent ? parent.name + (item.trigger.event === 'succeeded' ? ' 성공 후' : ' 실패 후') : formatScheduleCadence(item.trigger);
    const summary = [target, item.target.cli && !isApp ? providerName(item.target.cli) : '', cadence].filter(Boolean).join(' · ');
    const lastTermId = item.lastRun?.targetSnapshot?.termId ? String(item.lastRun.targetSnapshot.termId) : '';
    const liveLastTerm = lastTermId && (state.terms || []).find(t => String(t.id) === lastTermId && t.exited === null);
    const liveTermLink = liveLastTerm
      ? `<a href="#term:${encodeURIComponent(lastTermId)}" class="btn-sm" data-schedule-term="${esc(lastTermId)}" style="text-decoration:none;border:1px solid var(--line);padding:3px 9px;border-radius:6px">세션 보기 ↗</a>` : '';
    const issue=item.confirmationRequired ? '실행 이력에서 이전 작업의 종료 여부를 확인하세요.' : scheduleFailureLabel(item.lastRun);
    const needsSetup=scheduleNeedsSetup(item);
    const setup=item.setupRequired ? '허브 PC에서 이 예약의 설정을 확인하세요.'
      : item.settingsReviewRequired ? '이전 설정을 확인하세요. 편집에서 지원되는 옵션으로 변경하고 저장한 뒤 재개하세요.'
      : '자동 실행이 꺼져 있습니다. 일시정지 후 실행 대상을 확인하고 저장한 뒤 재개하세요.';
    const editable=local && (typeof item.prompt==='string' || isApp && Number.isInteger(item.revision));
    const history=button('history',issue && item.lastRun?.retryable?'실패 확인 · 재시도':'실행 이력',false,issue?'sch-check':'');
    const toggle=editable ? button(active?'pause':'resume',active?'일시정지':'재개',Boolean(busy)||(!active&&(!runner||needsSetup)),'',!active?(needsSetup?setup:noRunnerTip):'') : '';
    const held = Boolean(item.held);
    const holdBtn = editable ? `<button type="button" class="${held ? 'sch-hold-active' : 'ghost'}" data-schedule-action="hold" data-id="${esc(item.id)}" aria-pressed="${held ? 'true' : 'false'}" ${busy ? 'disabled' : ''} title="${held ? '일시 보류 해제 (다음 예약부터 실행)' : '전달 일시 보류 (예약 유지, 실행 건너뜀)'}">${held ? '보류 해제' : '보류'}</button>` : '';
    const holdBadge = held ? `<span class="schedule-hold-badge" data-schedule-held="true" role="status">⏸ 보류 중${item.holdUntil ? ` · ${esc(scheduleDate(item.holdUntil, item.trigger.timeZone))}` : ''}</span>` : '';
    return `<li class="schedule-card${issue?' sch-failed':''}${held?' sch-held':''}">
      <div class="schedule-row"><h3>${esc(item.name)}</h3>
        <span class="schedule-badge ${active && !needsSetup ? 'ok' : 'warn'}">예약 <span>${needsSetup ? '설정 확인 필요' : active ? '활성' : '일시정지됨'}</span></span>${holdBadge}</div>
      <p class="schedule-target" title="${esc(item.target.cwd || target)}">${esc(summary)}</p>
      ${needsSetup ? `<p class="schedule-notice" data-sch-review-note>${esc(setup)}</p>` : ''}
      ${item.eventError ? `<p role="alert">${esc(item.eventError)}</p>` : ''}
      ${issue?`<p class="sch-issue">${esc(issue)}</p>`:''}
      ${held ? '<p class="schedule-action-note">⏸ 전달 일시 보류 중 · 예약 상태는 유지되며 실행 시 건너뜁니다.</p>' : ''}
      ${!active && !held && !needsSetup && editable && runner ? '<p class="schedule-action-note">자동 실행 중지 · 한 번 실행해도 정지 상태가 유지됩니다.</p>' : ''}
      <dl><div><dt>${soonest === item && items.length > 1 ? '가장 가까운 예약' : '다음 실행'}</dt><dd>${needsSetup ? '설정 확인 후 재개' : active && item.nextRunAt
        ? `<time datetime="${esc(item.nextRunAt)}">${esc(scheduleDate(item.nextRunAt,item.trigger.timeZone))}</time> <span class="schedule-countdown"></span>` : active && item.trigger.kind === 'event' ? '이벤트 대기' : '—'}</dd></div>
        <div><dt>최근 실행</dt><dd>${scheduleRunBadge(item.lastRun)}</dd></div></dl>
      ${item.lastRun?.recheckAt?`<p class="schedule-target">재확인 · ${esc(scheduleDate(item.lastRun.recheckAt))}</p>`:''}
      ${local && !runner ? `<p class="schedule-action-note">${esc(noRunnerTip)}</p>` : ''}
      <div class="schedule-row schedule-actions">
        ${history}${toggle}${holdBtn}
        ${editable ? button('run','한 번 실행',Boolean(busy)||!runner||held||awaiting||needsSetup,'',needsSetup?setup:held?'보류 해제 후 실행':awaiting?'이전 작업 종료 확인 필요':noRunnerTip)+button('edit','편집',Boolean(busy)) : ''}
        ${liveTermLink}
        ${editable && app ? button('follow','후속 단계 추가',Boolean(busy),'ghost') : ''}
        ${local && isApp && Number.isInteger(item.revision) ? button('delete','스케줄 삭제',Boolean(busy),'danger ghost sch-del-btn') : editable ? `<details class="sch-manage"><summary>관리</summary>${button('delete','스케줄 삭제',Boolean(busy),'danger ghost sch-del-btn')}</details>` : ''}
      </div></li>`;
  })}</ul>`;
}
