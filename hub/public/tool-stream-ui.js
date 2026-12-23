let unmountSubagents;
let positionSubagents;

function mountSubagents(bar, params) {
  const host = document.createElement('div');
  host.className = 'ts-subagent-control';
  host.innerHTML = `<button type="button" class="ts-pill ghost btn-sm" data-ts-subagents aria-expanded="false">
    <span class="dot busy" hidden></span><span data-ts-count aria-live="polite">서브에이전트</span></button>
    <div class="ts-subagent-list" role="region" aria-label="서브에이전트" tabindex="-1" hidden></div>`;
  bar.append(host);
  const button = host.querySelector('button');
  const counter = button.querySelector('[data-ts-count]');
  const list = host.querySelector('.ts-subagent-list');
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value));
  const request = new AbortController();
  let viewer;
  positionSubagents = () => {
    const toolboxes = document.querySelectorAll('#view [data-ts-bar] .ts-right');
    const toolbox = [...toolboxes].find(element => element.getClientRects().length);
    const target = toolbox || bar;
    if (host.parentElement !== target) target.append(host);
  };
  let items = [], pending = false, failure = '';
  let refreshQueued = false, updated = '';
  const shortcut = document.createElement('button');
  shortcut.type = 'button';
  shortcut.className = 'ghost btn-sm subagent-jump';
  shortcut.hidden = true;
  bar.querySelector('[data-session-views]')?.before(shortcut);
  shortcut.onclick = () => button.click();
  const label = '서브에이전트';
  const anchor = () => button.getClientRects().length ? button : shortcut.getClientRects().length ? shortcut : ($('[data-session-views]') || button);
  function placePopover() {
    if (list.hidden) return;
    const r = anchor().getBoundingClientRect();
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;
    const w = Math.min(360, vw - 24);
    const left = Math.max(12, Math.min(r.right - w, vw - w - 12));
    const top = Math.max(12, Math.min(r.bottom + 6, vh - 180));
    list.style.position = 'fixed';
    list.style.top = `${top}px`;
    list.style.maxHeight = `min(420px, 60dvh, ${Math.max(0, vh - top - 12)}px)`;
    list.style.left = `${left}px`;
    list.style.right = 'auto';
    list.style.width = `${w}px`;
  }
  function paint() {
    const running = items.filter(item => item.status === 'running' && !item.daemon);
    const services = items.filter(item => item.status === 'running' && item.daemon);
    const waiting = items.filter(item => item.status === 'waiting');
    const past = items.filter(item => ['done','stopped','failed'].includes(item.status));
    shortcut.hidden = !running.length || !!failure;
    shortcut.setAttribute('aria-label', '서브에이전트 실행 ' + running.length);
    shortcut.setAttribute('aria-expanded', String(!list.hidden));
    if (shortcut.dataset.count !== String(running.length)) {
      shortcut.dataset.count = String(running.length);
      shortcut.innerHTML = '<span class="dot busy"></span>' + running.length;
    }
    button.classList.toggle('busy', !!running.length);
    button.classList.toggle('active', !!running.length);
    button.querySelector('.dot').hidden = !running.length;
    const count = running.length
      ? `${label} 실행 ${running.length}`
      : label;
    if (counter.textContent !== count) counter.textContent = count;
    button.title = running.length
      ? `실행 중인 서브에이전트: ${running.map(x => x.name || x.tool).join(', ')}`
      : services.length ? '백그라운드 서비스 보기' : '실행 중인 작업이 없습니다.';
    if (list.hidden) return;
    placePopover();
    const group = (title, entries) => entries.length ? `<h3>${title}</h3>${entries.map(item => {
      const opensSession = item.targetTermId || item.targetSessionId;
      const action = opensSession ? '세션 열기' : '뷰어 열기';
      const elapsed = Math.max(0, (item.finishedAt || Date.now()) - item.startedAt);
      const unit = elapsed < 60_000 ? 'second' : elapsed < 3_600_000 ? 'minute' : 'hour';
      const duration = new Intl.NumberFormat(uiLocale(), { style: 'unit', unit }).format(Math.floor(elapsed / { second: 1000, minute: 60_000, hour: 3_600_000 }[unit]));
      return `<button type="button" data-ts-item="${esc(item.id)}" title="${action}">
        <span><strong>${esc(item.name || item.tool)}</strong> · ${esc(providerName(item.agent))}
        <small>${item.tool === 'run_command' && item.agent === 'agy' && !item.daemon ? '백그라운드 작업' : esc(item.description || '')}</small></span>
        <span>${item.startedAt ? esc(duration) : ''} ${opensSession ? '↗' : '›'}</span>
      </button>`;
    }).join('')}` : '';
    const focused = document.activeElement?.dataset.tsItem;
    const name = $('#bar [data-session-title]')?.textContent || params.sessionId || params.termId;
    const meta = '<p class="muted">' + esc(name) + (updated ? ' · 마지막 수신 ' + esc(updated) : '') + '</p>';
    const content = group('실행 중', running) + group('대기 중', waiting) + group('백그라운드 서비스', services);
    const open = list.querySelector('details')?.open;
    list.innerHTML = meta + (failure ? `<p role="alert">수집 실패 · ${esc(failure)}</p>` :
      (content || '<p>' + (updated ? '실행 중인 작업이 없습니다.' : '작업 확인 중…') + '</p>') +
      (past.length ? `<details ${open ? 'open' : ''}><summary>이전 작업 ${past.length}개</summary>${group('종료된 작업',past)}</details>` : ''));
    if (focused) ([...list.querySelectorAll('button')].find(b => b.dataset.tsItem === focused) || list).focus();
  }
  async function refresh(afterHook = false) {
    if (document.hidden || request.signal.aborted) return;
    if (pending) {
      refreshQueued ||= afterHook;
      return;
    }
    pending = true;
    try {
      const data = await api(`/api/session/subagents?${query}`, { requireOk: true, signal: request.signal });
      if (request.signal.aborted || refreshQueued) return;
      items = Array.isArray(data) ? data : data.subagents || [];
      updated = new Date().toLocaleTimeString(uiLocale());
      failure = '';
    } catch (error) {
      if (!request.signal.aborted && !refreshQueued) failure = error.message;
    } finally {
      pending = false;
      if (!request.signal.aborted) {
        if (refreshQueued) {
          refreshQueued = false;
          void refresh();
        } else {
          positionSubagents();
          paint();
        }
      }
    }
  }
  function close() {
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    shortcut.setAttribute('aria-expanded', 'false');
  }
  button.onclick = () => {
    if (!list.hidden) return close();
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    paint();
    refresh();
    if (anchor() !== button) list.focus({ preventScroll: true });
  };
  list.onclick = event => {
    const item = items.find(x => x.id === event.target.closest('[data-ts-item]')?.dataset.tsItem);
    if (!item) return;
    close();
    if (item.targetTermId) return select({ kind: 'term', id: item.targetTermId });
    if (item.targetSessionId) return select({ kind: 'recent', id: item.targetSessionId }, 'chat');
    viewer = openSubagentViewerModal(query, item);
  };
  function outside(event) { if (!host.contains(event.target) && !shortcut.contains(event.target)) close(); }
  document.addEventListener('pointerdown', outside);
  host.onkeydown = event => {
    if (event.key === 'Escape' && !list.hidden) { close(); anchor().focus(); }
  };
  const socketUrl = hubAuthUrl(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/hooks`);
  let ws, reconnectTimer;
  function refreshFromHook() {
    if (document.hidden || request.signal.aborted) return;
    void refresh(true);
    if (viewer?.open) viewer.dispatchEvent(new Event('hook-event'));
  }
  document.addEventListener('visibilitychange', refreshFromHook, {signal:request.signal});
  function connect(reconnecting = false) {
    ws = new WebSocket(socketUrl);
    ws.onopen = () => { if (reconnecting) refreshFromHook(); };
    ws.onmessage = ({ data }) => {
      let event;
      try { event = JSON.parse(data); } catch { return; }
      if (event?.type !== 'hook-event') return;
      if ((event.termId && params.termId && String(event.termId) === String(params.termId))
        || (event.sessionId && params.sessionId && event.sessionId === params.sessionId)) refreshFromHook();
    };
    ws.onclose = () => {
      if (!request.signal.aborted) reconnectTimer = setTimeout(() => connect(true), 1000);
    };
  }
  connect();
  let idleTicks = 0;
  const timer = setInterval(() => {
    if (document.hidden) return;
    if (ws.readyState === WebSocket.OPEN && list.hidden && !items.some(x => x.status === 'running') && ++idleTicks < 2) return;
    idleTicks = 0;
    refresh();
  }, 1500);
  unmountSubagents = () => {
    shortcut.remove();
    document.removeEventListener('pointerdown', outside);
    clearInterval(timer);
    clearTimeout(reconnectTimer);
    request.abort();
    viewer?.close();
    host.remove();
    positionSubagents = null;
    if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) ws.close();
    unmountSubagents = null;
  };
  refresh();
}
