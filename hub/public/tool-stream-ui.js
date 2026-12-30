let unmountSubagents;
let positionSubagents;

function subagentQuery({termId, sessionId}) {
  const query = new URLSearchParams();
  if (termId) {
    query.set('termId', termId);
    const term = state.terms?.find(t => String(t.id) === String(termId));
    if (term?.startedAt) query.set('expectedStartedAt', term.startedAt);
  }
  if (sessionId) query.set('sessionId',sessionId);
  return query;
}

const subagentStatus = { running:'실행 중', waiting:'대기 중', done:'완료', stopped:'중단', failed:'실패' };

function openSubagentTarget(query, item) {
  if (item.targetTermId) {
    const target = state.terms.find(t => String(t.id) === String(item.targetTermId));
    if ((item.targetStartedAt && target?.startedAt !== item.targetStartedAt) ||
        (target?.sessionId && item.targetSessionId && target.sessionId !== item.targetSessionId)) {
      toast('세션 상태가 변경되었습니다. 다시 열어 주세요.');
      return;
    }
    select({kind:'term', id:item.targetTermId});
  } else if (item.targetSessionId) select({kind:'recent', id:item.targetSessionId}, 'chat');
  else return openSubagentViewerModal(query, item);
}

// Each view keeps its own base. A missing delta falls back to the original full response.
function subagentReader(query, field, lifetime) {
  const feed = field === 'events' ? 'subagent-detail' : 'subagents';
  const path = `/api/session/${feed}?${query}`;
  let base, active;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) active?.abort();
  }, {signal:lifetime});
  return async () => {
    active = new AbortController();
    const signal = AbortSignal.any([lifetime, active.signal, AbortSignal.timeout(15000)]);
    const options = {requireOk:true, signal};
    try {
      const version = base?.revision ? '&revision=' + encodeURIComponent(base.revision) : '';
      const raw = await api(path + '&rows=' + encodeURIComponent(base?.rowRevision || 'new') + version, options);
      const key = field === 'events' ? 'revision' : 'rowRevision';
      if (raw?.unchanged && raw[key] && raw[key] === base?.[key]) return base;
      const data = raw?.unchanged ? null : expandHubRows(raw,base,[field]);
      base = data || await api(path,options);
      return base;
    } catch (error) {
      if (lifetime.aborted || active.signal.aborted) return null;
      throw error;
    }
  };
}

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
  list.innerHTML = `<p class="muted"></p><p hidden></p>
    <div hidden><h3>실행 중</h3></div>
    <div hidden><h3>대기 중</h3></div>
    <div hidden><h3>백그라운드 서비스</h3></div>
    <details hidden><summary></summary><div hidden><h3>종료된 작업</h3></div></details>`;
  const [meta, message] = list.querySelectorAll('p');
  const groups = list.querySelectorAll('div');
  const historyGroup = list.querySelector('details');
  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }
  const query = subagentQuery(params);
  const request = new AbortController();
  const read = subagentReader(query,'subagents',request.signal);
  let viewer;
  positionSubagents = () => {
    const toolboxes = document.querySelectorAll('#view [data-ts-bar] .ts-right');
    const toolbox = [...toolboxes].find(element => !element.closest('[hidden]') && element.getClientRects().length);
    const target = toolbox || bar;
    if (host.parentElement !== target) target.append(host);
  };
  const durations = new Map();
  function elapsedText(ms) {
    const unit = ms < 60_000 ? 'second' : ms < 3_600_000 ? 'minute' : 'hour';
    const key = uiLocale() + unit;
    if (!durations.has(key)) durations.set(key, new Intl.NumberFormat(uiLocale(), {style:'unit',unit}));
    return durations.get(key).format(Math.floor(ms / {second:1000,minute:60_000,hour:3_600_000}[unit]));
  }
  let listed=false;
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
    const summary=!listed && state.terms?.find(t=>String(t.id)===String(params.termId) &&
      (!params.sessionId||params.sessionId===t.sessionId) &&
      (!query.has('expectedStartedAt')||String(t.startedAt)===query.get('expectedStartedAt')));
    const n=running.length||Number(summary?.subagents?.running)||0;
    const active = n + waiting.length;
    const count = [label, n && '실행 ' + n,
      waiting.length && '대기 ' + waiting.length].filter(Boolean).join(' ');
    shortcut.hidden = !active || !!failure;
    shortcut.setAttribute('aria-expanded', String(!list.hidden));
    const hint=n&&!waiting.length?(uiLocale()==='en-US'?'View running subagents ('+n+')':'실행 중인 서브에이전트 '+n+'개 보기'):count;
    if(button.getAttribute('aria-label')!==hint)button.setAttribute('aria-label',hint);
    if (shortcut.getAttribute('aria-label') !== hint) {
      shortcut.setAttribute('aria-label',hint);
      shortcut.title=count;
      shortcut.dataset.count = String(n);
      shortcut.dataset.waiting = String(waiting.length);
      shortcut.innerHTML = '<span class="dot '+(waiting.length?'wait':'busy')+'"></span>' + active;
    }
    button.classList.toggle('busy', !!n);
    button.classList.toggle('active', !!active);
    const dot=button.querySelector('.dot');
    dot.hidden = !active;
    dot.classList.toggle('wait', !!waiting.length);
    dot.classList.toggle('busy', !waiting.length);
    if (counter.textContent !== count) counter.textContent = count;
    button.title = waiting.length || (!listed&&n) ? count : running.length
      ? `실행 중인 서브에이전트: ${running.map(x => x.name || x.tool).join(', ')}`
      : services.length ? '백그라운드 서비스 보기' : '실행 중인 작업이 없습니다.';
    if (list.hidden) return;
    placePopover();
    const focused = list.contains(document.activeElement) ? document.activeElement : null;
    const name = $('#bar [data-session-title]')?.textContent || params.sessionId || params.termId;
    setText(meta, name + (updated ? ' · 마지막 수신 ' + updated : ''));
    const empty = !running.length && !waiting.length && !services.length;
    message.hidden = !failure && !empty;
    if (failure) message.setAttribute('role','alert');
    else message.removeAttribute('role');
    setText(message, failure ? '수집 실패 · ' + failure : !listed&&n ? hint : updated ? '실행 중인 작업이 없습니다.' : '작업 확인 중…');
    historyGroup.hidden = !!failure || !past.length;
    setText(historyGroup.querySelector('summary'), '이전 작업 ' + past.length + '개');

    // Keep buttons mounted across poll and hook updates so focus and animations stay put.
    const rows = new Map(Array.from(list.querySelectorAll('[data-ts-item]'), row => [row.dataset.tsItem, row]));
    const live = new Set();
    const now = Date.now();
    [running, waiting, services, past].forEach((entries, i) => {
      const group = groups[i];
      group.hidden = !!failure || !entries.length;
      let cursor = group.firstElementChild.nextElementSibling;
      for (const item of entries) {
        const id = String(item.id);
        let row = rows.get(id);
        if (!row) {
          row = document.createElement('button');
          row.type = 'button';
          row.dataset.tsItem = id;
          row.innerHTML = '<span><strong></strong><small></small></span><span></span>';
        }
        live.add(row);
        const opens = item.targetTermId || item.targetSessionId;
        const title = opens ? '세션 열기' : '뷰어 열기';
        if (row.title !== title) row.title = title;
        const description = item.tool === 'run_command' && item.agent === 'agy' && !item.daemon
          ? '백그라운드 작업' : item.description;
        setText(row.querySelector('strong'), item.name || item.tool || '');
        setText(row.querySelector('small'), [providerName(item.agent), description].filter(Boolean).join(' · '));
        const elapsed = Math.max(0, (item.finishedAt || now) - item.startedAt);
        const duration = item.startedAt ? elapsedText(elapsed) : '';
        setText(row.lastElementChild, duration + (opens ? ' ↗' : ' ›'));
        if (row !== cursor) group.insertBefore(row, cursor);
        cursor = row.nextElementSibling;
      }
    });
    for (const row of rows.values()) if (!live.has(row)) row.remove();
    if (focused && document.activeElement !== focused) {
      (focused.getClientRects().length ? focused : list).focus({preventScroll:true});
    }
  }
  async function refresh(afterHook = false, draining = false) {
    if (document.hidden || request.signal.aborted) return;
    if (pending) {
      refreshQueued ||= afterHook;
      return;
    }
    pending = true;
    let redraw = false;
    try {
      const data = await read();
      if (!data || document.hidden || request.signal.aborted || (refreshQueued && !draining)) return;
      listed=Array.isArray(data)||Array.isArray(data.subagents);
      const next = Array.isArray(data) ? data : data.subagents || [];
      redraw = !!failure || !list.hidden || next !== items;
      items = next;
      updated = new Date().toLocaleTimeString(uiLocale());
      failure = '';
    } catch (error) {
      if (!request.signal.aborted && (!refreshQueued || draining)) {
        failure = error.message;
        redraw = true;
      }
    } finally {
      pending = false;
      if (document.hidden) refreshQueued = false;
      if (!request.signal.aborted && !document.hidden) {
        if (redraw) {
          positionSubagents();
          paint();
        }
        if (refreshQueued) {
          refreshQueued = false;
          void refresh(false,true);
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
    const item = items.find(x => String(x.id) === event.target.closest('[data-ts-item]')?.dataset.tsItem);
    if (!item) return;
    close();
    viewer = openSubagentTarget(query, item);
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
  document.addEventListener('visibilitychange', () => refresh(true), {signal:request.signal});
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
  let idleTicks = 0, timer;
  function schedule(){
    timer=setTimeout(tick,typeof hubReadPace==='undefined'?1500:hubReadPace.delay(1500));
  }
  function tick(){
    if(request.signal.aborted)return;
    schedule();
    if (document.hidden) return;
    if (ws.readyState === WebSocket.OPEN && list.hidden && !items.some(x => x.status === 'running') && ++idleTicks < 2) return;
    idleTicks = 0;
    refresh();
  }
  schedule();
  unmountSubagents = () => {
    shortcut.remove();
    document.removeEventListener('pointerdown', outside);
    clearTimeout(timer);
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
