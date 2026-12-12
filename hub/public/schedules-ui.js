let stopSchedulesView = () => {};

function viewSchedules() {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  setBar(`<div class="tablist" role="tablist" aria-label="일정 메뉴">
    <button type="button" role="tab" data-go-calendar aria-selected="false">${ICO.calendar || ''} <span>캘린더</span></button>
    <button type="button" role="tab" class="on" aria-selected="true">${ICO.clock || ''} <span>스케줄</span></button>
  </div><button type="button" class="primary btn-sm" data-schedule-create disabled>스케줄 만들기</button>`);
  $('[data-go-calendar]', $('#bar'))?.addEventListener('click', () => select({ kind: 'calendar' }));
  const view = $('#view');
  view.innerHTML = `<section class="schedules-page"><p role="status" data-schedule-error>스케줄 불러오는 중…</p>
    <p class="schedule-notice" data-schedule-note></p><div data-schedule-list></div></section>`;
  const list = $('[data-schedule-list]', view);
  const notice = $('[data-schedule-note]', view);
  const error = $('[data-schedule-error]', view);
  const create = $('[data-schedule-create]', $('#bar'));
  let items = [], capabilities = [], apps = [], activateOnSave = false;
  let requestedHistory = state.sel.id;
  let history, editor, stopped, busy, refreshTask, queued;
  let filterState = 'all', filterQuery = '';
  const runKeys = new Map();

  const tick = () => {
    for (const time of list.querySelectorAll('time[datetime]')) {
      const seconds = Math.max(0, Math.ceil((Date.parse(time.dateTime) - Date.now()) / 1000));
      const days = Math.floor(seconds / 86400);
      const units = [Math.floor((seconds % 86400) / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
      const hms = units.map(value => String(value).padStart(2, '0')).join(':');
      time.nextElementSibling.textContent = days > 0 ? `${days}일 ${hms} 남음` : `${hms} 남음`;
    }
  };
  const render = () => {
    const focused = document.activeElement;
    const prevSearch = focused?.matches('[data-sch-search]') ? focused.selectionStart : null;
    const filtered = items.filter((it) => {
      if (filterState === 'active' && it.state !== 'active') return false;
      if (filterState === 'paused' && it.state === 'active') return false;
      if (filterQuery) {
        const app = apps.find(app => app.id === it.target?.appId);
        const hay = `${it.name} ${it.target?.cwd || ''} ${it.target?.sessionLabel || ''} ${it.target?.cli || ''} ${app?.name || ''}`.toLowerCase();
        if (!hay.includes(filterQuery.toLowerCase())) return false;
      }
      return true;
    });
    const filter = (value, title, count) => `<button type="button" data-sch-filt="${value}" aria-pressed="${filterState === value}" class="${filterState === value ? 'on' : ''}">${title} <span class="seg-cnt">${count}</span></button>`;
    const activeCount = items.filter(x => x.state === 'active').length;
    const toolbar = items.length ? `<div class="schedule-toolbar">
      <div class="seg" role="group" aria-label="스케줄 상태 필터">
        ${filter('all', '전체', items.length)}
        ${filter('active', '활성', activeCount)}
        ${filter('paused', '일시정지', items.length - activeCount)}
      </div>
      <input type="search" class="btn-sm" data-sch-search placeholder="스케줄 이름 · 경로 검색…" value="${esc(filterQuery)}" aria-label="스케줄 검색">
    </div>` : '';
    list.innerHTML = toolbar + scheduleRows(filtered, capabilities, local, busy, state.projects, items.length > 0, apps);
    const searchEl = $('[data-sch-search]', list);
    if (searchEl) {
      searchEl.oninput = (ev) => { filterQuery = ev.target.value; render(); };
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
          items = result.items;
          capabilities = result.capabilities.cli;
          activateOnSave = result.capabilities.activateOnSave === true;
          apps = result.capabilities.apps || [];
          create.disabled = !local || !(capabilities.length || apps.length) || Boolean(busy);
          notice.textContent = !local ? '원격 접속에서는 스케줄과 이력을 볼 수 있습니다.'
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
          if (!stopped) error.textContent = cause.message;
        }
      }
    })().finally(() => { refreshTask = null; });
    return refreshTask;
  }

  const edit = async item => {
    try {
      const { projects } = await api('/api/projects', { requireOk: true });
      if (stopped) return;
      editor?.close();
      history?.close();
      editor = openScheduleForm({ item, projects, capabilities, apps, schedules:items.filter(row => row.id !== item?.id), activateOnSave, onSaved: refresh, onClose: () => { editor = null; } });
    } catch (cause) { if (!stopped) error.textContent = cause.message; }
  };

  create.onclick = () => edit();
  list.onclick = async event => {
    const filtBtn = event.target.closest('[data-sch-filt]');
    if (filtBtn) { filterState = filtBtn.dataset.schFilt; render(); return; }
    if (event.target.closest('[data-schedule-create-inline]')) return edit();
    const button = event.target.closest('[data-schedule-action]');
    const item = items.find(row => row.id === button?.dataset.id);
    if (!item) return;
    const { scheduleAction: action } = button.dataset;
    if (action === 'edit') return edit(item);
    if (action === 'history') {
      history?.close();
      history = openScheduleHistory(item, () => {
        history = null;
        if (!stopped) focusAction(item.id, 'history');
      });
      return history.load();
    }
    if (action === 'delete') {
      if (!confirm(`"${item.name}" 스케줄을 삭제(보관)할까요?`)) return;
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
        if (!stopped) { render(); create.disabled = !local || !(capabilities.length || apps.length); }
      }
      return;
    }
    if (busy) return;
    busy = item.id;
    create.disabled = true;
    render();
    const body = { revision: item.revision };
    if (action === 'run') {
      if (!runKeys.has(item.id)) runKeys.set(item.id, crypto.randomUUID());
      body.requestId = runKeys.get(item.id);
    }
    let failure;
    try {
      await scheduleRequest(schedulePath(item.id) + '/' + action, { method: 'POST', body });
      runKeys.delete(item.id);
      await refresh();
    } catch (cause) {
      if (cause.code && cause.code !== 'SCHEDULE_UNAVAILABLE') runKeys.delete(item.id);
      failure = cause.message;
      if (cause.code === 'SCHEDULE_CONFLICT') await refresh();
    } finally {
      busy = null;
      if (!stopped) {
        render();
        create.disabled = !local || !(capabilities.length || apps.length);
        if (failure) error.textContent = failure;
        if (document.activeElement === document.body || list.contains(document.activeElement)) focusAction(item.id, action);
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
  }
  return `${human} · ${trigger.timeZone}`;
}

function scheduleRows(items, capabilities, local, busy, projects, hasAny = false, apps = []) {
  if (!items.length) {
    if (hasAny) return '<div class="h-empty-card"><b>조건에 맞는 스케줄이 없습니다</b><span class="ums">필터나 검색어를 변경해 보세요.</span></div>';
    return `<div class="h-empty-card">
      <b>등록된 스케줄이 없습니다</b>
      <span class="ums">정기 점검, 리포트 생성, 빌드 확인 같은 반복 작업을 스케줄로 자동화해 보세요.</span>
      ${local && (capabilities.length || apps.length) ? '<button type="button" class="primary btn-sm" data-schedule-create-inline>첫 스케줄 만들기</button>' : ''}
    </div>`;
  }
  return `<ul class="schedule-list">${items.map(item => {
    const active = item.state === 'active';
    const isApp = Boolean(item.target.appId);
    const app = apps.find(app => app.id === item.target.appId);
    const action = app?.actions.find(action => action.id === item.target.actionId);
    const runner = isApp ? Boolean(action) : capabilities.some(cli => cli.id === item.target.cli && cli.available);
    const noRunnerTip = !runner ? '현재 스케줄 실행기가 비활성 상태여서 실행할 수 없습니다.' : '';
    const button = (action, label, disabled = false, extraCls = '', title = '') => `<button type="button" class="${extraCls}" data-schedule-action="${action}"
      data-id="${esc(item.id)}" ${disabled ? 'disabled' : ''}${title ? ` title="${esc(title)}"` : ''}>${label}</button>`;
    const sessName = item.target.sessionLabel || (item.target.sessionId ? `세션 ${item.target.sessionId.slice(0, 8)}` : (item.target.termId ? `터미널 t:${item.target.termId}` : ''));
    const appName = app?.name || item.target.appId;
    const target = isApp ? [appName === item.name ? '' : appName, action?.label || item.target.actionId].filter(Boolean).join(' · ') : item.target.projectId
      ? `${projects.find(project => project.id === item.target.projectId)?.name || item.target.projectId} · ${item.target.version}${sessName ? ` · ${sessName}` : ''}`
      : (sessName ? `${sessName}${item.target.cwd ? ` (${base(item.target.cwd)})` : ''}` : (base(item.target.cwd) || '일반 세션'));
    const cadence = formatScheduleCadence(item.trigger);
    const summary = [target, item.target.cli && !isApp ? providerName(item.target.cli) : '', cadence].filter(Boolean).join(' · ');
    const lastTermId = item.lastRun?.targetSnapshot?.termId ? String(item.lastRun.targetSnapshot.termId) : '';
    const liveLastTerm = lastTermId && (state.terms || []).find(t => String(t.id) === lastTermId && t.exited === null);
    const liveTermLink = liveLastTerm
      ? `<a href="#term:${encodeURIComponent(lastTermId)}" class="btn-sm" data-schedule-term="${esc(lastTermId)}" style="text-decoration:none;border:1px solid var(--line);padding:3px 9px;border-radius:6px">세션 보기 ↗</a>` : '';
    return `<li class="schedule-card">
      <div class="schedule-row"><h3>${esc(item.name)}</h3>
        <span class="schedule-badge ${active ? 'ok' : 'warn'}">${active ? '활성' : '일시정지됨'}</span></div>
      <p class="schedule-target" title="${esc(item.target.cwd || target)}">${esc(summary)}</p>
      ${item.eventError ? `<p role="alert">${esc(item.eventError)}</p>` : ''}
      <dl><div><dt>다음 실행</dt><dd>${item.nextRunAt
        ? `<time datetime="${esc(item.nextRunAt)}">${esc(scheduleDate(item.nextRunAt))}</time> <span class="schedule-countdown"></span>` : active && item.trigger.kind === 'event' ? '이벤트 대기' : '—'}</dd></div>
        <div><dt>최근 실행 결과</dt><dd>${scheduleRunBadge(item.lastRun)}</dd></div></dl>
      ${local && !runner ? `<p class="schedule-action-note">${esc(noRunnerTip)}</p>` : ''}
      <div class="schedule-row schedule-actions">
        ${local && typeof item.prompt === 'string' ? button('edit', '편집', Boolean(busy))
          + button(active ? 'pause' : 'resume', active ? '일시정지' : '재개', Boolean(busy) || (!active && !runner), '', !active ? noRunnerTip : '')
          + button('run', '즉시 실행', Boolean(busy) || !runner, '', noRunnerTip) : ''}
        ${button('history', '실행 이력')}
        ${liveTermLink}
        ${local && typeof item.prompt === 'string' ? button('delete', '삭제', Boolean(busy), 'danger ghost sch-del-btn') : ''}
      </div></li>`;
  }).join('')}</ul>`;
}
