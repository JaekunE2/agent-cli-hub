// ---------- Routing, Search, Command Palette & Boot ----------
// ---------- views ----------
const sessionKinds = ['term','recent','structured','gemini','console'];
let openingHistory;
function stopView() {
  openingHistory?.abort();
  sessionRefresh.reset();
  homeObserver?.disconnect();
  $('#view #scr')?._consoleReads?.abort();
  for (const host of document.querySelectorAll('#view [data-cw-host]')) host._disposeEditor?.();
  for (const host of document.querySelectorAll('#view .chat-comp-host')) host._disposeComposerUI?.();
  for (const feed of document.querySelectorAll('#view, #view .chat-scroll')) {
    clearTimeout(feed._railHideTimer);
    cancelAnimationFrame(feed._railFrame);
    feed._saveChatPosition?.();
    feed._stopChatReads?.();
  }
  window.ACH_DOCK?.disposeWindows?.();
  if (typeof chatPollTimer !== 'undefined') clearTimeout(chatPollTimer);
  $('#searchBody')?._abortSearch?.();
  stopSchedulesView();
  if (typeof stopStructuredChatView === 'function') stopStructuredChatView();
  window.ACH_DOCK?.closeWindowTerminal();
  if (window.closeMoreMenu) closeMoreMenu();
  viewGen++;
  clearTimeout(viewTimer);
  disposeTerminalView?.();
  stopMiniPreviews();
  for (const fr of document.querySelectorAll('#view iframe')) {
    try { fr.src = 'about:blank'; } catch {}
    try { fr.remove(); } catch {}
  }
  window.onresize = null; window.onfocus = null; document.onvisibilitychange = null;
  $('#view').onclick = null; $('#bar').onclick = null;
  setSidebarOpen(false);
}
const TERM_TABS = new Set(['screen', 'split', 'chat', 'dock', 'files', 'floorplan']);
const RECENT_TABS = new Set(['chat', 'dock', 'files', 'floorplan']);
function getSavedTermTab(fallback = 'dock') {
  try {
    const v = localStorage.getItem('ach-term-tab');
    if (v && TERM_TABS.has(v)) return v;
  } catch {}
  return fallback;
}
function saveTermTab(tab) {
  if (!TERM_TABS.has(tab)) return;
  try { localStorage.setItem('ach-term-tab', tab); } catch {}
}
function getSavedRecentTab(fallback = 'dock') {
  try {
    const v = localStorage.getItem('ach-recent-tab');
    if (v && RECENT_TABS.has(v)) return v;
  } catch {}
  return fallback;
}
function saveRecentTab(tab) {
  if (!RECENT_TABS.has(tab)) return;
  try { localStorage.setItem('ach-recent-tab', tab); } catch {}
}

function saveLastSelection(sel) {
  const payload = { sel, tab: state.tab };
  if (sel.kind === 'term') {
    const t=state.terms.find(t=>String(t.id)===String(sel.id));
    payload.termStartedAt=t?.startedAt;
    if(remoteHubReads&&t?.sessionId&&state.tab==='chat')payload.termSessionId=t.sessionId;
  }
  if (sel.kind === 'console' && !sel.session) {
    const item = state.consoles.find(c => String(c.id) === String(sel.id));
    if (item) payload.sel = {...sel,session:sessionOfConsole(item)?.sessionId};
  }
  try { localStorage.setItem('ach-last-sel', JSON.stringify(payload)); } catch {}
}

function select(sel, tab, persistTab = false) {
  if (sel.kind === 'hub-issue') return openCHBookActivity('local');
  if (sel.kind === 'recent' && typeof sel.id === 'string' && sel.id.startsWith('gemini-')) sel = { ...sel, kind: 'gemini' };
  if (sel.kind === 'recent' && typeof sel.id === 'string' && sel.id.startsWith('chat-')) sel = { ...sel, kind: 'structured' };
  // A live session selected from the sidebar opens its console window, if it has one.
  if (sel.kind === 'session') {
    const s = state.live.find((x) => x.sessionId === sel.id);
    const c = s && !isDesktopSession(s) && consoleOf(s.pid); // desktop-app sessions: transcript only
    const t = s && state.terms.find((x) => x.pid && consoleOf(x.pid) === c && c);
    if (c && !c.managed) { sel = { kind: 'console', id: String(c.id), session: s.sessionId }; }
    else if (t) { sel = { kind: 'term', id: t.id }; }
    else { sel = { kind: 'recent', id: sel.id, live: true }; }
  }
  const leaving = state.sel.kind === 'term' && (sel.kind !== 'term' || String(state.sel.id) !== String(sel.id))
    ? state.terms.find(t => String(t.id) === String(state.sel.id) && t.projectTask) : null;
  const pageChanged = booted && (state.sel.kind !== sel.kind || state.sel.id !== sel.id ||
    state.sel.version !== sel.version || (sel.kind === 'apps' && $('#ast')) || (tab && state.tab !== tab));
  if (sel.kind !== state.sel.kind || String(sel.id) !== String(state.sel.id)) closeWorkspacePanel();
  const sessionView = sessionKinds.includes(sel.kind);
  if (sessionView) document.getElementById('hubSplash')?.remove();
  const switching = sel.kind === state.sel.kind && sel.id === state.sel.id;
  const sessionChange = sessionView && !switching && sessionKinds.includes(state.sel.kind);
  const switchAt = sessionChange && sel.kind === 'term' && !document.hidden ? performance.now() : 0;
  const previousTab = state.tab;
  const slide = tabGlide.current;
  stopViewMotion();
  const depart = !sessionChange && !slide && pageChanged && sessionView && viewMotionEnabled()
    ? window.hubStyleFx?.depart?.($('#view .chat-scroll')) : null;
  stopView();
  const entry = select.chatSwitch = switchAt ? { gen: viewGen, at: switchAt, id: sel.id, peak: 0 } : null;
  // Include the first toolbar frame even if the transcript arrives much later.
  if (entry) requestAnimationFrame(() => {
    if (entry.gen === viewGen && !document.hidden) entry.peak = performance.now() - entry.at;
  });
  if (leaving) setTimeout(() => {
    if (state.sel.kind === 'term' && String(state.sel.id) === String(leaving.id)) return;
    api('/api/term/discard-unused', { method: 'POST', body: { id: leaving.id, startedAt: leaving.startedAt } })
      .then(r => { if (r.removed) return refreshOverview(); }).catch(() => {});
  }, 1750);
  state.sel = sel;
  if (sel.kind === 'term') {
    state.unreadTerms.delete(String(sel.id));
    markTermSeen(state.terms.find((x) => String(x.id) === String(sel.id)) || { id: sel.id });
    updateDocTitle();
  } else if (sel.kind === 'recent') {
    const term = state.terms.find(t=>t.sessionId===sel.id && t.exited===null && !t.linkedTerm);
    if (term) markTermSeen(term);
  }
  if (persistTab && tab) {
    if (sel.kind === 'term' || sel.kind === 'console') {
      saveTermTab(tab);
      if (tab === 'screen') window.ACH_DOCK?.saveDockOpen('term', ['term']);
      else if (tab === 'split') window.ACH_DOCK?.saveDockOpen('term', ['term', 'chat']);
      else if (tab === 'chat') window.ACH_DOCK?.saveDockOpen('term', ['chat']);
    } else if (sel.kind === 'recent') saveRecentTab(tab);
  }
  if (sel.kind === 'term' || sel.kind === 'console') {
    state.tab = (tab && TERM_TABS.has(tab)) ? tab : window.ACH_DOCK?.sessionPanes?.() ? 'dock' : getSavedTermTab('dock');
  } else if (sel.kind === 'recent') {
    state.tab = (tab && RECENT_TABS.has(tab)) ? tab : window.ACH_DOCK?.sessionPanes?.() ? 'dock' : getSavedRecentTab('dock');
  } else {
    state.tab = tab || 'dock';
  }
  if (sel.kind !== 'search') {
    saveLastSelection(sel);
    try {
      const version = sel.kind === 'projects' && sel.version ? `:${sel.version}` : '';
      const h = sel.id ? `#${sel.kind}:${sel.id}:${state.tab}${version}` : `#${sel.kind}`;
      const launch = /^[tc]:\d+$/.test(qs.get('open')) || (!booted && qs.has('open'));
      if (location.hash !== h || launch) {
        let target = h;
        // A launch link must not override the newly selected session on reload.
        if (launch || (sessionView && location.hash && qs.has('open'))) {
          qs.delete('open');
          qs.delete('tab');
          target = location.pathname + (qs.toString() ? '?' + qs : '') + h;
        }
        history.replaceState(null, '', target);
      }
    } catch {}
  }
  pendingSidePaint = document.hidden || !hubSidebarVisible();
  if (!pendingSidePaint) renderSide();
  window.ACH_PREVIEW?.setActiveController(null);
  const runView = () => {
    if (sel.kind === 'schedules') return viewSchedules();
    if (sel.kind === 'appearance' || sel.kind === 'operator') return viewAppearance({ focusSection: sel.kind === 'operator' ? 'operator' : sel.focusSection });
    if (sel.kind === 'gemini' && typeof viewGeminiChat === 'function') return viewGeminiChat(sel);
    if (sel.kind === 'structured' && typeof viewStructuredChat === 'function') return viewStructuredChat(sel);
    return ({ home: viewHome, terms: viewTerms, projects: window.viewProjects || (() => { setBar('<h2>Project</h2>'); $('#view').textContent = 'Project 기능을 반영하려면 허브 서버를 재시작해야 합니다.'; }), console: viewConsole, recent: viewTranscript, term: viewTerm, search: viewSearch, usage: viewUsage, research: viewResearch, gpu: viewGpu, operator: window.viewOperator || (() => { setBar('<h2>관제 세션</h2>'); }), 'trusted-folders': viewUsage, calendar: viewCalendar, apps: () => (window.viewApps ? window.viewApps(sel.id || '') : setBar('<h2>Apps</h2>')), vault: window.viewVault || (() => { setBar('<h2>공통 자원</h2>'); $('#view').textContent = '공통 자원 기능을 반영하려면 허브 서버를 재시작해야 합니다.'; }) })[sel.kind]?.();
  };
  const res = runView();
  resumeVisibleFeeds();
  const isNav = Boolean(select._ready);
  select._ready = true;
  if (isNav && pageChanged) {
    const gen = viewGen;
    const order = ['screen','split','chat','dock','files','floorplan'];
    const back = sel.kind === 'home' || (switching && order.indexOf(state.tab) < order.indexOf(previousTab));
    const enter = () => {
      if (viewGen !== gen) return;
      window.hubMotion.enterView($('#view'), back ? -1 : 1, switching, slide, sessionChange);
      if (viewMotion) depart?.(viewMotion.signal);
    };
    if (res?.then) res.then(enter, () => {});
    else if (window.HubPlugins?.views?.[sel.kind]) queueMicrotask(enter);
    else enter();
  }
  return res;
}


// Capture the old face before a tab handler replaces its entire toolbar.
const tabGlide = (() => {
  const selector = `:is(.tablist,.tabs,.seg,.win-tabs,.cw-file-tab,.pj-hr-tabs,.pj-flow-bar,.side-status-chips,
    .cw-bar .btn-grp,.app-mode,.review-mode,#astTabs,.settings-index) > button,
    [data-apptab],.pj-subchat-tab,[data-lp-vp],[data-screen-device]`;
  const active = '.on,[aria-current=page],[aria-selected=true],[aria-pressed=true],[data-apptab].primary';
  const clicks = new WeakMap();
  let last, current;
  function start(event) {
    last = current = null;
    let tab = event.target.closest?.(selector);
    if (!tab || tab.disabled || !viewMotionEnabled()) return;
    // Selecting the active status again resets the filter to All.
    if (tab.hasAttribute('data-sfilt') && tab.matches(active)) tab = tab.parentElement.querySelector('[data-sfilt=""]') || tab;
    const row = tab.closest('.session-views');
    const buttons = row ? row.querySelectorAll('.seg > button') : tab.parentElement.children;
    const visible = [...buttons].filter(b => b.matches(selector) && b.offsetWidth);
    const prev = visible.find(b => b.matches('.is-focused.on')) || visible.find(b => b.matches(active));
    if (!prev || prev === tab) return;
    const from = prev.getBoundingClientRect(), to = tab.getBoundingClientRect();
    if (Math.abs(from.top-to.top) > from.height/2 || from.left === to.left) return;
    const face = getComputedStyle(prev,'::after');
    const x = from.left + from.width/2 + (parseFloat(face.translate) || 0);
    const w = from.width * (parseFloat(face.scale) || 1);
    const key = tab.getAttributeNames().find(k => k.startsWith('data-'));
    const find = tab.id ? '#' + CSS.escape(tab.id) : key && `button[${key}="${CSS.escape(tab.getAttribute(key))}"]`;
    const move = last = current = {dir: Math.sign(to.left-from.left)};
    setTimeout(() => { if (current === move) current = null; }, 0);
    clicks.set(event, move);
    if (isMatrix()) return window.hubAscii?.glide(tab, from);
    if (isNeural()) return window.hubNeuralFx?.glide(tab, from);
    const startTime = performance.now();
    const duration = hubVfx.level() === 'subtle' ? 170 : 235;
    requestAnimationFrame(function place() {
      if (last !== move || !viewMotionEnabled()) return;
      const el = tab.isConnected ? tab : find && document.querySelector(find);
      const elapsed = performance.now() - startTime;
      if (elapsed >= duration) return;
      if (!el?.offsetWidth || !el.matches(active)) {
        if (find) requestAnimationFrame(place);
        return;
      }
      const r = el.getBoundingClientRect();
      const delta = x - r.left - r.width/2;
      el.style.setProperty('--tab-x', delta+'px');
      el.style.setProperty('--tab-w', w/r.width);
      el.style.setProperty('--tab-time', duration+'ms');
      el.classList.add('tab-travel');
      const animations = el.getAnimations({subtree:true}).filter(a => a.animationName?.startsWith('hub-tab-'));
      for (const a of animations) a.currentTime = elapsed;
      Promise.allSettled(animations.map(a => a.finished)).then(() => {
        el.classList.remove('tab-travel');
        el.style.removeProperty('--tab-x');
        el.style.removeProperty('--tab-w');
        el.style.removeProperty('--tab-time');
        // A response can replace the loading header while its indicator is moving.
        if (!el.isConnected && find) requestAnimationFrame(place);
      });
    });
  }
  window.addEventListener('click', start, true);
  return { clicks, get current() { return current; } };
})();

// Move the reading surface only. The composer and the terminal input stay put.
let viewMotion;
function stopViewMotion() {
  viewMotion?.abort();
  viewMotion = null;
}
function viewMotionEnabled() {
  return document.documentElement.dataset.navEffect === 'full' &&
    window.hubVfx?.level() !== 'off' && !window.hubMotion.reduced();
}
window.hubMotion.enterView = function (host, dir = 1, switching = false, slide = null, sessionChange = false) {
  stopViewMotion();
  const level = window.hubVfx?.level();
  if (!host?.isConnected || !viewMotionEnabled()) return;
  if (slide) {
    dir = slide.dir;
    if (host.id === 'view') host = host.querySelector('.sys-body, #termsBody, #appTabContent') || host;
  }
  const panes = host.querySelectorAll('.dock-pane:not([hidden]) > .dock-body');
  const targets = Array.from(panes.length ? panes : [host], body =>
    body.querySelector('.chat-scroll, .xterm') ||
    (body.querySelector('.chat-comp-host, .tdock-comp, .chat-shell, #tin, [data-chat-prompt]') ? null : body)
  ).filter(el => el && (sessionChange || (el.clientWidth && el.clientHeight)));
  if (!targets.length) return;
  const controller = viewMotion = new AbortController();
  const { signal } = controller;
  const soft = level === 'subtle';
  const distance = dir * (soft ? 10 : 16);
  const duration = sessionChange ? 120 : switching ? 280 : 325;
  const animations = targets.map(el => el.animate([
    { translate: distance + 'px 0', easing: 'cubic-bezier(.22,.65,.3,1)' },
    { translate: -distance * .07 + 'px 0', offset: .72 },
    { translate: '0 0' }
  ], { id: 'hub-view-enter', duration }));

  const doc = host.ownerDocument;
  let edge;
  if (sessionChange) {
    // Keep the first frame until the new chat is mounted. Never wait on terminal I/O.
    const i = targets.findIndex(el => el.matches('.chat-scroll') && el.querySelector('.chat:not([data-painted])'));
    if (i >= 0) {
      const scroll = targets[i], motion = animations[i];
      motion.pause();
      const release = () => {
        clearTimeout(timeout);
        delete scroll._startEntry;
        if (!signal.aborted && scroll.isConnected) motion.play();
      };
      const timeout = setTimeout(release, 180);
      scroll._startEntry = release;
      signal.addEventListener('abort', release, {once:true});
    }
  } else if (!slide && isMatrix()) {
    window.hubAscii?.chatInk(targets[0],dir);
  } else if (!slide && isNeural()) {
    window.hubNeuralFx?.chatInk(targets[0],dir);
  } else if (!slide) {
    const r = targets[0].getBoundingClientRect();
    const x = r.left;
    const active = $('#bar .session-views button.on.is-focused') ||
      $('#bar button.on, #bar [aria-current=page]') || host.querySelector('[role=tab][aria-selected=true]');
    const a = active?.getBoundingClientRect();
    const start = a?.width ? Math.max(12, Math.min(r.width-12, a.left+a.width/2-x)) : r.width/2;
    edge = document.createElementNS('http://www.w3.org/2000/svg','svg');
    edge.setAttribute('aria-hidden','true');
    edge.style.cssText = `position:fixed;pointer-events:none;z-index:5;left:${x}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;opacity:${soft ? .35 : .75}`;
    for (const end of [2,r.width-2]) {
      const path = document.createElementNS(edge.namespaceURI,'path');
      path.setAttribute('d',`M${start} 2 H${end < 3 ? 10 : end-8} L${end} 10 V${r.height}`);
      path.setAttribute('fill','none');
      path.style.stroke = 'var(--accent)';
      path.setAttribute('stroke-width','3');
      path.setAttribute('pathLength','1');
      path.setAttribute('stroke-dasharray','.23 2');
      edge.append(path);
      animations.push(path.animate({strokeDashoffset:[.23,-1],opacity:[1,1,0]}, {duration,easing:'ease-out'}));
    }
    (host.closest('dialog[open]') || doc.body).append(edge);
  }
  signal.onabort = () => { edge?.remove(); animations.forEach(anim => anim.cancel()); };
  // Cancelling a translation on pointerdown can move the button out from under
  // pointerup. Hold this frame until the click has a stable target.
  doc.addEventListener('pointerdown', e => {
    if (!targets.some(el => el.contains(e.target))) return stopViewMotion();
    for (const el of targets) el._startEntry?.();
    for (const anim of animations) {
      const time = anim.currentTime;
      anim.pause();
      if (time != null) anim.currentTime = time;
    }
    doc.addEventListener('pointerup', () => {
      for (const anim of animations) anim.play();
    }, {capture:true, once:true, signal});
    doc.defaultView.addEventListener('blur', stopViewMotion, {once:true, signal});
  }, {capture:true, signal});
  for (const event of ['pointercancel','beforeinput','keydown']) {
    doc.addEventListener(event, stopViewMotion, {capture:true, signal});
  }
  animations[0].onfinish = animations[0].oncancel = () => { if (!signal.aborted) stopViewMotion(); };
};
// Local tabs repaint their panels without calling select(). Skip routed changes.
document.addEventListener('click', event => {
  if (!viewMotionEnabled()) return;
  const tab = event.target.closest(`
    [role=tablist]:is(.seg, .tablist) > button, .pj-flow-bar button,
    .cw-bar [data-cal], [data-apptab], [data-hr-tab], [data-sc-tab], [data-cw-switch],
    [data-pv-side], .win-tabs > button, .seg > button[aria-pressed],
    [data-gr-lt-filter], [data-dc-scope], [data-pvm], [data-lp-vp], [data-screen-device], .hud-control [data-target], .side-status-chip[data-sfilt],
    .ast-chip[aria-pressed], .app-mode [aria-pressed], .review-mode [aria-pressed]`);
  const selected = '.on, [aria-selected=true], [aria-pressed=true], [data-apptab].primary';
  if (!tab || tab.disabled || tab.matches(selected) || tab.closest('.session-views')) return;
  const gen = viewGen;
  const siblings = [...tab.parentElement.children];
  const dir = siblings.indexOf(tab) < siblings.findIndex(b => b.matches(selected)) ? -1 : 1;
  const panel = tab.getAttribute('aria-controls');
  const local = tab.closest('.cw-side, .cw-main, .pv-shell, .drw-body, .dock-body, dialog');
  const sidebar = tab.closest('#side');
  requestAnimationFrame(() => {
    if (gen !== viewGen || (tab.isConnected && !tab.matches(selected))) return;
    let host = panel && document.getElementById(panel);
    if (sidebar) host = $('#side .side-history');
    else if (tab.hasAttribute('data-sc-tab')) host = $('#subChatMsgs');
    else if (tab.hasAttribute('data-pv-side')) host = $('#view .pv-body');
    else if (tab.hasAttribute('data-lp-vp')) host = local?.querySelector('iframe');
    else if (tab.hasAttribute('data-screen-device')) host = tab.parentElement.nextElementSibling;
    else if (tab.closest('.hud-control')) host = tab.closest('.hud-control').querySelector('[data-actions]');
    else if (!host && local) host = local.querySelector('.cw-pane:not([hidden]), .pv-body, [data-auto-body]') || local;
    else if (!host) host = $('#view :is(#appTabContent, #termsBody, .sys-body)') || $('#view');
    window.hubMotion.enterView(host, dir, true, tabGlide.clicks.get(event));
  });
}, true);

function setBar(html) {
  window.ChatProgress?.reset();
  unmountSubagents?.();
  window.ACH_TOOL_STREAM?.destroyAll();
  const bar = $('#bar');
  // Keep the existing menu and alert controls in the same flex row as the session title.
  const mobileTop = document.querySelector('.mtop');
  bar.innerHTML = html || '';
  const heading = $('h2', bar);
  if (heading) {
    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', '1');
  }
  if (state.sel?.returnCard && html && typeof bindCardReturn === 'function') bindCardReturn($('#bar'),state.sel.returnCard);
  const head = $('.session-head', bar);
  if (head && mobileTop) head.prepend(mobileTop);
  else if (mobileTop && !mobileTop.isConnected) $('#backdrop').before(mobileTop);
}


// ---------- search ----------
function runSearch(q) {
  q = (q || '').trim();
  if (!q) return;
  state.search.q = q;
  select({ kind: 'search' });
}

let lastSearchCounts;

async function searchBatch(params, signal, prior, update) {
  const started = performance.now();
  const query = new URLSearchParams(params);
  let page = prior;
  const sessions = new Map((prior?.sessions || []).map(r => [r.sessionId, r]));
  const before = sessions.size;
  for (let i = 0; i < 8 && !signal.aborted; i++) {
    const previous = page?.progress;
    if (page) {
      if (page.ready || !Number.isSafeInteger(previous?.cursor)) break;
      query.set('cursor', String(previous.cursor));
      if (previous.order) query.set('order', previous.order);
      else query.delete('order');
      query.set('screens', '0');
    }
    const result = await api('/api/search?' + query, { requireOk:true, signal });
    const reset = previous?.order && previous.order !== result.progress?.order;
    if (reset) sessions.clear();
    for (const row of result.sessions) {
      const seen = sessions.get(row.sessionId);
      if (seen?.hits.length > row.hits.length && seen.mtime === row.mtime) row.hits = seen.hits;
      sessions.set(row.sessionId, row);
    }
    const progress = result.progress;
    if (progress && previous && !reset) {
      progress.skipped = (progress.skipped || 0) + (previous.skipped || 0);
      progress.truncated ||= previous.truncated;
    }
    page = { ...result, sessions: [...sessions.values()], screens: page?.screens || result.screens,
      screensPartial: page?.screensPartial || result.screensPartial, ms: (page?.ms || 0) + result.ms };
    if (page.ready || sessions.size > before || !Number.isSafeInteger(progress?.cursor) ||
        (!reset && previous?.cursor === progress.cursor && previous.offset === progress.offset) ||
        performance.now() - started > 1700) break;
    update(progress);
  }
  return page;
}

function viewSearch() {
  const gen = viewGen;
  const S = state.search;
  setBar(`<h2 style="flex:none">${ICO.search} 전체 검색</h2><input id="sq" class="btn-sm search-query" aria-label="전체 대화 검색어" type="search" value="${esc(S.q)}" placeholder="${matchMedia('(max-width:420px)').matches ? '검색어 입력' : '검색어 (공백 = AND)'}" title="공백으로 구분한 단어를 모두 검색합니다"><button class="primary btn-sm" id="sGo">검색</button>`);
  const advanced = Number(!!S.cwd) + Number(!!S.auto) + Number(!!S.code) + Number(!!S.regex) + Number(!!S.days) + Number(S.role !== 'all') + Number(!S.screens);
  const filterBar = `<div class="subtoolbar search-tools">
    <details class="search-extra" ${S.details ? 'open' : ''}><summary>검색 조건 <span>${advanced || ''}</span></summary>
    <div class="filters">
      <select id="sRole" class="btn-sm" aria-label="화자 필터"><option value="all">전체</option><option value="user">내 입력</option><option value="assistant">에이전트 답변·명령</option></select>
      <select id="sDays" class="btn-sm" aria-label="기간 필터"><option value="">기간 전체</option><option value="1">24시간</option><option value="7">최근 7일</option><option value="30">최근 30일</option></select>
      <label><input type="checkbox" id="sCode" ${S.code ? 'checked' : ''}> 코드만</label>
      <label><input type="checkbox" id="sRegex" ${S.regex ? 'checked' : ''}> 정규식</label>
      <label><input type="checkbox" id="sScreens" ${S.screens ? 'checked' : ''}> 열린 창 화면</label>
    </div>
      <div class="filters">
        <input id="sCwd" class="btn-sm" aria-label="폴더 포함" placeholder="폴더 포함 (예: myproject)" value="${esc(S.cwd)}">
        <label title="에이전트 SDK에서 자동 실행한 대화 포함"><input type="checkbox" id="sAuto" ${S.auto ? 'checked' : ''}> 자동 실행</label>
      </div>
    <div class="search-scope">
      <span id="searchScope"></span>
    </div>
    </details>
      <button type="button" class="btn-sm" id="searchContext" ${S.q ? '' : 'hidden'} aria-pressed="${!!S.context}">문맥 더 보기</button>
    <button type="button" class="ghost btn-sm" id="resetSearch">필터 해제</button>
  </div>`;
  $('#view').innerHTML = `${filterBar}<div id="searchBody" class="results">${S.q ? '검색 중…' : `<div class="empty search-start" style="padding:12px 0">${window.hubAscii?.emblem?.('search') || ''}검색 예시 · 빌드 오류</div>`}</div>`;
  $('#sRole').value = S.role;
  $('#sDays').value = S.days || '';
  const go = () => {
    S.details = $('.search-extra').open;
    Object.assign(S, { q: $('#sq').value.trim(), role: $('#sRole').value, days: $('#sDays').value, code: $('#sCode').checked, regex: $('#sRegex').checked, cwd: $('#sCwd').value.trim(), screens: $('#sScreens').checked, auto: $('#sAuto').checked });
    select({ kind: 'search' });
  };
  const scope = [S.role === 'user' ? '내 입력' : S.role === 'assistant' ? '에이전트 답변·명령' : '모든 화자',
    S.days ? `최근 ${S.days}일` : '전체 기간',
    ...(S.code ? ['코드 블록만'] : []),
    ...(S.regex ? ['정규식'] : []),
    S.cwd || '모든 폴더', S.screens ? '열린 창 포함' : '대화만', S.auto ? '자동 실행 포함' : '자동 실행 제외'];
  $('#searchScope').textContent = scope.join(' · ');
  const body = $('#searchBody');
  body.classList.toggle('show-context', !!S.context);
  $('#searchContext').onclick = e => {
    S.context = body.classList.toggle('show-context');
    e.currentTarget.setAttribute('aria-pressed', String(S.context));
  };
  $('#resetSearch').onclick = () => {
    $('#sRole').value = 'all';
    $('#sDays').value = '';
    $('#sCode').checked = false;
    $('#sRegex').checked = false;
    $('#sCwd').value = '';
    $('#sAuto').checked = false;
    $('#sScreens').checked = true;
    $('.search-extra').open = S.context = false;
    go();
  };
  $('#sGo').onclick = go;
  $('#sq').onkeydown = $('#sCwd').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) go(); };
  $('#sRole').onchange = $('#sDays').onchange = $('#sCode').onchange = $('#sRegex').onchange = $('#sScreens').onchange = $('#sAuto').onchange = e => {
    const id = e.target.id;
    go();
    requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }));
  };
  $('#bar').onclick = null;
  if (!S.q) { setTimeout(() => $('#sq')?.focus(), 0); return; }

  const params = new URLSearchParams({ q: S.q, role: S.role, cwd: S.cwd, auto: S.auto ? '1' : '0', screens: S.screens ? '1' : '0' });
  if (S.code) params.set('code', '1');
  if (S.regex) params.set('regex', '1');
  if (S.days && Number(S.days) > 0) params.set('since', String(Date.now() - Number(S.days) * 86400_000));
  const queryKey = JSON.stringify([S.q,S.role,S.cwd,S.auto,S.screens,S.code,S.regex,S.days]);
  const back = state.sel.restoreScroll && S.lastQuery === queryKey && S.result;
  const controller = new AbortController();
  $('#searchBody')._abortSearch = () => controller.abort();
  const showResults = (d, more = false) => {
    if (gen !== viewGen) return;
    S.sessions = d.sessions;
    S.lastQuery = queryKey;
    S.result = d;
    const terms = termsOf(S.q);
    const nHits = d.sessions.reduce((a, r) => a + r.total, 0);
    const snippets = (preview, other, render) => preview.map(render).join('') + (other.length
      ? `<details class="search-more"><summary>추가 일치 항목 <span class="badge">${other.length}</span></summary>${other.map(render).join('')}</details>` : '');
    const counts = [String(params), d.sessions.length, nHits, d.screens.length].join(':');
    const changed = !state.sel.restoreScroll && counts !== lastSearchCounts;
    lastSearchCounts = counts;
    let h = `<div class="empty search-summary" role="status"><span class="search-result-count${changed ? ' search-count-arrived' : ''}">세션 ${d.sessions.length}개 · 메시지 ${nHits}건 · 창 ${d.screens.length}개</span> · ${d.ms}ms</div>`;
    if (d.screensPartial) h += '<div class="empty" role="status">일부 터미널 화면을 읽지 못했습니다. 다시 검색해 주세요.</div>';
    if (!d.ready && Number.isSafeInteger(d.progress?.cursor)) {
      h += `<div class="empty"><button type="button" class="ghost" data-continue-search>이어서 검색 · ${Number(d.progress.done)}/${Number(d.progress.total)}개 확인</button></div>`;
    } else if (!d.ready) h += '<div class="empty">대화 목록을 준비하고 있습니다.</div>';
    if (d.progress?.truncated) h += '<div class="empty">긴 대화는 최근 기록에서 검색했습니다.</div>';
    if (d.progress?.skipped) h += `<div class="empty">읽지 못한 대화 ${Number(d.progress.skipped)}개</div>`;
    if (d.screens.length) {
      h += '<h2>열린 창 화면</h2>' + d.screens.map((c) => `<div class="rgroup">
        <button type="button" class="rh" data-console="${esc(c.id)}"><span class="t">${esc(c.title || 'pid ' + c.id)}</span><span class="badge">${c.total}줄</span></button>
        ${snippets(c.hits.slice(0, 2), c.hits.slice(2), (x) => `<button type="button" class="hit mono" data-console="${esc(c.id)}" data-line="${Number(x.line)}"><span class="r">화면</span><span class="x">${hl(x.text, terms)}</span></button>`)}</div>`).join('');
    }
    const hitsMarkup = (r, hits) => hits.map(x => {
      const tool = x.role === 'assistant' && /^\s*(⚙|…\s*(?:text\(|await tools\.|tools\.exec_command|[\w.]+patch\())/i.test(x.snippet);
      const author = x.role === 'user' ? '사용자' : providerName(displayAgent(r));
      return `<button type="button" class="hit${tool ? ' mono' : ''}" data-sid="${esc(r.sessionId)}" data-at="${x.i}">
        <span class="r">${esc(author)}</span><span class="x">${hl(x.snippet, terms)}</span></button>`;
    }).join('');
    const sessions = d.sessions;
    if (sessions.length) {
      h += '<h2>세션 대화 기록</h2>' + sessions.map((r, idx) => {
        const live = state.live.some((s) => s.sessionId === r.sessionId);
        const preview = r.hits.filter(x => !/^\s*(⚙|…\s*(?:text\(|await tools\.|tools\.exec_command|[\w.]+patch\())/i.test(x.snippet)).slice(0, 2);
        const other = r.hits.filter((x) => !preview.includes(x));
        const path = (r.cwd || '').split(/[\\/]/).filter(Boolean).slice(-2).join('/');
        const more = r.idMatch ? 0 : r.total - r.hits.length;
        return `<div class="rgroup">
          <button type="button" class="rh" data-sid="${esc(r.sessionId)}" data-at="-1">
            <span class="dot ${live ? 'idle' : 'dead'}"></span>
            <span class="t">${hl(sessionLabel(r), terms)}<small title="${esc(r.cwd)}">${esc([path, ago(r.mtime)].filter(Boolean).join(' · '))}</small></span>
            ${r.idMatch ? '<span class="badge lim">ID 일치</span>' : ''}${branchTagHTML(r.branch)}${r.auto ? '<span class="badge">자동</span>' : ''}${agentBadge(r.agent)}
            <span class="badge c">${r.idMatch ? `메시지 ${r.total}개` : `${r.total}건`}</span>
          </button>
          ${hitsMarkup(r, preview)}
          ${other.length || more ? `<details class="search-more"><summary>추가 일치 항목 <span class="badge">${other.length + more}</span></summary>
            ${hitsMarkup(r, other)}
            ${more > 0 ? `<button type="button" class="ghost hit-more" data-page-hits="${idx}">일치 항목 더 보기 · ${more}건 남음</button>` : ''}
          </details>` : ''}
        </div>`;
      }).join('');
    }
    if (d.ready && !d.sessions.length && !d.screens.length) h += '<div class="empty" style="padding:12px 0">결과 없음</div>';
    const host = $('#searchBody');
    if (host) {
      const keep = more && [...host.querySelectorAll('details')].map(el => el.open);
      host.innerHTML = h;
      if (keep) host.querySelectorAll('details').forEach((el,i) => { if (keep[i]) el.open = true; });
      const resume = host.querySelector('[data-continue-search]');
      if (resume) resume.onclick = async () => {
        resume.disabled = true;
        try {
          const next = await searchBatch(params, controller.signal, d, progress => {
            resume.textContent = `검색 중 · ${progress.done}/${progress.total}`;
          });
          if (resume.isConnected && !controller.signal.aborted) showResults(next, true);
        } catch (error) {
          if (controller.signal.aborted || !resume.isConnected) return;
          resume.disabled = false;
          resume.textContent = '이어서 검색';
          toast(error.message, 4500, 'danger');
        }
      };
      if (state.sel.restoreScroll) {
        for (const idx of S.openGroups || []) {
          const group = host.querySelectorAll('details')[idx];
          if (group) group.open = true;
        }
        const el = host.querySelectorAll('.rh, .hit')[S.focusIndex];
        if (el?.closest('details')) el.closest('details').open = true;
        el?.focus({ preventScroll: true });
        $('#view').scrollTo({ top: S.scrollTop || 0, behavior: 'instant' });
      }
      host.querySelectorAll('[data-page-hits]').forEach(btn => {
        btn.onclick = async () => {
          const r = sessions[Number(btn.dataset.pageHits)];
          const after = r.hits.at(-1)?.i ?? -1;
          btn.disabled = true;
          try {
            const next = new URLSearchParams(params);
            next.set('session', r.sessionId);
            next.set('after', String(after));
            next.set('screens', '0');
            const page = await api('/api/search?' + next, {requireOk:true,signal:controller.signal});
            if (gen !== viewGen || !btn.isConnected) return;
            const entry = page.sessions.find(row => row.sessionId === r.sessionId);
            const fresh = entry?.hits.filter(x => x.i > after);
            if (!fresh?.length) { btn.textContent = '검색을 다시 실행해 최신 결과를 확인하세요.'; return; }
            const last = btn.previousElementSibling;
            btn.insertAdjacentHTML('beforebegin', hitsMarkup(r, fresh));
            r.hits.push(...fresh);
            last.nextElementSibling?.focus();
            const left = entry.total - r.hits.length;
            if (left > 0) {
              btn.disabled = false;
              btn.textContent = `일치 항목 더 보기 · ${left}건 남음`;
            } else btn.remove();
          } catch (error) {
            if (gen !== viewGen || controller.signal.aborted) return;
            btn.disabled = false;
            toast(error.message, 4500, 'danger');
          }
        };
      });
    }
  };
  const initial = back ? Promise.resolve(back) : searchBatch(params, controller.signal, null, p => {
    if (gen === viewGen && body.isConnected) body.textContent = `검색 중 · ${p.done}/${p.total}`;
  });
  initial.then(d => { if (!controller.signal.aborted) showResults(d); }).catch((e) => {
    if (gen !== viewGen) return;
    const host = $('#searchBody');
    if (host) host.innerHTML = `<div class="err">${esc(e.message)}</div>`;
  });

  $('#view').onclick = (e) => {
    const el = e.target.closest('[data-sid],[data-console]');
    if (!el) return;
    S.scrollTop = $('#view').scrollTop;
    S.focusIndex = [...body.querySelectorAll('.rh, .hit')].indexOf(el);
    S.openGroups = [...body.querySelectorAll('details')].flatMap((d,i) => d.open ? [i] : []);
    if (el.dataset.console) return select({ kind: 'console', id: el.dataset.console, hl: S.q, line: el.dataset.line, fromSearch: true }, 'screen');
    select({ kind: 'recent', id: el.dataset.sid, at: Number(el.dataset.at), q: S.q, fromSearch: true }, 'chat');
  };
  if (!state.sel.restoreScroll) setTimeout(() => $('#sq')?.focus(), 0);
}

// ---------- Instant Command Palette ----------
async function archiveSessionRecord(id) {
  try {
    await api('/api/session/archive', { method: 'POST', requireOk: true, body: { action: 'archive', id } });
    await refreshRecent();
    if (state.sel.kind === 'recent' && state.sel.id === id) select({ kind: 'home' });
    toast('보관함으로 옮겼습니다.');
  } catch (e) { toast(e.message, 5000, 'danger'); }
}

function setupSessionPreview(drawer,panel){
  const box=$('[data-library]',panel),sessions=$('select',box),versions=$('[data-versions]',box);
  const output=$('[role=status]',box),view=$('article',box),older=$('[data-older]',box);
  let timer,controller,items=[],cursor;
  function release(note=''){
    controller?.abort();controller=null;
    clearTimeout(timer);view.replaceChildren();older.hidden=true;
    output.textContent=note;
  }
  function touch(){
    clearTimeout(timer);
    if(view.childElementCount)timer=setTimeout(()=>release('5분 동안 사용하지 않아 내용을 비웠습니다.'),300000);
  }
  for(const event of ['scroll','pointerdown','keydown'])view.addEventListener(event,touch);
  drawer.addEventListener('close',()=>release(),{once:true});
  panel.addEventListener('toggle',()=>{if(!panel.open)release()});
  versions.onchange=()=>release();
  sessions.onchange=()=>{
    release();
    versions.replaceChildren(...items.filter(r=>r.id===sessions.value).map(r=>
      new Option(new Date(r.mtime).toLocaleString()+' · '+Math.ceil(r.bytes/1024)+' KiB',r.name)));
  };
  async function load(action,before){
    release('읽는 중…');
    const ctrl=controller=new AbortController();
    try{
      const data=await api('/api/session/backup',{method:'POST',requireOk:true,signal:ctrl.signal,
        body:{action,name:versions.value,before}});
      if(ctrl.signal.aborted)return;
      if(action==='list'){
        items=data;
        const ids=new Set();
        sessions.replaceChildren(...items.filter(r=>!ids.has(r.id)&&ids.add(r.id)).map(r=>
          new Option(providerName(r.agent)+' · '+r.id,r.id)));
        sessions.onchange();
        output.textContent=ids.size+'개 세션 · 백업 '+items.length+'개';
        return;
      }
      if(data.id!==sessions.value)throw Error('선택한 세션과 일치하지 않습니다.');
      for(const row of data.rows){
        const p=document.createElement('p');
        p.textContent=(row.role==='user'?'나':'AI')+' · '+row.text;
        view.append(p);
      }
      cursor=data.before;older.hidden=!cursor;
      output.textContent=(data.rows.length?(cursor+1)+'–'+(cursor+data.rows.length)+' / '+data.total:'표시할 대화 없음')+
        (data.skipped?' · 제외한 기록 '+data.skipped+'개':'');
      view.scrollTop=before?0:view.scrollHeight;touch();
    }catch(e){if(!ctrl.signal.aborted)release(e.message)}
  }
  $('[data-list]',box).onclick=()=>load('list');
  $('[data-view]',box).onclick=()=>{if(versions.value)load('preview')};
  older.onclick=()=>load('preview',cursor);
  $('[data-clear]',box).onclick=()=>release('내용을 비웠습니다.');
  return ()=>{items=[];sessions.replaceChildren();sessions.onchange()};
}

function openArchivedSessions() {
  const drawer = openDrawer({ title: '보관된 대화', width: 600, focus: true,
    bodyHTML: `<details data-backup hidden>
      <summary>세션 압축 백업</summary>
      <form class="folder-editor">
        <label>백업 위치<div class="fp-input-row"><input name="folder" placeholder="외장 드라이브 또는 연결한 폴더"><button type="button" data-pick>폴더 선택</button></div></label>
        <label><input type="checkbox" name="onDelete"> CLI 대화 삭제 전 백업 필수</label>
        <p class="ums">원문에는 개인 정보가 포함될 수 있습니다. 신뢰하는 폴더에만 저장하세요. 압축 파일은 암호화되지 않으며 앱 설정과 첨부 파일은 포함하지 않습니다.</p>
        <button type="submit" class="btn-sm">백업 설정 저장</button>
        <label>보관된 대화<select name="record" style="max-width:100%"></select></label>
        <button type="button" data-copy>선택한 대화 압축</button>
        <p role="status"></p>
      </form>
      <div data-library>
        <button type="button" data-list>백업 목록 불러오기</button>
        <p class="ums">읽기 전용 · 새 세션을 만들지 않습니다. 창을 닫거나 5분간 사용하지 않으면 내용을 비웁니다.</p>
        <label>세션<select style="width:100%" aria-label="백업 세션"></select></label>
        <label>백업 시각<select data-versions style="width:100%"></select></label>
        <button data-view>최근 대화 읽기</button> <button data-older hidden>이전 대화</button> <button data-clear>내용 비우기</button>
        <p role="status"></p>
        <article tabindex="0" aria-label="백업 대화" style="max-height:45vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere"></article>
      </div></details><div class="archive-list" data-archive-list>불러오는 중…</div><p role="status" data-archive-feedback></p>`,
    footerHTML: '<button type="button" data-archive-bulk disabled>14일 이상 지난 완료 대화 보관</button>' });
  const list = $('[data-archive-list]', drawer);
  const bulk = $('[data-archive-bulk]', drawer);
  const panel=$('[data-backup]',drawer),form=$('form',panel);
  const {folder,onDelete,record}=form.elements;
  const feedback=$('[role=status]',form),copy=$('[data-copy]',form);
  const call=body=>api('/api/session/backup',{requireOk:true,...body&&{method:'POST',body}});
  const clearPreview=setupSessionPreview(drawer,panel);
  const paint=cfg=>{
    clearPreview();
    folder.value=cfg.folder;onDelete.checked=cfg.onDelete;
    panel.hidden=false;copy.disabled=!cfg.folder;
    feedback.textContent=cfg.folder?'저장 위치 · '+cfg.folder+' / Hub Session Backups':'백업 위치를 선택하세요.';
  };
  call().then(cfg=>{if(typeof cfg?.folder==='string')paint(cfg)}).catch(()=>{});
  $('[data-pick]',form).onclick=async()=>{
    if(desktopBridge)folder.value=await desktopBridge.pickFolder(folder.value||null)||folder.value;
    else openFolderPickerDialog(folder.value,p=>{if(p)folder.value=p});
    copy.disabled=true;
  };
  folder.oninput=()=>{copy.disabled=true};
  form.onsubmit=async e=>{
    e.preventDefault();
    try{paint(await call({action:'save',folder:folder.value,onDelete:onDelete.checked}))}
    catch(err){feedback.textContent=err.message}
  };
  copy.onclick=async()=>{
    if(!record.value)return;
    copy.disabled=true;
    feedback.textContent='압축 및 원문 대조 중…';
    try{
      const r=await call({action:'copy',id:record.value});
      feedback.textContent='검증 완료 · '+Math.ceil(r.bytes/1024)+' KiB → '+Math.ceil(r.compressed/1024)+' KiB · 원본 유지';
    }catch(e){feedback.textContent=e.message}
    finally{copy.disabled=false}
  };
  let sessions = [];
  const load = async () => {
    try {
      const result = await api('/api/session/archive', { requireOk: true });
      sessions = result.sessions || [];
      record.replaceChildren(...sessions.map(r=>new Option(r.title||r.sessionId,r.sessionId)));
      copy.hidden=!sessions.length;
      const title = '보관된 대화 (' + sessions.length + ')';
      $('.drw-head h2', drawer).textContent = title;
      $('.drw-panel', drawer).setAttribute('aria-label', title);
      bulk.disabled = !result.eligibleCount;
      bulk.textContent = result.eligibleCount ? `14일 이상 지난 완료 대화 보관 (${result.eligibleCount})` : '보관 대상 없음 · 완료 후 14일 기준';
      list.innerHTML = sessions.map(row => `<div class="archive-entry">
        <button type="button" data-archive-open="${esc(row.sessionId)}"><b>${esc(row.title || base(row.cwd) || row.sessionId)}</b><small>${esc([providerName(row.agent),base(row.cwd), row.mtime && ago(row.mtime)].filter(Boolean).join(' · '))}</small></button>
        <button type="button" class="ghost" data-archive-restore="${esc(row.sessionId)}">복원</button>
      </div>`).join('') || '<p>보관된 대화가 없습니다.</p>';
    } catch (e) { list.textContent = e.message; }
  };
  const change = async (action, id, button) => {
    const row = sessions.find(entry => entry.sessionId === id);
    const pos = sessions.indexOf(row);
    const top = $('.drw-body', drawer).scrollTop;
    button.disabled = true;
    try {
      await api('/api/session/archive', { method: 'POST', requireOk: true, body: { action, id } });
      await Promise.all([load(), refreshRecent()]);
      if (!drawer.isConnected) return;
      const feedback = $('[data-archive-feedback]', drawer);
      feedback.textContent = row ? (row.title || row.sessionId) + ' · 복원됨' : '보관함으로 옮겼습니다.';
      if (row) {
        const show = document.createElement('button');
        show.type = 'button';
        show.className = 'btn-sm';
        show.textContent = '복원한 대화 열기';
        show.onclick = () => { drawer.close(); select({ kind: 'recent', id: row.sessionId, sessionAgent: row.agent }, 'chat'); };
        feedback.append(' ', show);
      }
      const entries = drawer.querySelectorAll('[data-archive-restore]');
      $('.drw-body', drawer).scrollTop = top;
      (entries[Math.min(pos, entries.length - 1)] || $('[data-archive-feedback] button', drawer) || $('[data-drw-close]', drawer)).focus({preventScroll:true});
    } catch (e) { button.disabled = false; toast(e.message, 5000, 'danger'); }
  };
  bulk.onclick = () => change('bulk', '', bulk);
  list.onclick = (event) => {
    const button = event.target.closest('button');
    if (button?.dataset.archiveRestore) return change('restore', button.dataset.archiveRestore, button);
    const row = button && sessions.find(item => item.sessionId === button.dataset.archiveOpen);
    if (row) {
      drawer.close();
      select({ kind: 'recent', id: row.sessionId, archivedRecord: row }, 'chat');
    }
  };
  void load();
}
window.openArchivedSessions = openArchivedSessions;

function fileSearchWorkspaces() {
  const roots = new Map();
  const active = window.HUB_CODE?.activeWorkspaceCwd();
  const paths = [active, ...(state.projects || []).map(p => p.cwd), ...(state.terms || []).map(t => t.cwd)];
  for (const cwd of paths) {
    if (!cwd) continue;
    const key = cwd.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    if (!roots.has(key)) roots.set(key, cwd);
  }
  return [...roots.values()];
}

function fileSearchSessionTargets() {
  const current = artifactChatTarget();
  const targets = [];
  const seen = new Set();
  const add = (kind, id, label, sid) => {
    if (!id || (sid && seen.has(sid)) || targets.some(item => item.kind === kind && String(item.id) === String(id))) return;
    targets.push({ kind, id, label });
    if (sid) seen.add(sid);
  };
  if (current?.kind === 'recent' || current?.kind === 'console' && currentSessionId()) {
    const sid = currentSessionId();
    add(current.kind, current.id, sid ? sessionLabel(recentSession(sid) || { sessionId: sid }) : current.id, sid);
  }
  const terms = (state.terms || []).filter(t => t.exited === null && t.agent && !t.operator);
  if (current?.kind === 'term') {
    const term = terms.find(t => String(t.id) === String(current.id));
    if (term) add('term', term.id, termLabel(term), term.sessionId);
  }
  for (const t of terms) add('term', t.id, termLabel(t), t.sessionId);
  for (const r of visibleRecentSessions()) add('recent', r.sessionId, sessionLabel(r), r.sessionId);
  return targets;
}

function openFileSearchActions(cwd, file) {
  const targets = fileSearchSessionTargets();
  const drawer = openDrawer({
    title: base(file),
    bodyHTML: `<p class="ums mono file-search-path">${esc(cwd)} / ${esc(file)}</p>
      ${targets.length ? `<label class="row"><span>대상 세션</span><select data-file-target>${targets.map((t, i) => `<option value="${i}">${esc(t.label)}</option>`).join('')}</select></label>` : '<p class="ums">파일을 가져오려면 세션을 먼저 여세요.</p>'}
      <p class="ums" role="status" data-file-action-status></p>`,
    footerHTML: `<button type="button" data-file-preview>미리보기</button><button type="button" data-file-code>코드로 가져오기</button><button type="button" class="primary" data-file-session ${targets.length ? '' : 'disabled'}>세션으로 가져오기</button>`,
    focus: true,
  });
  const qs = new URLSearchParams({ cwd, path: file });
  const open = async preview => {
    const selected = targets[Number($('[data-file-target]', drawer)?.value)];
    const status = $('[data-file-action-status]', drawer);
    try {
      const item = await api(`/api/code/preview?${qs}`, { requireOk: true });
      if (!drawer.isConnected) return;
      drawer.close();
      if (preview) return openArtifact(null, item, hubAuthUrl(`/api/code/preview?${qs}&raw=1`));
      if (selected) stageReviewInChat('', [item.path], selected, { navigate: true });
    } catch (error) { status.textContent = error.message; }
  };
  $('[data-file-preview]', drawer).onclick = () => open(true);
  $('[data-file-session]', drawer).onclick = () => open(false);
  $('[data-file-code]', drawer).onclick = () => {
    drawer.close();
    window.HUB_CODE?.open({ cwd, file });
  };
}

function openHubFileSearch() {
  return openCommandPalette('', { fileOnly: true });
}

function openCommandPalette(initialQuery = '', { fileCwd, openFile, fileOnly = false } = {}) {
  if ($('.cmdk-backdrop')) return;
  const trigger = document.activeElement;
  const workspaces = fileOnly ? [...new Set([fileCwd, ...fileSearchWorkspaces()].filter(Boolean))] : [];
  const wrap = document.createElement('div');
  wrap.className = 'cmdk-backdrop';
  wrap.innerHTML = `<div class="cmdk-box" role="dialog" aria-modal="true" aria-label="${fileOnly ? '파일 검색' : '빠른 이동 및 검색'}">
    <div class="cmdk-top">${ICO.search}<button class="btn-sm" data-cmdk-mode type="button" aria-label="파일 검색 모드 해제" hidden>파일 ×</button><input id="cmdkIn" type="search" role="combobox" aria-expanded="true" aria-controls="cmdkList" aria-autocomplete="list" aria-label="${fileOnly ? '파일 검색' : '빠른 이동 및 검색'}" placeholder="${fileOnly ? '파일 이름 검색…' : matchMedia('(max-width:460px)').matches ? '빠른 이동 및 검색' : '터미널 · 프로젝트 · 전체 대화 검색'}" autocomplete="off"><button class="ghost btn-sm cmdk-close" type="button" aria-label="검색 닫기" aria-keyshortcuts="Escape"><span class="snav-kbd">Esc</span>${ICO.close}</button></div>
    ${fileOnly && workspaces.length ? `<label class="cmdk-workspace"><span>작업 폴더</span><select data-file-workspace>${workspaces.map(cwd => `<option value="${esc(cwd)}">${esc(cwd)}</option>`).join('')}</select></label>` : ''}
    <div class="cmdk-list" id="cmdkList" role="listbox"></div>
    <div class="cmdk-foot"><span>↑↓ 이동</span><span data-cmdk-hint aria-live="polite"></span></div>
  </div>`;
  document.body.appendChild(wrap);
  window.hubStyleFx?.palette(wrap.firstElementChild);
  const inp = $('#cmdkIn', wrap), listEl = $('#cmdkList', wrap);
  inp.value = typeof initialQuery === 'string' ? initialQuery : '';
  let items = [], idx = 0;
  let fileHits = [], fileError = '', fileEngine = '', fileRequest = null, fileMode = false;
  const chip = $('[data-cmdk-mode]',wrap);
  const dismiss = $('.cmdk-close',wrap);
  const placeholder = inp.placeholder;
  chip.onclick = () => { fileMode = false; inp.oninput(); inp.focus(); };
  const workspace = $('[data-file-workspace]', wrap);
  const searchCwd = () => workspace?.value || fileCwd || window.HUB_CODE?.activeWorkspaceCwd();
  let timer;
  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    clearTimeout(timer);
    fileRequest?.abort();
    wrap.remove();
    trigger?.focus();
  };

  const buildItems = (raw) => {
    const q = raw.trim();
    const qTerms = termsOf(q);
    const hit = (...xs) => !qTerms.length || qTerms.every((t) => xs.join(' ').toLowerCase().includes(t));
    const out = [];
    const pushGrp = (grp, arr) => {
      if (!arr.length) return;
      out.push({ grp });
      for (const x of q || fileMode ? arr : arr.slice(0, 3)) out.push({ ...x, group: grp });
    };
    const cwd = searchCwd();
    if (fileMode) {
      pushGrp(fileEngine === 'everything' ? 'Everything 검색 결과' : '프로젝트 파일', fileHits.map(file => ({
        icon: ICO.folder, title: base(file), path: file, sub: file.split(/[\\/]/).length > 3 ? '…/' + file.split(/[\\/]/).slice(-3, -1).join('/') : file,
        run: () => openFile ? openFile(file, undefined, cwd) : openFileSearchActions(cwd, file),
      })));
      return out;
    }

    if (/^(?:검증|동작 검증|verify)$/i.test(q)) {
      const sid = ['structured','gemini'].includes(state.sel?.kind) ? state.sel.id : currentSessionId();
      if (sid) pushGrp('현재 대화', [{icon:ICO.check, title:'저장된 검증 보기', run:()=>openSessionVerification(sid)}]);
    }
    if (cwd && ['term', 'recent', 'projects'].includes(state.sel?.kind) && state.sel.id &&
        /^(?:git(?:hub|lab)?|깃(?:허브|랩)?|변경 검토|브랜치|커밋|푸시|pr|mr|ci|그래프)$/i.test(q)) {
      pushGrp('현재 작업 폴더', [{
        icon: ICO.branch, title: 'Git 변경 검토 · PR/MR · CI', sub: cwd,
        run: () => window.openSessionGit(cwd),
      }]);
    }
    if (cwd && /^(?:체크포인트|작업 폴더 백업|백업)$/i.test(q)) {
      pushGrp('현재 작업 폴더', [{icon:ICO.folder, title:'작업 폴더 백업', sub:cwd, run:()=>openSessionWorkspaceTool(cwd)}]);
    }

    if (typeof attentionItems === 'function') {
      const { replies = [], attention = [] } = attentionItems();
      const attSeen = new Set();
      const attHits = [...replies, ...attention]
        .filter((it) => { if (!it?.key || attSeen.has(it.key)) return false; attSeen.add(it.key); return hit(it.title || '', it.reason || '', '확인 필요', 'attention', '응답 대기'); })
        .map((it) => ({
          icon: ICO.clock || ICO.sun,
          title: it.title || it.key,
          sub: `확인 필요 · ${it.reason || '응답 대기'}`,
          run: () => typeof openAttentionItem === 'function' && openAttentionItem(it),
        }));
      pushGrp('확인 필요', attHits);
    }

    const matchingTerms = sortTermsByState(state.terms || [])
      .filter((t) => t.exited === null && hit(termLabel(t), t.cwd || '', projectOfTerm(t)?.name || '', '터미널'))
      .slice(0, q ? undefined : 3);
    const visibleSessionIds = new Set(matchingTerms.map((t) => t.sessionId).filter(Boolean));
    const termHits = matchingTerms.map((t) => {
        const pj = projectOfTerm(t);
        const st = termStateOf(t);
        return {
          icon: agentIcon(t.operator ? 'operator' : t.agent || 'shell', st === 'exited' ? 'dead' : st === 'busy' ? 'busy' : 'idle'),
          title: termLabel(t),
          sub: [pj ? `프로젝트 · ${pj.name}` : '', termKindLabel(t), termStatusLabel(t)].filter(Boolean).join(' · '),
          run: () => select({ kind: 'term', id: t.id }),
        };
      });
    pushGrp('열린 터미널', termHits);

    const pjHits = (state.projects || [])
      .filter((p) => hit(p.name, p.cwd || '', 'project', '프로젝트'))
      .map((p) => ({
        icon: '<span class="pj-dot" style="margin:0 5px"></span>',
        title: p.name,
        sub: `${(p.tasks || []).filter((x) => x.stage === 'done').length}/${(p.tasks || []).length} 완료 · ${base(p.cwd)}`,
        run: () => (typeof openProject === 'function' ? openProject(p.id) : select({ kind: 'projects', id: p.id })),
      }));
    pushGrp('프로젝트', pjHits);

    const recHits = visibleRecentSessions(state.recentAgent)
      .filter((r) => !visibleSessionIds.has(r.sessionId) && hit(sessionLabel(r), r.cwd || '', r.agent || ''))
      .map((r) => ({
        icon: agentIcon(displayAgent(r)),
        title: sessionLabel(r),
        sub: [base(r.cwd), ago(r.mtime)].filter(Boolean).join(' · '),
        run: () => select({ kind: 'recent', id: r.sessionId }, 'chat'),
      }));
    pushGrp('최근 대화', recHits);

    const actions = [
      { icon: ICO.home, title: '홈', sub: '대시보드 개요 (Ctrl+Shift+1)', keys: 'home 홈 대시보드 overview', run: () => select({ kind: 'home' }) },
      { icon: ICO.plus, title: '새 터미널 열기', sub: 'Claude · Codex · Antigravity · 셸', keys: 'new terminal 새 터미널', run: () => openNewTermDrawer() },
      { icon: ICO.term || ICO.grid, title: '터미널 전체 목록', sub: '열린 터미널 · 최근 대화 · 즐겨찾기', keys: 'terms terminals 터미널 목록', run: () => select({ kind: 'terms' }) },
      { icon: ICO.folder, title: '새 프로젝트 만들기', sub: '목표 · 작업 흐름 설계', keys: 'new project 새 프로젝트', run: () => (typeof projectForm === 'function' ? projectForm() : select({ kind: 'projects' })) },
      { icon: ICO.clock || ICO.calendar, title: '스케줄', sub: '정기 자동 실행 관리', keys: 'schedule schedules 스케줄 자동 실행 cron', run: () => select({ kind: 'schedules' }) },
      { icon: ICO.grid, title: '앱', sub: '설치된 웹·리포트 앱 (Ctrl+Shift+4)', keys: 'apps 앱 앱스', run: () => select({ kind: 'apps' }) },
      { icon: ICO.sun || ICO.grid, title: 'ChatGPT Dots 열기', sub: 'Dot 대화 · 자동화 · MCP 관제', keys: 'dot dots 닷 chatgpt', run: () => select({ kind: 'apps', id: 'chatgpt-dots' }) },
      { icon: ICO.send || ICO.grid, title: 'Dot에 빠른 작업 지시', sub: '현재 화면에서 바로 Dot에게 메시지 전송', keys: 'dot send 닷 지시 전달', run: async () => {
        const msg = await promptHubInput({ title: 'Dot에 빠른 작업 지시', placeholder: 'ChatGPT Dot에 보낼 작업 지시를 입력하세요…', action: '전송' });
        if (msg) runSlashDot(msg, {});
      } },
      { icon: ICO.calendar, title: '캘린더', sub: '일정 · 할 일 (Ctrl+Shift+2)', keys: 'calendar 캘린더 일정', run: () => select({ kind: 'calendar' }) },
      { icon: ICO.settings, title: '기본 설정', sub: '화면 · 터미널 · 검색 · 관제 세션', keys: 'appearance font 글꼴 폰트 화면 설정 기본 설정 settings', run: () => select({ kind: 'appearance' }) },
      { icon: ICO.file || ICO.settings, title:'공용 LLM 위키', sub:'Hub 공용 문서 · Obsidian 연결 · AI 정리', keys:'공용 위키 지식 옵시디언 llm obsidian wiki', run:()=>openSharedLibrary() },
      { icon: ICO.file || ICO.settings, title: '프로젝트 규칙 · 메모리 편집', sub: 'AGENTS.md · CLAUDE.md · GEMINI.md · .cursorrules', keys: 'rules memory agents claude gemini cursor 규칙 메모리 편집', run: () => window.openWorkspaceRulesDialog?.() },
      { icon: ICO.share || ICO.branch || ICO.settings, title: '세션 공유 · 스냅샷 / Secret Gist / E2EE 릴레이', sub: '인바운드 노출 없는 안전한 공유 링크 및 HTML 내보내기', keys: 'share export snapshot gist relay e2ee 공유 내보내기 스냅샷 릴레이 링크', run: () => window.openSessionShareDrawer?.() },
      { icon: ICO.bolt || ICO.branch || ICO.settings, title: '자동화 · 세션 체인 / 플레이북 / 외부 트리거', sub: '후속 세션 자동 기동 · SKILL.md 자산화 · HMAC 웹훅', keys: 'chain playbook skill trigger webhook 자동화 체인 플레이북 스킬 트리거 웹훅', run: () => window.openAutomationDrawer?.() },
      { icon: ICO.columns || ICO.chat || ICO.settings, title: '멀티 세션 동시 전송 · 나란히 비교', sub: 'Claude · Codex · AGY 동시 질의 후 결과 비교·채택', keys: 'compare broadcast multi agent 비교 동시전송 멀티에이전트', run: () => window.openCompareDrawer?.() },
      { icon: ICO.download || ICO.settings, title: '설정 백업 · PC 간 마이그레이션', sub: 'UI 설정·그룹·스니펫·플레이북 JSON 내보내기/가져오기', keys: 'backup export import migrate 백업 내보내기 가져오기 마이그레이션', run: () => window.openSettingsBackupDrawer?.() },
      { icon: ICO.link || ICO.share || ICO.settings, title: '고정 URL 릴레이 · 외부 기기 관리', sub: 'CHBook 고정 주소 연결 · 5분 QR/코드 페어링 · 추방', keys: 'relay pairing qr chbook device 릴레이 고정주소 페어링 기기', run: () => window.openCHBookRelayDrawer?.() },
      { icon: ICO.branch || ICO.settings, title: '현재 대화 모델 · 에이전트 전환 / 분기', sub: '같은 맥락으로 Claude · Codex · AGY 전환', keys: 'switch model agent branch 전환 모델 에이전트 분기', run: () => {
        const sid = typeof currentSessionId === 'function' ? currentSessionId() : '';
        const t = state.sel?.kind === 'term' ? (state.terms || []).find((x) => String(x.id) === String(state.sel.id)) : null;
        if (!sid) return toast('먼저 전환할 대화를 선택하세요.');
        if (typeof openBranchDialog === 'function') openBranchDialog({ sid, agent: t?.agent || 'claude', cwd: t?.cwd || '' });
        else if (typeof openSwitch === 'function') openSwitch(sid);
      } },
      { icon: ICO.chart, title: 'AI 사용량', sub: '설정', keys: 'usage ai 사용량 한도 설정 settings', run: () => select({ kind: 'usage' }) },
      { icon: ICO.gpu, title: 'GPU 대기열', sub: '설정', keys: 'gpu vram 대기열 설정 settings', run: () => select({ kind: 'gpu' }) },
      { icon: ICO.layers, title: '공통 자원', sub: '설정 · 스킬/MCP/하네스', keys: 'vault shared resources skills mcp harness 공통 자원 통합 볼트 스킬 하네스 설정 settings', run: () => select({ kind: 'vault' }) },
      { icon: ICO.settings, title: '관제 세션', sub: '기본 설정 · CLI/주기', keys: 'operator 관제 세션 cli claude codex agy 설정 settings', run: () => select({ kind: 'operator' }) },
      { icon: ICO.clock || ICO.sun, title: '다음 확인 필요 세션으로 이동', sub: '응답 대기 · 승인 필요 세션 순회 (Alt+A)', keys: 'attention next 확인 필요 응답 대기 순회', run: () => cycleAttentionSession(1) },
      { icon: ICO.clock || ICO.sun, title: '통합 이벤트 인박스', sub: '승인 대기 · 실패 · 한도 경고 (Ctrl+Shift+I)', keys: 'inbox events 알림 인박스 이벤트 확인 필요', run: () => window.HUB_OPS?.openEventInbox() },
      { icon: ICO.clock || ICO.sun, title: '외부 알림 (Webhook) 설정', sub: 'Telegram · Dooray · Slack · Discord · 일반 웹훅', keys: 'webhook telegram dooray slack discord 알림 웹훅', run: () => window.HUB_OPS?.openWebhookSettings() },
      { icon: ICO.grid, title: '멀티 세션 관제 & 병렬 비교', sub: '2~4개 세션 동시 감시 · 프롬프트 비교 전송 (Ctrl+Shift+M)', keys: 'monitor compare multi 멀티 세션 관제 비교 브로드캐스트', run: () => window.HUB_OPS?.openMultiMonitor() },
      { icon: ICO.folder, title: '코드 워크스페이스 (파일 트리 · 편집)', sub: '작업 폴더 파일 탐색 · 줄 번호 편집 (Ctrl+S)', keys: 'code editor files tree 코드 편집기 파일 트리', run: () => window.HUB_CODE?.open({ mode: 'files' }) },
      { icon: ICO.search, title: '파일 빠른 열기', sub: '프로젝트 파일명 검색 · 최근 수정 파일 (Ctrl+P)', keys: 'files quick open 파일 검색', run: openHubFileSearch },
      { icon: ICO.folder, title: '보관된 대화', sub: '보관함 열기 · 복원', keys: 'archive 보관함 아카이브', run: () => openArchivedSessions() },
      { icon: ICO.search, title: '워크스페이스 코드 검색', sub: '프로젝트 전체 파일 텍스트 · 정규식 검색 (Ctrl+Shift+F)', keys: 'code search grep find 코드 검색 찾기', run: () => window.HUB_CODE?.open({ mode: 'search' }) },
      { icon: ICO.monitor, title: '단축키 & 레이아웃 프리셋', sub: '코딩 · 리뷰 · 터미널 집중 프리셋 (?)', keys: 'shortcuts presets layout 단축키 프리셋 레이아웃', run: () => window.HUB_OPS?.openShortcutsModal() },
      { icon: ICO.sun, title: '테마 전환', sub: '다음 색상 테마로 변경', keys: 'theme 테마', run: () => cycleTheme() },
      ...(q ? HUB_THEME_ORDER.map(id => ({
        icon:HUB_THEMES[id].icon(), title:HUB_THEMES[id].label+' 테마', sub:'색상 테마 적용',
        keys:'theme '+id+(id==='matrix'?' ASCII 아스키 매트릭스':id==='neural'?' 입자 particle 뉴럴':''),
        run:()=>applyTheme(id,{user:true})
      })) : []),
    ].filter((a) => hit(a.title, a.sub, a.keys));
    pushGrp('빠른 이동 · 작업', actions);

    if (q) {
      out.push({ grp: '전체 본문 검색' });
      out.push({ group: '전체 본문 검색', icon: ICO.search, title: `“${q}” 모든 대화 기록 · 화면에서 검색`, sub: 'Enter로 전체 검색 페이지 열기', run: () => runSearch(q) });
    }
    return out;
  };

  const render = () => {
    const qTerms = termsOf(inp.value.replace(/^files?:\s*/i, ''));
    const rawList = buildItems(inp.value);
    items = rawList.filter((x) => !x.grp);
    if (idx >= items.length) idx = Math.max(0, items.length - 1);
    let actI = 0;
    listEl.innerHTML = rawList.map((x) => {
      if (x.grp) return `<div class="cmdk-grp">${esc(x.grp)}</div>`;
      const myI = actI++;
      const tHtml = qTerms.length ? hl(x.title, qTerms) : esc(x.title);
      const sHtml = x.sub ? (qTerms.length ? hl(x.sub, qTerms) : esc(x.sub)) : '';
      return `<button type="button" tabindex="-1" id="cmdkOpt${myI}" role="option" aria-selected="${myI === idx}" class="cmdk-item${myI === idx ? ' on' : ''}" data-ci="${myI}">${x.icon || ''}<span class="cmdk-item-main"><span class="cmdk-item-t">${tHtml}</span>${sHtml ? `<span class="cmdk-item-s">${sHtml}</span>` : ''}</span></button>`;
    }).join('') || `<div class="empty" role="status">${esc(fileError || '일치하는 항목이 없습니다')}</div>`;
    const selected = items[idx];
    if (selected) inp.setAttribute('aria-activedescendant', 'cmdkOpt' + idx);
    else inp.removeAttribute('aria-activedescendant');
    const action = { '열린 터미널': '터미널로 이동', '최근 대화': '대화 기록 열기', '프로젝트': '프로젝트 열기', '전체 본문 검색': '모든 대화 검색' }[selected?.group];
    const hint = $('[data-cmdk-hint]', wrap);
    hint.textContent = selected?.path || (selected ? 'Enter · ' + (action || selected.title) : '');
    hint.title = hint.textContent;
    hint.classList.toggle('is-path', !!selected?.path);
    hint.tabIndex = hint.scrollWidth > hint.clientWidth ? 0 : -1;
    hint.scrollLeft = hint.scrollWidth;
    listEl.querySelector('.cmdk-item.on')?.scrollIntoView({ block: 'nearest' });
  };

  const runIdx = (i) => { const it = items[i]; if (!it) return; close(); it.run(); };
  const onKey = (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') {
      const fields = [chip,inp,dismiss,workspace].filter(field => field && !field.hidden);
      e.preventDefault();
      fields[(fields.indexOf(e.target) + (e.shiftKey ? -1 : 1) + fields.length) % fields.length].focus();
      return;
    }
    if (e.target === workspace || e.target === chip || e.target === dismiss) return;
    if (e.key === 'Backspace' && !inp.value && fileMode && !fileOnly) { e.preventDefault(); chip.click(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      const old = window.hubStyleFx?.enabled() && listEl.querySelector('.cmdk-item.on')?.getBoundingClientRect();
      idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      render();
      if (old) window.hubStyleFx.glide?.(listEl.querySelector('.cmdk-item.on'), old);
      return;
    }
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); runIdx(idx); }
  };
  document.addEventListener('keydown', onKey, true);
  wrap.onclick = (e) => {
    if (e.target === wrap || dismiss.contains(e.target)) return close();
    const b = e.target.closest('[data-ci]');
    if (b) runIdx(Number(b.dataset.ci));
  };
  inp.oninput = e => {
    if (e?.isComposing) return;
    clearTimeout(timer);
    fileRequest?.abort();
    idx = 0;
    fileHits = [];
    if (/^\s*files?:/i.test(inp.value)) { fileMode = true; inp.value = inp.value.replace(/^\s*files?:\s*/i,''); }
    fileMode ||= fileOnly;
    chip.hidden = !fileMode || fileOnly;
    inp.placeholder = fileMode ? '파일 이름 검색…' : placeholder;
    fileError = fileMode ? '파일을 찾는 중…' : '';
    render();
    if (!fileMode && inp.value) window.hubStyleFx?.reveal?.(listEl,'.cmdk-item',0,130);
    if (!fileMode) return;
    const cwd = searchCwd();
    if (!cwd) { fileError = '작업 폴더가 있는 세션을 선택하세요.'; render(); return; }
    const request = fileRequest = new AbortController();
    const q = inp.value.trim().replace(/^files?:\s*/i, '');
    timer = setTimeout(async () => {
      try {
        const result = await api(`/api/code/find?${new URLSearchParams({ cwd, q })}`, { requireOk: true, signal: request.signal });
        if (request.signal.aborted) return;
        fileHits = result.files;
        fileEngine = result.engine;
        fileError = '';
      } catch (e) {
        if (request.signal.aborted) return;
        fileError = e.message;
      }
      render();
      window.hubStyleFx?.reveal?.(listEl,'.cmdk-item');
    }, 180);
  };
  if (workspace) workspace.onchange = () => { inp.oninput(); inp.focus(); };
  inp.oninput();
  inp.focus();
}

document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing || e.repeat || e.altKey || e.shiftKey || !(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if ((k === 'k' || k === 'p') && !$('dialog[open], .drw-backdrop, .dlg, .modal-bg')) {
    e.preventDefault();
    if (k === 'p') openHubFileSearch();
    else openCommandPalette();
  } else if (k === 'b' && !$('dialog[open], .drw-backdrop, .dlg, .modal-bg') && !e.target?.closest?.('input, textarea, [contenteditable]')) {
    e.preventDefault();
    setSideCollapsed(!document.body.classList.contains('side-collapsed'));
  }
});

function cycleAttentionSession(dir = 1) {
  if (typeof attentionItems !== 'function' || typeof openAttentionItem !== 'function') return false;
  const { replies = [], attention = [] } = attentionItems();
  const seen = new Set();
  const list = [...replies, ...attention].filter((it) => {
    if (!it?.key || seen.has(it.key)) return false;
    seen.add(it.key);
    return true;
  });
  if (!list.length) {
    toast('확인 필요한 세션이 없습니다.', 2000);
    return true;
  }
  const curKey = state.sel ? `${state.sel.kind}:${state.sel.id}` : '';
  const curIdx = list.findIndex((it) => it.key === curKey);
  const nextIdx = curIdx < 0
    ? (dir < 0 ? list.length - 1 : 0)
    : (curIdx + (dir < 0 ? -1 : 1) + list.length) % list.length;
  const item = list[nextIdx];
  openAttentionItem(item);
  toast(`확인 필요 (${nextIdx + 1}/${list.length}) · ${item.title || item.key}${item.reason ? ` · ${item.reason}` : ''}`, 2200);
  return true;
}
window.cycleAttentionSession = cycleAttentionSession;

function toggleTuiGuiFace() {
  const kind = state.sel?.kind;
  if (kind === 'term' || kind === 'console') {
    const term = $('#bar [data-dock-toggle="term"]');
    const chat = $('#bar [data-dock-toggle="chat"]');
    if (!term || !chat) return false;
    const toChat = term.classList.contains('on') && !chat.classList.contains('on');
    if (matchMedia('(max-width:760px)').matches && $('#view .dock-ws')) (toChat ? chat : term).click();
    else select(state.sel, toChat ? 'chat' : 'screen', true);
    toast(toChat ? '채팅으로 전환 (Alt+J)' : '터미널로 전환 (Alt+J)', 1800);
    return true;
  }
  if (kind === 'recent' || kind === 'session') {
    const live = (state.terms || []).find((t) => t.exited === null && t.sessionId === state.sel.id);
    if (live) {
      window.ACH_DOCK?.saveDockOpen('term', ['term']);
      select({ kind: 'term', id: live.id }, 'dock', true);
      toast('연결된 TUI 터미널로 전환 (Alt+J)', 1800);
      return true;
    }
    toast('연결된 실행 터미널이 없습니다. 입력창에서 메시지를 보내거나 이어하기로 터미널을 여세요.', 2600);
    return true;
  }
  return false;
}

document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing || e.repeat || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
      e.key.toLowerCase() !== 'j' || $('dialog[open], .drw-backdrop, .dlg')) return;
  if (toggleTuiGuiFace()) e.preventDefault();
});

document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing || e.repeat || e.metaKey ||
      $('dialog[open], .drw-backdrop, .dlg, .modal-bg')) return;
  const altOnly = e.altKey && !e.ctrlKey;
  const ctrlOnly = e.ctrlKey && !e.altKey;
  if (altOnly && e.code === 'KeyA') {
    if (!cycleAttentionSession(e.shiftKey ? -1 : 1)) return;
  } else if (altOnly && !e.shiftKey && e.code === 'KeyO') {
    if (!['term', 'recent', 'console'].includes(state.sel.kind)) return;
    if (!window.ACH_PREVIEW?.hasActive()) select(state.sel, state.sel.kind === 'recent' ? 'chat' : 'split');
    if (!window.ACH_PREVIEW?.hasActive()) return;
    window.ACH_PREVIEW.togglePanel('refs');
  } else if (ctrlOnly && e.shiftKey && /^Digit[1-4]$/.test(e.code)) {
    const navMap = { Digit1: 'home', Digit2: 'calendar', Digit3: 'system', Digit4: 'apps' };
    const key = navMap[e.code];
    const btn = key && document.querySelector(`#side .snav-item[data-key="${key}"]`);
    if (btn) btn.click();
    else if (key) select({ kind: key });
  } else if ((altOnly || ctrlOnly) && !e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
    const idx = Number(e.code.slice(5)) - 1;
    const favRows = [...document.querySelectorAll('#side [data-side-favs] .srow[data-key]')];
    if (favRows[idx]) {
      favRows[idx].click();
    } else if (typeof resolvedFavs === 'function') {
      const entry = resolvedFavs()[idx];
      if (!entry) return;
      if (entry.kind === 'proj') select({ kind: 'projects', id: entry.item.id });
      else if (entry.kind === 'term') select({ kind: 'term', id: entry.item.id });
      else if (entry.kind === 'sid') select({ kind: 'recent', id: entry.sid });
    } else return;
  } else if ((altOnly || ctrlOnly) && e.shiftKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
    const rows = [...document.querySelectorAll('#side .srow[data-key]')].filter(row =>
      /^(term|recent|console|structured|gemini):/.test(row.dataset.key || '') && !row.closest('[hidden]'));
    if (!rows.length) return;
    const focusedRow = document.activeElement?.closest?.('#side .srow[data-key]');
    let current = (focusedRow && focusedRow.classList.contains('sel')) ? rows.indexOf(focusedRow) : -1;
    if (current < 0 && Number.isInteger(window._lastSideNavIdx) && rows[window._lastSideNavIdx]?.classList.contains('sel')) {
      current = window._lastSideNavIdx;
    }
    if (current < 0) current = rows.findIndex(row => row.classList.contains('sel'));
    if (current < 0 && state.sel?.id != null) {
      const directKey = `${state.sel.kind}:${state.sel.id}`;
      const recentKey = `recent:${state.sel.id}`;
      current = rows.findIndex(row => row.dataset.key === directKey || row.dataset.key === recentKey);
    }
    const step = e.key === 'ArrowDown' ? 1 : -1;
    let next = current < 0 ? (step > 0 ? 0 : rows.length - 1) : current + step;
    if (next < 0 || next >= rows.length) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    window._lastSideNavIdx = next;
    const target = rows[next];
    const btn = target.querySelector('.srow-open') || target;
    btn.focus?.({ preventScroll: true });
    btn.click();
    target.scrollIntoView?.({ block: 'nearest' });
  } else return;
  e.preventDefault();
  e.stopPropagation();
}, true);

const terminalShellChoices = [
  ['powershell', 'PowerShell'], ['pwsh', 'PowerShell 7'], ['cmd', 'CMD'],
  ['ubuntu', 'Ubuntu (WSL)'], ['gitbash', 'Git Bash'],
];
const terminalShortcutPreference = 'ach-terminal-shortcut-shell';
function terminalShortcutShell() {
  try {
    const kind = localStorage.getItem(terminalShortcutPreference);
    if (terminalShellChoices.some(([value]) => value === kind)) return kind;
  } catch {}
  return 'cmd';
}

function shortcutWindowTerm(terms, parent, sid) {
  const shells = terms.filter(t => t.exited === null && !t.agent && t.windowParent);
  const owners = sid ? terms.filter(t => t.exited === null && t.agent && t.sessionId === sid) : [];
  const owner = parent || (owners.length === 1 && owners[0]);
  if (owner) {
    const found = shells.find(t => String(t.windowParent.termId || '') === String(owner.id)
      && t.parentStartedAt === owner.startedAt && owner.startedAt > 0
      && (!sid || !t.windowParent.sessionId || t.windowParent.sessionId === sid));
    if (found) return found;
  }
  if (!parent && owners.length > 1) throw new Error('같은 대화의 터미널이 여러 개입니다. 사용할 터미널에서 창을 여세요.');
  if (!sid || owners.length > 1 || (parent && owners.length && owners[0].id !== parent.id)) return;
  return shells.find(t => t.windowParent.sessionId === sid && !t.windowParent.termId && !t.parentTermId);
}

let shortcutTerminalOpening = false;
document.addEventListener('keydown', async e => {
  if (e.defaultPrevented || e.isComposing || e.code !== 'Backquote' || !e.ctrlKey || !e.shiftKey
    || e.altKey || e.metaKey || $('dialog[open]:not(.win-term-dialog), .drw-backdrop, .dlg, .modal-bg')) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.repeat || shortcutTerminalOpening || $('dialog.win-term-dialog[open]')) return;
  shortcutTerminalOpening = true;
  try {
    const gen = viewGen;
    const { kind, id, session } = state.sel;
    const termId = kind === 'term' ? String(id) : '';
    const consoleWindow = kind === 'console' && state.consoles.find(c => String(c.id) === String(id));
    const consoleSession = consoleWindow && sessionOfConsole(consoleWindow);
    const apiChat = kind === 'structured' || kind === 'gemini' ||
      (kind === 'recent' && /^(?:chat|gemini)-[0-9a-f-]{36}$/i.test(id || ''));
    const selected = termId && state.terms.find(t => String(t.id) === termId);
    const selectedStart = selected?.startedAt;
    const sessionId = termId ? resolveTermSessionId(selected)
      : apiChat || ['recent', 'session'].includes(kind) ? id : kind === 'console' ? (consoleSession?.sessionId || session) : '';
    if (!termId && !sessionId) return toast('터미널 창을 열 세션을 먼저 선택하세요.', 3500);
    const cwd = apiChat ? '' : currentViewCwd() || consoleSession?.cwd || (sessionId && recentSession(sessionId)?.cwd) || '';
    await refreshOverview();
    if (gen !== viewGen) return;
    const parent = termId && state.terms.find(t => String(t.id) === termId && t.exited === null);
    if (termId && (!parent || parent.startedAt !== selectedStart || resolveTermSessionId(parent) !== sessionId)) {
      return toast('선택한 터미널이 변경되었습니다. 다시 선택하세요.', 3500);
    }
    let term = shortcutWindowTerm(state.terms, parent, sessionId);
    if (!term) {
      term = await api('/api/term/new', { method: 'POST', requireOk: true,
        body: { kind: terminalShortcutShell(), cwd, ...(parent?.startedAt && {parentTermId:termId,parentStartedAt:parent.startedAt}), windowParent: { termId, sessionId: sessionId || '' } } });
      if (!term.windowParent) throw new Error('세션의 창에 터미널을 연결하지 못했습니다.');
      void refreshOverview();
    }
    if (gen === viewGen) {
      window.ACH_DOCK.openWindowTerminal(term, gen);
      void window.ACH_DOCK.refreshWindows();
    }
  } catch (error) {
    toast(error.message, 6000, 'danger');
  } finally {
    shortcutTerminalOpening = false;
  }
}, true);

// polling only while the page is visible (another tab / phone app in the background → no load)
function whenShown(fn) { return () => { if (!document.hidden) fn(); }; }
// A hidden surface needs one snapshot on return, regardless of event count.
const pendingFeeds = new Set();
function feedVisible(name) {
  if (hubSidebarVisible()) return true;
  const kind = state.sel.kind;
  if (name === 'research') return kind === 'research';
  if (name === 'recent') {
    // Without transcript events the current conversation follows recent mtime.
    return ['home','terms','projects','search'].includes(kind) || (!state.chatEventsOnline?.() && currentSessionId());
  }
  return ['home','gpu','projects','research'].includes(kind)
    || (!hubNarrow.matches && $('#bar .session-actions'))
    || $('[data-systab="gpu"],[data-gpu-device],[data-gpu-job-metrics]');
}
function refreshVisibleFeed(name) {
  if (document.hidden || !feedVisible(name)) {
    pendingFeeds.add(name);
    return;
  }
  pendingFeeds.delete(name);
  if (name === 'research') return refreshResearch();
  if (name === 'recent') return refreshRecent();
  return refreshGpu().then(result => {
    if (result === false) return false;
    window.HUB_UX?.syncGpuChip?.();
  });
}
// A change notification may arrive after the server took a snapshot.
// Share one trailing read per feed, including reads started by navigation.
const feedChanges = new Map();
function refreshChangedFeed(name) {
  const reads = name === 'recent' && recentScan ? [recentScan.task] : [];
  for (const [key, task] of hubReads) {
    if (key.replace(/^strict /, '').split('?')[0] === '/api/' + name) reads.push(task);
  }
  const queued = feedChanges.get(name);
  if (reads.length && queued && reads.every(task => queued.reads.includes(task))) return queued.next;
  const refresh = () => {
    feedChanges.delete(name);
    if (name !== 'overview') return refreshVisibleFeed(name);
    if (!document.hidden || (desktopInvoke && state.notifyEnabled)) return refreshOverview();
  };
  if (!reads.length) return refresh();
  const entry = {reads};
  feedChanges.set(name, entry);
  entry.next = Promise.allSettled(reads).then(() => {
    if (feedChanges.get(name) === entry) return refresh();
  });
  return entry.next;
}
function resumeVisibleFeeds() {
  if (document.hidden) return;
  if (pendingSidePaint && hubSidebarVisible() && !hubFrame) {
    pendingSidePaint = false;
    renderSide(false);
  }
  for (const name of pendingFeeds) void refreshVisibleFeed(name);
}
// A phone wake can emit visibility, online and a stream handoff together.
// Only coalesce these lifecycle reads. Input, output and manual refresh stay immediate.
let pendingWake;
function wakeVisibleView(feeds=false, ready=false) {
  if (document.hidden) return;
  const wake=pendingWake ??= {chat:$('.chat-scroll')};
  wake.feeds ||= feeds;
  wake.at=performance.now();
  function flush(){
    pendingWake=null;
    if(document.hidden)return;
    if(wake.feeds){
      for (const name of ['overview','gpu','recent']) void refreshChangedFeed(name);
    }
    if(wake.chat?.isConnected)wake.chat._triggerPoll?.(wake.at);
  }
  if(ready){
    clearTimeout(wake.timer);
    flush();
  }else wake.timer ??= setTimeout(flush,120);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  wakeVisibleView(true);
  void refreshVisibleFeed('research');
});
window.addEventListener('online',()=>wakeVisibleView(!!state.hubDown));

// ---------- new terminal drawer ----------
function sessionAccountAlias(label) {
  return String(label || '').replace(/[\w.+-]+@[\w.-]+/g, mail => mail.slice(0,1)+'•••@'+mail.split('@')[1]);
}

function openNewTermDrawer(projectCwd = '', onCreated = null, initialKind = null, groupName = '', windowParent = null, groupId = '') {
  let savedKind = 'claude';
  try { savedKind = localStorage.getItem('ach.lastNewTermKind') || 'claude'; } catch {}
  const preferredKind = initialKind || savedKind || 'claude';
  const agentKind = (kind) => ['claude', 'codex', 'agy', 'cursor', 'local'].includes(kind);
  const chatAvailable = (!onCreated || groupId) && !windowParent;
  const showGemini = typeof viewGeminiChat === 'function' && chatAvailable;
  const showStructured = typeof viewStructuredChat === 'function' && chatAvailable;
  const showLocalLlm = showStructured && state.features?.localLlm;
  const usageAccs = Array.isArray(state.usage?.accounts) ? state.usage.accounts : [];
  const agySwapCount = Array.isArray(state.agySwapAccounts) ? state.agySwapAccounts.length : 0;
  const usageKnown = usageAccs.length > 0 || agySwapCount > 0;
  const countAcc = (re) => usageAccs.filter((a) => re.test(String(a.provider || ''))).length;
  const claudeCnt = countAcc(/claude|anthropic/i);
  const codexCnt = countAcc(/chatgpt|codex|openai/i);
  const agyCnt = agySwapCount || countAcc(/antigravity|agy/i);
  const geminiCnt = countAcc(/gemini|google/i);
  const cursorCnt = countAcc(/cursor/i);
  const enabledAgent = {
    claude: !usageKnown || claudeCnt > 0,
    codex: !usageKnown || codexCnt > 0,
    agy: state.features?.agy !== false && (!usageKnown || agyCnt > 0),
    cursor: !usageKnown || cursorCnt > 0,
    gemini: showGemini && (!usageKnown || geminiCnt > 0),
  };
  let resolvedKind = (groupName && !agentKind(preferredKind)) ||
    (preferredKind === 'gemini' && !showGemini) ||
    (preferredKind === 'local' && !showLocalLlm) ? 'claude' : preferredKind;
  if (resolvedKind in enabledAgent && !enabledAgent[resolvedKind]) {
    resolvedKind = ['claude', 'codex', 'agy', 'gemini', 'cursor'].find((k) => enabledAgent[k]) || 'claude';
  }
  const cwds = [...new Set([...state.live.map((s) => s.cwd), ...state.recent.map((r) => r.cwd)].filter(Boolean))].slice(0, 15);
  const chk = (v) => (resolvedKind === v ? 'checked' : '');
  const agTile = (val, icoKind, name, sub, tip = '', enabled = true) => `<label class="nt-tile${enabled ? '' : ' is-disabled'}"${tip ? ` title="${esc(tip)}"` : ''}>
    <input type="radio" name="k" value="${val}" ${chk(val)} ${enabled ? '' : 'disabled'}>
    ${agentIcon(icoKind)}
    <span class="nt-tile-txt"><span class="nt-tile-name">${esc(name)}</span><span class="nt-tile-sub">${esc(enabled ? sub : '계정 관리에서 등록')}</span></span>
  </label>`;
  const shTile = (val, name) => `<label class="nt-tile">
    <input type="radio" name="k" value="${val}" ${chk(val)}>
    ${agentIcon('shell')}
    <span class="nt-tile-txt"><span class="nt-tile-name">${esc(name)}</span></span>
  </label>`;
  const body = `
    <div class="nt-sec">
      <div class="row" style="justify-content:space-between;align-items:center">
        <div class="drw-lbl">AI CLI 에이전트 (계정 등록된 항목만 활성)</div>
        <button type="button" class="ghost btn-sm" id="nManageAcc" style="min-height:22px;height:22px;padding:0 6px;font-size:11px">계정 관리 →</button>
      </div>
      <div class="nt-grid">
        ${agTile('claude', 'claude', 'Claude Code', claudeCnt ? `Anthropic CLI · 계정 ${claudeCnt}` : 'Anthropic CLI 에이전트', '', enabledAgent.claude)}
        ${agTile('codex', 'codex', 'GPT (Codex)', codexCnt ? `OpenAI CLI · 계정 ${codexCnt}` : 'OpenAI 코딩 에이전트', 'ChatGPT 계정(Codex 앱 로그인)으로 GPT 대화형 세션', enabledAgent.codex)}
        ${state.features?.agy === false ? '' : agTile('agy', 'agy', 'Antigravity', agyCnt ? `Google CLI · 계정 ${agyCnt}` : 'Google 에이전트 CLI (agy)', '', enabledAgent.agy)}
        ${agTile('cursor', 'cursor', 'Cursor', cursorCnt ? `cursor-agent · 계정 ${cursorCnt}` : 'cursor-agent 터미널', 'Cursor 터미널 에이전트 (계정 등록 필요)', enabledAgent.cursor)}
      </div>
      ${showStructured ? `<div id="nStructuredRow" hidden>
        <input type="checkbox" id="nStructured" hidden>
        <sakuga-segmented hub role="group" aria-label="실행 화면" aria-describedby="nStructuredHint">
          <button type="button" data-nt-mode="term">터미널</button>
          <button type="button" data-nt-mode="chat">채팅</button>
        </sakuga-segmented>
        <span class="ums" id="nStructuredHint"></span>
      </div>` : ''}
    </div>
    ${showGemini || showLocalLlm ? `<div class="nt-sec">
      <div class="drw-lbl">터미널 없이 채팅</div>
      <div class="nt-grid nt-grid-chat">
        ${showGemini ? agTile('gemini', 'agy', 'Gemini API', 'Google 클라우드 · API 키 사용', '', enabledAgent.gemini) : ''}
        ${showLocalLlm ? agTile('local', 'local', '로컬 LLM', '선택한 서버로 대화·첨부·도구 결과 전송') : ''}
      </div>
      ${showLocalLlm ? `<details id="nLocalOptions" hidden>
        <summary><b>로컬 LLM</b> · 변경</summary>
        <label>서버<select data-local-server></select></label>
        <label>모델<select data-local-model></select></label>
        <label>추론 성능<select data-local-level></select></label>
        <output role="status"></output>
        <button type="button" class="btn-sm" data-local-register hidden>서버 등록</button>
        <button type="button" class="ghost btn-sm" data-local-reload>서버 목록 다시 확인</button>
      </details>` : ''}
    </div>` : ''}
    ${groupName ? '' : `<div class="nt-sec">
      <div class="drw-lbl">직접 명령 실행${state.researchEnabled ? ' · 자율 연구' : ''}</div>
      <div class="nt-grid shells">
        ${terminalShellChoices.map(([kind, name]) => shTile(kind, name)).join('')}
        ${state.researchEnabled && !groupName ? agTile('research', 'operator', '연구 디렉터', '무인 자율 연구') : ''}
      </div>
    </div>`}
    <div id="nTerm" style="display:flex;flex-direction:column;gap:10px;padding-top:4px;border-top:1px solid var(--line)">
      <div id="nRemoteRow" style="display:flex;flex-direction:column;gap:5px">
        <div class="row" style="justify-content:space-between;align-items:center">
          <span style="font-size:12.5px;font-weight:600;color:var(--muted)">실행 위치</span>
          <button type="button" class="ghost btn-sm" id="nManageHosts" style="min-height:22px;height:22px;padding:0 6px;font-size:11px">원격 호스트 관리 →</button>
        </div>
        <select id="nRemoteHost" aria-label="원격 컴퓨터" style="width:100%;font-weight:400;color:var(--text)">
          <option value="">로컬 PC (기본)</option>
        </select>
        <div id="nRemoteBox" hidden style="display:flex;flex-direction:column;gap:6px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2, var(--bg-2, transparent));font-size:12px">
          <div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
            <span id="nRemoteStatus" style="color:var(--muted)">호스트 상태를 확인하세요.</span>
            <span class="row" style="gap:4px">
              <button type="button" class="btn-sm" id="nRemoteProbe">상태 확인</button>
              <button type="button" class="btn-sm primary" id="nRemoteInstall" hidden>원격 설치</button>
            </span>
          </div>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:var(--muted)">원격 작업 폴더
            <input id="nRemoteCwd" list="nRemoteCwdList" style="width:100%;font-weight:400;color:var(--text)" placeholder="폴더명(루트 하위에 자동 생성) 또는 /절대경로">
            <datalist id="nRemoteCwdList"></datalist>
          </label>
          <div id="nRemotePolicy" style="font-size:11px;color:var(--muted)">Claude Code · Codex 전용 · Hub 계정·스킬 격리 주입 (원격 계정 미사용)</div>
        </div>
      </div>
      <label id="nLocalCwdRow" style="display:flex;flex-direction:column;gap:5px;font-size:12.5px;font-weight:600;color:var(--muted)">작업 폴더
        <div class="fp-input-row">
          <input id="nCwd" list="cwdl" style="width:100%;font-weight:400;color:var(--text)" value="${esc(projectCwd || '')}" placeholder="비우면 홈 폴더">
          <button type="button" class="btn-sm" id="nPickDir" title="호스트 컴퓨터 경로 탐색기 열기">${ICO.folder || ''} 폴더 선택</button>
        </div>
        <datalist id="cwdl">${cwds.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <label class="nt-account">실행 계정<select id="nAccount"></select></label>
      <details class="new-term-options">
        <summary>모델 및 추론 옵션 <span id="nModelSummary"></span></summary>
        <div id="nMeHost" style="display:flex;flex-direction:column;gap:8px">${typeof projectModelEffortFields === 'string' ? projectModelEffortFields : ''}<label data-n-fast-wrap hidden class="row" style="font-size:12.5px;cursor:pointer"><input type="checkbox" id="nFastMode"> Codex Fast 모드</label></div>
      </details>
      <label class="row" style="font-size:12.5px;cursor:pointer"><input type="checkbox" id="nSkip" checked> YOLO 모드 자동 승인 (Claude · Codex · Antigravity)</label>
      <label class="row" style="font-size:12.5px;cursor:pointer"><input type="checkbox" id="nWorktree"> 격리 Git worktree로 시작 <span class="ums">(현재 커밋 기준 · 미커밋 변경 제외)</span></label>
      <span id="nWorktreeTip" role="status" class="ums" hidden></span>
      ${groupName ? '' : '<label class="row" style="font-size:12.5px;cursor:pointer"><input type="checkbox" id="nAdmin"> 관리자 권한으로 실행 (Windows UAC · 외부 콘솔 창)</label>'}
    </div>
    <div id="nRes" hidden style="display:flex;flex-direction:column;gap:10px;padding-top:4px;border-top:1px solid var(--line)">
      <label style="display:flex;flex-direction:column;gap:5px;font-size:12.5px;font-weight:600;color:var(--muted)">프로젝트 이름<input id="rName" style="width:100%;font-weight:400;color:var(--text)" placeholder="예: 조명 변화에 강한 DT 3DGS"></label>
      <label style="display:flex;flex-direction:column;gap:5px;font-size:12.5px;font-weight:600;color:var(--muted)">연구 방향<textarea id="rDir" rows="6" style="width:100%;font-weight:400;color:var(--text)" placeholder="예) 공장 디지털트윈에서 조명이 바뀌어도 3DGS 재구성이 흔들리지 않게 하고 싶다. 가진 것: CAD 모델, Replica 데이터, RTX 4090 1장. 원하는 기여: …  기간: 11월 중순 투고"></textarea></label>
      <label style="display:flex;flex-direction:column;gap:5px;font-size:12.5px;font-weight:600;color:var(--muted)">목표 학회·저널 (선택)<input id="rVenue" style="width:100%;font-weight:400;color:var(--text)" placeholder="비우면 디렉터가 조사해 정합니다 — 예: CVPR 2027"></label>
      <label style="display:flex;flex-direction:column;gap:5px;font-size:12.5px;font-weight:600;color:var(--muted)">어디까지 진행할까요?<select id="rGoal" style="width:100%;font-weight:400;color:var(--text)">${Object.entries(GOAL_KO).map(([k, v]) => `<option value="${k}" ${k === 'P9_review' ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <div class="rban ok" style="margin:0"><b>중간에 묻지 않고 목표까지 알아서 진행합니다.</b> 환경 설치·데이터 받기·테스트도 스스로 합니다. 진행할 수 없는 문제가 생겼을 때만 멈추고 알려드립니다.</div>
    </div>`;
  const title = '새 세션 · 터미널 열기';
  const d = openDrawer({ title: groupName ? `${title} · ${groupName}` : title, bodyHTML: body, footerHTML: '<button data-drw-close>취소</button><button id="nExt" title="이 PC의 새 Windows 콘솔 창(외부 터미널)에서 엽니다">외부 창으로 열기</button><button class="primary" id="nOk">대시보드에서 열기</button>', width: 520 });
  d.classList.add('drw-compact','nt-launch');
  const preferred = [...d.querySelectorAll('input[name=k]:enabled')].find(input=>input.value===resolvedKind)
    || $('input[name=k]:enabled',d) || $('input[name=k]',d);
  preferred.checked = true;
  resolvedKind = preferred.value;
  const tile = preferred.closest('label');
  tile.parentElement.prepend(tile);
  const section = tile.closest('.nt-sec');
  section.parentElement.prepend(section);
  const kindOf = () => $('input[name=k]:checked', d).value;
  const supportsME = (k) => k === 'claude' || k === 'codex' || k === 'agy';
  const account = $('#nAccount',d);
  const nMeCtl = typeof createCliModelEffortController === 'function'
    ? createCliModelEffortController({ modelPick: d.querySelector('[name=modelPick]'), modelIn: d.querySelector('[name=model]'), effortSel: d.querySelector('[name=effort]'), fastChk: $('#nFastMode', d), fastWrap: $('[data-n-fast-wrap]', d), hintEl: d.querySelector('[data-cli-opt-hint]'), initialKind: supportsME(resolvedKind) ? resolvedKind : 'claude', useSavedDefaults: true, persistDefaults: true, getAccount: () => account.value, onOptionsLoaded: () => explain() })
    : null;
  const isRemoteCli = (k) => k === 'claude' || k === 'codex';
  const remoteHostSel = $('#nRemoteHost', d);
  const remoteBox = $('#nRemoteBox', d);
  const remoteStatus = $('#nRemoteStatus', d);
  const remoteProbeBtn = $('#nRemoteProbe', d);
  const remoteInstallBtn = $('#nRemoteInstall', d);
  const remoteCwdIn = $('#nRemoteCwd', d);
  const remoteCwdList = $('#nRemoteCwdList', d);
  const syncRemotePathOptions = (hid) => {
    const host = remoteHosts.find((h) => h.id === hid);
    const paths = [...new Set([host?.remoteDir, ...(Array.isArray(host?.remotePaths) ? host.remotePaths : [])].filter(Boolean))];
    if (remoteCwdList) remoteCwdList.innerHTML = paths.map((p) => `<option value="${esc(p)}">`).join('');
    if (remoteCwdIn && host) remoteCwdIn.value = remotePaths.get(hid) ?? host.remoteDir ?? paths[0] ?? '';
  };
  const remoteHosts = [];
  const remoteProbes = new Map();
  const remoteHostId = () => remoteHostSel?.value || '';
  let nativeRemoteApi = false;
  const nativeRemote = () => nativeRemoteApi && !!remoteHostId();
  d.querySelectorAll('input[name=k]').forEach((r) => {
    r.dataset.origDisabled = r.disabled ? '1' : '';
    const tile = r.closest('.nt-tile');
    if (tile) tile.dataset.origTitle = tile.title || '';
  });
  const summary = document.createElement('details');
  summary.className = 'nt-summary';
  summary.innerHTML = '<summary></summary><p>자동 승인 시 CLI가 파일 수정과 명령 실행을 개별 확인 없이 진행할 수 있습니다. 관리자 실행은 Windows 권한을 높여 별도 창을 엽니다.</p>';
  $('.drw-foot',d).prepend(summary);
  const accountChoices = new Map();
  let accountSequence = 0;
  let accountKind = '', localCtl, launching = false;
  let suggestionPath, suggestionTimer;
  const suggestWorktree = (cwd,checked) => {
    const tip=$('#nWorktreeTip',d);
    if (suggestionPath===cwd) return;
    suggestionPath=cwd;
    clearTimeout(suggestionTimer);
    tip.hidden=true;
    if (!cwd || checked) return;
    suggestionTimer=setTimeout(async()=>{
      try {
        const result=await api('/api/git/workspace?cwd='+encodeURIComponent(cwd),{requireOk:true});
        if (!d.isConnected || suggestionPath!==cwd || !result.count) return;
        tip.textContent='이 작업 폴더를 '+result.count+'개 세션이 사용 중입니다. 파일과 스테이징을 분리하려면 격리 시작을 선택하세요. 미커밋 변경은 복사되지 않습니다.';
        tip.hidden=false;
      } catch {}
    },350);
  };
  const explain = () => {
    const k = kindOf(), structured = $('#nStructured',d)?.checked;
    const me = supportsME(k) && nMeCtl?.getValues();
    const remote = remoteHostId();
    const cwd = (remote ? remoteCwdIn : $('#nCwd',d)).value.trim();
    const admin = $('#nAdmin',d)?.checked;
    const worktree = $('#nWorktree',d)?.checked;
    $('#nExt',d).hidden = !!worktree;
    suggestWorktree(remote || admin || worktree || $('#nWorktree',d).closest('label').hidden ? '' : cwd, worktree);
    const automatic = !nativeRemote() && $('#nSkip',d).checked;
    const route = remote ? remoteHostSel.selectedOptions[0].text : k==='local' ? $('[data-local-server]',d).selectedOptions[0]?.text : '이 PC';
    const selected = $('input[name=k]:checked',d)?.closest('label');
    const name = $('.nt-tile-name',selected)?.textContent;
    const alias = nativeRemote() ? '원격 서버 로그인 계정' : k === 'gemini' ? 'Gemini 계정 선택' : k === 'local' ? localCtl?.params()?.account :
      !agentKind(k) ? '' : structured ? '다음 화면에서 계정 선택' : account.selectedOptions[0]?.text;
    const access = structured || k==='gemini' || k==='local' ? '채팅' :
      [admin ? '관리자' : '일반 권한', worktree ? '격리 worktree' : '', me && (automatic ? '자동 승인' : 'CLI 승인 설정')].filter(Boolean).join(' · ');
    const line = k === 'research' ? '연구 디렉터 · 목표까지 자율 실행' :
      [name,alias,route,cwd || (remote ? '원격 기본 폴더' : '홈 폴더'),access].filter(Boolean).join(' · ');
    $('summary',summary).textContent = line;
    $('summary',summary).title = line;
    $('#nModelSummary',d).textContent = [me?.model || '기본 모델',me?.effort || '자동'].join(' · ');
    $('#nOk',d).disabled = launching || (k === 'local' && !localCtl?.params()) || $('input[name=k]:checked',d).disabled;
  };
  const showAccounts = async (k,structured) => {
    account.closest('label').hidden = !supportsME(k) || structured || nativeRemote();
    if (nativeRemote()) return;
    if (accountKind===k) return;
    accountKind = k;
    const seq = ++accountSequence;
    const fallback = k==='codex' ? '실행 시 계정 자동 선택' : 'CLI 로그인 계정';
    account.replaceChildren(new Option(fallback,''));
    if (!supportsME(k)) return;
    const result = await api('/api/projects/accounts?agent='+k).catch(()=>null);
    if (!d.isConnected || k!==accountKind || seq!==accountSequence) return;
    for (const item of result?.accounts || []) {
      if (!item.id) continue;
      account.append(new Option(sessionAccountAlias(item.label || item.id),item.id));
    }
    const saved = accountChoices.get(k);
    if (saved && [...account.options].some(o=>o.value===saved)) account.value = saved;
    explain();
  };
  account.onchange = () => {
    const kind = kindOf();
    accountChoices.set(kind, account.value);
    if (!nMeCtl) return;
    const pref = readSavedAccountPref(account.value, kind);
    nMeCtl.setCli(kind, pref.model, pref.effort);
  };
  if (showLocalLlm) localCtl = bindNewLocalSession(d,explain);
  d.addEventListener('change',explain);
  d.addEventListener('input',explain);
  for (const b of d.querySelectorAll('[data-nt-mode]')) b.onclick = () => {
    $('#nStructured',d).checked = b.dataset.ntMode === 'chat';
    syncKindUI();
  };
  const updateRemoteTiles = () => {
    const isRemote = !!remoteHostId();
    const kind = kindOf();
    const structured = !isRemote && agentKind(kind) && kind !== 'local' && !!$('#nStructured', d)?.checked;
    d.querySelectorAll('input[name=k]').forEach((r) => {
      const tile = r.closest('.nt-tile');
      const sub = tile?.querySelector('.nt-tile-sub');
      if (sub && isRemoteCli(r.value)) {
        sub.dataset.localCaption ??= sub.textContent;
        sub.textContent = nativeRemote() ? '원격 CLI' : sub.dataset.localCaption;
      }
      const origDis = r.dataset.origDisabled === '1';
      if (isRemote && !isRemoteCli(r.value)) {
        r.disabled = true;
        tile?.classList.add('is-disabled');
        if (tile) tile.title = '원격 격리 실행은 Claude Code · Codex만 지원합니다';
      } else {
        r.disabled = !nativeRemote() && origDis && !(structured && agentKind(r.value));
        tile?.classList.toggle('is-disabled', r.disabled);
        if (tile) tile.title = tile.dataset.origTitle || '';
      }
    });
    if (isRemote && !isRemoteCli(kindOf())) {
      const fallback = [...d.querySelectorAll('input[name=k]')].find((r) => isRemoteCli(r.value) && !r.disabled);
      if (fallback) fallback.checked = true;
    }
  };
  const renderRemoteStatus = () => {
    const hid = remoteHostId();
    const localRow = $('#nLocalCwdRow', d);
    if (remoteBox) {
      remoteBox.hidden = !hid;
      remoteBox.style.display = hid ? 'flex' : 'none';
    }
    if (localRow) localRow.hidden = !!hid;
    if (!hid || !remoteStatus) return;
    const k = kindOf();
    const p = remoteProbes.get(hid);
    if (!p) {
      remoteStatus.style.color = 'var(--muted)';
      remoteStatus.textContent = '호스트 상태를 확인하세요.';
      if (remoteInstallBtn) remoteInstallBtn.hidden = true;
      return;
    }
    if (p.loading) {
      remoteStatus.style.color = 'var(--muted)';
      remoteStatus.textContent = 'SSH 연결 및 CLI 상태 확인 중…';
      if (remoteProbeBtn) remoteProbeBtn.disabled = true;
      if (remoteInstallBtn) remoteInstallBtn.hidden = true;
      return;
    }
    if (remoteProbeBtn) remoteProbeBtn.disabled = false;
    if (p.error || !p.ok) {
      remoteStatus.style.color = 'var(--danger)';
      remoteStatus.textContent = `연결 실패: ${p.error || 'SSH 응답 없음'}`;
      if (remoteInstallBtn) remoteInstallBtn.hidden = true;
      return;
    }
    const clis = p.clis || {};
    const cliReady = k === 'claude' ? !!clis.claude : k === 'codex' ? !!clis.codex : false;
    const ram = p.ram?.totalMB ? `RAM ${p.ram.availMB}/${p.ram.totalMB}MB` : '';
    const tmuxTxt = clis.tmux ? 'tmux ✓' : 'tmux 없음';
    const cliName = k === 'claude' ? 'Claude' : 'Codex';
    const cliTxt = `${cliName}: ${cliReady ? '✓' : '미설치'}`;
    remoteStatus.style.color = cliReady ? 'var(--ok, var(--text))' : 'var(--warn, var(--text))';
    remoteStatus.textContent = [p.os || 'Linux', ram, tmuxTxt, cliTxt].filter(Boolean).join(' · ');
    if (remoteInstallBtn) {
      remoteInstallBtn.hidden = cliReady || !clis.npm;
      remoteInstallBtn.textContent = `원격에 ${cliName} 설치`;
    }
  };
  const runRemoteProbe = async (force = false) => {
    const hid = remoteHostId();
    if (!hid) return;
    const host = remoteHosts.find((h) => h.id === hid);
    if (host?.remoteDir && remoteCwdIn && !remoteCwdIn.value.trim()) remoteCwdIn.value = host.remoteDir;
    remoteProbes.set(hid, { loading: true });
    renderRemoteStatus();
    const r = await api('/api/remote-cli/probe', { method: 'POST', body: { id: hid, force } }).catch((e) => ({ ok: false, error: e.message }));
    remoteProbes.set(hid, r?.ok ? r : { ok: false, error: r?.error || '상태 확인 실패' });
    renderRemoteStatus();
  };
  const syncKindUI = () => {
    updateRemoteTiles();
    const k = kindOf();
    const isRes = k === 'research';
    const isGemini = k === 'gemini';
    const isLocal = k === 'local';
    const isAgent = supportsME(k);
    const isRemote = !!remoteHostId() && !isRes && !isGemini;
    const structuredRow = $('#nStructuredRow', d);
    if (structuredRow) {
      const unavailable = isRemote || !!$('#nAdmin', d)?.checked;
      structuredRow.hidden = !agentKind(k) || isLocal;
      const input = $('#nStructured',d);
      if (structuredRow.hidden || unavailable) input.checked = false;
      for (const b of structuredRow.querySelectorAll('button')) {
        const chat = b.dataset.ntMode === 'chat';
        b.disabled = chat && unavailable;
        b.classList.toggle('on',chat===input.checked);
        b.setAttribute('aria-pressed',String(chat===input.checked));
      }
      $('#nStructuredHint',d).textContent = nativeRemote() ? 'SSH 비밀번호가 필요하면 터미널에서 입력하세요.' :
        unavailable ? '원격 또는 관리자 실행은 터미널에서만 가능합니다.' :
        input.checked ? 'Hub에서 답변과 승인을 확인합니다. 모델은 채팅에서 설정합니다.' : 'CLI 화면과 채팅을 함께 사용할 수 있습니다.';
    }
    if (localCtl) {
      $('#nLocalOptions',d).hidden = !isLocal;
      if (isLocal) localCtl.show();
    }
    const structured = !!$('#nStructured', d)?.checked;
    $('#nTerm', d).hidden = isRes;
    $('#nTerm', d).style.display = isRes ? 'none' : 'flex';
    $('#nRes', d).hidden = !isRes;
    $('#nRes', d).style.display = isRes ? 'flex' : 'none';
    const remoteRow = $('#nRemoteRow', d);
    if (remoteRow) remoteRow.style.display = isRes || isGemini || isLocal ? 'none' : 'flex';
    $('.new-term-options', d).hidden = !isAgent || structured;
    const skipRow = $('#nSkip', d)?.closest('label');
    if (skipRow) skipRow.hidden = !isAgent || structured || nativeRemote();
    if (isAgent) nMeCtl?.setCli(k);
    const extBtn = $('#nExt', d);
    const ownedShell = !!windowParent && !isRes && !agentKind(k);
    if (extBtn) extBtn.style.display = isRes || isGemini || isLocal || groupName || ownedShell || isRemote || structured ? 'none' : '';
    const wtBox = $('#nWorktree', d);
    if (wtBox) {
      wtBox.closest('label').hidden = isRes || isGemini || isLocal || isRemote || structured || !!$('#nAdmin', d)?.checked;
      if (wtBox.closest('label').hidden) wtBox.checked = false;
    }
    const adminBox = $('#nAdmin', d);
    if (adminBox) {
      adminBox.closest('label').hidden = ownedShell || isGemini || isLocal || isRemote;
      if (adminBox.closest('label').hidden) adminBox.checked = false;
    }
    const okBtn = $('#nOk', d);
    if (okBtn) okBtn.textContent = isRes ? '자율 연구 시작' : isGemini ? 'Gemini API 대화 열기' : isLocal ? '로컬 LLM 채팅 열기' : structured ? '채팅 열기' : isRemote ? '원격 세션 열기' : ($('#nAdmin', d)?.checked ? '관리자 외부 창으로 열기' : '대시보드에서 열기');
    renderRemoteStatus();
    void showAccounts(k,structured);
    explain();
  };
  d.querySelectorAll('input[name=k]').forEach((r) => (r.onchange = syncKindUI));
  $('#nManageAcc', d)?.addEventListener('click', () => openAccounts(type => {
    const kind = type==='claude-token' ? 'claude' : type;
    const tile = [...d.querySelectorAll('input[name=k]')].find(r=>r.value===kind);
    if (tile) {
      tile.dataset.origDisabled = '';
      $('.nt-tile-sub',tile.closest('label')).textContent = '계정 등록됨';
    }
    accountKind = '';
    syncKindUI();
  }));
  $('#nAdmin', d)?.addEventListener('change', syncKindUI);
  $('#nStructured', d)?.addEventListener('change', syncKindUI);
  remoteHostSel?.addEventListener('change', () => {
    syncKindUI();
    const hid = remoteHostId();
    if (hid) {
      syncRemotePathOptions(hid);
      explain();
      if (!remoteProbes.has(hid)) runRemoteProbe(false);
    }
  });
  remoteProbeBtn?.addEventListener('click', () => runRemoteProbe(true));
  remoteInstallBtn?.addEventListener('click', async () => {
    const hid = remoteHostId();
    const cli = kindOf();
    if (!hid || !isRemoteCli(cli)) return;
    remoteInstallBtn.disabled = true;
    remoteInstallBtn.textContent = '설치 중…';
    const r = await api('/api/remote-cli/install', { method: 'POST', body: { id: hid, cli } }).catch((e) => ({ error: e.message }));
    remoteInstallBtn.disabled = false;
    if (r?.error || !r?.ok) {
      toast(r?.error || '원격 CLI 설치에 실패했습니다', 6000, 'danger');
      return renderRemoteStatus();
    }
    if (r.probe) remoteProbes.set(hid, r.probe);
    toast(`${cli === 'claude' ? 'Claude Code' : 'Codex'} 원격 설치 완료`);
    renderRemoteStatus();
  });
  let hostVersion = 0;
  const remotePaths = new Map();
  remoteCwdIn?.addEventListener('input',()=>remotePaths.set(remoteHostId(),remoteCwdIn.value));
  const reloadHosts = async () => {
    const seq=++hostVersion;
    const r=await api('/api/remote-cli/hosts',{requireOk:true});
    if (!d.isConnected || seq!==hostVersion || !Array.isArray(r?.hosts)) return;
    nativeRemoteApi = r.nativeRemote === true;
    if (nativeRemoteApi) $('#nRemotePolicy',d).textContent = 'Claude Code · Codex 전용 · 원격 서버 로그인 사용 · 로컬 설정 미전송';
    const selected = remoteHostId();
    remoteHosts.splice(0,remoteHosts.length,...r.hosts);
    remoteHostSel.length=1;
    for (const h of r.hosts) {
      remoteHostSel.add(new Option(`원격 · ${h.name || h.id}${h.ssh ? ` (${h.ssh})` : ''}`,h.id));
      if (h.id===selected) remoteHostSel.value=h.id;
      if (h.probe) remoteProbes.set(h.id,h.probe);
    }
    if (selected!==remoteHostId()) syncKindUI();
  };
  $('#nManageHosts',d).onclick = () => {
    const panel = openDrawer({title:'원격 호스트 관리',width:440,focus:true,
      bodyHTML:'<div class="ops-stack" data-host-options></div>',
      footerHTML:'<button data-drw-close>취소</button><button type="button" data-host-add class="primary">호스트 추가</button>'});
    const list=$('[data-host-options]',panel);
    const choose = id => {
      if (!panel.isConnected || !d.isConnected) return;
      if (id && !remoteHosts.some(h=>h.id===id)) {
        list.textContent='저장한 서버의 원격 CLI 실행 허용 여부를 확인하세요.';
        return;
      }
      panel.close();
      remoteHostSel.value=id;
      remoteHostSel.dispatchEvent(new Event('change',{bubbles:true}));
      remoteHostSel.focus();
    };
    const render = () => {
      if (!panel.isConnected) return;
      list.replaceChildren();
      for (const opt of remoteHostSel.options) {
        const b=document.createElement('button');
        b.type='button';
        b.textContent=opt.text;
        b.setAttribute('aria-pressed',String(opt.selected));
        b.onclick=()=>choose(opt.value);
        list.append(b);
      }
    };
    const fail = () => { list.textContent='호스트 목록을 불러오지 못했습니다. 연결을 확인하세요.'; };
    reloadHosts().then(render,fail);
    $('[data-host-add]',panel).onclick = () => openGpuServerDrawer(null, id => reloadHosts().then(()=>choose(id),fail), nativeRemoteApi);
  };
  reloadHosts().catch(()=>{ $('#nManageHosts',d).textContent='호스트 목록 다시 확인'; });
  syncKindUI();
  (preferred.disabled ? $('#nManageAcc',d) : preferred).focus({preventScroll:true});
  const onEnterSubmit = (e) => {
    if (e.key === 'Enter' && !e.isComposing && e.target?.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'radio') {
      e.preventDefault();
      $('#nOk', d)?.click();
    }
  };
  d.addEventListener('keydown', onEnterSubmit);
  const nPickDir = $('#nPickDir', d);
  if (nPickDir) {
    nPickDir.onclick = () => {
      if (typeof openFolderPickerDialog === 'function') {
        openFolderPickerDialog($('#nCwd', d).value.trim(), (chosen) => { $('#nCwd', d).value = chosen; explain(); });
      }
    };
  }
  const launchParams = (kind) => {
    try { localStorage.setItem('ach.lastNewTermKind', kind); } catch {}
    const me = supportsME(kind) && nMeCtl ? nMeCtl.getValues() : { model: '', effort: '' };
    const rHost = remoteHostId();
    return {
      kind,
      cwd: nativeRemote() ? '' : $('#nCwd', d).value,
      skipPermissions: !nativeRemote() && $('#nSkip', d).checked,
      ...(!nativeRemote() && supportsME(kind) && account.value ? {account:account.value} : {}),
      admin: rHost ? false : !!$('#nAdmin', d)?.checked,
      ...(!rHost && $('#nWorktree', d)?.checked ? { isolateWorktree: true } : {}),
      ...(rHost ? { remoteHost: rHost, remoteCwd: remoteCwdIn?.value.trim() || '' } : {}),
      ...(me.model ? { model: me.model } : {}),
      ...(me.effort ? { effort: me.effort } : {}),
    };
  };
  $('#nExt', d).onclick = async () => {
    const kind = kindOf();
    if (kind === 'research' || $('#nExt', d).disabled) return;
    $('#nExt', d).disabled = true;
    const p = launchParams(kind);
    const r = await api('/api/term/external', { method: 'POST', body: p });
    $('#nExt', d).disabled = false;
    if (r.error) return toast(r.error, 6000, 'danger');
    d.close();
    toast(p.admin ? '관리자 권한 외부 Windows 콘솔 창에서 열었습니다' : '외부 Windows 콘솔 창에서 열었습니다');
    setTimeout(refreshOverview, 1200);
  };
  $('#nOk', d).onclick = async () => {
    const okBtn = $('#nOk', d);
    if (okBtn.disabled) return;
    const kind = kindOf();
    if (kind === 'gemini') {
      launchParams(kind);
      d.close();
      return select({ kind: 'gemini', cwd: $('#nCwd', d).value.trim(), group: groupId });
    }
    if (kind === 'local') {
      const cwd = $('#nCwd', d).value.trim();
      if (!cwd) return toast('로컬 LLM이 작업할 폴더를 선택하세요.', 4000, 'danger');
      launchParams(kind);
      const params = localCtl?.params();
      if (!params) return;
      launching = true;
      explain();
      try {
        const chat = await structuredPost({ action:'create',cwd,group:groupId,agent:'local',...params });
        localRunPreference(params);
        void refreshOverview();
        if (!d.isConnected) return;
        d.close();
        return select({ kind:'structured',id:chat.id });
      } catch(error) { toast(error.message,5000,'danger'); }
      finally { launching = false; explain(); }
    }
    if ($('#nStructured', d)?.checked && agentKind(kind) && !remoteHostId()) {
      launchParams(kind);
      d.close();
      return select({ kind: 'structured', agent: kind, cwd: $('#nCwd', d).value.trim(), preferredAccount: account.value, group: groupId });
    }
    if (kind === 'research') {
      const payload = { name: $('#rName', d).value.trim(), direction: $('#rDir', d).value.trim(), venue: $('#rVenue', d).value.trim(), goal: $('#rGoal', d).value };
      if (windowParent) payload.windowParent = windowParent;
      if (!payload.name || !payload.direction) return toast('프로젝트 이름과 연구 방향을 입력하세요', 4000, 'danger');
      launching = okBtn.disabled = true;
      launchParams(kind);
      const r = await api('/api/research/new', { method: 'POST', body: payload });
      if (r.error) { launching = okBtn.disabled = false; return toast(r.error, 6000, 'danger'); }
      d.close();
      await Promise.all([refreshOverview(), refreshResearch()]);
      if (windowParent && onCreated && r.term?.id) return onCreated(r.term);
      return select({ kind: 'research', id: r.slug });
    }
    launching = okBtn.disabled = true;
    const p = launchParams(kind);
    let t;
    try {
      const body = windowParent && !p.admin ? { ...p, parentTermId: windowParent.termId, windowParent } : p;
      t = await api('/api/term/new', { method: 'POST', body, requireOk: true });
      if (t.error) throw new Error(t.error);
    }
    catch (error) { launching = okBtn.disabled = false; return toast(error.message, 6000, 'danger'); }
    d.close();
    if (t.external) {
      toast(t.admin ? '관리자 권한 외부 Windows 콘솔 창에서 열었습니다' : '외부 Windows 콘솔 창에서 열었습니다');
      setTimeout(refreshOverview, 1200);
      return;
    }
    await refreshOverview();
    if (onCreated) return onCreated(t);
    select({ kind: 'term', id: t.id });
  };
}

// ---------- Sidebar & Global controls ----------
function setSideCollapsed(on) {
  document.body.classList.toggle('side-collapsed', !!on);
  if (!on) resumeVisibleFeeds();
  try { localStorage.setItem('ach-side-collapsed', on ? '1' : ''); } catch {}
  setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
}
try { if (localStorage.getItem('ach-side-collapsed') === '1') document.body.classList.add('side-collapsed'); } catch {}

async function toggleLang() {
  const next = (window.__ACH_LANG || (await api('/api/lang').catch(() => ({}))).lang) === 'en' ? 'ko' : 'en';
  if (!await confirmHubMessage(next === 'en' ? 'Switch to English? The hub restarts (terminals stay open).' : '한국어로 바꿀까요? 허브가 다시 시작됩니다 (터미널은 그대로).')) return;
  await api('/api/lang', { method: 'POST', body: { lang: next } }).catch(() => {});
  toast(next === 'en' ? 'Restarting in English…' : '한국어로 다시 시작하는 중…', 8000);
  setTimeout(() => location.reload(), 4000);
}
async function openPhoneDrawer() {
  const d = openDrawer({ title: '다른 기기에서 열기', bodyHTML: '<div class="remote-share" data-remote-share aria-busy="true">확인 중…</div>', width: 360, focus: true });
  d.classList.add('drw-compact', 'remote-share-drawer');
  const tunnel=document.createElement('section');
  tunnel.className='quick-tunnel';
  tunnel.hidden=true;
  $('[data-remote-share]',d).after(tunnel);
  const relayShortcut = document.createElement('div');
  relayShortcut.style.cssText = 'margin-top:8px;padding-top:8px;border-top:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:8px';
  relayShortcut.innerHTML = '<span class="ums" style="margin:0">주소가 안 바뀌는 CHBook 고정 URL 릴레이 (외부 기기 관리)</span><button type="button" class="btn-sm primary" data-open-chbook-relay>열기</button>';
  relayShortcut.querySelector('[data-open-chbook-relay]').onclick = () => { d.close(); window.openCHBookRelayDrawer?.(); };
  tunnel.after(relayShortcut);
  mountQuickTunnel(tunnel);
  const r = await api('/api/remote').catch((e) => ({ error: e.message }));
  if (!d.isConnected) return;
  const body = $('[data-remote-share]', d);
  body.removeAttribute('aria-busy');
  const links = Array.isArray(r.urls) ? r.urls.flatMap(url => {
    try {
      const link = new URL(url);
      return ['http:', 'https:'].includes(link.protocol) && !link.username && !link.password ? [link] : [];
    } catch { return []; }
  }) : [];
  if (r.error || !links.length) {
    body.textContent = r.error || (r.tailscaleInstalled
      ? 'Tailscale은 설치됐지만 아직 연결되지 않았습니다. 트레이 아이콘에서 로그인/Connect 하세요.'
      : 'Tailscale이 아직 설치되지 않았습니다.');
    return;
  }
  const condition=link=>{
    const h=link.hostname;
    if(h.endsWith('.ts.net')||/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h)||h.startsWith('[fd7a:115c:a1e0:'))return '같은 Tailscale 네트워크';
    if(/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|\[f[cd])/.test(h)||h.endsWith('.local'))return '같은 내부 네트워크';
    return '등록한 원격 주소에 접속 가능한 기기';
  };
  body.innerHTML=`<p class="remote-share-note">내 기기에서만 사용하세요. ${r.nativeRemote?'링크와 QR 코드는 5분간 한 기기에서 한 번만 사용할 수 있습니다.':'링크와 QR 코드에 접속 권한이 포함됩니다.'}</p>
    <div class="remote-share-links">${links.map((link,i)=>`<section>
      <strong>${condition(link)}</strong><small>${esc(link.host)} · ${link.protocol==='https:'?'HTTPS':'HTTP'}</small>
      <button type="button" class="${!i?'primary':''}" data-remote-copy="${i}">${ICO.copy} 접속 링크 복사</button>
      ${!i&&r.qr?`<details><summary>이 주소의 QR 코드 보기</summary><div class="qr" role="img" aria-label="접속 QR 코드">${r.qr}</div></details>`:''}
    </section>`).join('')}</div>`;
  body.querySelectorAll('[data-remote-copy]').forEach((button) => {
    button.onclick = () => {
      const link = links[Number(button.dataset.remoteCopy)];
      if(r.nativeRemote){
        const target=r.targets?.[Number(button.dataset.remoteCopy)];
        if(typeof target!=='string'||!target.startsWith(link.origin+'/?t='))return;
        const q=new URL(target);
        if(q.origin!==link.origin||q.pathname!=='/'||!/^[a-f0-9]{64}$/.test(q.searchParams.get('t')))return;
        return void copyText(q.href,button);
      }
      link.searchParams.set('t', TOKEN);
      void copyText(link.href,button);
    };
  });
}
const preferenceViewState = { expanded:new Set(), search:'', advanced:false };
function markSettingMatches(view, words) {
  for (const mark of view.querySelectorAll('mark[data-preference]')) {
    const parent = mark.parentNode;
    mark.replaceWith(mark.textContent);
    parent.normalize();
  }
  if (!words.length) return;
  const roots = view.querySelectorAll('.settings-group:not([hidden]) h2, .settings-link:not([hidden]) .settings-label');
  for (const root of roots) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('svg')) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const value = node.data, lower = value.toLowerCase();
      const result = document.createDocumentFragment();
      let start = 0;
      for (let i=0; i<value.length;) {
        const match = words.find(word => lower.startsWith(word, i));
        if (!match) { i++; continue; }
        const mark = document.createElement('mark');
        mark.dataset.preference = '';
        mark.textContent = value.slice(i,i+match.length);
        result.append(value.slice(start,i),mark);
        i += match.length;
        start = i;
      }
      if (start) { result.append(value.slice(start)); node.replaceWith(result); }
    }
  }
}

function bindPreferenceGroups(view, focus) {
  const input = $('.settings-find input', view);
  const basics = $('.settings-basics', view);
  const info = {
    sgTheme: [null, '화면 밝기 theme light dark 라이트 다크 블랙 ASCII 아스키 매트릭스 Matrix 신경망 입자 neural particle'],
    sgStyle: [null, '스타일 VFX Sakuga 사쿠가 숫자 비 배경 매트릭스 신경망 입자 neural particle 모드 속도'],
    sgNavEffect: [null, '탭 버튼 모양 문자 효과 만화적 표현 사선 윤곽 사이드바 채팅 전송 파도 화면 전환 이동 애니메이션'],
    sgVfx: [null, '시각 특수효과 이펙트 임팩트 스피드라인 파티클 완료 오류'],
    sgAlertCue: [null, '중요 이벤트 알림음'],
    sgTopRightApp: [null, '우상단 고정 앱'],
    sgMotion: [null, '모션 애니메이션 효과 motion animation'],
    sgAppearance: [null, '화면 폰트 font'],
    sgTerminal: [null, '기본 셸 shell terminal cmd'],
    sgMemory: [ICO.file, 'Obsidian · 공용 위키와 작업 기록', '옵시디언 memory vault 용량 저장공간 이어받기 llm wiki 지식'],
    sgLocalLlm: [ICO.server, '서버 추가 · 명령 및 삭제 승인', 'local llm api 도구 한도'],
    sgRemote: [ICO.server, 'Tailscale · Cloudflare · 고정 URL 릴레이', 'tailscale cloudflare 터널 임시 wireguard 원격 네트워크 외부 접속 포트 relay 릴레이 고정주소'],
    sgDelegation: [ICO.branch, '사용할 AI와 승인 방식', 'claude codex agy 호출 계정 모델 추론'],
    sgOperator: [ICO.monitor, '담당 AI와 자동 점검 주기', 'operator 모델 실행'],
    sgEverything: [ICO.search, 'Everything · 이름으로 파일 열기', '파일 이름 경로 Everything'],
    sgCHBook: [ICO.chat, '접속 이름과 API 경로', '웹 어댑터 웹어댑터 web adapter chbook 게시판 동기화'],
    sgAppStore: [ICO.chat, '목록 주소와 데이터 형식', '웹 어댑터 웹어댑터 web adapter 앱스토어 앱 스토어 github catalog'],
    sgHubUpdate: [ICO.refresh || ICO.settings, '릴리즈 버전 확인 · 설치 · 롤백', '허브 업데이트 버전 릴리즈 release update rollback'],
  };
  const groups = [...view.querySelectorAll('.settings-group')];
  const sections = $('.settings-groups', view);
  const categories = [
    ['화면과 효과', 'sgTheme', 'sgStyle', 'sgNavEffect', 'sgAppearance', 'sgMotion', 'sgVfx', 'fxTestBar'],
    ['작업 환경', 'sgTopRightApp', 'sgTerminal', 'sgStaleDays', 'sgDormantHours', 'sgAlertCue', 'sgTokenBudget'],
    ['AI와 자동화', 'sgDelegation', 'sgOperator', 'sgLocalLlm'],
    ['파일과 기록', 'sgMemory', 'sgEverything'],
    ['웹 어댑터', 'sgCHBook', 'sgAppStore'],
    ['연결과 업데이트', 'sgRemote', 'sgHubUpdate'],
  ];
  const layout = document.createElement('div');
  layout.className = 'settings-layout';
  const nav = document.createElement('nav');
  nav.className = 'settings-index';
  nav.setAttribute('aria-label', '설정 분류');
  const content = document.createElement('div');
  content.className = 'settings-content';
  layout.append(nav,content);
  sections.append(layout);
  const panels = [];
  for (const [title, ...keys] of categories) {
    const block = document.createElement('div');
    block.className = 'settings-block';
    const caption = document.createElement('strong');
    caption.textContent = title;
    block.append(caption);
    const parent = basics.contains($('#'+keys[0],sections)) ? basics : sections;
    for (const key of keys) {
      const row = $('#'+key, sections)?.closest('.settings-group,.fx-test-bar');
      if (row) block.append(row);
    }
    parent.append(block);
    block.id = 'settings-' + keys[0];
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.textContent = title;
    tab.setAttribute('aria-controls',block.id);
    nav.append(tab);
    panels.push({tab,block,keys});
  }
  const initial = {'local-llm':'sgLocalLlm',operator:'sgOperator',chbook:'sgCHBook','hub-update':'sgHubUpdate'}[focus];
  content.append(basics, ...sections.querySelectorAll(':scope > .settings-block'));
  const current = panels.find(p => p.keys.includes(initial)) ||
    panels.find(p => p.block.id === preferenceViewState.category) || panels[0];
  preferenceViewState.category = current.block.id;
  for (const {tab,block} of panels) {
    tab.onclick = () => {
      const old = nav.querySelector('[aria-pressed=true]');
      if (old === tab) return;
      preferenceViewState.category = block.id;
      input.value = '';
      input.oninput();
      sections.closest('.sys-body').scrollTop = 0;
      const dir = old && old.compareDocumentPosition(tab) & Node.DOCUMENT_POSITION_PRECEDING ? -1 : 1;
      window.hubMotion.enterView(content, dir, true, tabGlide.current);
    };
  }
  const expanded = preferenceViewState.expanded;
  if (initial) { expanded.add(initial); preferenceViewState.search = ''; }
  const items = groups.map(group => {
    const id = group.getAttribute('aria-labelledby');
    const [icon, help, extra] = info[id] || [];
    const body = $('.settings-group-body', group);
    const heading = $('h2',group);
    let button;
    if (body) {
      body.id ||= id + 'Body';
      heading.innerHTML = `<button type="button" class="ghost settings-disclosure" aria-controls="${body.id}">
        ${icon || ICO.settings}<span class="settings-label"><span>${esc(heading.textContent)}</span><small>${esc(help || '')}</small></span>${ICO.chevDown}</button>`;
      button = $('button',heading);
      const badge = heading.nextElementSibling;
      if (badge) button.lastElementChild.before(badge);
      const toggle = open => {
        body.hidden = !open;
        button.setAttribute('aria-expanded',String(open));
      };
      button.onclick = () => {
        if (body.hidden) expanded.add(id); else expanded.delete(id);
        toggle(body.hidden);
        if (!body.hidden && !window.hubMotion.reduced() && hubVfx.level() !== 'off') {
          body.animate([{opacity:.6,translate:'0 -5px'},{opacity:1,translate:'0 0'}],
            {duration:180,easing:'ease-out',id:'settings-expand'});
        }
        if (!body.hidden) requestAnimationFrame(() => {
          if (body.hidden || !body.isConnected) return;
          const first = ({sgEverything:'.fp-input-row', sgLocalLlm:'.local-hosts li', sgDelegation:'#delModeSeg', sgOperator:'.op-policy-grid', sgCHBook:'#chbPing'})[id];
          if (first) $(first,body)?.scrollIntoView({block:'nearest'});
        });
      };
      toggle(expanded.has(id));
    }
    return {group,body,button,id,extra,help};
  });
  const links = [
    ['AI 사용량', '계정 한도 quota usage', ICO.chart, () => select({kind:'usage'})],
    ['GPU 대기열', '그래픽 메모리 gpu queue', ICO.gpu, () => select({kind:'gpu'})],
    ['공통 자원', '스킬 도구 skill mcp vault', ICO.layers, () => select({kind:'vault'})],
    ['외부 알림 (Webhook) 설정', '알림 웹훅 slack discord telegram', ICO.send, window.HUB_OPS?.openWebhookSettings],
    ['전체 단축키 보기', '키보드 shortcut keyboard', ICO.terminal, window.HUB_OPS?.openShortcutsModal],
  ].flatMap(([label,keywords,icon,open]) => {
    if (!open) return [];
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'ghost settings-link';
    link.innerHTML = icon + '<span class="settings-label">' + esc(label) + '</span>' + ICO.chevRight;
    link.onclick = open;
    link.hidden = true;
    content.append(link);
    return [{link,keywords:(label+' '+keywords).toLowerCase()}];
  });
  const advanced = $('.settings-advanced',view);
  let restoreDetails;
  advanced.open = preferenceViewState.advanced;
  advanced.ontoggle = () => { if (!input.value.trim()) preferenceViewState.advanced = advanced.open; };
  input.value = preferenceViewState.search;
  input.oninput = () => {
    preferenceViewState.search = input.value;
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const {group,body,button,id,extra,help} of items) {
      const text = [group.textContent,extra,help].join(' ').toLowerCase();
      group.hidden = !words.every(word => text.includes(word));
      if (!group.hidden) count++;
      if (body) {
        body.hidden = !expanded.has(id) && !words.length;
        button.setAttribute('aria-expanded',String(!body.hidden));
      }
    }
    for (const {link,keywords} of links) {
      link.hidden = !words.length || !words.every(word => keywords.includes(word));
      if (!link.hidden) count++;
    }
    layout.classList.toggle('is-searching', !!words.length);
    for (const {tab,block} of panels) {
      const active = block.id === preferenceViewState.category;
      tab.setAttribute('aria-pressed', String(!words.length && active));
      block.hidden = words.length ? !$('.settings-group:not([hidden])', block) : !active;
    }
    if(!words.length && matchMedia('(max-width:760px)').matches) {
      const tab=nav.querySelector('[aria-pressed=true]');
      if(tab && (tab.offsetLeft<nav.scrollLeft || tab.offsetLeft+tab.offsetWidth>nav.scrollLeft+nav.clientWidth))
        nav.scrollLeft=tab.offsetLeft-(nav.clientWidth-tab.offsetWidth)/2;
    }
    basics.hidden = !$('.settings-block:not([hidden])',basics);
    if (words.length) {
      restoreDetails ??= advanced.open;
      advanced.open = true;
    } else if (restoreDetails !== undefined) {
      advanced.open = restoreDetails;
      restoreDetails = undefined;
    }
    markSettingMatches(view, words);
    $('.settings-find [role=status]',view).textContent = !words.length ? '' : count ? `${count}개` : '결과 없음';
  };
  input.oninput();
  input.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing && input.value.trim()) {
      const first = [...view.querySelectorAll('.settings-group :is(button,input,select,textarea),.settings-link')]
        .find(el => !el.disabled && el.getClientRects().length);
      if (first) { e.preventDefault(); first.focus(); }
    }
    if (e.key === 'Escape' && input.value && !e.isComposing) {
      e.preventDefault(); e.stopPropagation(); input.value=''; input.oninput();
    }
  };
}

function mountQuickTunnel(box){
  if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname))return;
  box.innerHTML=`<b>Cloudflare 임시 접속</b>
    <div role="status" aria-atomic="true">상태 확인 중…</div>
    <small>다른 네트워크에서 사용할 수 있습니다. 인증한 브라우저 한 곳에서 파일과 터미널을 제어할 수 있습니다.</small>
    <div class="quick-actions"><select aria-label="임시 접속 시간"><option value="0">직접 종료할 때까지</option><option value="10">10분</option><option value="30">30분</option><option value="60">1시간</option></select>
      <button class="btn-sm" data-toggle>임시 접속 열기</button></div>
    <div data-address hidden>
      <img alt="접속 주소 QR 코드" width="160" height="160">
      <strong></strong>
      <input readonly aria-label="임시 접속 주소">
      <div class="quick-actions"><button class="btn-sm" data-copy>주소 복사</button>
      <button class="btn-sm" data-reconnect>재연결</button></div>
      <small>재연결하면 기존 접속이 끊기고 새 주소와 코드가 발급됩니다.</small>
    </div>`;
  const button=$('[data-toggle]',box),time=$('select',box),msg=$('[role=status]',box);
  const link=$('input',box),details=$('[data-address]',box),qr=$('img',box);
  let timer,active=false,revision=0;
  $('[data-copy]',box).onclick=async()=>{
    try{await window.writeHubClipboard(link.value,$('[data-copy]',box));msg.textContent='주소를 복사했습니다.'}
    catch{link.select();msg.textContent='선택한 주소를 복사하세요.'}
  };
  async function sync(action){
    clearTimeout(timer);
    if(!box.isConnected)return;
    const current=++revision;
    if(action){
      button.disabled=true;
      details.hidden=true;
      msg.textContent=action==='stop'?'종료 중…':'주소 발급 중…';
    }
    try{
      const s=await api('/api/remote/quick'+(!qr.hasAttribute('src')?'?qr':''),
        {requireOk:true,...(action&&{method:'POST',body:action==='reconnect'?{action,url:link.value}:{action,minutes:+time.value}})});
      if(current!==revision||!box.isConnected)return;
      if(!['starting','ready','off'].includes(s.state))throw Error();
      if(action)document.querySelectorAll('.quick-tunnel').forEach(other=>{
        if(other!==box)other.dispatchEvent(new Event('tunnelchange'));
      });
      box.hidden=false;
      active=s.state!=='off';
      button.disabled=false;
      button.textContent=s.state==='starting'?'연결 취소':active?'즉시 종료':s.issue?'재연결':'임시 접속 열기';
      time.disabled=active;
      if(active&&s.minutes!=null)time.value=String(s.minutes);
      details.hidden=s.state!=='ready';
      if(link.value!==s.url)qr.removeAttribute('src');
      link.value=s.url||'';
      $('strong',details).textContent=s.code?'일회용 코드 '+s.code:'';
      if(!s.code)qr.removeAttribute('src');
      if(s.qr)qr.src=s.qr;
      qr.hidden=!s.code||!qr.hasAttribute('src');
      msg.textContent=s.state==='ready'?(s.code?'인증 대기':'브라우저 인증 완료')+' · '+
        (s.expires===null?'자동 종료 없음':new Date(s.expires).toLocaleTimeString()+' 자동 종료'):active?'주소 발급 중…':s.issue||'꺼짐';
      if(s.retryAt)msg.textContent='Cloudflare 주소 발급 요청 제한(429) · '+new Date(s.retryAt).toLocaleTimeString()+' 자동 재시도';
      if(s.checking)msg.textContent=s.checking+(s.checking.startsWith('DNS')?' · 주소가 확인되면 QR 코드가 표시됩니다.':'');
      if(active)timer=setTimeout(()=>sync(),s.state==='starting'&&!s.retryAt&&!s.checking?800:4000);
    }catch{
      if(current!==revision)return;
      details.hidden=true;
      button.disabled=false;
      msg.textContent='상태 확인 실패 · 다시 확인하세요.';
      if(active||action)timer=setTimeout(()=>sync(),4000);
    }
  }
  button.onclick=()=>sync(active?'stop':'start');
  box.addEventListener('tunnelchange',()=>sync());
  $('[data-reconnect]',box).onclick=()=>sync('reconnect');
  sync();
}

function mountRemoteAccess(box){
  const vpn=box.querySelector('[data-kind=vpn]'),https=box.querySelector('[data-kind=https]');
  const badge=document.getElementById('remoteBadge'),msg=box.querySelector('[role=status]');
  const select=vpn.elements.vpn,enabled=https.elements.enabled;
  const lock=value=>box.querySelectorAll('form :is(input,select,button)').forEach(el=>el.disabled=value);
  function sync(){
    vpn.elements.port.disabled=select.value==='off';
    https.elements.port.disabled=!enabled.checked;
  }
  select.onchange=enabled.onchange=sync;
  async function run(form){
    const kind=form?.dataset.kind;
    const body=form&&{kind,port:kind==='https'&&!enabled.checked?0:+form.elements.port.value,vpn:select.value};
    if(form&&!await confirmHubMessage('접속 주소를 변경하면 기존 주소로 다시 연결할 수 없습니다. 적용할까요?'))return;
    lock(true);
    msg.textContent=form?'적용 중…':'불러오는 중…';
    try{
      const s=await api('/api/remote/settings',{requireOk:true,...(form&&{method:'POST',body})});
      if(!s.options)throw Error();
      badge.textContent=s.ips.length||s.urls.length?'연결 가능':'연결 없음';
      box.querySelector('[data-local]').textContent='이 PC의 Hub 포트 '+s.local+'은 변경되지 않습니다.';
      if(kind!=='https'){
        select.replaceChildren(new Option('끄기','off'),new Option('Tailscale 자동','auto'));
        for(const name of Object.keys(s.options))if(name!=='auto')select.add(new Option(name,name));
        if(!Object.hasOwn(s.options,s.vpn)&&s.vpn!=='off')select.add(new Option(s.vpn+' (연결 끊김)',s.vpn));
        select.value=s.vpn;
        vpn.elements.port.value=s.port;
      }
      if(kind!=='vpn'){
        enabled.checked=!!s.https;
        https.elements.port.value=s.https||8443;
      }
      box.querySelector('[data-vpn]').textContent=s.ips.map(ip=>'http://'+(ip.includes(':')?'['+ip+']':ip)+':'+s.port).join(' · ')||(s.vpn==='off'?'VPN 직접 접속 꺼짐':'VPN 연결 대기');
      const status=box.querySelector('[data-https]');
      status.textContent=s.urls.join(' · ')||(s.https?'비공개 HTTPS 연결 확인 필요':'비공개 HTTPS 꺼짐');
      if(s.https&&!s.urls.length&&s.setupUrl?.startsWith('https://login.tailscale.com/')){
        status.textContent='현재 네트워크에서 Tailscale Serve가 꺼져 있습니다. 활성화 후 HTTPS 적용을 누르세요. ';
        const setup=document.createElement('a');
        Object.assign(setup,{href:s.setupUrl,target:'_blank',rel:'noopener noreferrer',textContent:'Tailscale 설정 열기'});
        status.append(setup);
      }
      msg.textContent=s.locked?'서버 설정에서 변경이 제한됩니다.':s.issue||(form?'적용했습니다.':'');
      if(!s.locked){lock(false);sync()}
    }catch(e){
      if(form){lock(false);sync();msg.textContent=e.message||'적용에 실패했습니다.'}
      else if(e?.status===403){
        badge.textContent='PC 전용';
        vpn.hidden=https.hidden=true;
        msg.textContent='VPN · HTTPS 포트 변경은 Hub PC에서만 할 수 있습니다.';
        api('/api/remote').then(info=>{
          if(!box.isConnected||!info)return;
          const urls=(info.urls||[]).filter(Boolean);
          if(urls.length){
            badge.textContent='원격 연결됨';
            box.querySelector('[data-https]').textContent=urls.join(' · ');
          }
        }).catch(()=>{});
      }else{
        badge.textContent='확인 필요';
        msg.textContent=e?.status===404?'Hub PC에서 서버 재시작 후 설정을 열어 주세요.':(e?.message||'외부 접속 설정을 불러오지 못했습니다.');
        vpn.hidden=https.hidden=true;
      }
    }
  }
  for(const form of [vpn,https])form.onsubmit=e=>{e.preventDefault();run(form)};
  const relayBtn=box.querySelector('[data-open-remote-relay]');
  if(relayBtn)relayBtn.onclick=()=>window.openCHBookRelayDrawer?.();
  run();
}

function mountProjectMemory(view) {
  const size = $('[data-memory-size]',view), path = $('[data-memory-path]',view);
  const refresh = $('[data-memory-refresh]',view);
  refresh.onclick = async () => {
    refresh.disabled = true;
    try {
      const data = await api('/api/project-memory',{requireOk:true});
      size.textContent = formatRefBytes(data.bytes)+' · '+data.notes+'개';
      path.textContent = data.root?data.root+' · '+data.bytes.toLocaleString()+' bytes':'기본 저장소 연결 해제됨';
    } catch {
      size.textContent = '조회 실패';
      path.textContent = '저장소를 확인할 수 없습니다. 서버 버전과 연결을 확인하세요.';
    } finally { refresh.disabled = false; }
  };
  if(typeof memoryLocation==='function')memoryLocation(view,undefined,()=>refresh.onclick());
  const browse=$('[data-memory-browse]',view);
  const shared=document.createElement('button');
  shared.textContent='공용 LLM 위키';shared.dataset.openShared='';
  shared.onclick=()=>openSharedLibrary();
  browse.closest('sakuga-button').after(shared);
  browse.onclick=()=>openFolderPickerDialog('',cwd=>openProjectMemory(cwd));
  refresh.onclick();
}

function viewAppearance({ focusSection = '' } = {}) {
  setBar('');
  const view = $('#view');
  view.innerHTML = `<div class="sys-shell">${systemTopHTML('appearance')}
    <div class="sys-body"><section class="page-wrap settings-groups">
      <div class="settings-find">
        ${ICO.search}
        <input type="search" aria-label="기본 설정 검색" placeholder="설정 검색" autocomplete="off">
        <span role="status"></span>
      </div>

      <div class="settings-basics">
        <div class="settings-caption"><span class="muted" role="status" data-quick-status>웹 · 모바일 · PWA 자동 동기화</span></div>
        <section class="settings-group" aria-labelledby="sgTheme">
          <h2 id="sgTheme"><label for="hubTheme">${ICO.sun} 색상 테마</label></h2>
          <select id="hubTheme"><option value="system">시스템 기본</option><option value="light">라이트</option><option value="dark">다크</option><option value="matrix">매트릭스 (ASCII)</option><option value="black">블랙 (OLED)</option><option value="neural">신경망 · 입자</option></select>
        </section>
        <section class="settings-group" aria-labelledby="sgStyle">
          <div><h2 id="sgStyle"><label for="hubStyle">${ICO.spark} 화면 스타일</label></h2>
            <small class="muted" id="hubStyleHelp">버튼과 화면 전환에 적용됩니다</small></div>
          <select id="hubStyle" aria-describedby="hubStyleHelp"><option value="default">기본 (앰버 도트)</option><option value="sakuga">Sakuga VFX</option></select>
          <span class="matrix-controls" hidden>
            <select id="matrixRain" aria-describedby="hubStyleHelp" hidden>
              <option value="auto">기본 속도</option><option value="soft">천천히</option><option value="still">정지</option><option value="off">숨기기</option>
            </select>
            <button type="button" id="matrixToggle" aria-controls="matrixRain">
              <canvas id="matrixSample" width="124" height="56" aria-hidden="true"></canvas>
            </button>
          </span>
          <span class="neural-controls" hidden>
            <select id="neuralMode" aria-label="신경망 효과 구성" aria-describedby="hubStyleHelp">
              <option value="both">신경망 + 입자</option>
              <option value="dendrite">신경망만</option>
              <option value="particle">입자만</option>
            </select>
            <select id="neuralFlow" aria-label="신경망 배경 속도" aria-describedby="hubStyleHelp">
              <option value="auto">기본 속도</option>
              <option value="soft">천천히</option>
              <option value="still">정지</option>
              <option value="off">배경 숨기기</option>
            </select>
            <span id="neuralPreviewHost"></span>
          </span>
        </section>
        <section class="settings-group nav-effects" aria-labelledby="sgNavEffect">
          <h2 id="sgNavEffect"><label for="hubNavEffect">${ICO.layers} 만화적 표현</label></h2>
          <button type="button" class="sw" id="hubNavEffect" role="switch" aria-labelledby="sgNavEffect" aria-controls="hubNavMove"><i aria-hidden="true"></i><span></span></button>
          <label for="hubNavMove" id="navMoveLabel">${ICO.chevRight} 화면 이동</label>
          <button type="button" class="sw" id="hubNavMove" role="switch" aria-labelledby="navMoveLabel" aria-describedby="navEffectHelp"><i aria-hidden="true"></i><span></span></button>
          <small class="muted" id="navEffectHelp" aria-live="polite"></small>
        </section>
        <section class="settings-group" aria-labelledby="sgVfx">
          <div><h2 id="sgVfx"><label for="hubVfx">${ICO.bolt || ICO.spark} 효과 강도 (VFX)</label></h2>
            <small class="muted">클릭·전송 효과와 모바일 진동</small></div>
          <select id="hubVfx"><option value="vivid">뚜렷하게</option><option value="subtle">은은하게</option><option value="off">끄기</option></select>
        </section>
        <section class="settings-group" aria-labelledby="sgMotion">
          <div><h2 id="sgMotion"><label for="motionMode">${ICO.spark} 모션 효과</label></h2>
            <small class="muted" id="motionHelp">시스템 모션 감소 설정 우선</small></div>
          <select id="motionMode" aria-describedby="motionHelp">
            <option value="standard">표준</option><option value="soft">약하게</option><option value="off">끄기</option>
          </select>
        </section>
        <section class="settings-group" aria-labelledby="sgAlertCue">
          <div><h2 id="sgAlertCue"><label for="hubAlertCue">${ICO.bell || ICO.spark} 알림음과 진동</label></h2>
            <small class="muted">승인 대기·작업 완료·전송 실패·연결 복구 시</small></div>
          <select id="hubAlertCue"><option value="off">끄기 (기본)</option><option value="important">중요할 때만</option></select>
        </section>
        <section class="settings-group" aria-labelledby="sgTopRightApp">
          <div><h2 id="sgTopRightApp"><label for="hubTopRightApp">${ICO.apps || ICO.spark} 오른쪽 상단 고정 앱</label></h2>
            <small class="muted">팝업으로 열기 · 웹과 모바일 동기화</small></div>
          <select id="hubTopRightApp"><option value="chbook">CHBook (기본)</option><option value="none">표시 안 함</option></select>
        </section>
        <div class="fx-test-bar" id="fxTestBar" aria-label="FX 실시간 미리보기">
          <span class="fx-test-label">FX 즉시 시험</span>
          <div class="fx-test-btns">
            <button type="button" class="ghost" data-fx-test="splash">스플래시</button>
            <button type="button" class="ghost" data-fx-test="send">전송</button>
            <button type="button" class="ghost" data-fx-test="approval">승인</button>
            <button type="button" class="ghost" data-fx-test="done">완료</button>
            <button type="button" class="ghost" data-fx-test="error">실패</button>
          </div>
          <button type="button" class="fx-pad">누르거나 좌우로 그어 보세요</button>
          <details class="sk-samples">
            <summary>이펙트 51개 · 컴포넌트 31개</summary>
            <input type="search" id="skSearch" placeholder="효과나 적용 위치 검색 · 예: 연기, 첨부" aria-label="효과나 적용 위치 검색" autocomplete="off">
            <div class="sk-picker">
              <button type="button" class="ghost" data-step="-1" aria-label="이전 예제">‹</button>
              <select aria-label="Sakuga 예제 선택" aria-describedby="skMatch"></select>
              <button type="button" class="ghost" data-step="1" aria-label="다음 예제">›</button>
            </div>
            <small id="skMatch" data-sk-match aria-live="polite"></small>
            <div data-sk-stage></div>
          </details>
        </div>
        <section class="settings-group" aria-labelledby="sgAppearance">
          <div><h2 id="sgAppearance"><label for="hubFont">${ICO.font} 전체 글꼴</label></h2><small class="muted" id="fontPreview">한글 Aa 0123</small></div>
          <select id="hubFont" aria-describedby="fontPreview">
            <option value="jetbrains">JetBrains Mono</option>
            <option value="system">시스템 기본</option>
            <option value="mono">시스템 고정폭</option>
          </select>
        </section>
        <section class="settings-group" aria-labelledby="sgTerminal">
          <div><h2 id="sgTerminal"><label for="terminalShortcutShell">${ICO.terminal}<span>단축키로 열 셸</span></label></h2>
            <small class="muted">Ctrl + Shift + <kbd>&#96;</kbd></small></div>
          <select id="terminalShortcutShell" aria-label="단축키로 열 셸">
            ${terminalShellChoices.map(([kind, name]) => `<option value="${kind}">${esc(name)}</option>`).join('')}
          </select>
        </section>
        <section class="settings-group" aria-labelledby="sgStaleDays">
          <div><h2 id="sgStaleDays"><label for="sideStaleDays">${ICO.folder}<span>장기 미사용 기준</span></label></h2>
            <small class="muted">좌측 목록에서 자동 접힘</small></div>
          <select id="sideStaleDays" aria-label="장기 미사용 기준">
            <option value="7">7일 (1주)</option>
            <option value="14">14일 (2주 · 기본)</option>
            <option value="30">30일 (1개월)</option>
            <option value="0">사용 안 함</option>
          </select>
        </section>
        <section class="settings-group" aria-labelledby="sgDormantHours">
          <div><h2 id="sgDormantHours"><label for="dormantHours">${ICO.clock || ICO.settings}<span>유휴 세션 기준 시간</span></label></h2>
            <small class="muted">활동 없는 실행 세션의 유휴 전환 · 절전/정리 기준 (1~24시간)</small></div>
          <select id="dormantHours" aria-label="유휴 세션 기준 시간">
            ${Array.from({ length: 24 }, (_, i) => {
              const h = i + 1;
              const label = h === 1 ? '1시간 (기본)' : h === 24 ? '24시간 (하루)' : `${h}시간`;
              return `<option value="${h}">${label}</option>`;
            }).join('')}
          </select>
        </section>
        <section class="settings-group" aria-labelledby="sgTokenBudget">
          <div><h2 id="sgTokenBudget"><label for="dailyTokenBudget">${ICO.bell || ICO.settings}<span>일일 토큰 예산 알림</span></label></h2>
            <small class="muted">서버 동기화 기준값</small></div>
          <select id="dailyTokenBudget" aria-label="일일 토큰 예산 알림">
            <option value="0">사용 안 함</option>
            <option value="1000000">100만 토큰</option>
            <option value="5000000">500만 토큰</option>
            <option value="10000000">1,000만 토큰</option>
            <option value="30000000">3,000만 토큰</option>
          </select>
        </section>
      </div>
      ${localFolderUI() ? `<section class="settings-group" aria-labelledby="sgEverything">
        <div class="settings-group-hd"><h2 id="sgEverything">파일 검색</h2><span class="badge" data-find-badge>확인 중…</span></div>
        <form class="settings-group-body" id="everythingSettings">
          <p class="ums" style="margin:0">코드창에서 Ctrl+P로 작업 폴더의 파일을 이름으로 찾고 엽니다. 경로를 비워 저장하면 기본 검색을 사용합니다.</p>
          <label for="everythingExe">es.exe 전체 경로</label>
          <div class="fp-input-row"><input id="everythingExe" type="text" autocomplete="off" disabled><button type="button" class="btn-sm" data-everything-find disabled>찾기</button><button type="submit" class="btn-sm" disabled>저장</button></div>
          <p class="ums" role="status" data-everything-status style="margin:0"></p>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-sm" data-everything-download hidden>es.exe 다운로드</button>
            <a href="https://www.voidtools.com/downloads/" target="_blank" rel="noopener noreferrer" data-everything-official hidden>Everything 공식 다운로드</a>
          </div>
        </form>
      </section>` : ''}
      <section class="settings-group" aria-labelledby="sgRemote">
        <div class="settings-group-hd"><h2 id="sgRemote">Hub 외부 접속</h2><span class="badge" id="remoteBadge">확인 중</span></div>
        <div class="settings-group-body" id="remoteSettings">
          <p class="ums" data-local></p>
          <form data-kind="vpn">
            <label>VPN 직접 접속<select name="vpn"></select></label>
            <label>VPN 수신 포트<input name="port" type="number" min="1024" max="65535" required></label>
            <button class="btn-sm">VPN 적용</button>
          </form>
          <small data-vpn></small>
          <form data-kind="https">
            <label><input type="checkbox" name="enabled">Tailscale 비공개 HTTPS</label>
            <label>HTTPS 포트<input name="port" type="number" min="1024" max="65535" required></label>
            <button class="btn-sm">HTTPS 적용</button>
          </form>
          <small data-https></small>
          <div role="status"></div>
          <div id="quickTunnel" class="quick-tunnel" hidden></div>
          <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--line)">
            <span class="ums" style="margin:0">CHBook 고정 URL 릴레이 (QR 페어링)</span>
            <button type="button" class="btn-sm" data-open-remote-relay>고정 URL 릴레이 열기</button>
          </div>
        </div>
      </section>
      <section class="settings-group" id="settingsCHBookGroup" aria-labelledby="sgCHBook">
        <div class="settings-group-hd"><h2 id="sgCHBook">CHBook 어댑터</h2><span id="chbIdBadge" class="badge">확인 중…</span></div>
        <form class="settings-group-body" id="chbookSettings">
          <p class="ums" style="margin:0">신뢰하는 CHBook 호환 서버에만 연결하세요. 저장 시 접속 명칭과 PC·환경 정보가 전달됩니다. 주소를 비우면 연결을 해제합니다.</p>
          <label>CHBook 어댑터<select id="chbAdapter"><option value="chbook">CHBook 기본 API</option><option value="custom">사용자 지정 API 경로</option></select></label>
          <div id="chbRoutes" hidden>
            <p class="ums">서버 주소 뒤에 붙일 경로를 입력하세요. 답글은 게시글 번호 뒤에 붙습니다.</p>
            <label>접속 확인<input name="health" value="/api/health"></label>
            <label>신원 등록<input name="identity" value="/api/identity/issue"></label>
            <label>게시글 조회·등록<input name="posts" value="/api/posts"></label>
            <label>답글<input name="replies" value="/replies"></label>
          </div>
          <label>연결할 게시판 서버 주소<input id="chbUrl" type="url" placeholder="https://board.example.org" autocomplete="off"></label>
          <label style="display:flex;flex-direction:column;gap:4px">접속 명칭
            <input id="chbName" type="text" placeholder="예: 재근" autocomplete="off">
          </label>
          <div class="row" style="gap:8px;flex-wrap:wrap;justify-content:space-between;align-items:center">
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <button type="submit" class="btn-sm primary" id="chbSave">저장</button>
              <button type="button" class="btn-sm" id="chbPing">저장된 서버 확인</button>
              <button type="button" class="btn-sm" id="chbPreview">기존 글 미리보기</button>
              <button type="button" class="btn-sm" id="chbRelay">앱 릴레이 · 외부 기기</button>
            </div>
            <a id="chbOpenLink" class="btn-sm" href="#" target="_blank" rel="noopener noreferrer" hidden style="text-decoration:none;border:1px solid var(--line);padding:4px 10px;border-radius:6px">CHBook 열기 ↗</a>
          </div>
          <div id="chbSavedName" class="ums"></div><p class="ums" role="status" id="chbStatus" style="margin:0"></p>
          <div class="settings-summary" id="chbScope"></div>
<button type="button" class="btn-sm" id="chbSyncVault" title="Claude · Codex · Antigravity 공통 모듈에 chbook 스킬과 하네스 지침을 적용합니다">에이전트 공통 적용</button>
        </form>
        </section>
      <section class="settings-group" aria-labelledby="sgAppStore">
        <div class="settings-group-hd"><h2 id="sgAppStore">앱스토어 어댑터</h2></div>
        <form class="settings-group-body" id="catalogAdapter">
          <label>앱스토어 어댑터<select name="adapter">
            <option value="hub">Hub 기본 · apps 목록</option><option value="array">JSON 배열 · 앱 또는 저장소 이름</option>
            <option value="items">사용자 지정 · items 목록</option><option value="github">GitHub 저장소 목록 · full_name</option>
          </select></label>
          <label>목록 주소<input type="url" name="address" required placeholder="https://apps.example.org/catalog.json"></label>
          <p class="ums">목록 검사로 기존 앱 이름과 개수를 확인하세요. 다른 주소를 저장하면 목록이 추가되고 같은 주소는 형식만 변경됩니다. 앱은 별도로 설치합니다.</p>
          <div class="row" style="flex-wrap:wrap;gap:var(--sp-2)"><button type="button" class="btn-sm" data-preview>목록 검사</button>
            <button class="btn-sm primary" type="submit">어댑터 저장</button></div>
          <output role="status" class="ums"></output><div data-catalog-list></div>
        </form>
      </section>
      <section class="settings-group" id="settingsDelegationGroup" aria-labelledby="sgDelegation">
        <div class="settings-group-hd"><h2 id="sgDelegation">AI 간 호출</h2><span id="delModeBadge" class="badge">불러오는 중…</span></div>
        <form class="settings-group-body" id="delegationSettings">
          <p class="ums" style="margin:0">AI가 다른 AI에 일을 요청할 때의 권한입니다. 요청을 받은 AI는 다시 다른 AI를 호출할 수 없습니다.</p>
          <p class="ums" style="margin:0">AI Relay의 토의와 작성·검수는 AI Relay 참여 설정에서 관리하며 아래 호출 횟수에 포함되지 않습니다.</p>
          <div class="policy-choice">
            <span class="ums">권한 모드</span>
            <sakuga-segmented hub role="radiogroup" aria-label="AI 간 호출 권한 모드" id="delModeSeg">
              <button type="button" data-del-mode="off" title="끄기 (수동 @만)">끄기</button>
              <button type="button" data-del-mode="confirm">승인 후 실행</button>
              <button type="button" data-del-mode="auto">자동 허용</button>
            </sakuga-segmented>
          </div>
          <div class="policy-choice">
            <span class="ums">사용할 AI</span>
            <sakuga-checkbox hub><label class="row"><input type="checkbox" name="delAgent" value="claude">Claude</label></sakuga-checkbox>
            <sakuga-checkbox hub><label class="row"><input type="checkbox" name="delAgent" value="codex">Codex</label></sakuga-checkbox>
            <sakuga-checkbox hub><label class="row"><input type="checkbox" name="delAgent" value="agy">Antigravity</label></sakuga-checkbox>
            <sakuga-checkbox hub><label class="row"><input type="checkbox" name="delAgent" value="gflow">Google Flow</label></sakuga-checkbox>
          </div>
          <p class="ums" style="margin:-4px 0 0">체크한 AI CLI들이 <code>/before</code> · <code>/after</code> · <code>/compare</code> 실행 시 모두 함께 동작합니다. (명령어에 <code>@codex</code>처럼 직접 지정하면 해당 AI만 실행)</p>
          <details class="settings-advanced">
            <summary>계정 · 모델 · 호출 한도</summary>
            <div class="settings-ai-grid">
            ${[['claude', 'Claude'], ['codex', 'Codex'], ['agy', 'Antigravity'], ['gflow', 'Google Flow']].map(([ag, lbl]) => `
            <div class="settings-ai-row">
              <strong style="font-size:12px">${lbl}</strong>
              <label>계정<select data-del-acc="${ag}" aria-label="${esc(`${lbl} ${'계정'}`)}"><option value="">자동 / 기본</option></select></label>
              <label>모델<select data-del-model="${ag}" aria-label="${esc(`${lbl} ${'모델'}`)}"><option value="">자동 기본 모델</option></select></label>
              <label>추론 성능<select data-del-effort="${ag}" aria-label="${esc(`${lbl} ${'추론 성능'}`)}"><option value="">기본</option></select></label>
            </div>`).join('')}
          </div>
          <fieldset data-del-api hidden><legend>/after API 검토 모델</legend><p class="ums">선택한 모델은 작업 완료 후 병렬로 검토합니다. API만 실행하려면 <code>/after @api</code>를 사용하세요.</p><div data-del-api-targets></div></fieldset>
          <div class="row" style="gap:12px;flex-wrap:wrap;align-items:center">
            <div class="row" style="gap:6px"><label for="delMaxSess">세션당 상한</label><sakuga-stepper hub label="세션당 상한"><input id="delMaxSess" type="number" min="1" max="20" value="3" style="width:64px"></sakuga-stepper></div>
            <div class="row" style="gap:6px"><label for="delMaxDay">일일 상한</label><sakuga-stepper hub label="일일 상한"><input id="delMaxDay" type="number" min="1" max="500" value="30" style="width:72px"></sakuga-stepper></div>
            <label class="row" style="gap:5px"><input id="delRedact" type="checkbox" checked>시크릿·토큰 자동 마스킹</label>
          </div>
          </details>
          <div role="status" class="settings-summary" id="delPreview"></div>
          <div class="row" style="gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap">
            <sakuga-button hub><button type="submit" class="btn-sm primary" id="delSaveBtn">정책 저장</button></sakuga-button>
            <span class="ums" id="delStatus" role="status" style="margin:0"></span>
          </div>
        </form>
      </section>
      <section class="settings-group" aria-labelledby="sgMemory">
        <div class="settings-group-hd"><h2 id="sgMemory">프로젝트 기억 저장소</h2><span class="badge" data-memory-size>확인 중…</span></div>
        <div class="settings-group-body">
          <p class="muted" data-memory-path style="overflow-wrap:anywhere" role="status"></p>
          <p>공용 LLM 위키는 여러 프로젝트와 세션에서 함께 사용합니다. Obsidian 보관함을 연결하면 Hub Wiki 폴더의 문서만 공유합니다. 프로젝트 기록은 따로 보관하며 자동 저장은 기본 꺼짐입니다.</p>
          <div class="row" style="flex-wrap:wrap"><sakuga-button hub variant="secondary"><button data-memory-refresh>용량 새로고침</button></sakuga-button><sakuga-button hub><button data-memory-browse>프로젝트 기록 열기</button></sakuga-button></div>
          <div data-vault></div>
        </div>
      </section>
      <section class="settings-group" id="settingsLocalLlm" aria-labelledby="sgLocalLlm">
        <div class="settings-group-hd"><h2 id="sgLocalLlm">로컬 LLM 서버</h2><span class="badge" data-local-count>확인 중…</span></div>
        <div class="settings-group-body" data-local-server-settings></div>
      </section>
      <section class="settings-group" id="settingsOperatorGroup" aria-labelledby="sgOperator">
        <div class="settings-group-hd"><h2 id="sgOperator">관제 세션</h2><span id="opStatusBadgeSlot"></span></div>
        <div class="settings-group-body"><div id="operatorSettingsSlot" class="ums" style="margin:0">불러오는 중…</div></div>
      </section>
      <section class="settings-group" id="settingsHubUpdateGroup" aria-labelledby="sgHubUpdate">
        <div class="settings-group-hd"><h2 id="sgHubUpdate">허브 업데이트</h2><span id="hubUpdateBadgeSlot" class="badge">확인 중…</span></div>
        <div class="settings-group-body"><div id="hubUpdateSettingsSlot" class="ums" style="margin:0">불러오는 중…</div></div>
      </section>
    </section></div></div>`;
  bindPreferenceGroups(view, focusSection);
  mountProjectMemory(view);
  mountRemoteAccess($('#remoteSettings',view));
  mountQuickTunnel($('#quickTunnel',view));
  const theme = $('#hubTheme', view);
  theme.value = document.documentElement.dataset.theme || 'system';
  theme.onchange = () => applyTheme(theme.value, { user: true, el: theme });
  const style = $('#hubStyle', view);
  if (style) {
    style.value = preferredStyle;
    style.onchange = () => applyStyle(style.value, { user: true, el: style });
  }
  const rain = $('#matrixRain', view);
  rain.onchange = () => applyMatrixRain(rain.value, true);
  $('#matrixToggle', view).onclick = () => {
    const resume = rain.value === 'still' || rain.value === 'off';
    applyMatrixRain(resume ? matrixSpeed : 'still', true);
  };
  const nMode = $('#neuralMode', view);
  if (nMode) nMode.onchange = () => applyNeuralMode(nMode.value, true);
  const nFlow = $('#neuralFlow', view);
  if (nFlow) nFlow.onchange = () => applyNeuralFlow(nFlow.value, true);
  updateNavEffectHelp();
  $('#hubNavEffect', view).onclick = () => {
    let resume = 'full';
    try { if (localStorage.getItem('ach-nav-last-on') === 'ink') resume = 'ink'; } catch {}
    applyNavEffect(document.documentElement.dataset.navEffect === 'plain' ? resume : 'plain', true);
  };
  $('#hubNavMove', view).onclick = () =>
    applyNavEffect(document.documentElement.dataset.navEffect === 'full' ? 'ink' : 'full', true);
  const vfx = $('#hubVfx', view);
  if (vfx) {
    vfx.value = window.hubVfx?.level() || 'vivid';
    vfx.onchange = () => {
      const pad = $('.fx-pad', view);
      const r = pad.getBoundingClientRect();
      const visible = r.height && r.top >= 0 && r.bottom <= innerHeight;
      applyVfx(vfx.value, { user: true, el: visible ? pad : vfx });
    };
  }
  const motion = $('#motionMode', view);
  motion.value = document.documentElement.dataset.motion;
  const motionHelp = $('#motionHelp', view);
  if (motionHelp && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    motionHelp.textContent = '⚠️ 기기 OS의 "애니메이션 줄이기/배터리 절약"이 켜져 있어 모션이 제한됩니다.';
  }
  motion.onchange = () => {
    window.hubMotion.setMotion(motion.value);
    broadcastHubVisualsToFrames();
    try { localStorage.setItem('ach-motion', motion.value); }
    catch { toast('모션 설정을 저장하지 못해 현재 화면에만 적용합니다.'); }
    pushUiPrefs({ motion: motion.value });
  };
  const alertCue = $('#hubAlertCue', view);
  if (alertCue) {
    alertCue.value = window.hubVfx?.alertCue?.() || 'off';
    const combo = document.createElement('sakuga-select');
    combo.id = 'skAlertCue';
    combo.setAttribute('hub', '');
    combo.setAttribute('label', '알림음과 진동');
    combo.setAttribute('value', alertCue.value);
    combo.append(...Array.from(alertCue.options, o => o.cloneNode(true)));
    combo.onchange = () => applyAlertCue(combo.value, { user: true, el: combo });
    alertCue.after(combo);
    alertCue.onchange = () => applyAlertCue(alertCue.value, { user: true, el: alertCue });
  }
  const topAppSel = $('#hubTopRightApp', view);
  if (topAppSel) {
    topAppSel.value = window.__hubGetTopRightApp();
    api('/api/apps').then((res) => {
      if (!topAppSel.isConnected) return;
      const curTop = window.__hubGetTopRightApp();
      const list = Array.isArray(res?.apps) ? res.apps : [];
      const seen = new Set(['chbook', 'none']);
      for (const a of list) {
        if (!a?.id || seen.has(a.id)) continue;
        seen.add(a.id);
        const opt = document.createElement('option');
        opt.value = a.id;
        opt.textContent = a.name || a.id;
        topAppSel.appendChild(opt);
      }
      if (!seen.has(curTop)) {
        const opt = document.createElement('option');
        opt.value = curTop;
        opt.textContent = curTop;
        topAppSel.appendChild(opt);
      }
      topAppSel.value = curTop;
    }).catch(() => {});
    topAppSel.onchange = () => applyTopRightApp(topAppSel.value, { user: true, el: topAppSel });
  }
  const fxBar = $('#fxTestBar', view);
  if (fxBar) {
    const demo = document.createElement('div');
    demo.className = 'sk-compose-demo';
    demo.innerHTML = '<textarea rows="1" aria-label="입력 효과 시험" placeholder="전송 없이 입력 연습"></textarea><button class="ghost" type="button">전송 연습</button>';
    fxBar.querySelector('.fx-pad').after(demo);
    window.hubAscii?.samples(demo);
    const sample = demo.firstChild;
    demo.lastChild.onclick = () => {
      if (!sample.value.trim()) sample.value = '안녕하세요!';
      ChatFeed.clearSent(sample);
      sample.focus({preventScroll:true});
    };
    sample.onkeydown = e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        demo.lastChild.click();
      }
    };
    const pad = $('.fx-pad', fxBar);
    let last = null, drew = false;
    pad.onpointerdown = e => {
      if (e.button !== 0 || !e.isPrimary || !window.hubStyleFx?.enabled()) return;
      drew = false;
      pad.setPointerCapture(e.pointerId);
      last = e;
    };
    pad.onpointermove = e => {
      if (!last || !pad.hasPointerCapture(e.pointerId) || !window.hubStyleFx?.enabled()) return;
      const rect = pad.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
        pad.releasePointerCapture(e.pointerId);
        return;
      }
      const dx = e.clientX - last.clientX, dy = e.clientY - last.clientY;
      if (Math.hypot(dx,dy) < 10 || e.timeStamp-last.timeStamp < 48) return;
      drew = true;
      const soft = hubVfx.level() === 'subtle';
      if (isMatrix()) window.hubAscii.trail(pad,e);
      else if (isNeural()) window.hubNeuralFx.trail(pad,e);
      else SakugaFX.windRibbon(last.pageX,last.pageY,{
        ang:Math.atan2(dy,dx),len:soft ? 24 : 44,thick:soft ? 2 : 4,curl:.32,life:.28
      });
      last = e;
    };
    pad.onlostpointercapture = () => { last = null; };
    pad.onclick = e => {
      if (drew && e.detail) return;
      if (window.hubStyleFx?.enabled()) hubVfx.burstEl(pad,'send',e);
    };
    const samples = $('.sk-samples', fxBar);
    const picker = $('select', samples);
    const stage = $('[data-sk-stage]', samples);
    const names = {
      toggle:'스위치', button:'기본 버튼', secondary:'보조 버튼', 'agent-status':'AI 작업 상태',
      composer:'메시지 작성', input:'입력창', checkbox:'체크박스', radio:'라디오 버튼',
      select:'선택 메뉴', slider:'슬라이더', segmented:'분할 선택', tabs:'탭', progress:'진행률',
      command:'명령 팔레트', copy:'복사', dropzone:'드롭 영역', 'pull-refresh':'세션 새로고침',
      'swipe-deck':'카드 넘기기', accordion:'아코디언', dialog:'대화상자', popover:'팝오버',
      toast:'알림', 'notify-stack':'알림 모음', tooltip:'도움말', sortable:'드래그 정렬',
      'hold-button':'길게 누르기', stepper:'숫자 증감', dial:'다이얼', otp:'인증 번호 예제',
      rating:'평점', 'star-rating':'별점',
    };
    const effects = {"fx-blast":"폭발 연기","fx-blastInk":"잉크 폭발과 파편","fx-blastCloud":"뭉게구름과 연기 고리","fx-groundSlamSmoke":"지면 폭발","fx-smokePlume":"연기 기둥","fx-smokeRingWisp":"연기 고리","fx-puff":"뭉게 연기","fx-brakeDust":"제동 먼지","fx-mechaExhaust":"기계 배기","fx-dialBackfire":"역화","fx-burst":"충격파","fx-inkBurst":"잉크 폭발","fx-impactFlash":"섬광","fx-impactRays":"충격 광선","fx-shards":"파편","fx-yutaponCubes":"입체 조각","fx-pebble":"돌 튀기","fx-starNova":"별 폭발","fx-ignitionFlare":"점화","fx-animeBolt":"애니 번개","fx-kutsunaBolt":"갈래 번개","fx-auraSwirl":"회전 오라","fx-beamJet":"빔 분사","fx-kira":"반짝임","fx-ring":"타원 고리","fx-donut":"도넛 고리","fx-liquidBurst":"물기둥","fx-splash":"물방울","fx-splashCrown":"왕관 물보라","fx-windRibbon":"바람 리본","fx-windSpear":"바람 창","fx-capeVortex":"회오리","fx-afterimageDash":"질주 잔상","fx-afterimageRoll":"숫자 잔상","fx-smearTrail":"번진 궤적","fx-itanoContrail":"비행 궤적","fx-zipTail":"상승 꼬리","fx-dialogZipDismiss":"닫기 궤적","fx-wob":"흔들림","fx-scrollUnfurl":"두루마리 펼침","fx-scrollRollShut":"두루마리 접기","fx-slash":"사선 베기","fx-slashWrap":"감싸는 베기","fx-seamSlash":"수평 베기","fx-zSlash":"Z자 베기","fx-dryBrushFangs":"거친 붓질","fx-lines":"속도선","fx-ticks":"강조선","fx-focusLines":"집중선","fx-suctionLines":"흡입선","fx-sfx":"만화 효과음"};
    for (const [label, options] of [['이펙트',effects],['컴포넌트',names]]) {
      const group = document.createElement('optgroup');
      group.label = label;
      for (const [value,title] of Object.entries(options)) group.append(new Option(title,value));
      picker.append(group);
    }
    Object.assign(names,effects);
    const destinations = {
      'fx-groundSlamSmoke': '새 터미널 버튼',
      'fx-smokeRingWisp': '토스트·더보기·슬래시 메뉴',
      'fx-puff': '텍스트 입력·SMART 진행',
      'fx-mechaExhaust': '예제 전용 · 대형 장치 가동 후보',
      'fx-dialBackfire': '예제 전용 · 다이얼 조작 후보',
      'fx-burst': '기본 작업 버튼',
      'fx-shards': '체크박스 선택',
      'fx-yutaponCubes': '파일 드롭',
      'fx-kutsunaBolt': '오류 알림',
      'fx-auraSwirl': '승인·입력 대기',
      'fx-kira': '작업 완료·파일 첨부',
      'fx-ring': '단일 항목 선택',
      'fx-liquidBurst': '모바일 새로고침',
      'fx-afterimageRoll': '호출 설정 숫자 변경',
      'fx-slash': '전송 버튼·체크박스',
      'fx-seamSlash': '선택 상자',
      'fx-ticks': '일반 클릭·약한 효과',
      'fx-focusLines': '명령 팔레트 열기',
      'fx-sfx': '만화 효과음 글자',
      'fx-blast': '새 터미널 열기',
      'fx-ignitionFlare': '실패한 전송·첨부·검토 재시도',
      'fx-brakeDust': '실행 중단',
      'fx-animeBolt': '메시지에서 대화 분기',
      'fx-impactFlash': '메시지·코드·터미널 복사',
      'fx-smearTrail': '메시지 인용',
      'fx-dryBrushFangs': '메시지 편집 시작',
      'fx-zSlash': '파일 변경 내역 열기',
      'fx-scrollUnfurl': '이전 메시지 더 보기',
      'fx-suctionLines': '인용·명령 칩 해제',
      'fx-blastCloud': '첨부 해제',
      'fx-slashWrap': '작업 파일·산출물 열기',
      'fx-capeVortex': '파일·미리보기·기억 새로고침',
      'fx-donut': '음성 입력 전환',
      'fx-zipTail': '최신 답변으로 이동',
      'fx-itanoContrail': '고정 메시지·부모 세션 이동',
      'fx-dialogZipDismiss': '서랍·분기 대화상자 닫기',
      'fx-starNova': '즐겨찾기 전환',
      'fx-windSpear': '캘린더 이전·다음 구간',
      'fx-impactRays': '오늘 날짜로 이동',
      'fx-blastInk': '캘린더 일정 추가 열기',
      'fx-inkBurst': '할 일 추가 열기',
      'fx-pebble': '일정·날짜 선택',
      'fx-scrollRollShut': '사이드바 접기',
      'fx-windRibbon': '목록 펼치기 · 메시지 되돌리기',
      'fx-splashCrown': '통합 이벤트 인박스',
      'fx-beamJet': '멀티 세션 관제',
      'fx-afterimageDash': '세션 전환',
      'fx-lines': '추천 칩·슬래시 명령',
      'fx-wob': '홈 통계 카드',
      'fx-smokePlume': '터미널 출력 표시 전환',
      'fx-splash': '표시 옵션·캘린더 연동 메뉴',
      'toggle': 'SMART · 만화적 표현 · 화면 이동 스위치',
      'button': 'AI 간 호출 · 정책 저장',
      'secondary': '프로젝트 기억 · 용량 새로고침',
      'agent-status': 'AI 응답 상태',
      'composer': '대화 입력 영역',
      'input': '검색·텍스트 입력',
      'checkbox': 'AI 간 호출 · 사용할 AI',
      'radio': '단일 선택 버튼',
      'select': '알림음과 진동 드롭다운',
      'slider': '패널 폭 조절',
      'segmented': 'AI 간 호출 권한 · 세션 실행 화면',
      'tabs': '화면 전환 탭',
      'progress': '프로젝트 카드 완료율',
      'command': '빠른 이동 및 검색',
      'copy': '메시지·코드 복사',
      'dropzone': '파일 변환기 · 파일 선택과 드롭',
      'pull-refresh': '모바일 세션 새로고침',
      'swipe-deck': '모바일 메시지 밀기',
      'accordion': '접이식 정보',
      'dialog': '대화상자와 서랍',
      'popover': '추가 작업·슬래시 메뉴',
      'toast': '단일 상태 알림',
      'notify-stack': '알림 여러 개',
      'tooltip': '세션 도움말·코드 미리보기',
      'sortable': '사이드바 세션·그룹 정렬',
      'hold-button': '파일 링크 길게 누르기',
      'stepper': 'AI 호출 한도 증감',
      'dial': '홈 · GPU 목록 · 장치 상세의 사용률 계기판 (RPM)',
      'otp': 'Delta Hub 인증번호',
      'rating': '스킬 평가 품질 점수',
      'star-rating': '프로젝트 코드 건강도 점수',
    };
    const live = new Set(['toggle','button','secondary','checkbox','segmented','agent-status','select','progress','dropzone','stepper','dial','rating','star-rating']);
    const usage = key => key.startsWith('fx-') ? destinations[key]
      : (live.has(key) ? '실제 컴포넌트' : '허브 기본 UI') + ' · ' + destinations[key];
    const search = $('#skSearch', samples);
    search.placeholder = '적용 위치 검색 · 실제 컴포넌트 ' + live.size + '개 · 허브 기본 UI ' + (picker.length - Object.keys(effects).length - live.size) + '개';
    const steps = [...samples.querySelectorAll('[data-step]')];
    const groups = [...picker.children];
    let timer;
    function move(delta) {
      if (timer) return filterSamples();
      if (!picker.length) return;
      picker.selectedIndex = (picker.selectedIndex + delta + picker.length) % picker.length;
      picker.onchange();
    }
    for (const button of steps) button.onclick = () => move(Number(button.dataset.step));
    function filterSamples() {
      clearTimeout(timer);
      timer = null;
      const query = search.value.trim().replace(/\s+/g,'').toLowerCase();
      const before = picker.value;
      const filtered = groups.map(group => {
        const copy = group.cloneNode(false);
        for (const opt of group.children) {
          const label = [group.label, opt.text, opt.value, usage(opt.value)].join(' ');
          if (label.replace(/\s+/g,'').toLowerCase().includes(query)) copy.append(opt.cloneNode(true));
        }
        return copy;
      }).filter(group => group.children.length);
      picker.replaceChildren(...filtered);
      if ([...picker.options].some(o=>o.value===before)) picker.value=before;
      picker.disabled = !picker.length;
      for (const button of steps) button.disabled = picker.length < 2;
      picker.onchange();
    }
    search.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(filterSamples, 150);
    };
    search.onkeydown = event => {
      if (event.isComposing) return;
      if (event.key === 'Escape' && search.value) {
        event.preventDefault();
        event.stopPropagation();
        search.value = '';
        filterSamples();
      } else if (['Enter','ArrowUp','ArrowDown'].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Enter') filterSamples();
        else move(event.key === 'ArrowDown' ? 1 : -1);
      }
    };
    samples.ontoggle = picker.onchange = () => {
      stage.replaceChildren();
      if (!picker.length) {
        $('#skMatch',samples).textContent = '검색 결과가 없습니다. 다른 단어를 입력하세요.';
        return;
      }
      const match = usage(picker.value) || '';
      $('#skMatch',samples).textContent = match.startsWith('예제 전용') ? match : '적용 위치 · ' + match;
      if (!samples.open || !Object.hasOwn(names, picker.value) || !window.hubSakuga?.enabled()) return;
      // The demos own their keyboard shortcuts and local state, never the Hub document.
      const frame = document.createElement('iframe');
      frame.title = 'Sakuga VFX · ' + names[picker.value];
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.srcdoc = `<!doctype html><meta charset="utf-8"><style>
        body{margin:0;display:grid;place-items:center;min-height:100vh;overflow-x:hidden}
        main{display:grid;place-items:center}canvas.sakuga-fx{filter:grayscale(1)}
        </style><main></main><script src="sakuga-core.js"></script><script src="sakuga-controls.js"></script>
        <script src="sakuga-preview.js" data-sample="${picker.value}"></script>`;
      stage.append(frame);
    };
    fxBar.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('[data-fx-test]');
      if (!btn) return;
      e.stopPropagation();
      if (btn.dataset.fxTest === 'splash') {
        window.playHubSplash?.(true);
        return;
      }
      if ((isMatrix() || isNeural()) && btn.dataset.fxTest === 'send') return demo.lastChild.click();
      window.hubVfx?.notify?.(btn.dataset.fxTest, btn);
    });
  }
  const staleSel = $('#sideStaleDays', view);
  if (staleSel) {
    let savedDays = '14';
    try {
      const raw = localStorage.getItem('ach-side-stale-days');
      if (raw !== null && ['0', '7', '14', '30'].includes(raw)) savedDays = raw;
    } catch {}
    staleSel.value = savedDays;
    staleSel.onchange = () => {
      try { localStorage.setItem('ach-side-stale-days', staleSel.value); } catch {}
      pushUiPrefs({ sideStaleDays: Number(staleSel.value) });
      renderSide();
      toast(staleSel.value === '0' ? '장기 미사용 자동 분류를 껐습니다.' : `장기 미사용 기준을 ${staleSel.value}일로 변경했습니다.`);
    };
  }
  const dormantSel = $('#dormantHours', view);
  if (dormantSel) {
    dormantSel.value = String(typeof dormantHoursSetting === 'function' ? dormantHoursSetting() : 1);
    dormantSel.onchange = () => {
      const h = Math.min(24, Math.max(1, Math.floor(Number(dormantSel.value) || 1)));
      dormantSel.value = String(h);
      try { localStorage.setItem('ach-dormant-hours', String(h)); } catch {}
      pushUiPrefs({ dormantHours: h });
      renderSide();
      toast(`유휴 세션 기준을 ${h}시간으로 변경했습니다.`);
    };
  }
  const budgetSel = $('#dailyTokenBudget', view);
  if (budgetSel) {
    let savedBudget = '0';
    try {
      const raw = localStorage.getItem('ach-daily-token-budget');
      if (raw !== null && ['0', '1000000', '5000000', '10000000', '30000000'].includes(raw)) savedBudget = raw;
    } catch {}
    budgetSel.value = savedBudget;
    budgetSel.onchange = () => {
      try { localStorage.setItem('ach-daily-token-budget', budgetSel.value); } catch {}
      pushUiPrefs({ dailyTokenBudget: Number(budgetSel.value) });
      toast(budgetSel.value === '0' ? '일일 토큰 예산 알림을 껐습니다.' : `일일 토큰 예산 기준을 ${Number(budgetSel.value).toLocaleString()} 토큰으로 저장했습니다.`);
    };
  }
  const localSlot = $('[data-local-server-settings]', view);
  if (typeof mountLocalServerSettings === 'function') void mountLocalServerSettings(localSlot);
  if(focusSection==='chbook')$('#settingsCHBookGroup',view)?.scrollIntoView({block:'start'});
  if (focusSection === 'local-llm') $('#settingsLocalLlm', view)?.scrollIntoView({ block: 'start' });
  if (focusSection === 'hub-update') $('#settingsHubUpdateGroup', view)?.scrollIntoView({ block: 'start' });
  const updSlot = $('#hubUpdateSettingsSlot', view);
  if (updSlot && typeof window.mountHubUpdateSettings === 'function') {
    window.mountHubUpdateSettings(updSlot, $('#hubUpdateBadgeSlot', view));
  }
  const opSlot = $('#operatorSettingsSlot', view);
  if (opSlot && typeof window.mountOperatorSettings === 'function') {
    window.mountOperatorSettings(opSlot).then(() => {
      if (focusSection === 'operator' && opSlot.isConnected) {
        $('#settingsOperatorGroup', view)?.scrollIntoView({ block: 'start' });
      }
    }).catch(error => { if (opSlot.isConnected) { opSlot.textContent = error.message; $('#opStatusBadgeSlot',view).textContent = '확인 필요'; } });
  }
  const delForm = $('#delegationSettings', view);
  if (delForm) {
    let curDelMode = 'confirm';
    const modeLabels = { off: '끄기', confirm: '승인 후 실행', auto: '자동 허용' };
    const modeTone = { off: '', confirm: 'warn', auto: 'ok' };
    const previewPolicy = () => {
      const targets = [];
      for (const option of delForm.querySelectorAll('[name=delAgent]')) {
        const select = delForm.querySelector(`[data-del-acc="${option.value}"]`);
        select.closest('.settings-ai-row').hidden = !option.checked;
        if (option.checked) targets.push(option.parentNode.textContent.trim() + ' · ' + (select.selectedOptions[0]?.textContent || '자동 / 기본'));
      }
      const apiNames = [...delForm.querySelectorAll('[name=delApiTarget]:checked')].map(x=>x.parentNode.textContent.trim());
      const mode = modeLabels[curDelMode];
      const limit = `세션 ${$('#delMaxSess',delForm).value || '–'}회 · 하루 ${$('#delMaxDay',delForm).value || '–'}회`;
      const scope = !targets.length ? '선택한 CLI가 없어 AI의 CLI 호출이 차단됩니다.' : '현재 AI → ' + targets.join(' / ');
      const lines = [scope, (curDelMode === 'off' ? '직접 @호출만 가능' : mode) + ' · ' + limit];
      if (apiNames.length) lines.push('/after API → ' + apiNames.join(' / '));
      $('#delPreview',delForm).textContent = lines.join('\n');
    };
    delForm.oninput = previewPolicy;
    delForm.onchange = previewPolicy;
    const paintDelMode = (m) => {

      curDelMode = ['off', 'confirm', 'auto'].includes(m) ? m : 'confirm';
      for (const b of delForm.querySelectorAll('[data-del-mode]')) {
        b.classList.toggle('on', b.dataset.delMode === curDelMode);
        b.setAttribute('role','radio');
        const current = b.dataset.delMode === curDelMode;
        b.setAttribute('aria-checked', String(current));
        b.tabIndex = current ? 0 : -1;
      }
      previewPolicy();
      const badge = $('#delModeBadge', view);
      if (badge) {
        badge.textContent = modeLabels[curDelMode] || curDelMode;
        badge.className = `badge ${modeTone[curDelMode] || ''}`.trim();
      }
    };
    delForm.querySelectorAll('[data-del-mode]').forEach((b) => {
      b.onclick = () => paintDelMode(b.dataset.delMode);
      b.onkeydown = event => {
        const step = {ArrowRight:1, ArrowDown:1, ArrowLeft:-1, ArrowUp:-1}[event.key];
        if (!step) return;
        event.preventDefault();
        const modes = [...delForm.querySelectorAll('[data-del-mode]')];
        const next = modes[(modes.indexOf(b) + step + modes.length) % modes.length];
        next.click();
        next.focus();
      };
    });
    const save = $('#delSaveBtn',delForm);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn-sm';
    retry.textContent = '다시 시도';
    save.after(retry);
    function loadPolicy() {
      save.disabled = retry.hidden = true;
      for (const control of delForm.querySelectorAll('select,input,[data-del-mode]')) control.disabled = true;
      $('#delStatus',delForm).textContent = '';
      $('#delModeBadge',view).textContent = '불러오는 중…';
      return Promise.all([
        api('/api/delegation/config',{requireOk:true}),
        api('/api/local-llm/servers').catch(() => null),
        window.HUB_DIRECT_CLI?.getCandidates ? window.HUB_DIRECT_CLI.getCandidates().catch(() => []) : Promise.resolve([]),
        window.HUB_DIRECT_CLI?.getCliOptions ? window.HUB_DIRECT_CLI.getCliOptions().catch(() => ({})) : Promise.resolve({}),
      ]).then(([r, local, cands, cliOpts]) => {
        const c = r?.config;
        if (!delForm.isConnected) return;
        if (!c) throw Error('설정을 불러오지 못했습니다.');
        const apiTargets = $('[data-del-api-targets]', delForm);
        apiTargets.replaceChildren();
        apiTargets.dataset.loaded = local ? '1' : '';
        const selected = new Set((c.afterApi || []).map(item => JSON.stringify([item.serverId, item.model])));
        for (const server of local?.servers || []) for (const model of server.models || []) {
          const label = document.createElement('label');
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.name = 'delApiTarget';
          checkbox.value = JSON.stringify([server.id, model]);
          checkbox.checked = selected.has(checkbox.value);
          label.append(checkbox, document.createTextNode(` ${server.label || server.id} · ${model}`));
          apiTargets.append(label, document.createElement('br'));
        }
        $('[data-del-api]', delForm).hidden = !apiTargets.childElementCount;
        window.__hubDelegationConfig = c;
        paintDelMode(c.mode);
        const allowed = new Set(c.allowedAgents || []);
        delForm.querySelectorAll('input[name="delAgent"]').forEach((chk) => { chk.checked = allowed.has(chk.value); });
        const ms = $('#delMaxSess', delForm); if (ms) ms.value = String(c.maxCallsPerSession ?? 3);
        const md = $('#delMaxDay', delForm); if (md) md.value = String(c.maxCallsPerDay ?? 30);
        const rd = $('#delRedact', delForm); if (rd) rd.checked = c.redactSecrets !== false;
        const accs = c.accounts || {};
        const mods = c.models || {};
        const effs = c.efforts || {};
        for (const ag of ['claude', 'codex', 'agy', 'gflow']) {
          const aEl = delForm.querySelector(`[data-del-acc="${ag}"]`);
          if (aEl && window.HUB_DIRECT_CLI?.buildAccountOptionsHTML) {
            const curA = accs[ag] || 'auto';
            aEl.innerHTML = window.HUB_DIRECT_CLI.buildAccountOptionsHTML(ag, cands || [], curA);
            aEl.value = curA;
            if (aEl.selectedIndex < 0) aEl.add(new Option('저장된 설정', curA, true, true));
          }
          const mEl = delForm.querySelector(`[data-del-model="${ag}"]`);
          if (mEl && window.HUB_DIRECT_CLI?.buildModelOptionsHTML) {
            const curM = mods[ag] || '';
            mEl.innerHTML = window.HUB_DIRECT_CLI.buildModelOptionsHTML(ag, cliOpts || {}, curM);
            mEl.value = curM;
            if (mEl.selectedIndex < 0 && curM) mEl.add(new Option(curM,curM,true,true));
          }
          const eEl = delForm.querySelector(`[data-del-effort="${ag}"]`);
          if (eEl && window.HUB_DIRECT_CLI?.buildEffortOptionsHTML) {
            const curE = effs[ag] || (ag === 'gflow' ? '16:9' : 'medium');
            eEl.innerHTML = window.HUB_DIRECT_CLI.buildEffortOptionsHTML(curE, ag, cliOpts || {});
            eEl.value = curE;
            if (eEl.selectedIndex < 0) eEl.add(new Option(curE, curE, true, true));
          }
        }
        for (const control of delForm.querySelectorAll('select,input,[data-del-mode]')) control.disabled = false;
        previewPolicy();
        save.disabled = false;
      }).catch(() => {
        retry.hidden = false;
        $('#delStatus',delForm).textContent = '설정을 불러오지 못했습니다.';
        const badge = $('#delModeBadge',delForm.parentElement);
        if (badge) badge.textContent = '연결 확인';
      });
    }
    retry.onclick = loadPolicy;
    void loadPolicy();
    delForm.onsubmit = async (ev) => {
      ev.preventDefault();
      if (save.disabled) return;
      const allowedAgents = [...delForm.querySelectorAll('input[name="delAgent"]:checked')].map((x) => x.value);
      const stEl = $('#delStatus', delForm);
      const afterApi = [...delForm.querySelectorAll('input[name="delApiTarget"]:checked')].map(input => {
        const [serverId, model] = JSON.parse(input.value);
        return { serverId, model };
      });
      if (afterApi.length > 8) { stEl.textContent = 'API 검토 모델은 최대 8개까지 선택할 수 있습니다.'; return; }
      const accounts = {}, models = {}, efforts = {};
      for (const ag of ['claude', 'codex', 'agy', 'gflow']) {
        const av = delForm.querySelector(`[data-del-acc="${ag}"]`)?.value || '';
        accounts[ag] = av === 'auto' ? '' : av;
        models[ag] = delForm.querySelector(`[data-del-model="${ag}"]`)?.value || '';
        efforts[ag] = delForm.querySelector(`[data-del-effort="${ag}"]`)?.value || '';
      }
      save.disabled = true;
      try {
        const res = await api('/api/delegation/config', {
          method: 'POST', requireOk:true,
          body: {
            mode: curDelMode,
            allowedAgents,
            ...($('[data-del-api-targets]', delForm).dataset.loaded ? { afterApi } : {}),
            maxCallsPerSession: Number($('#delMaxSess', delForm)?.value || 3),
            maxCallsPerDay: Number($('#delMaxDay', delForm)?.value || 30),
            redactSecrets: !!$('#delRedact', delForm)?.checked,
            accounts,
            models,
            efforts,
          },
        });
        if (!res?.config) throw Error('설정을 저장하지 못했습니다.');
        if (delForm.isConnected) {
          window.__hubDelegationConfig = res.config;
          if (window.HUB_DIRECT_CLI?.setPref) {
            for (const ag of ['claude', 'codex', 'agy', 'gflow']) {
              window.HUB_DIRECT_CLI.setPref(ag, {
                account: res.config.accounts?.[ag] || 'auto',
                model: res.config.models?.[ag] || '',
                ...(res.config.efforts?.[ag] ? { effort: res.config.efforts[ag] } : {}),
              });
            }
          }
          paintDelMode(res.config.mode);
          save.closest('sakuga-button')?.done?.();
        }
        if (stEl) stEl.textContent = '저장했습니다.';
        toast('AI 간 호출 정책을 저장했습니다');
      } catch (er) {
        if (stEl) stEl.textContent = er.message || '저장 실패';
        toast(er.message || '저장 실패', 4000, 'danger');
      } finally { save.disabled = false; }
    };
  }
  if(typeof setupCatalogAdapter==='function')setupCatalogAdapter($('#catalogAdapter',view));
  const chbForm = $('#chbookSettings', view);
  if (chbForm) {
    const badge = $('#chbIdBadge', view);
    const kind=$('#chbAdapter',chbForm),routes=$('#chbRoutes',chbForm);
    const fields=[...routes.querySelectorAll('input')];
    const refreshBoardGuide=typeof adapterGuide==='function'&&adapterGuide(chbForm,kind);
    kind.onchange=()=>{routes.hidden=kind.value!=='custom';if(refreshBoardGuide)refreshBoardGuide()};
    kind.disabled=true;
    const nameIn = $('#chbName', chbForm);
    const openLink = $('#chbOpenLink', chbForm);
    const statusEl = $('#chbStatus', chbForm);
    const pingBtn = $('#chbPing', chbForm);
    $('#chbRelay',chbForm).onclick=()=>window.openCHBookRelayDrawer({boardUrl:$('#chbUrl',chbForm).defaultValue});
    const syncVaultBtn = $('#chbSyncVault', chbForm);
    const targets = {claude:'Claude',codex:'Codex',agy:'Antigravity'};
    const syncLine = $('#chbScope', chbForm);
    const describeSync = (state, report) => {
      const applied = report?.clis || state?.lastSyncSummary || {};
      const when = state?.lastSyncAt || (report?.clis ? Date.now() : null);
      syncLine.textContent = (when ? '최근 공통 적용 · ' + new Date(when).toLocaleString(uiLocale()) : '공통 적용 기록 미확인') +
        '\n' + Object.keys(targets).map(k => targets[k] + (applied[k] ? ' ✓' : ' · 확인 전')).join(' / ');
    };
    describeSync();
    const syncChbookToAgents = async () => {
      const result = await api('/api/vault/sync', { method:'POST',body:{clis:Object.keys(targets),refreshBundled:true},requireOk:true });
      if (result.ok) describeSync(result.state, result.report);
      return result;
    };
    const disclosure = $('#sgCHBook button',view);
    let loaded = false;
    const readSync = async () => {
      if (loaded || disclosure.getAttribute('aria-expanded') !== 'true') return;
      loaded = true;
      try {
        const state = await api('/api/vault',{requireOk:true});
        if (chbForm.isConnected && !syncVaultBtn.disabled) describeSync(state);
      } catch { loaded = false; }
    };
    disclosure.addEventListener('click',readSync);
    readSync();
    const nameInfo = $('#chbSavedName',chbForm);
    let savedName = '';
    nameIn.oninput = () => { nameInfo.textContent = (savedName ? '저장됨 · ' + savedName : '미설정') + (savedName !== nameIn.value.trim() ? ' · 변경사항 저장 전' : ''); };
    const paintChb = (d) => {
      if (!d || !chbForm.isConnected) return;
      if (badge) {
        badge.textContent = !d.url ? '미연결' : d.synced ? '연결됨' : d.syncError ? '연결 확인' : d.displayName ? '등록됨' : '미설정';
        badge.title = d.hubId || '';
      }
      kind.disabled=false;
      kind.value=d.adapter?.kind||'chbook';
      for(const f of fields)f.value=d.adapter?.[f.name]||f.defaultValue;
      kind.onchange();
      const address=$('#chbUrl',chbForm);
      if(address.value===address.defaultValue)address.value=d.url||'';
      address.defaultValue=d.url||'';
      pingBtn.disabled=!d.url;
      savedName = d.displayName || '';
      if (nameIn.value === nameIn.defaultValue) nameIn.value = savedName;
      nameIn.defaultValue = savedName;
      nameIn.oninput();
      if (d.launchUrl) { openLink.href = d.launchUrl; openLink.hidden = false; }
      else openLink.hidden = true;
      if (d.synced) statusEl.textContent = 'CHBook 서버와 연결되었습니다.';
      else if (d.syncError) statusEl.textContent = `연결 확인 필요: ${d.syncError}`;
      else statusEl.textContent = !d.url ? '게시판 주소를 입력해 연결하세요.' : d.displayName ? '접속 확인 버튼으로 서버 연결 상태를 확인할 수 있습니다.' : '접속 명칭을 입력하고 저장하세요.';
    };
    api('/api/chbook/config').then(paintChb).catch((e) => { if (statusEl) statusEl.textContent = e.message; });
    const settings=()=>({url:$('#chbUrl',chbForm).value.trim(),
      adapter:{kind:kind.value,...Object.fromEntries(fields.map(f=>[f.name,f.value.trim()]))}});
    const preview=$('#chbPreview',chbForm);
    const saveBoard=$('#chbSave',chbForm);
    const summary=document.createElement('div');
    summary.className='ums';
    summary.setAttribute('role','status');
    summary.style.cssText='white-space:pre-line;overflow-wrap:anywhere';
    preview.closest('.row').parentElement.after(summary);
    let version=0;
    const invalidate=()=>{version++;summary.textContent=''};
    chbForm.addEventListener('input',invalidate);
    kind.addEventListener('change',invalidate);
    preview.onclick=async()=>{
      const data=settings(), current=++version;
      if(!data.url){summary.textContent='게시판 주소를 입력하세요.';return}
      preview.disabled=true;
      summary.textContent='입력한 주소의 글을 확인 중…';
      try{
        const r=await api('/api/chbook/preview',{method:'POST',body:data,requireOk:true});
        if(version!==current)return;
        summary.textContent=r.channels.map(c=>(c.channel==='env-issues'?'환경 이슈':'에이전트 라운지')+
          ' '+c.count+'건'+(c.skipped?' · 제외 '+c.skipped+'건':'')+(c.titles.length?'\n'+c.titles.join(' · '):'')).join('\n')+
          '\n저장하면 이 게시판을 사용합니다. 이전 서버의 글과 앱 릴레이 연결은 유지됩니다.';
      }catch(e){if(version===current)summary.textContent=e.message}
      finally{preview.disabled=false}
    };
    chbForm.onsubmit = async (ev) => {
      ev.preventDefault();
      if(kind.disabled||saveBoard.disabled)return;
      const data=settings(), old=$('#chbUrl',chbForm).defaultValue;
      if(old && old!==data.url && !await confirmHubMessage(data.url?
        '게시판 주소를 변경할까요? 이전 글은 기존 서버에 남고 릴레이 주소는 변경되지 않습니다.':
        '게시판 연결을 해제할까요? 서버의 글은 유지됩니다.'))return;
      if(JSON.stringify(data)!==JSON.stringify(settings()))return;
      const saving=[saveBoard,kind,nameIn,$('#chbUrl',chbForm),preview,...fields];
      saving.forEach(el=>el.disabled=true);
      invalidate();
      statusEl.textContent = '저장 중…';
      try {
        const r = await api('/api/chbook/config', {
          method: 'POST',
          requireOk: true,
          body:{...data,displayName:nameIn.value,verifyConnection:true},
        });
        paintChb(r);
        toast(r.url?'CHBook 연결 설정을 저장했습니다.':'CHBook 연결을 해제했습니다.');
      } catch (err) { statusEl.textContent = err.message; }
      finally{saving.forEach(el=>el.disabled=false)}
    };
    pingBtn.onclick = async () => {
      pingBtn.disabled = true;
      statusEl.textContent = 'CHBook 서버 접속 가능 여부 확인 중…';
      try {
        const r = await api('/api/chbook/ping', { method: 'POST', body: {} });
        if (r?.ok) {
          statusEl.textContent = `접속 가능 (정상 · ${r.latencyMs}ms)`;
          toast(`CHBook 접속 정상 (${r.latencyMs}ms)`);
        } else {
          statusEl.textContent = `접속 불가: ${r?.error || `HTTP ${r?.status || 0}`}`;
          toast('CHBook 서버에 연결할 수 없습니다', 5000, 'danger');
        }
      } catch (err) { statusEl.textContent = `접속 불가: ${err.message}`; }
      finally { if (pingBtn.isConnected) pingBtn.disabled = false; }
    };
    if (syncVaultBtn) {
      syncVaultBtn.onclick = async () => {
        syncVaultBtn.disabled = true;
        statusEl.textContent = 'Claude · Codex · Antigravity 공통 모듈에 CHBook 스킬/하네스 적용 중…';
        try {
          const r = await syncChbookToAgents();
          if (r?.ok) {
            statusEl.textContent = '공통 자원 적용을 마쳤습니다. 대상별 결과는 공통 자원에서 확인하세요.';
            toast('에이전트 공통 모듈에 CHBook을 적용했습니다');
          } else {
            statusEl.textContent = `공통 적용 실패: ${r?.error || '알 수 없는 오류'}`;
            toast('에이전트 공통 모듈 적용에 실패했습니다', 5000, 'danger');
          }
        } catch (err) {
          statusEl.textContent = `공통 적용 실패: ${err.message}`;
          toast('에이전트 공통 모듈 적용에 실패했습니다', 5000, 'danger');
        } finally {
          if (syncVaultBtn.isConnected) syncVaultBtn.disabled = false;
        }
      };
    }
  }
  const font = $('#hubFont', view);
  const shortcutShell = $('#terminalShortcutShell', view);
  shortcutShell.value = terminalShortcutShell();
  shortcutShell.onchange = () => {
    try { localStorage.setItem(terminalShortcutPreference, shortcutShell.value); }
    catch { shortcutShell.value = terminalShortcutShell(); }
  };
  const searchForm = $('#everythingSettings', view);
  if (searchForm) {
    const input = $('#everythingExe', searchForm);
    const button = $('button[type="submit"]', searchForm);
    const findButton = $('[data-everything-find]', searchForm);
    const download = $('[data-everything-download]', searchForm);
    const official = $('[data-everything-official]', searchForm);
    const status = $('[data-everything-status]', searchForm);
    const lock = busy => { input.disabled = button.disabled = findButton.disabled = download.disabled = busy; };
    const badge = $('[data-find-badge]', view);
    const inspect = async initial => {
      lock(true);
      download.hidden = official.hidden = true;
      status.textContent = 'Everything 실행 상태를 확인하는 중…';
      try {
        const result = await api('/api/code/search-settings?discover=1', { requireOk: true });
        if (initial) input.value = result.executable || '';
        badge.textContent = result.executable ? '경로 저장됨' : '기본 검색';
        if (!result.desktop) status.textContent = 'Hub 서버를 다시 시작하면 자동 찾기를 사용할 수 있습니다.';
        else if (result.desktop.running === null) status.textContent = 'Everything 실행 상태를 확인하지 못했습니다. 다시 찾아보세요.';
        else if (!result.desktop.running && result.desktop.executable) status.textContent = 'Everything이 설치되어 있습니다. Everything을 실행한 뒤 다시 찾으세요.';
        else if (!result.desktop.running) {
          status.textContent = 'Everything 본체를 찾지 못했습니다. Everything을 설치하거나 실행한 뒤 다시 찾으세요.';
          official.hidden = false;
        } else if (result.candidate) {
          if (!initial || !input.value) input.value = result.candidate;
          badge.textContent = input.value === result.executable ? '경로 저장됨' : '자동 감지';
          status.textContent = 'Everything이 실행 중입니다. 저장하면 연결을 확인합니다.';
        } else {
          status.textContent = 'Everything이 실행 중입니다. es.exe를 내려받거나 경로를 직접 입력할 수 있습니다.';
          download.hidden = !result.canDownload;
          official.hidden = result.canDownload;
        }
      } catch (error) { status.textContent = error.message; badge.textContent = '확인 필요'; }
      finally { lock(false); }
    };
    input.oninput = () => { badge.textContent = '저장 전'; status.textContent = input.value ? '저장하면 연결을 확인합니다.' : '저장하면 기본 검색을 사용합니다.'; };
    findButton.onclick = () => inspect(false);
    download.onclick = async () => {
      lock(true);
      status.textContent = '공식 es.exe를 내려받는 중…';
      try {
        const result = await api('/api/code/search-settings', { method: 'POST', body: { action: 'download' }, requireOk: true });
        if (!result.candidate) throw new Error('Hub 서버를 다시 시작하면 자동 찾기를 사용할 수 있습니다.');
        input.value = result.candidate;
        download.hidden = true;
        status.textContent = 'es.exe 준비가 끝났습니다. 저장하면 연결을 확인합니다.';
      } catch (error) { status.textContent = error.message; official.hidden = false; }
      finally { lock(false); }
    };
    inspect(true);
    searchForm.onsubmit = async (event) => {
      event.preventDefault();
      lock(true);
      try {
        const settings = await api('/api/code/search-settings', { method: 'POST', body: { executable: input.value }, requireOk: true });
        input.value = settings.executable;
        badge.textContent = settings.executable ? '연결 확인됨' : '기본 검색';
        status.textContent = settings.executable ? 'Everything 연결을 확인했습니다.' : '기본 파일 검색을 사용합니다.';
      } catch (error) { status.textContent = error.message; badge.textContent = '확인 필요'; }
      finally { lock(false); }
    };
  }
  font.value = document.documentElement.dataset.font || 'jetbrains';
  font.onchange = () => {
    const value = font.value;
    if (value === 'system' || value === 'mono') document.documentElement.dataset.font = value;
    else delete document.documentElement.dataset.font;
    try { localStorage.setItem('ach-font', value); } catch {}
  };
  view.onclick = (event) => {
    const tab = event.target.closest('[data-systab]');
    if (tab && tab.dataset.systab !== 'appearance') return activateSystemTab(tab);
  };
}

// Matrix owns its effects while active. Other themes share the saved visual style.
const HUB_THEMES = {
  system: { label: '시스템 자동', short: '시스템', scheme: 'light dark', color: '#1f1f23', icon: () => ICO.monitor },
  light:  { label: '라이트', short: '라이트', scheme: 'light', color: '#f6f7f9', icon: () => ICO.sun },
  dark:   { label: '다크', short: '다크', scheme: 'dark', color: '#0c0e13', icon: () => ICO.moon },
  matrix: { label: '매트릭스', short: '매트릭스', scheme: 'dark', color: '#010604', icon: () => ICO.terminal },
  black:  { label: '블랙 (OLED)', short: '블랙', scheme: 'dark', color: '#000000', icon: () => ICO.moon },
  neural: { label: '신경망 · 입자', short: '신경망', scheme: 'dark', color: '#090f1b', icon: () => ICO.spark },
};
const HUB_THEME_ORDER = Object.keys(HUB_THEMES);
const HUB_STYLES = {
  default: { label: '기본 (앰버 도트)', short: '기본' },
  sakuga:  { label: 'Sakuga VFX', short: 'Sakuga' },
};
let preferredStyle = 'default';
let matrixSpeed = 'auto';
const isMatrix = () => document.documentElement.dataset.theme === 'matrix';
const isNeural = () => document.documentElement.dataset.theme === 'neural';

function resolveEffectiveTheme() {
  const t = document.documentElement.dataset.theme;
  if (t === 'matrix' || t === 'neural') return 'dark';
  if (t === 'light' || t === 'dark' || t === 'black') return t;
  try {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function syncThemeColorMeta() {
  const metaTheme = $('meta[name="theme-color"]');
  if (!metaTheme) return;
  const rawTheme = document.documentElement.dataset.theme || 'system';
  const style = document.documentElement.dataset.style || 'default';
  window.hubRefreshTermTheme?.();
  if (rawTheme === 'matrix') {
    metaTheme.content = getComputedStyle(document.documentElement).getPropertyValue('--ax-bg').trim();
    return;
  }
  if (style === 'sakuga') {
    const eff = resolveEffectiveTheme();
    metaTheme.content = eff === 'black' ? '#000000' : (eff === 'light' ? '#fafafa' : '#0c0c0d');
    return;
  }
  metaTheme.content = (HUB_THEMES[rawTheme] || HUB_THEMES.system).color;
}

// Theme x Style Interactive Visual VFX Engine (Ink Impact Frames, Speedlines, Particles)
const hubVfx = (() => {
  let _level = 'vivid'; // 'vivid' | 'subtle' | 'off'
  let _lastAt = 0;

  const PROFILES = {
    'default:light': { mode: 'dot',    primary: '#b24924', secondary: '#d97706', ringR: 28, rayLen: 22, count: 6, dur: 380 },
    'default:dark':  { mode: 'dot',    primary: '#f08a59', secondary: '#fbbf24', ringR: 32, rayLen: 26, count: 6, dur: 400 },
    'default:black': { mode: 'dot',    primary: '#ff8c52', secondary: '#ffd166', ringR: 34, rayLen: 28, count: 7, dur: 380 },
    'sakuga:light':  { mode: 'sakuga', primary: '#0a0a0a', secondary: '#525252', ringR: 38, rayLen: 38, count: 8, dur: 340 },
    'sakuga:dark':   { mode: 'sakuga', primary: '#f5f5f5', secondary: '#a3a3a3', ringR: 40, rayLen: 42, count: 8, dur: 340 },
    'sakuga:black':  { mode: 'sakuga', primary: '#ffffff', secondary: '#cccccc', ringR: 44, rayLen: 46, count: 10, dur: 320 },
  };

  function getProfileKey() {
    const style = document.documentElement.dataset.style || 'default';
    return isMatrix() ? 'matrix' : isNeural() ? 'neural' : `${style}:${resolveEffectiveTheme()}`;
  }

  function canRun() {
    if (_level === 'off') return false;
    if (window.hubMotion?.reduced?.()) return false;
    return typeof document !== 'undefined' && !!document.body && typeof Element !== 'undefined' && !!Element.prototype.animate;
  }

  function spawnAnim(el, keyframes, opts) {
    document.body.append(el);
    let cleaned = false;
    const cleanup = () => { if (!cleaned) { cleaned = true; el.remove(); } };
    try {
      const anim = el.animate(keyframes, opts);
      anim.onfinish = anim.oncancel = cleanup;
      setTimeout(cleanup, (opts.duration || 360) + (opts.delay || 0) + 120);
    } catch {
      cleanup();
    }
  }

  function emit(x, y, kind = 'click', target, bounds) {
    if (!canRun()) return false;
    if (isMatrix()) return window.hubAscii?.emit(x, y, kind, target) || false;
    if (isNeural()) return window.hubNeuralFx?.emit(x, y, kind, target) || false;
    const spec = PROFILES[getProfileKey()] || PROFILES['default:dark'];
    const subtle = _level === 'subtle';
    if (spec.mode === 'sakuga') {
      const direction = target && animateControl(target, kind, subtle);
      const accent = drawAccent(x, bounds || { pointY: y }, kind, direction, subtle, target);
      if (Object.hasOwn(SAKUGA_KANA, kind)) emitKana(x, y, kind, subtle, bounds, accent);
      return true;
    }
    const now = Date.now();
    if (now - _lastAt < 45) return false;
    _lastAt = now;
    const strong = kind === 'send' || kind === 'switch';
    const scale = (subtle ? 0.72 : 1) * (strong ? 1.28 : 1);
    const baseOpacity = subtle ? 0.65 : 0.95;
    const dur = spec.dur;

    {
      const size = Math.round(spec.ringR * 2 * scale);
      const ring = document.createElement('span');
      ring.className = 'vfx-ring';
      ring.setAttribute('aria-hidden', 'true');
      ring.style.width = `${size}px`;
      ring.style.height = `${size}px`;
      ring.style.left = `${x - size / 2}px`;
      ring.style.top = `${y - size / 2}px`;
      ring.style.borderColor = spec.primary;
      spawnAnim(ring, [
        { transform: 'scale(0.18)', opacity: baseOpacity },
        { transform: 'scale(1)', opacity: 0 },
      ], { duration: dur, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    }

    const rayTotal = strong ? (subtle ? 4 : 6) : 0;
    for (let i = 0; i < rayTotal; i++) {
      const angleDeg = (360 / rayTotal) * i + (i % 2 ? 11 : -7);
      const len = Math.round(spec.rayLen * scale * (i % 2 ? 0.72 : 1.08));
      const ray = document.createElement('span');
      ray.className = 'vfx-ray';
      ray.setAttribute('aria-hidden', 'true');
      ray.style.left = `${x}px`;
      ray.style.top = `${y - 1}px`;
      ray.style.width = `${len}px`;
      ray.style.background = `linear-gradient(90deg, ${i % 2 ? spec.secondary : spec.primary}, transparent)`;
      spawnAnim(ray, [
        { transform: `rotate(${angleDeg}deg) translateX(6px) scaleX(0.35)`, opacity: baseOpacity },
        { transform: `rotate(${angleDeg}deg) translateX(${Math.round(len * 0.75)}px) scaleX(1.15)`, opacity: baseOpacity * 0.85, offset: 0.45 },
        { transform: `rotate(${angleDeg}deg) translateX(${Math.round(len * 1.45)}px) scaleX(0.15)`, opacity: 0 },
      ], { duration: Math.round(dur * 0.88), easing: 'cubic-bezier(0.12, 0.9, 0.25, 1)' });
    }

    // Luminous dots
    const pCount = Math.max(3, Math.round((strong ? spec.count : Math.ceil(spec.count * 0.7)) * (subtle ? 0.6 : 1)));
    for (let i = 0; i < pCount; i++) {
      const p = document.createElement('span');
      p.className = 'vfx-dot';
      p.setAttribute('aria-hidden', 'true');
      const ang = (Math.PI * 2 * i) / pCount + 0.15;
      const dist = 24 * scale * (0.75 + (i % 3) * 0.22);
      const dx = Math.cos(ang) * dist;
      const dy = Math.sin(ang) * dist;
      p.style.left = `${x - 3}px`;
      p.style.top = `${y - 3}px`;
      p.style.background = i % 2 === 0 ? spec.primary : spec.secondary;
      spawnAnim(p, [
        { transform: 'translate(0, 0) scale(1.15) rotate(0deg)', opacity: baseOpacity },
        { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(0.15) rotate(45deg)`, opacity: 0 },
      ], { duration: dur + (i % 3) * 40, easing: 'cubic-bezier(0.2, 0.85, 0.3, 1)' });
    }
    return true;
  }

  // SakugaFX.words contains the original brush outlines, not system-font text.
  const SAKUGA_KANA = {
    click: ['kachi','pon','ka'], switch: ['pachin','kacha','kachi'],
    send: ['don','doon','zubaan','shupa'], tab: ['shu','shun','hyun'],
    attach: ['kasha','basa','gachan'], done: ['kira','kiraan','shakin'],
    approval: ['gogo','gigigi'], error: ['dogon','zudon','bachi'],
    reconnect: ['byun','buon','shururu'],
  };
  const _lastKanaByKind = {};
  function pickKana(kind) {
    const pool = SAKUGA_KANA[kind];
    if (pool.length <= 1) return pool[0];
    const prev = _lastKanaByKind[kind];
    let choice = pool[Math.floor(Math.random() * pool.length)];
    if (choice === prev) choice = pool[(pool.indexOf(choice) + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length];
    _lastKanaByKind[kind] = choice;
    return choice;
  }
  function drawAccent(x, { top, bottom, pointY }, kind, direction, subtle, target) {
    const fx = window.SakugaFX;
    if (!fx || !window.hubSakuga?.enabled()) return;
    const y = (pointY ?? (top < 24 ? bottom + 8 : top - 6)) + scrollY;
    x += scrollX;
    const small = subtle ? .65 : 1;
    if (target && (kind === 'click' || kind === 'tab')) {
      const word = window.hubSakuga.accent?.(target,x,y,subtle);
      if (word) return word;
    }
    if (target?.matches('.smart-switch,.sw') && target.ownerDocument === document) {
      window.hubSakuga.toggle(target, true);
      if (pointY != null) fx.ticks(x,y,{n:3,r:4,len:8*small,dir:-Math.PI/2,life:.26});
      return 'toggle';
    }
    if (target?.matches('input[type="checkbox"]')) {
      customElements.get('sakuga-checkbox')?.mark?.(x,y,target.checked);
    } else if (target?.matches('input[type="radio"]')) {
      fx.ring(x,y,{rx:19,ry:10,w:3,life:.3});
    } else if (kind === 'reconnect') {
      fx.suctionLines(x,y,27*small,12*small,{n:9,len:22*small,life:.31});
      if (!subtle) fx.ring(x,y,{rx:14,ry:6,w:2,life:.36});
    } else if (kind === 'tab' || target?.matches('summary')) {
      fx.windRibbon(x,y,{len:76*small,thick:4,curl:.38,ang:direction < 0 ? Math.PI : 0,life:.4});
    } else if (kind === 'send') {
      fx.slash(x,y,{len:72*small,ang:-.3,thick:7,life:.4});
      if (!subtle) fx.puff(x-16,y,{size:6,n:3,life:.42,vx:-24});
    } else if (kind === 'done' || kind === 'attach') {
      fx.kira(x+14,y,{r:10*small,life:.46});
      if (!subtle) fx.kira(x-13,y-4,{r:6,life:.34});
    } else if (kind === 'error') {
      fx.kutsunaBolt(x-22,y,x+22,y-4,{width:3,jag:6,branches:1,life:.32});
    } else if (kind === 'approval') {
      fx.auraSwirl(x,y,25,{life:.46});
    } else if (target?.matches('[data-copy],.copy-btn')) {
      fx.impactFlash(x,y,{r:22,life:.24});
    } else if (target?.matches('select')) {
      fx.seamSlash(x,y,64*small,{life:.24});
    } else if (target?.matches('.cmdk-item')) {
      fx.slashWrap(x,y,48,18,{life:.32});
    } else if (target?.matches('button.primary')) {
      customElements.get('sakuga-button')?.press?.(x,y,true);
      fx.burst(x,y,{r:18*small,spikes:9,life:.25});
      if (!subtle) fx.scatter(x,y,18,()=>window.hubSakuga?.enabled() && hubVfx.level()==='vivid');
    } else if (target?.matches('button,input[type=button],input[type=submit],[role=button]')) {
      customElements.get('sakuga-button')?.press?.(x,y,false);
    } else if (direction) {
      fx.splash(x,y,{w:24*small,h:14,life:.38});
    } else {
      fx.ticks(x,y,{n:3,r:4,len:8*small,dir:-Math.PI/2,life:.26});
    }
    return kind;
  }

  function animateControl(target, kind, subtle) {
    let direction;
    const hit = (el, frames, duration, delay = 0) => {
      el.getAnimations().find(a => a.id === 'sakuga-hit')?.cancel();
      el.animate(frames, { id: 'sakuga-hit', duration, delay, easing: 'ease-out' });
    };
    if (kind === 'tab') {
      const group = target.closest('.seg, [role="tablist"], .tablist, .tabs');
      const tabs = group ? [...group.querySelectorAll('button, [role="tab"], .tab')] : [];
      const index = tabs.indexOf(target);
      const active = tabs.find(tab => tab !== target && tab.matches('.on, .active, [aria-selected="true"]'));
      if (active) direction = target.getBoundingClientRect().left < active.getBoundingClientRect().left ? -1 : 1;
      tabs.forEach((tab, i) => {
        const d = Math.abs(index - i);
        if (d && d <= (subtle ? 1 : 2)) hit(tab, [
          { translate: '0 0' }, { translate: subtle || d === 2 ? '0 -1px' : '0 -2px' },
          { translate: '0 -.4px' }, { translate: '0 0' },
        ], 230, 45 * d);
      });
    }
    if (kind === 'switch' && target.matches('[role="switch"], .smart-switch')) {
      const track = target.querySelector('i') || target;
      const on = target.getAttribute('aria-checked') === 'true';
      hit(track, [{ scale: '1 1' }, { scale: '1.04 .94' }, { scale: '.99 1.02' }, { scale: '1 1' }], on ? 290 : 190);
      return on ? 1 : -1;
    }
    // Large surfaces and text fields keep a stable baseline.
    if (!target.matches('button, a, input, summary, [role="button"], [role="tab"], .tab, .srow-open, .nav-item, .snav-item, .att-chip, .smart-chip, .slash-option, .ts-sub-item, .h-stat')) return;
    if (target.id === 'btnMenu' || target.querySelector('svg[data-hub-icon]')) return;
    const accent = kind === 'send' || kind === 'switch';
    if (window.SakugaFX) {
      // Sample the library spring into WAAPI so native controls need no persistent frame loop.
      const spring = new window.SakugaFX.Spring(subtle ? .98 : accent ? .92 : .96, 440, 30);
      spring.to = 1;
      const frames = Array.from({ length: 24 }, (_, i) => {
        const sy = i === 0 ? spring.x : spring.step(1 / 60);
        return { scale: `${1 + (1 - sy) * .18} ${sy}` };
      });
      frames.push({scale:'1 1'});
      hit(target, frames, 300);
    } else hit(target, [{scale:'.98 .9'}, {scale:'1 1'}], 180);
    return direction;
  }

  function emitKana(x, y, kind, subtle, bounds, accent) {
    const fx = window.SakugaFX;
    if (!fx || !accent) return;
    const strong = ['send','done','approval','error'].includes(kind);
    if (subtle && !strong) return;
    const ink = getComputedStyle(document.body);
    const word = Object.hasOwn(fx.words, accent) ? accent : pickKana(kind);
    const paint = fx.paint(word, { col: ink.color, edge: ink.getPropertyValue('--bg').trim() || fx.P.fill });
    if (!paint) return;
    const el = document.createElement('span');
    el.dataset.word = word;
    el.className = 'vfx-kana';
    el.setAttribute('aria-hidden','true');
    const scale = Math.min((strong ? 72 : 48) / paint.width, (strong ? 32 : 22) / paint.height) * (subtle ? .82 : 1);
    paint.style.width = Math.round(paint.width * scale) + 'px';
    paint.style.height = Math.round(paint.height * scale) + 'px';
    document.querySelector('.vfx-kana')?.remove();
    el.append(paint);
    document.body.append(el);
    const totalDur = strong ? 580 : 420;
    paint.animate([
      {transform:'translateY(3px) scale(.84) rotate(-5deg)',opacity:0},
      {transform:'scale(1.025) rotate(-4deg)',opacity:1,offset:.19},
      {transform:'scale(1) rotate(-3deg)',opacity:1,offset:.42},
      {transform:'translateY(-2px) rotate(-4deg)',opacity:1,offset:.75},
      {transform:'translateY(-8px) rotate(-6deg)',opacity:0}
    ], {duration:totalDur,fill:'both'});
    // The label is anchored at its bottom center. Reserve space for the rising glyphs.
    const view = window.visualViewport;
    const left = view?.offsetLeft || 0, top = view?.offsetTop || 0;
    const width = view?.width || innerWidth, height = view?.height || innerHeight;
    const half = el.offsetWidth / 2 + 8;
    const above = (bounds?.top ?? y) - (accent === 'toggle' ? 36 : 21);
    const below = (bounds?.bottom ?? y) + el.offsetHeight + ((bounds?.top ?? y) < 22 ? 38 : 16);
    el.style.left = (left + Math.max(half, Math.min(width - half, x - left))) + 'px';
    el.style.top = Math.min(top + height - 8, above >= top + el.offsetHeight + 32 ? above : below) + 'px';
    setTimeout(() => el.remove(), totalDur);
  }

  function burstEl(el, kind = 'switch', click) {
    if (!el || !el.getBoundingClientRect) return false;
    if ((el.id === 'hubDoneBanner' || el.id === 'hubNetBar') && matchMedia('(max-width:760px)').matches) return false;
    const anchor = kind === 'switch' && el.matches('.smart-switch') ? el.querySelector('i') || el : el;
    const r = anchor.getBoundingClientRect();
    if (!r.width && !r.height) return false;
    const pointer = click && (click.pointerType || click.detail || click.clientX || click.clientY);
    let x = pointer ? click.clientX : r.left + r.width / 2;
    let top = pointer ? click.clientY : r.top, height = r.height;
    for (let win = el.ownerDocument.defaultView; win && win !== window; win = win.parent) {
      const frame = win.frameElement;
      if (!frame) return false;
      const box = frame.getBoundingClientRect();
      const sx = box.width / frame.offsetWidth, sy = box.height / frame.offsetHeight;
      x = box.left + (frame.clientLeft + x) * sx;
      top = box.top + (frame.clientTop + top) * sy;
      height *= sy;
    }
    if (click) return emit(x, pointer ? top : top + height / 2, kind, el);
    return emit(x, top + Math.min(10, height * .25), kind, el, { top, bottom: top + height });
  }

  // Mobile Haptics (safe no-op on desktop / unsupported iOS Safari)
  const HAPTIC_PATTERNS = {
    click: 8,
    tab: 8,
    switch: 10,
    send: 12,
    attach: [10, 24, 10],
    done: [14, 38, 18],
    approval: [20, 55, 20],
    error: [32, 32, 32],
    reconnect: [12, 24, 12],
  };
  function haptic(kind = 'click') {
    if (isMatrix() && !window.hubAscii?.enabled() && ['click','switch','send','tab'].includes(kind)) return false;
    if (isNeural() && !window.hubNeuralFx?.enabled() && ['click','switch','send','tab'].includes(kind)) return false;
    if (_level === 'off' && _alertCue === 'off') return false;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
    try { return !!navigator.vibrate(HAPTIC_PATTERNS[kind] || 10); } catch { return false; }
  }

  // Important-Event Audio Cue (OFF by default; only approval / done / error / reconnect)
  let _alertCue = 'off';
  let _audioCtx = null;
  let _lastCueAt = 0;
  let _cueChan = null;
  try {
    if (typeof BroadcastChannel === 'function') {
      _cueChan = new BroadcastChannel('ach-cue-dedup');
      _cueChan.onmessage = (ev) => {
        if (ev?.data?.at && ev.data.at > _lastCueAt) _lastCueAt = ev.data.at;
      };
    }
  } catch {}

  const CUE_NOTES = {
    approval:  [[540, 130, 0], [540, 130, 175]],
    done:      [[523.25, 110, 0], [659.25, 110, 110], [784, 150, 220]],
    error:     [[390, 120, 0], [260, 160, 135]],
    reconnect: [[330, 120, 0], [495, 160, 140]],
  };
  function playCue(kind) {
    if (_alertCue !== 'important') return false;
    const seq = CUE_NOTES[kind];
    if (!seq) return false;
    const now = Date.now();
    if (now - _lastCueAt < 450) return false;
    _lastCueAt = now;
    try { _cueChan?.postMessage({ kind, at: now }); } catch {}
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      if (!_audioCtx) _audioCtx = new AC();
      if (_audioCtx.state === 'suspended') _audioCtx.resume().catch(() => {});
      const base = _audioCtx.currentTime + 0.008;
      for (const [hz, durMs, delayMs] of seq) {
        const osc = _audioCtx.createOscillator();
        const gain = _audioCtx.createGain();
        const t0 = base + delayMs / 1000;
        const dur = durMs / 1000;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.075, t0 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(gain);
        gain.connect(_audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      }
      return true;
    } catch { return false; }
  }

  // PWA App Badge helper
  let _lastBadge = -1;
  function setBadge(count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (n === _lastBadge) return;
    _lastBadge = n;
    try {
      if (n > 0 && typeof navigator?.setAppBadge === 'function') navigator.setAppBadge(n).catch(() => {});
      else if (n === 0 && typeof navigator?.clearAppBadge === 'function') navigator.clearAppBadge().catch(() => {});
    } catch {}
  }


  function sweepLatestReply() {
    if (!canRun()) return;
    const cards = document.querySelectorAll('.chat-msg.assistant, .msg.assistant');
    const last = cards.length ? cards[cards.length - 1] : null;
    if (!last) return;
    if (isMatrix()) return window.hubAscii?.reply(last.querySelector('.msg-bubble'));
    if (isNeural()) return window.hubNeuralFx?.reply(last.querySelector('.msg-bubble'));
    last.classList.remove('vfx-reply-sweep');
    void last.offsetWidth;
    last.classList.add('vfx-reply-sweep');
    setTimeout(() => last.classList.remove('vfx-reply-sweep'), 760);
  }

  function notify(kind = 'done', anchorEl = null) {
    if (anchorEl) burstEl(anchorEl, kind);
    else if (typeof window !== 'undefined') emit(Math.round(window.innerWidth / 2), 68, kind);

    if (kind === 'done') sweepLatestReply();
    haptic(kind);
    playCue(kind);
  }

  return {
    level: () => _level,
    setLevel: (v) => { _level = ['vivid', 'subtle', 'off'].includes(v) ? v : 'vivid'; document.documentElement.dataset.vfx = _level; },
    alertCue: () => _alertCue,
    setAlertCue: (v) => { _alertCue = v === 'important' ? 'important' : 'off'; },
    profile: getProfileKey,
    profiles: [...Object.keys(PROFILES), 'matrix'],
    emit,
    burstEl,
    sweepLatestReply,
    haptic,
    playCue,
    notify,
    setBadge,
  };
})();
window.hubVfx = hubVfx;

// Cross-Device (Web / Mobile / PWA) Shared UI Preferences Sync
// Compare server revisions only with other server revisions. Devices have different clocks.
let _uiPrefsSyncAt = 0, uiPrefsRead, uiPrefsWriting, pendingUiPrefs, deferredUiPrefs;
// Older Hub processes can serve the new UI before their preference whitelist reloads.
let sharedMatrix = false;
let sharedNeural = false, pendingNeural = false;
try { pendingNeural = localStorage.getItem('ach-neural-pending') === '1'; } catch {}
function rememberNeural(pending) {
  pendingNeural = pending;
  try {
    if (pending) localStorage.setItem('ach-neural-pending','1');
    else localStorage.removeItem('ach-neural-pending');
  } catch {}
}
let pendingMatrix = false;
function setMatrixPending(pending) {
  pendingMatrix = pending;
  try {
    if (pending) localStorage.setItem('ach-matrix-pending','1');
    else localStorage.removeItem('ach-matrix-pending');
    localStorage.removeItem('ach-ascii-pending');
  } catch {}
}
let _prefsChan = null;
try {
  if (typeof BroadcastChannel === 'function') {
    _prefsChan = new BroadcastChannel('ach-ui-prefs');
    _prefsChan.onmessage = (ev) => {
      if (ev?.data && typeof ev.data === 'object') applyRemoteUiPrefs(ev.data, true);
    };
  }
} catch {}

function pushUiPrefs(patch) {
  if (!patch || typeof patch !== 'object') return;
  uiPrefsRead = null;
  try { _prefsChan?.postMessage(patch); } catch {}
  pendingUiPrefs = { ...pendingUiPrefs, ...patch };
  if (!uiPrefsWriting) flushUiPrefs();
}

// Keep a slow relay from committing older choices over newer ones.
function flushUiPrefs() {
  const body = pendingUiPrefs;
  pendingUiPrefs = null;
  uiPrefsWriting = api('/api/ui-prefs', {
    method: 'POST', body, requireOk: true, signal: AbortSignal.timeout(12000),
  }).then(({prefs}) => {
    _uiPrefsSyncAt = Math.max(_uiPrefsSyncAt, Number(prefs?.updatedAt) || 0);
    if (deferredUiPrefs && prefs?.updatedAt > deferredUiPrefs.updatedAt) deferredUiPrefs = prefs;
    if (body.theme === 'neural' && prefs?.theme === 'neural') {
      sharedNeural = true;
      rememberNeural(false);
      updateStyleHint();
    }
    if (body.theme === 'matrix' && isMatrix() && prefs?.theme === 'matrix') {
      sharedMatrix = true;
      setMatrixPending(false);
      updateStyleHint();
    }
  }).catch(() => toast('설정을 저장하지 못했습니다.', 4000, 'danger')).finally(() => {
    uiPrefsWriting = null;
    if (pendingUiPrefs) flushUiPrefs();
    else if (deferredUiPrefs) {
      const latest = deferredUiPrefs;
      deferredUiPrefs = null;
      applyRemoteUiPrefs(latest);
    }
  });
}

function updateStyleHint() {
  const hint = $('#hubStyleHelp'), label = $('#sgStyle label');
  if (!hint || !label) return;
  const matrix = isMatrix();
  const neural = isNeural();
  const rain = $('#matrixRain');
  rain.parentElement.hidden = !matrix;
  rain.hidden = !matrix;
  rain.value = document.documentElement.dataset.matrixRain || 'auto';
  const nControls = $('.neural-controls');
  if (nControls) {
    nControls.hidden = !neural;
    const nMode = $('#neuralMode'), nFlow = $('#neuralFlow');
    if (nMode) nMode.value = document.documentElement.dataset.neuralMode || 'both';
    if (nFlow) nFlow.value = document.documentElement.dataset.neuralFlow || 'auto';
  }
  $('#hubStyle').hidden = matrix || neural;
  window.hubNeural?.();
  label.htmlFor = neural ? 'neuralMode' : matrix ? rain.id : 'hubStyle';
  label.lastChild.data = neural ? ' 신경망 · 입자 효과' : matrix ? ' 숫자 비' : ' 화면 스타일';
  const contrast = matchMedia('(forced-colors: active)').matches;
  const frozen = window.hubMotion.reduced() || hubVfx.level() === 'off';
  if (matrix) {
    const toggle = $('#matrixToggle');
    const play = rain.value === 'still' || rain.value === 'off';
    toggle.disabled = frozen || contrast;
    toggle.dataset.play = String(play || toggle.disabled);
    toggle.title = toggle.disabled ? '기기 또는 효과 설정으로 재생 중지' : play ? '숫자 비 재생' : '숫자 비 일시 정지';
    toggle.setAttribute('aria-label', toggle.title);
    $('#matrixSample').hidden = rain.value === 'off' || contrast;
    window.hubMatrixPreview?.();
  }
  const nModeVal = document.documentElement.dataset.neuralMode || 'both';
  const nFlowVal = document.documentElement.dataset.neuralFlow || 'auto';
  const nModeLabel = nModeVal === 'dendrite' ? '신경망 성장만' : nModeVal === 'particle' ? '입자 조립만' : '신경망 성장과 입자 조립';
  const note = neural ? (
    contrast ? '고대비 모드에서 신경망 배경과 글자 효과를 숨겼습니다'
    : nFlowVal === 'off' ? `${nModeLabel} · 배경 숨김`
    : nFlowVal === 'still' ? `${nModeLabel} · 배경 정지`
    : frozen ? `${nModeLabel} · 모션 또는 VFX 설정 우선`
    : nFlowVal === 'soft' || hubVfx.level() === 'subtle' ? `${nModeLabel} · 천천히 재생 중`
    : `${nModeLabel} · 실시간 연결 배경`
  ) : !matrix ? '버튼과 화면 전환에 적용됩니다'
    : contrast ? '고대비 모드에서 배경을 숨겼습니다'
    : rain.value === 'off' ? '배경 숫자 비를 숨겼습니다'
    : rain.value === 'still' ? '정지된 숫자 배경을 표시합니다'
    : frozen ? '현재 정지됨 · 모션 또는 VFX 설정 우선'
    : rain.value === 'soft' || hubVfx.level() === 'subtle' ? '느린 속도로 재생 중'
    : '홈과 작업 화면의 배경 효과';
  if (hint.textContent !== note) hint.textContent = note;
  const status = document.querySelector('[data-quick-status]');
  const sync = neural && !sharedNeural ? '신경망 · 이 기기에 저장됨' : matrix && !sharedMatrix ? '매트릭스 · 이 기기에 저장됨' : '웹 · 모바일 · PWA 자동 동기화';
  if (status && status.textContent !== sync) status.textContent = sync;
}

function applyRemoteUiPrefs(prefs, localTab = false, themes) {
  if (!prefs || typeof prefs !== 'object') return;
  if (localTab) uiPrefsRead = null;
  else {
    const ts = Number(prefs.updatedAt) || 0;
    if (ts && ts < _uiPrefsSyncAt) return;
    if (uiPrefsWriting) {
      // Push events contain full snapshots and can arrive ahead of the save response.
      if (ts > (deferredUiPrefs?.updatedAt || _uiPrefsSyncAt)) deferredUiPrefs = prefs;
      return;
    }
    if (ts) _uiPrefsSyncAt = ts;
  }
  const sharedBefore = sharedMatrix, neuralBefore = sharedNeural;
  if (Array.isArray(themes)) sharedNeural = themes.includes('neural');
  if (Array.isArray(themes)) sharedMatrix = themes.includes('matrix') || prefs.theme === 'matrix';
  const migrate = themes && sharedMatrix && pendingMatrix && isMatrix() && prefs.theme !== 'matrix';
  const data = document.documentElement.dataset;
  let visuals = false;
  const apply = (fn, value) => { fn(value, {remote:true}); visuals = true; };
  const legacy = prefs.style === 'ascii';
  const theme = legacy ? 'matrix' : prefs.theme;
  if (Object.hasOwn(HUB_STYLES, prefs.style) && prefs.style !== preferredStyle) apply(applyStyle, prefs.style);
  const keepNeural = !localTab && pendingNeural && data.theme === 'neural' && theme !== 'neural';
  if (localTab && Object.hasOwn(HUB_THEMES, theme)) rememberNeural(theme === 'neural' && !sharedNeural);
  if (!localTab && theme === 'neural') {
    sharedNeural = true;
    if (pendingNeural) rememberNeural(false);
  }
  if (keepNeural && sharedNeural && themes) {
    pushUiPrefs({ theme:'neural', neuralMode:data.neuralMode, neuralFlow:data.neuralFlow });
  }
  if (!keepNeural && Object.hasOwn(HUB_THEMES, theme) &&
      (localTab || theme === 'matrix' || !isMatrix() || (sharedMatrix && !pendingMatrix))) {
    if (theme !== (data.theme || 'system')) apply(applyTheme, theme);
    if (localTab) pendingMatrix = theme === 'matrix' && !sharedMatrix;
    else if (!legacy && theme === 'matrix') {
      sharedMatrix = true;
      if (pendingMatrix) setMatrixPending(false);
    }
  }
  if (migrate && pendingMatrix && isMatrix()) pushUiPrefs({theme:'matrix', matrixRain:data.matrixRain});
  if (prefs.matrixRain && prefs.matrixRain !== data.matrixRain) applyMatrixRain(prefs.matrixRain);
  if (['both','dendrite','particle'].includes(prefs.neuralMode) && prefs.neuralMode !== data.neuralMode) applyNeuralMode(prefs.neuralMode);
  if (['auto','soft','still','off'].includes(prefs.neuralFlow) && prefs.neuralFlow !== data.neuralFlow) applyNeuralFlow(prefs.neuralFlow);
  if (prefs.vfx !== hubVfx.level() && ['vivid','subtle','off'].includes(prefs.vfx)) apply(applyVfx, prefs.vfx);
  if (prefs.alertCue !== hubVfx.alertCue() && ['important','off'].includes(prefs.alertCue)) apply(applyAlertCue, prefs.alertCue);
  if (typeof prefs.topRightApp === 'string' && /^[a-z0-9._-]{1,64}$/i.test(prefs.topRightApp) &&
      prefs.topRightApp !== window.__hubGetTopRightApp()) applyTopRightApp(prefs.topRightApp);
  if (prefs.motion !== data.motion && ['standard','soft','off'].includes(prefs.motion)) {
    window.hubMotion.setMotion(prefs.motion);
    try { localStorage.setItem('ach-motion', prefs.motion); } catch {}
    const motion = $('#motionMode');
    if (motion) motion.value = prefs.motion;
    visuals = true;
  }
  // Navigation already broadcasts the final values to embedded apps.
  if (prefs.navEffect !== data.navEffect && ['plain','ink','full'].includes(prefs.navEffect)) applyNavEffect(prefs.navEffect);
  else if (visuals) broadcastHubVisualsToFrames();
  else if (sharedBefore !== sharedMatrix || neuralBefore !== sharedNeural) updateStyleHint();
  syncSessionPrefs(prefs,localTab);
}

function syncSessionPrefs(prefs, localTab) {
  let redraw = false;
  function store(key, value, side) {
    if (side && localTab) redraw = true;
    try {
      if (localStorage.getItem(key) === value) return;
      localStorage.setItem(key, value);
      if (side) redraw = true;
    } catch {}
  }
  function number(id, key, min, max) {
    const n = Number(prefs[id]);
    if (!Number.isFinite(n) || n < min || n > max) return;
    const value = String(Math.floor(n));
    store(key, value, id !== 'dailyTokenBudget');
    const field = document.getElementById(id);
    if (field && field.value !== value && field.querySelector('option[value="'+value+'"]')) field.value = value;
  }
  number('sideStaleDays','ach-side-stale-days',0,365);
  number('dormantHours','ach-dormant-hours',1,24);
  number('dailyTokenBudget','ach-daily-token-budget',0,1_000_000_000);
  const groups = prefs.sideStaleGroupDays;
  if (groups && typeof groups === 'object' && !Array.isArray(groups))
    store('ach-side-stale-group-days',JSON.stringify(groups),true);
  if (redraw) queueHubPaint();
}

const TOP_RIGHT_APP_KEY = 'ach-top-right-app';
function getTopRightApp() {
  try {
    const v = localStorage.getItem(TOP_RIGHT_APP_KEY);
    if (v && /^[a-z0-9._-]{1,64}$/i.test(v)) return v;
  } catch {}
  return 'chbook';
}

function applyTopRightApp(appId, opts = {}) {
  const id = (typeof appId === 'string' && /^[a-z0-9._-]{1,64}$/i.test(appId)) ? appId : 'chbook';
  try { localStorage.setItem(TOP_RIGHT_APP_KEY, id); } catch {}
  const sel = $('#hubTopRightApp');
  if (sel && sel.value !== id) sel.value = id;
  window.__hubSyncTopRightApp?.(id);
  if (opts.user) pushUiPrefs({ topRightApp: id });
}

(function mountTopRightApp() {
  if (window.__hubTopRightMounted) return;
  window.__hubTopRightMounted = true;
  let appsCache = null;
  let currentId = getTopRightApp();
  window.__hubGetTopRightApp = () => currentId;
  let open = false, opening = null;

  const btn = document.createElement('button');
  btn.id = 'topRightAppBtn';
  btn.type = 'button';
  btn.className = 'ghost icon-btn btn-sm';
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.setAttribute('aria-expanded', 'false');

  const wrap = document.createElement('div');
  wrap.id = 'topAppFloat';
  wrap.innerHTML = `<div class="taf-panel" role="dialog" aria-label="고정 앱 팝업" hidden>
    <div class="taf-hd">
      <span class="taf-title">CHBook</span>
      <div class="taf-acts">
        <button type="button" class="ghost btn-sm" data-taf-full="1" title="전체 화면" aria-label="전체 화면">${ICO.external || '↗'}</button>
        <button type="button" class="ghost btn-sm" data-taf-close="1" title="닫기" aria-label="닫기">${ICO.close || '×'}</button>
      </div>
    </div>
    <iframe title="고정 앱" sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox allow-modals" allow="clipboard-read; clipboard-write; microphone"></iframe>
  </div>`;
  document.body.appendChild(wrap);

  const panel = wrap.querySelector('.taf-panel');
  const titleEl = wrap.querySelector('.taf-title');
  const frame = wrap.querySelector('iframe');
  const fullBtn = wrap.querySelector('[data-taf-full]');
  const closeBtn = wrap.querySelector('[data-taf-close]');

  async function ensureApps() {
    if (appsCache) return appsCache;
    try {
      const res = await api('/api/apps');
      appsCache = Array.isArray(res?.apps) ? res.apps : [];
    } catch { appsCache = []; }
    return appsCache;
  }

  function labelFor(id) {
    if (id === 'chbook') return 'CHBook';
    const found = (appsCache || []).find((a) => a.id === id);
    return found?.name || id;
  }

  function badgeTextFor(id) {
    if (id === 'chbook') return 'CB';
    const lbl = labelFor(id).trim();
    return lbl.slice(0, 2).toUpperCase();
  }

  function placeBtn() {
    const anchor = document.getElementById(hubNarrow.matches ? 'mBtnNew' : 'btnSideNew');
    if (currentId === 'none' || !anchor) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    const next = anchor.parentElement.querySelector('#pkFloat') || anchor;
    if (next.previousElementSibling !== btn) next.before(btn);
    const lbl = labelFor(currentId);
    btn.textContent = badgeTextFor(currentId);
    btn.title = `${lbl} 빠르게 열기`;
    btn.setAttribute('aria-label', `${lbl} 팝업 열기`);
  }

  function setOpen(next) {
    opening = null;
    btn.removeAttribute('aria-busy');
    open = Boolean(next);
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  }

  async function resolveUrl(id) {
    if (id === 'chbook') {
      try {
        const cfg = await api('/api/chbook/config', { requireOk: true });
        if (cfg?.launchUrl) return cfg.launchUrl;
      } catch {}
      return null;
    }
    const list = await ensureApps();
    const app = list.find((a) => a.id === id);
    if (!app) return null;
    return hubAppFrameUrl(app);
  }

  async function openPopup() {
    if (currentId === 'none') return;
    if (open || opening) { setOpen(false); return; }
    const request = opening = resolveUrl(currentId);
    btn.setAttribute('aria-busy', 'true');
    const url = await request.catch(() => null);
    if (opening !== request) return;
    opening = null;
    btn.removeAttribute('aria-busy');
    if (!url) {
      if (currentId === 'chbook' && typeof openCHBookWeb === 'function') openCHBookWeb();
      else if (currentId === 'chbook') select({ kind: 'chbook' });
      else select({ kind: 'apps', id: currentId });
      return;
    }
    if (currentId==='signal-hud' && !panel.querySelector('.hud-control')) mountHudControls(frame);
    titleEl.textContent = labelFor(currentId);
    if (frame.dataset.loadedUrl !== url) {
      frame.src = url;
      frame.dataset.loadedUrl = url;
    }
    setOpen(true);
  }

  btn.onclick = (e) => { e.stopPropagation(); void openPopup(); };
  closeBtn.onclick = () => setOpen(false);
  fullBtn.onclick = () => {
    setOpen(false);
    if (currentId === 'chbook') select({ kind: 'chbook' });
    else select({ kind: 'apps', id: currentId });
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (open || opening)) setOpen(false);
  });
  document.addEventListener('click', (e) => {
    if (!open && !opening) return;
    if (panel.contains(e.target) || btn.contains(e.target)) return;
    setOpen(false);
  });
  hubNarrow.addEventListener('change', placeBtn);

  window.__hubSyncTopRightApp = (id) => {
    const changed = currentId !== id;
    currentId = id || 'chbook';
    if (changed) {
      setOpen(false);
      panel.querySelector('.hud-control')?.remove();
      frame.hidden=false;
      delete frame.dataset.loadedUrl;
      frame.removeAttribute('src');
    }
    placeBtn();
    if (currentId !== 'chbook' && currentId !== 'none') {
      ensureApps().then(placeBtn);
    }
  };

  placeBtn();
  if (currentId !== 'chbook' && currentId !== 'none') ensureApps().then(placeBtn);
})();

function resolveHubTheme() {
  const t = document.documentElement.dataset.theme || 'system';
  if (t === 'matrix' || t === 'neural') return 'dark';
  if (t === 'light' || t === 'dark' || t === 'black') return t;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function syncOneFrameVisuals(frame) {
  if (!frame || !frame.contentWindow) return;
  if (frame.matches('.pv-frame') || frame.closest('.artifact-html-surface,.review-stage')) return;
  const theme = document.documentElement.dataset.theme || 'system';
  const resolvedTheme = resolveHubTheme();
  const style = document.documentElement.dataset.style || 'default';
  const motion = document.documentElement.dataset.motion || 'standard';
  const vfx = hubVfx.level();
  const alertCue = hubVfx.alertCue();
  try {
    const doc = frame.contentDocument;
    if (doc && doc.documentElement) {
      if (style === 'default') delete doc.documentElement.dataset.style;
      else doc.documentElement.dataset.style = style;
      // Some apps also handle hub-theme and write light/dark over their own data-theme.
      doc.documentElement.toggleAttribute('data-hub-matrix', theme === 'matrix');
      doc.documentElement.toggleAttribute('data-hub-neural', theme === 'neural');
      if (theme === 'system') delete doc.documentElement.dataset.theme;
      else doc.documentElement.dataset.theme = theme === 'matrix' || theme === 'neural' ? 'dark' : theme;
      doc.documentElement.dataset.motion = motion;
      doc.documentElement.dataset.navEffect = document.documentElement.dataset.navEffect || 'full';
      doc.documentElement.dataset.vfx = vfx;

      // Share the active controls and palette in same-origin embedded apps.
      if (theme === 'matrix' || theme === 'neural' || style === 'sakuga') {
        const selectTheme = document.getElementById('hubSelectTheme');
        if (selectTheme && !doc.getElementById('hubSelectTheme')) {
          const link = selectTheme.cloneNode();
          link.href = selectTheme.href;
          link.dataset.hubSyncedControls = '';
          (doc.head || doc.documentElement).appendChild(link);
        }
      } else doc.querySelector('link[data-hub-synced-controls]')?.remove();
      let st = doc.getElementById('hubSyncedSakuga');
      if (style === 'sakuga') {
        if (!st) {
          st = doc.createElement('style');
          st.id = 'hubSyncedSakuga';
          (doc.head || doc.documentElement).appendChild(st);
        }
        const dark = resolvedTheme === 'dark' || resolvedTheme === 'black';
        const ink = dark ? '#f5f5f5' : '#111111';
        const inv = dark ? '#09090b' : '#ffffff';
        st.textContent = `:root[data-style="sakuga"]{--sk-fg:${ink};--sk-bg:${inv};--accent:${ink}!important;--accent-fill:${ink}!important;--on-accent:${inv}!important}`
          + `:root[data-style="sakuga"] :is(.card,.chat-box,section,details,.bubble,article>span){border-radius:6px!important}`
          + `@media (prefers-reduced-motion:no-preference){
            :root[data-motion="standard"]:not([data-vfx="off"]) :is(.card,.bubble:last-child,.toast-item,dialog[open],[role="menu"],details[open]){
              animation:hub-sakuga-enter 190ms ease-out
            }
            @keyframes hub-sakuga-enter{from{opacity:.6;translate:0 4px}to{opacity:1;translate:0 0}}
          }`;
      } else if (st) {
        st.remove();
      }

      if (!doc.__hubVfxBound) {
        doc.__hubVfxBound = true;
        bindVisualControls(doc);
      }

      doc.querySelectorAll('iframe').forEach(syncOneFrameVisuals);
    }
  } catch {}
  try {
    frame.contentWindow.postMessage({ type: 'hub-theme', theme: resolvedTheme === 'light' ? 'light' : 'dark' }, '*');
    frame.contentWindow.postMessage({
      type: 'hub-visuals', theme, resolvedTheme, style, motion, vfx, alertCue,
      neuralMode: document.documentElement.dataset.neuralMode || 'both',
      neuralFlow: document.documentElement.dataset.neuralFlow || 'auto'
    }, '*');
  } catch {}
}

function updateNavEffectHelp() {
  const help = $('#navEffectHelp');
  if (!help) return;
  const mode = document.documentElement.dataset.navEffect;
  for (const [id, on] of [['hubNavEffect', mode !== 'plain'], ['hubNavMove', mode === 'full']]) {
    const button = document.getElementById(id);
    button.setAttribute('aria-checked', String(on));
    button.classList.toggle('on', on);
    button.querySelector('span').textContent = on ? '켜짐' : '꺼짐';
    window.hubSakuga?.toggle(button);
  }
  $('#hubNavMove').disabled = mode === 'plain';
  updateStyleHint();
  const matrix = isMatrix();
  const neural = isNeural();
  const label = $('#sgNavEffect label');
  if (label?.lastChild?.nodeType === 3) label.lastChild.data = (matrix || neural) ? ' 버튼과 전송 효과' : ' 만화적 표현';
  if (matrix || neural) {
    help.textContent = mode === 'plain' ? (neural ? '버튼·전송 효과가 꺼져 있습니다 (글자·배경 효과는 유지).' : '버튼과 화면 이동 효과가 꺼져 있습니다.')
      : window.hubMotion.reduced() || hubVfx.level() === 'off' ? '모션 또는 VFX 설정으로 효과가 꺼져 있습니다.'
      : mode === 'full' ? (neural ? '탭 시냅스 · 클릭 확산 · 전송 파동' : '탭 이동 · 버튼 반응 · 입력창 강조')
      : (neural ? '클릭 확산 · 입력창 시냅스 강조' : '버튼 반응 · 입력창 강조');
    return;
  }
  if (viewMotionEnabled()) help.textContent = `${hubVfx.level() === 'subtle' ? 10 : 16}px 이동 · 탭 슬라이드 · 버튼 흔들림 · 전송 파도`;
  else if (mode === 'plain') help.textContent = '전송 파도와 화면 이동이 꺼져 있습니다.';
  else if (mode === 'ink' && !window.hubMotion.reduced() && hubVfx.level() !== 'off') help.textContent = '탭과 버튼 강조 · 전송 파도';
  else help.textContent = window.hubMotion.reduced() ? '모션 설정으로 화면 이동과 전송 파도 꺼짐' : 'VFX 꺼짐';
}

function broadcastHubVisualsToFrames() {
  if (!window.hubAscii?.enabled()) window.hubAscii?.clear();
  if (!window.hubNeuralFx?.enabled()) window.hubNeuralFx?.clear();
  if (!viewMotionEnabled()) stopViewMotion();
  updateNavEffectHelp();
  document.querySelectorAll('#view iframe, #dotsFloat iframe, #topAppFloat iframe, #pkFloat iframe').forEach(syncOneFrameVisuals);
}
window.__hubBroadcastVisuals = broadcastHubVisualsToFrames;
document.addEventListener('load', (e) => {
  if (e.target && e.target.tagName === 'IFRAME') syncOneFrameVisuals(e.target);
}, true);

function applyAlertCue(mode, opts = {}) {
  const m = mode === 'important' ? 'important' : 'off';
  hubVfx.setAlertCue(m);
  const pref = $('#hubAlertCue');
  if (pref) pref.value = m;
  const combo = $('#skAlertCue');
  if (combo?.matches(':defined')) combo.value = m;
  else combo?.setAttribute('value', m);
  try { localStorage.setItem('ach-alert-cue', m); } catch {}
  if (!opts.remote) broadcastHubVisualsToFrames();
  if (opts.user) {
    if (m === 'important') hubVfx.notify('done', opts.el || pref);
    pushUiPrefs({ alertCue: m });
  }
}

function applyVfx(mode, opts = {}) {
  const m = ['vivid', 'subtle', 'off'].includes(mode) ? mode : 'vivid';
  hubVfx.setLevel(m);
  const pref = $('#hubVfx');
  if (pref) pref.value = m;
  try { localStorage.setItem('ach-vfx', m); } catch {}
  if (!opts.remote) broadcastHubVisualsToFrames();
  if (opts.user) {
    if (m !== 'off') { hubVfx.burstEl(opts.el || pref, 'switch'); hubVfx.haptic('switch'); }
    pushUiPrefs({ vfx: m });
  }
}

// Local-only, lazy: the painted sprite sheet is not part of the default boot bundle.
let sakugaLoading;
function loadSakuga() {
  if (!sakugaLoading) {
    // Fetch independent assets together, but execute them in dependency order.
    const preloads = ['hub','controls'].map(name => {
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'script';
      link.href = new URL('sakuga-' + name + '.js', document.baseURI);
      document.head.append(link);
      return link;
    });
    const load = name => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('sakuga-' + name + '.js', document.baseURI);
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    sakugaLoading = load('core').then(() => load('hub')).then(() => load('controls')).catch(() => {
      sakugaLoading = null;
      console.warn('Sakuga VFX assets unavailable');
    }).finally(()=>preloads.forEach(link=>link.remove()));
  }
  return sakugaLoading;
}

function applyNavEffect(mode, user = false) {
  const value = ['plain', 'ink', 'full'].includes(mode) ? mode : 'full';
  const root = document.documentElement;
  root.dataset.navEffect = value;
  try {
    localStorage.setItem('ach-nav-effect', value);
    if (value !== 'plain') localStorage.setItem('ach-nav-last-on', value);
  }
  catch { if (user) toast('탭 설정을 저장하지 못해 현재 화면에만 적용합니다.'); }
  broadcastHubVisualsToFrames();
  if (user) pushUiPrefs({ navEffect: value });
}

function applyMatrixRain(value, user = false) {
  if (!['auto','soft','still','off'].includes(value)) return;
  document.documentElement.dataset.matrixRain = value;
  if (value === 'auto' || value === 'soft') matrixSpeed = value;
  try {
    localStorage.setItem('ach-matrix-rain', value);
    localStorage.setItem('ach-matrix-speed', matrixSpeed);
  } catch {}
  updateStyleHint();
  if (user) pushUiPrefs({ matrixRain:value });
}

function applyNeuralMode(value, user = false) {
  if (!['both','dendrite','particle'].includes(value)) return;
  document.documentElement.dataset.neuralMode = value;
  try { localStorage.setItem('ach-neural-mode', value); } catch {}
  updateStyleHint();
  if (user) {
    pushUiPrefs({ neuralMode:value });
    broadcastHubVisualsToFrames();
  }
}

function applyNeuralFlow(value, user = false) {
  if (!['auto','soft','still','off'].includes(value)) return;
  document.documentElement.dataset.neuralFlow = value;
  try { localStorage.setItem('ach-neural-flow', value); } catch {}
  updateStyleHint();
  if (user) {
    pushUiPrefs({ neuralFlow:value });
    broadcastHubVisualsToFrames();
  }
}

function renderStyle() {
  const data = document.documentElement.dataset;
  if (isMatrix() || isNeural() || preferredStyle === 'default') delete data.style;
  else {
    data.style = preferredStyle;
    loadSakuga();
  }
  if (isMatrix()) window.hubAsciiLandscape?.($('#view .h-hero'));
  else window.hubAscii?.clear();
  if (isNeural()) window.hubNeural?.();
  else window.hubNeuralFx?.clear();
}

function applyStyle(mode, opts = {}) {
  if (mode === 'ascii') return applyTheme('matrix', opts);
  const m = Object.hasOwn(HUB_STYLES, mode) ? mode : 'default';
  preferredStyle = m;
  renderStyle();
  const pref = $('#hubStyle');
  if (pref) pref.value = m;
  try {
    localStorage.setItem('ach-style', m);
  } catch {}
  syncThemeColorMeta();
  if (!opts.remote) broadcastHubVisualsToFrames();
  if (opts.user) {
    hubVfx.burstEl(opts.el || pref, 'switch');
    hubVfx.haptic('switch');
    pushUiPrefs({ style: m });
  }
}

function applyTheme(mode, opts = {}) {
  const m = Object.hasOwn(HUB_THEMES, mode) ? mode : 'system';
  const spec = HUB_THEMES[m];
  if (m === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = m;
  if (opts.user || m !== 'matrix') setMatrixPending(m === 'matrix');
  renderStyle();
  const pref = $('#hubTheme');
  if (pref) pref.value = m;
  const metaScheme = $('meta[name="color-scheme"]');
  if (metaScheme) metaScheme.content = spec.scheme;
  syncThemeColorMeta();
  if (!opts.remote) broadcastHubVisualsToFrames();
  try { localStorage.setItem('ach-theme', m); } catch {}
  const btn = $('#btnTheme');
  if (btn) {
    btn.innerHTML = spec.icon();
    btn.title = `테마: ${spec.short} (클릭하여 전환)`;
    btn.setAttribute('aria-label', `테마 전환 (현재: ${spec.short})`);
  }
  if (opts.user) {
    hubVfx.burstEl(opts.el || btn || pref, 'switch');
    hubVfx.haptic('switch');
    rememberNeural(m === 'neural' && !sharedNeural);
    pushUiPrefs({ theme: m, style: preferredStyle });
  }
}

function cycleTheme() {
  const cur = (() => { try { return localStorage.getItem('ach-theme') || 'system'; } catch { return 'system'; } })();
  const idx = HUB_THEME_ORDER.indexOf(cur);
  const next = HUB_THEME_ORDER[(idx + 1) % HUB_THEME_ORDER.length];
  applyTheme(next, { user: true, el: $('#btnTheme') });
  toast(`테마를 ${HUB_THEMES[next].label} 모드로 변경했습니다`, 2200);
}

for (const media of ['(prefers-reduced-motion: reduce)','(forced-colors: active)']) {
  window.matchMedia?.(media).addEventListener?.('change', () => {
    if (isMatrix() || isNeural()) broadcastHubVisualsToFrames();
  });
}
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
  if (!document.documentElement.dataset.theme) {
    syncThemeColorMeta();
    broadcastHubVisualsToFrames();
  }
});

// Boot theme + style + visual VFX + alert cue (migrate legacy ach-theme='sakuga' to dark + sakuga style)
(() => {
  let savedTheme = 'system';
  let savedStyle = 'default';
  let savedVfx = 'vivid';
  let savedAlertCue = 'off';
  try {
    const rawTheme = localStorage.getItem('ach-theme');
    const rawStyle = localStorage.getItem('ach-style');
    const rawVfx = localStorage.getItem('ach-vfx');
    const rawCue = localStorage.getItem('ach-alert-cue');
    if (localStorage.getItem('ach-matrix-speed') === 'soft') matrixSpeed = 'soft';
    applyMatrixRain(localStorage.getItem('ach-matrix-rain') || 'auto');
    applyNeuralMode(localStorage.getItem('ach-neural-mode') || 'both');
    applyNeuralFlow(localStorage.getItem('ach-neural-flow') || 'auto');
    pendingMatrix = localStorage.getItem('ach-matrix-pending') === '1';
    if (rawStyle === 'ascii') {
      savedTheme = 'matrix';
      setMatrixPending(true);
    } else if (rawTheme === 'sakuga') {
      savedTheme = 'dark';
      savedStyle = 'sakuga';
    } else {
      if (rawTheme) savedTheme = rawTheme;
      if (rawStyle) savedStyle = rawStyle;
    }
    if (rawVfx) savedVfx = rawVfx;
    if (rawCue) savedAlertCue = rawCue;
  } catch {}
  applyStyle(savedStyle);
  try { applyNavEffect(localStorage.getItem('ach-nav-effect')); } catch { applyNavEffect(); }
  applyTheme(savedTheme);
  applyVfx(savedVfx);
  applyAlertCue(savedAlertCue);
})();

// Capture before menus remove their items. Switches need the updated state after click.
function handleVisualClick(e) {
  if (tabGlide.clicks.has(e) || hubVfx.level() === 'off') return;
  const sakuga = document.documentElement.dataset.style === 'sakuga';
  const embedded = e.currentTarget !== document;
  const styled = sakuga || isMatrix() || isNeural();
  const selector = styled
    ? 'button, a[href], summary, [role="button"], [role="menuitem"], [role="switch"], [role="tab"], input:is([type="checkbox"],[type="radio"],[type="button"],[type="submit"]), .srow-open, .snav-item, .nav-item, .tab, .h-stat, .smart-chip, .att-chip, .slash-option, .ts-sub-item'
    : embedded ? 'button, [role="tab"], input[type="checkbox"]' : 'button, .srow-open, .nav-item, .tab, .h-stat';
  const t = e.target?.closest?.(selector);
  if (!t || t.closest('.sk-samples,.ax-samples,.sk-compose-demo,.settings-index,.fx-pad,.settings-disclosure') || t.id === 'btnTheme' || t.hasAttribute('data-fx-test') || t.matches('[aria-disabled="true"]')) return;
  if (sakuga && t.closest('sakuga-segmented[hub],sakuga-checkbox[hub],sakuga-button[hub]')) return;
  if (sakuga && !embedded && t.matches('.seg:not([role=tablist]) > button') &&
      !t.closest('.session-views,.session-filters,#bar') && window.hubSakuga?.enabled()) {
    const prev = t.parentElement.querySelector('button:is(.on,[aria-pressed=true],[aria-selected=true])');
    if (prev && prev !== t && e.eventPhase === Event.CAPTURING_PHASE) {
      customElements.get('sakuga-segmented')?.dash?.(prev, t);
      return;
    }
  }
  const toggle = t.matches('.sw, .smart-switch, [role="switch"], input[type="checkbox"]');
  if ((e.eventPhase === Event.CAPTURING_PHASE) !== (styled && !toggle)) return;
  if (t.disabled || t.matches(':disabled')) return;
  let kind = 'click';
  if (t.matches('.chat-send-btn, #btnSend, #tsend, #send, #pkSend')) kind = 'send';
  else if (toggle || t.matches('input[type="radio"]')) kind = 'switch';
  else if (t.matches('.seg button, [role="tab"], .srow-open, .snav-item, .nav-item, .tab')) kind = 'tab';
  else if (t.matches('.att-chip')) kind = 'attach';
  if (embedded || styled || !(e.clientX || e.clientY)) hubVfx.burstEl(t, kind, e);
  else hubVfx.emit(e.clientX, e.clientY, kind);
  if (embedded || kind === 'send' || kind === 'switch') hubVfx.haptic(kind);
}

// Navigation may rebuild the pressed control before the next paint.
function wobbleButton(event) {
  if (isMatrix() || isNeural()) return;
  if (tabGlide.clicks.has(event) || !viewMotionEnabled()) return;
  const button = event.target.closest?.('button, [role=tab]');
  if (!button || button.matches(':disabled, [aria-disabled=true], [role=switch], .smart-switch') ||
      button.querySelector('svg[data-hub-icon]') || button.id === 'btnMenu' ||
      button.closest('.chat-comp-host, .chat-reply-in, .tdock-comp, .chat-send-btn, #tsend, #btnSend, #send, #pkSend')) return;
  const doc = button.ownerDocument;
  const row = button.matches('.srow-open') && button.closest('.srow');
  const pressed = row || button;
  requestAnimationFrame(() => {
    if (!viewMotionEnabled()) return;
    let target = pressed;
    if (!target.isConnected) {
      const key = pressed.getAttributeNames().find(k => /^data-(key|dock-toggle|tab|systab|pjtab|dot-id|apptab|vtab|gtab|terms-tab|cal)$/.test(k));
      target = pressed.id ? doc.getElementById(pressed.id) :
        key && doc.querySelector(`[${key}="${CSS.escape(pressed.getAttribute(key))}"]`);
    }
    if (!target?.offsetWidth || target.offsetHeight > 64) return;
    const amount = hubVfx.level() === 'subtle' ? .55 : 1;
    const angle = Math.min(2.2, 165 / target.offsetWidth) * amount;
    target.getAnimations().find(a => a.id === 'hub-button-wobble')?.cancel();
    target.animate([0, -1, .65, -.25, 0].map(k => ({
      rotate: k * angle + 'deg', translate: k * amount + 'px 0', easing: 'ease-in-out'
    })), {id: 'hub-button-wobble', duration: 220});
  });
}

function bindVisualControls(doc) {
  if (doc === document || doc.location.pathname === '/api/dots/app') {
    doc.addEventListener('click', wobbleButton, {capture: true, passive: true});
  }
  if (doc !== document && doc.location.pathname === '/api/dots/app') {
    doc.addEventListener('click', event => {
      if (event.target.closest('#dotStrip [data-dot-id]:not(.active)')) {
        window.hubMotion.enterView(doc.getElementById('chatFeed'), 1, true);
      }
    }, true);
  }
  doc.addEventListener('click', handleVisualClick, { capture: true, passive: true });
  doc.addEventListener('click', handleVisualClick, { passive: true });
  doc.addEventListener('focusin', ({ target }) => {
    if (!target.matches?.('textarea, [contenteditable="true"], select, input:not([type]), input:is([type="text"],[type="search"],[type="number"],[type="email"],[type="password"],[type="url"],[type="range"])')) return;
    if (isMatrix()) return window.hubAscii?.signal(target.closest('.chat-reply-in') || target);
    if (isNeural()) return window.hubNeuralFx?.signal(target.closest('.chat-reply-in') || target);
    if (document.documentElement.dataset.style !== 'sakuga' || hubVfx.level() === 'off' || window.hubMotion.reduced()) return;
    if (target.closest('.chat-reply-in')) return;
    target.animate([{ translate: '0 1px' }, { translate: '0 0' }], { duration: 140, easing: 'ease-out' });
  });
  const lastInput = new WeakMap(), lastErase = new WeakMap();
  function inputPuff({target, isComposing, inputType = ''}) {
    if (!window.hubStyleFx?.enabled() || isComposing) return;
    if (target.closest?.('.sk-samples') || target.matches?.('[autocomplete="one-time-code"],[type="password"]')) return;
    if (!target.matches?.('textarea,input[type="text"],input[type="search"],input[type="range"],[contenteditable="true"]')) return;
    const chat = target.matches('[data-chat-prompt],.chat-reply-in textarea,.sk-compose-demo textarea');
    const erase = chat && /^delete.*Backward$/.test(inputType);
    if (!erase && (inputType.startsWith('delete') || (hubVfx.level() === 'subtle' && target.type !== 'range'))) return;
    if (chat && !erase && (hubVfx.level() !== 'vivid' || target.classList.contains('chat-waving'))) return;
    const special = chat && ['insertLineBreak','insertParagraph','insertFromPaste'].includes(inputType);
    const now = performance.now();
    // A keystroke immediately before Backspace must not suppress its flash.
    const recent = erase ? lastErase : lastInput;
    if (now - (recent.get(target) ?? -Infinity) < (erase ? 65 : special ? 32 : chat ? 125 : 165)) return;
    recent.set(target,now);
    // Allow the native text to paint first. Never queue old particles behind a slow frame.
    const schedule = chat && !erase ? fn => requestAnimationFrame(() => requestAnimationFrame(fn)) : requestAnimationFrame;
    schedule(() => {
      if (recent.get(target) !== now || (chat && !erase && (doc.hidden || lastErase.get(target) > now))) return;
      if (!target.isConnected || !window.hubStyleFx?.enabled()) return;
      if (isMatrix()) {
        if (doc.activeElement === target) window.hubAscii.typing(target, inputType);
        return;
      }
      if (isNeural()) {
        if (doc.activeElement === target) window.hubNeuralFx.typing(target, inputType);
        return;
      }
      const range = target.type === 'range';
      let pos;
      if (range) {
        const fraction = (target.valueAsNumber - Number(target.min || 0)) / (Number(target.max || 100) - Number(target.min || 0));
        if (!Number.isFinite(fraction)) return;
        pos = window.SakugaFX.at(target, fraction, .5);
      } else {
        if (doc.activeElement !== target) return;
        pos = window.hubStyleFx.caret(target);
        if (!pos) return;
        pos.x += scrollX;
        pos.y += scrollY;
      }
      if (doc !== document) {
        const frame = doc.defaultView.frameElement?.getBoundingClientRect();
        if (!frame) return;
        pos.x += frame.left;
        pos.y += frame.top;
      }
      if (erase) {
        const fx = window.SakugaFX;
        fx.kira(pos.x, pos.y - 4, {r:hubVfx.level() === 'subtle' ? 7 : 11, life:.23, col:fx.P.fill, edge:fx.P.ink});
        return;
      }
      if (chat) {
        if (hubVfx.level() === 'vivid' && !target.classList.contains('chat-waving'))
          window.hubSakuga.typing(target,inputType,pos);
        return;
      }
      window.SakugaFX.puff(pos.x, pos.y, range ? {size:5,n:2,life:.26,vy:-14}
        : {size:2.5,n:2,spread:.65,life:.21,vy:-12});
    });
  }
  doc.addEventListener('input', inputPuff);
  doc.addEventListener('compositionend', inputPuff);
  doc.addEventListener('change', ({ target }) => {
    if ((!isMatrix() && !isNeural() && !document.documentElement.dataset.style) || !target.matches?.('select,input[type="range"]')) return;
    if (!target.matches('#hubStyle,#hubTheme,#hubVfx,#hubAlertCue,#neuralMode,#neuralFlow,.sk-samples select')) hubVfx.burstEl(target, 'switch');
  });
}
bindVisualControls(document);
document.addEventListener('change', (e) => {
  const inp = e.target;
  if (inp && inp.tagName === 'INPUT' && inp.type === 'file' && inp.files && inp.files.length > 0) {
    hubVfx.notify('attach', inp.closest('label, .chat-reply-in, .chat-controls') || inp);
  }
}, { passive: true });

// Manual refresh feedback belongs to the view that started the read.
const sessionRefresh = (() => {
  let drag, pill, busy, dismissal, pop;
  const label=()=>sessionKinds.includes(state.sel.kind) || ['home','terms'].includes(state.sel.kind)
    ? '세션 새로고침' : '새로고침';
  const hide=()=>{
    drag=null;
    if(!pill || busy)return;
    clearTimeout(dismissal);
    pop?.cancel();
    pill.classList.remove('ready','complete');
    pill.setAttribute('aria-hidden','true');
    pill.style.opacity='0';
    pill.style.transform='translate(-50%,-100%)';
  };
  const reset=()=>{busy=null;hide();};
  const show=(text,offset=14)=>{
    if(!pill){
      pill=document.createElement('div');
      pill.className='ptr-pill';
      pill.setAttribute('role','status');
      document.body.append(pill);
    }
    if(pill.textContent!==text)pill.textContent=text;
    if(pill.hasAttribute('aria-hidden'))pill.removeAttribute('aria-hidden');
    pill.style.opacity='1';
    pill.style.transform=`translate(-50%,${offset}px)`;
  };
  const celebrate=()=>{
    pill.classList.add('complete');
    if(hubVfx.level()==='off' || window.hubMotion.reduced() || !pill.animate)return;
    const vivid=hubVfx.level()==='vivid';
    pop=pill.animate([{scale:'.96'},{scale:vivid?'1.06':'1.02',offset:.36},{scale:'1'}],
      {id:'session-refreshed',duration:300,easing:'ease-out'});
    if (isMatrix()) return window.hubAscii?.feedback(pill,'done');
    if (isNeural()) return window.hubNeuralFx?.feedback(pill,'done');
    if(vivid && document.documentElement.dataset.navEffect!=='plain' && window.hubSakuga?.enabled()){
      const halfW=pill.offsetWidth/2, topH=pill.offsetHeight/2;
      window.SakugaFX.liquidBurst(pill.offsetLeft+scrollX,pill.offsetTop+14+topH+scrollY,
        {halfW,topH,life:.5});
    }
  };
  async function run(list=false){
    if(busy || document.hidden)return;
    clearTimeout(dismissal);
    pop?.cancel();
    drag=null;
    const job=busy={};
    const kind=state.sel.kind;
    const name=list?'세션 새로고침':label();
    show(name+' 중…');
    pill.classList.remove('ready','complete');
    const pending=new Set();
    let failed, sending, slow=false;
    const showPending=()=>{
      if(job===busy && pending.size===1)show(name+' · '+[...pending][0]+' 응답 대기');
    };
    const delay=setTimeout(()=>{slow=true;showPending();},1500);
    async function watch(part,read){
      pending.add(part);
      try{
        const value=await read();
        if(value===false)failed ||= part;
        if(value==='sending')sending=true;
      }catch{failed ||= part;}
      finally{
        pending.delete(part);
        if(slow)showPending();
      }
    }
    try{
      const chat=$('#view .chat-scroll');
      const reads=[watch('허브',refreshOverview),watch('채팅',()=>chat?._refreshSession?.()),
        watch('SMART',()=>window.ChatProgress?.refresh())];
      if(list || kind==='recent' || kind==='terms')reads.push(watch('목록',()=>refreshRecent(true)));
      if(!list && kind==='projects')reads.push(watch('프로젝트',refreshProjects));
      if(!list && (kind==='gpu' || kind==='research'))reads.push(watch(kind==='gpu'?'GPU':'리서치',()=>refreshVisibleFeed(kind)));
      await Promise.all(reads);
      if(job!==busy || document.hidden)return;
      if(kind==='terms' && state.termsTab==='recent')paintTermsBody();
      if(state.hubDown)failed='허브';
      show(failed ? name+' 실패 · '+failed+' 확인 필요' : sending ? '메시지 전송 후 갱신됩니다' : name+' 완료');
      if(!failed && !sending)celebrate();
      dismissal=setTimeout(hide,failed || sending ? 1700 : 1000);
    }finally{
      clearTimeout(delay);
      if(job===busy)busy=null;
    }
  }
  document.addEventListener('visibilitychange',reset);
  if (!('ontouchstart' in window) && !navigator.maxTouchPoints) return {run,reset};
  const top=()=>$('#view')?.scrollTop<=0 && !document.querySelector('dialog[open],.drw-backdrop:not([hidden])');
  document.addEventListener('touchstart',e=>{
    hide();
    const target=e.target;
    if(busy || e.touches.length!==1 || !target.closest?.('#view,#bar') ||
      target.closest('.chat-progress-host,.smart-log,.smart-switch,.xterm,.chat-scroll,.chat-reply-in,.drw,.dlg,dialog,[role=dialog],#ast,textarea,input,select,[contenteditable=true],.dock-hd') || !top())return;
    for(let el=target;el && !el.matches('#view,#bar');el=el.parentElement){
      if(el.scrollHeight>el.clientHeight+1 && /auto|scroll/.test(getComputedStyle(el).overflowY))return;
    }
    const {clientX:x,clientY:y,identifier:id}=e.touches[0];
    drag={x,y,id,gen:viewGen,ready:false,label:label()};
  },{passive:true,capture:true});
  document.addEventListener('touchmove',e=>{
    if(!drag)return;
    const touch=e.touches[0];
    if(e.touches.length!==1 || touch.identifier!==drag.id || viewGen!==drag.gen || !top())return hide();
    const dy=touch.clientY-drag.y, dx=Math.abs(touch.clientX-drag.x);
    if(dy < -6 || (dx>10 && dx>dy*.8))return hide();
    if(dy<16){
      if(pill?.style.opacity==='1')hide();
      return;
    }
    const ready=dy>=92;
    show((ready?'↻ 놓으면 ':'↓ 당겨서 ')+drag.label,Math.min(54,Math.round(dy*.6)-28));
    if(ready && !drag.ready)hubVfx.haptic('click');
    drag.ready=ready;
    pill.classList.toggle('ready',ready);
  },{passive:true,capture:true});
  document.addEventListener('touchend',e=>{
    if(!drag?.ready || e.touches.length || viewGen!==drag.gen || !top())return hide();
    void run();
  },{passive:true,capture:true});
  document.addEventListener('touchcancel',hide,{passive:true,capture:true});
  return {run,reset};
})();

// App Launch Real Hub Icon (icon.svg) Orbital Assembly + Hero Fly-to-Header Splash
function playHubSplash(force = false) {
  if (typeof document === 'undefined' || !document.body) return false;
  if (isMatrix() && !window.hubAscii?.enabled()) return false;
  if (!force && window.hubMotion?.reduced?.()) return false;
  document.getElementById('hubSplash')?.remove();
  const splash = document.createElement('div');
  splash.id = 'hubSplash';
  splash.className = 'hub-splash';
  splash.style.pointerEvents = 'none';
  splash.setAttribute('aria-hidden', 'true');
  splash.innerHTML = `<div class="hub-splash-veil"></div><div class="hub-splash-aura"></div><div class="hub-splash-core">
    <svg class="hub-splash-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <g class="sp-bg">
        <rect width="64" height="64" rx="15" fill="#161922"/>
        <rect x="1" y="1" width="62" height="62" rx="14" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
      </g>
      <line class="sp-spoke" x1="18" y1="18" x2="32" y2="30" stroke="#f8fafc" stroke-width="4.5" stroke-linecap="round"/>
      <line class="sp-spoke" x1="46" y1="18" x2="32" y2="30" stroke="#f8fafc" stroke-width="4.5" stroke-linecap="round"/>
      <line class="sp-spoke" x1="32" y1="48" x2="32" y2="30" stroke="#f8fafc" stroke-width="4.5" stroke-linecap="round"/>
      <circle class="sp-n1" cx="18" cy="18" r="5" fill="#f8fafc"/>
      <circle class="sp-n2" cx="46" cy="18" r="5" fill="#f8fafc"/>
      <circle class="sp-n3" cx="32" cy="48" r="5" fill="#f8fafc"/>
      <circle class="sp-ring" cx="32" cy="30" r="10" stroke="var(--accent, #e07a54)" stroke-width="2" fill="none"/>
      <circle class="sp-ring2" cx="32" cy="30" r="10" stroke="var(--accent, #e07a54)" stroke-width="1.2" fill="none"/>
      <circle class="sp-hub" cx="32" cy="30" r="7.5" fill="var(--accent, #e07a54)" stroke="#161922" stroke-width="2.5"/>
    </svg>
    <span class="hub-splash-label">AGENT CLI HUB</span>
  </div>`;
  document.body.append(splash);
  // Hero Shared-Element Flight into header brand logo (#mBrandHome / #brandHome)
  setTimeout(() => {
    if (!splash.isConnected) return;
    splash.classList.add('flying');
    const svg = splash.querySelector('.hub-splash-svg');
    const target = [document.getElementById('mBrandMark'), document.getElementById('brandMark'), document.getElementById('mBrandHome'), document.getElementById('brandHome')]
      .find((el) => el && el.getBoundingClientRect().width > 0);
    if (svg && target && svg.animate) {
      const from = svg.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const dx = (to.left + to.width / 2) - (from.left + from.width / 2);
      const dy = (to.top + to.height / 2) - (from.top + from.height / 2);
      const scale = Math.max(0.24, Math.min(0.45, Math.min(to.width, to.height) / Math.max(1, from.width)));
      svg.animate([
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: `translate(${(dx * 0.55).toFixed(1)}px, ${(dy * 0.45).toFixed(1)}px) scale(0.72)`, opacity: 0.96, offset: 0.48 },
        { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})`, opacity: 0 },
      ], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
    }
  }, 780);
  setTimeout(() => splash.remove(), 1240);
  return true;
}
window.playHubSplash = playHubSplash;

// Liquid Stretch Pill Segmented Tabs, Live Chat Bubble Pop-in, Count-up, Touch Ripple & Icon Micro-Motions
(() => {
  function syncSegPill(seg) {
    // Dock toggles paint their own highlights and never display a sliding pill.
    if (!seg?.isConnected || seg.matches('#bar .bar-dock-seg')) return;
    const active = seg.querySelector('button.on.is-focused') || seg.querySelector('button.on');
    let pill = seg.querySelector(':scope > .seg-pill');
    if (!active) {
      if (pill) pill.style.opacity = '0';
      return;
    }
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'seg-pill';
      pill.setAttribute('aria-hidden', 'true');
      seg.prepend(pill);
      seg.classList.add('has-pill');
    }
    const left = active.offsetLeft;
    const top = active.offsetTop + 2;
    const width = active.offsetWidth;
    const height = Math.max(20, active.offsetHeight - 4);
    if (!width || !height) return;
    const prev = pill._pos;
    const sakuga = document.documentElement.dataset.style === 'sakuga';
    const animate = viewMotionEnabled() && (!sakuga || window.hubSakuga?.enabled());
    if (prev && (prev.left !== left || prev.width !== width) && prev.top === top && pill.animate && animate) {
      const minL = Math.min(prev.left, left);
      const maxR = Math.max(prev.left + prev.width, left + width);
      const stretchW = Math.min(maxR - minL, Math.max(prev.width, width) * 1.65);
      const midL = prev.left < left ? prev.left + (left - prev.left) * 0.25 : left;

      pill._anim?.cancel();
      pill._anim = pill.animate([
        { transform: `translateX(${prev.left}px) scaleY(1)`, width: `${prev.width}px` },
        { transform: `translateX(${midL}px) scaleY(0.84)`, width: `${stretchW}px`, offset: 0.42 },
        { transform: `translateX(${left}px) scaleY(1)`, width: `${width}px` },
      ], {
        duration: sakuga ? 220 : 300,
        easing: sakuga ? 'cubic-bezier(0.18, 1, 0.3, 1)' : 'cubic-bezier(0.22, 1.15, 0.36, 1)',
      });
    }
    pill._pos = { left, top, width, height };
    pill.style.top = `${top}px`;
    pill.style.height = `${height}px`;
    pill.style.width = `${width}px`;
    pill.style.transform = `translateX(${left}px)`;
    pill.style.opacity = '1';
  }

  function syncAllSegPills() {
    document.querySelectorAll('.session-views .seg').forEach(syncSegPill);
  }
  window.__hubSyncSegPills = syncAllSegPills;

  let pillFrame;
  function schedulePills() {
    if (pillFrame) return;
    pillFrame = requestAnimationFrame(() => {
      pillFrame = 0;
      syncAllSegPills();
    });
  }
  const bar = document.getElementById('bar');
  if (bar && typeof MutationObserver === 'function') {
    new MutationObserver(schedulePills)
      .observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  window.addEventListener('resize', schedulePills, { passive: true });
  schedulePills();

  // Live Chat Message Bubble Spring Pop-in + Eased Home Stat Number Count-Up
  const viewRoot = document.getElementById('view');
  window.animateStatNum = (el, rawTarget = el.textContent) => {
    const from = el._statTarget == null ? 0 : parseInt(el.textContent, 10) || 0;
    if (el._statTarget === rawTarget) return;
    el._statTarget = rawTarget;
    cancelAnimationFrame(el._statFrame);
    const raw = rawTarget.trim();
    const m = /^(\d{1,5})(개|%|건|명|회|GB|MB)?$/.exec(raw);
    if (!m || window.hubMotion?.reduced?.()) {
      if (el.textContent !== rawTarget) el.textContent = rawTarget;
      return;
    }
    const target = Number(m[1]);
    const unit = m[2] || '';
    if (target === from || (from === 0 && target <= 1)) {
      if (el.textContent !== rawTarget) el.textContent = rawTarget;
      return;
    }
    const start = performance.now();
    const dur = document.documentElement.dataset.style === 'sakuga' ? 360 : 480;
    const step = (now) => {
      if (!el.isConnected) return;
      const p = Math.max(0, Math.min(1, (now - start) / dur));
      const eased = 1 - Math.pow(1 - p, 3);
      const text = Math.round(from + (target - from) * eased) + unit;
      if (el.textContent !== text) el.textContent = text;
      if (p < 1) el._statFrame = requestAnimationFrame(step);
    };
    el._statFrame = requestAnimationFrame(step);
  };
  if (viewRoot && typeof MutationObserver === 'function') {
    new MutationObserver((records) => {
      if (window.hubMotion?.reduced?.() || (isMatrix() && !window.hubAscii?.enabled()) || (isNeural() && !window.hubNeuralFx?.enabled())) return;
      const addedMsgs = [];
      for (const rec of records) {
        for (const node of rec.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (!node._feedUpdate && node.matches?.('.msg.user, .msg.assistant')) addedMsgs.push(node);
          if (node.matches('.msg') || node.closest('.chat-scroll')) continue;
          if (node.matches?.('.h-stat-val')) animateStatNum(node);
          else node.querySelectorAll?.('.h-stat-val').forEach(el => animateStatNum(el));
        }
      }
      if (addedMsgs.length === 0 || addedMsgs.length > 4) return;
      addedMsgs.forEach((el) => {
        if (el.matches('.msg.assistant') && el.closest('.chat-scroll[data-streaming]')) return;
        if (isMatrix()) {
          if (el.matches('.msg.assistant')) window.hubAscii.reply(el.querySelector('.msg-bubble'));
          return;
        }
        if (isNeural()) {
          if (el.matches('.msg.assistant')) window.hubNeuralFx.reply(el.querySelector('.msg-bubble'));
          return;
        }
        el.classList.add('hub-msg-enter');
        setTimeout(() => el.classList.remove('hub-msg-enter'), 440);
      });
    }).observe(viewRoot, { childList: true, subtree: true });
  }

  // Tactile Touch / Click Ink Ripple
  function spawnRipple(x, y) {
    if (window.hubMotion?.reduced?.() || !document.body || !Element.prototype.animate) return;
    const sakuga = document.documentElement.dataset.style === 'sakuga';
    const size = 88;
    const r = document.createElement('span');
    r.className = 'hub-ripple';
    r.setAttribute('aria-hidden', 'true');
    r.style.width = `${size}px`;
    r.style.height = `${size}px`;
    r.style.left = `${x - size / 2}px`;
    r.style.top = `${y - size / 2}px`;
    document.body.append(r);
    let gone = false;
    const clean = () => { if (!gone) { gone = true; r.remove(); } };
    try {
      const a = r.animate([
        { transform: 'scale(0.15)', opacity: 0.88 },
        { transform: 'scale(1.12)', opacity: 0 },
      ], {
        duration: sakuga ? 240 : 340,
        easing: sakuga ? 'cubic-bezier(0.12, 1, 0.24, 1)' : 'cubic-bezier(0.16, 1, 0.3, 1)',
      });
      a.onfinish = a.oncancel = clean;
      setTimeout(clean, 440);
    } catch { clean(); }
  }

  function pulseClass(el, cls, ms = 360) {
    if (!el || window.hubMotion?.reduced?.()) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  }

  // Send button ready pop when user types first char into empty composer
  document.addEventListener('input', (e) => {
    const ta = e.target;
    if (!ta || ta.tagName !== 'TEXTAREA') return;
    const has = ta.value.trim().length > 0;
    if (has && !ta._hadText) {
      const sendBtn = ta.closest('.chat-reply-in, .tdock-comp')?.querySelector('.chat-send-btn, #btnSend, #tsend');
      if (sendBtn && isMatrix()) window.hubAscii?.signal(sendBtn);
      else if (sendBtn && isNeural()) window.hubNeuralFx?.signal(sendBtn);
      else if (sendBtn && hubVfx.level() !== 'off') pulseClass(sendBtn, 'hub-send-ready', 320);
    }
    ta._hadText = has;
  }, { passive: true });

  document.addEventListener('change', (e) => {
    const grp = e.target && e.target.closest ? e.target.closest('.settings-group') : null;
    if (grp && !isMatrix() && !document.documentElement.dataset.style) pulseClass(grp, 'hub-setting-flash', 540);
  }, { passive: true });

  document.addEventListener('click', (e) => {
    const t = e.target?.closest?.('button, [data-fav], .srow-open, .h-stat, .snav-item');
    if (tabGlide.clicks.has(e) || !t || t.disabled) return;
    if (isMatrix()) return;
    if (document.documentElement.dataset.style) {
      const seg = t.closest('.session-views .seg');
      if (seg) requestAnimationFrame(() => syncSegPill(seg));
      return;
    }
    if ((e.clientX || e.clientY) && t.matches('.srow-open, .h-stat, .snav-item, button.primary, .fx-test-btns button, .more-menu button, .scroll-bottom-btn')) {
      spawnRipple(e.clientX, e.clientY);
    }
    if (t.id === 'btnTheme' || t.id === 'brandHome' || t.id === 'mBrandHome') pulseClass(t.querySelector('.ico, svg, img') || t, 'hub-icon-morph', 360);
    else if (t.id === 'mBtnNew' || t.id === 'btnSideNew') pulseClass(t.querySelector('svg') || t, 'hub-plus-spin', 440);
    else if (t.matches('.fav-btn, [data-fav]')) pulseClass(t.querySelector('svg') || t, 'hub-star-pop', 360);
    else if (!t.querySelector('[data-hub-icon=copy]') && t.matches('.copy-btn, [data-copy], button[title*="복사"], button[aria-label*="복사"]')) pulseClass(t.querySelector('svg, .ico') || t, 'hub-copy-pop', 360);
    else if (t.closest('.session-views .seg')) requestAnimationFrame(() => syncSegPill(t.closest('.session-views .seg')));
  }, { passive: true });
})();

$('#brandHome').onclick = (e) => {
  e.stopPropagation();
  toggleServerStatusPopover(e.currentTarget);
};
$('#mBrandHome').onclick = (e) => {
  e.stopPropagation();
  toggleServerStatusPopover(e.currentTarget);
};
function currentViewCwd() {
  const s = state.sel || {};
  if (s.kind === 'term') return state.terms.find((x) => String(x.id) === String(s.id))?.cwd || '';
  if (s.kind === 'recent' || s.kind === 'session') return recentSession(s.id)?.cwd || '';
  if (s.kind === 'projects') return (state.projects || []).find((x) => x.id === s.id)?.cwd || '';
  return '';
}
$('#btnSideNew').onclick = () => openNewTermDrawer(currentViewCwd());
$('#mBtnNew').onclick = () => openNewTermDrawer(currentViewCwd());
$('#btnSideCollapse').onclick = () => setSideCollapsed(true);
$('#btnSideReopen').onclick = () => setSideCollapsed(false);
function setSidebarOpen(open) {
  const button = $('#btnMenu');
  const wasOpen = document.body.classList.contains('drawer');
  if (!open && wasOpen && $('.side').contains(document.activeElement)) button.focus();
  clearTimeout(setSidebarOpen._enterTimer);
  if (open && !wasOpen) {
    document.body.classList.add('drawer-entering');
    setSidebarOpen._enterTimer = setTimeout(() => document.body.classList.remove('drawer-entering'), 560);
  } else if (!open) {
    document.body.classList.remove('drawer-entering');
  }
  document.body.classList.toggle('drawer', open);
  button.setAttribute('aria-expanded', String(open));
  button.setAttribute('aria-label',open?'목록 닫기':'목록 열기');
  if (open) {
    resumeVisibleFeeds();
    $('#brandHome').focus();
  }
}
$('#btnMenu').onclick = () => setSidebarOpen(!document.body.classList.contains('drawer'));
$('#backdrop').onclick = () => setSidebarOpen(false);
$('.side').addEventListener('keydown', e => {
  if (e.key === 'Escape' && !e.defaultPrevented && document.body.classList.contains('drawer')) setSidebarOpen(false);
});
hubNarrow.addEventListener('change', () => {
  setSidebarOpen(false);
  resumeVisibleFeeds();
  if (!hubNarrow.matches) window.HUB_UX?.syncGpuChip?.();
});
$('#btnTheme').onclick = () => cycleTheme();
$('#btnLang').onclick = () => toggleLang();
$('#btnPhone').onclick = () => openPhoneDrawer();
const sideFilterIn = $('#sideFilter');
if (sideFilterIn) {
  let sideComposing = false;
  let previousFilter = sideFilterIn.value;
  function filterFeedback() {
    if (previousFilter && !sideFilterIn.value && !window.hubMotion.reduced()) {
      const ghost = document.createElement('span');
      ghost.className = 'filter-residue';
      ghost.setAttribute('aria-hidden', 'true');
      // Keep the transient overlay bounded even after a large paste.
      const chunks = previousFilter.slice(0, 96).match(/.{1,4}/gu) || [];
      for (const text of chunks) {
        const part = document.createElement('span');
        part.textContent = text;
        ghost.append(part);
      }
      sideFilterIn.after(ghost);
      setTimeout(() => ghost.remove(), 160);
    }
    previousFilter = sideFilterIn.value;
  }
  sideFilterIn.addEventListener('input', filterFeedback);
  sideFilterIn.addEventListener('compositionstart', () => { sideComposing = true; });
  const updateResults = () => {
    state.sideFilter = sideFilterIn.value;
    renderSide();
    window.hubStyleFx?.reveal?.($('#side'), '.srow[data-key]:not([hidden])', 0, 140);
  };
  sideFilterIn.addEventListener('compositionend', () => { sideComposing = false; updateResults(); });
  sideFilterIn.addEventListener('input', (e) => { if (!sideComposing && !e.isComposing) updateResults(); });
  sideFilterIn.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { sideFilterIn.value = ''; filterFeedback(); state.sideFilter = ''; renderSide(); }
  });
}
const sideResize = $('#sideResize');
if (sideResize) {
  const setSideWidth = (width) => {
    const px = Math.max(248, Math.min(380, Math.round(width)));
    document.documentElement.style.setProperty('--side-w', `${px}px`);
    sideResize.setAttribute('aria-valuenow', String(px));
    return px;
  };
  const saveSideWidth = () => {
    try { localStorage.setItem('ach-side-width', sideResize.getAttribute('aria-valuenow')); } catch {}
    window.dispatchEvent(new Event('resize'));
  };
  const currentWidth = () => sideResize.parentElement.getBoundingClientRect().width;
  try {
    const saved = Number(localStorage.getItem('ach-side-width'));
    if (saved >= 248 && saved <= 380) setSideWidth(saved);
  } catch {}
  const syncSideWidth = () => {
    const width = Math.round(currentWidth());
    if (width >= 248 && width <= 380) sideResize.setAttribute('aria-valuenow', String(width));
  };
  syncSideWidth();
  sideResize.addEventListener('focus', syncSideWidth);
  new ResizeObserver(syncSideWidth).observe(sideResize.parentElement);
  sideResize.onpointerdown = (e) => {
    if (e.button !== 0) return;
    sideResize.setPointerCapture(e.pointerId);
    sideResize.classList.add('dragging');
  };
  sideResize.onpointermove = (e) => { if (sideResize.hasPointerCapture(e.pointerId)) setSideWidth(e.clientX); };
  sideResize.onlostpointercapture = () => { sideResize.classList.remove('dragging'); saveSideWidth(); };
  sideResize.onkeydown = (e) => {
    const width = currentWidth();
    const next = { ArrowLeft: width - 20, ArrowRight: width + 20, Home: 248, End: 380 }[e.key];
    if (next == null) return;
    e.preventDefault();
    setSideWidth(next);
    saveSideWidth();
  };
}
$('#btnSideMore').onclick = (e) => {
  e.stopPropagation();
  const opener = e.currentTarget;
  openMoreMenu(opener, [
    { heading: '원격 · 기기' },
    { label: 'Windows Sandbox', icon: ICO.monitor || ICO.terminal, onClick: () => openSandboxDialog(opener) },
    { label: '원격 기기 관리', icon: ICO.gpu, onClick: () => { state.gpuTab = 'devices'; select({ kind: 'gpu' }); } },
    { heading: '보기 · 알림' },
    !desktopInvoke && state.mobileWeb?.push && window.HubSessionPush && {
      label: '세션 푸시 알림', icon: ICO.phone, onClick: () => window.HubSessionPush.open(),
    },
    {
      label: desktopInvoke ? '작업 완료·확인 필요 알림' : '작업 완료 데스크톱 알림',
      checked: !!state.notifyEnabled,
      icon: ICO.bell,
      onClick: async () => {
        if (!desktopInvoke && !state.notifyEnabled) {
          if (!isSecureContext) return toast('HTTPS 주소로 Hub에 접속하세요.');
          if (!window.Notification) return toast('이 브라우저에서는 지원하지 않습니다. iPhone은 홈 화면에 추가한 앱에서 여세요.');
          if (Notification.permission === 'default') await Notification.requestPermission().catch(() => {});
          if (Notification.permission !== 'granted') return toast('기기 또는 브라우저 설정에서 Hub 알림을 허용하고 다시 시도하세요.');
        }
        state.notifyEnabled = !state.notifyEnabled;
        try { localStorage.setItem('ach-notify', state.notifyEnabled ? '1' : '0'); } catch {}
        toast(desktopInvoke
          ? (state.notifyEnabled ? '작업 완료·확인 필요 알림을 켰습니다' : '작업 완료·확인 필요 알림을 껐습니다')
          : (state.notifyEnabled ? '작업 완료 알림을 켰습니다' : '작업 완료 알림을 껐습니다'));
      },
    },
    {
      label: '숨은 콘솔 창 표시', checked: !!state.showHidden,
      icon: ICO.terminal,
      onClick: () => { state.showHidden = !state.showHidden; renderSide(); if (state.sel.kind === 'terms') paintTermsBody(); else if (state.sel.kind === 'home') refreshHomeWidgets(); },
    },
    {
      label: 'Claude 데스크톱 세션 표시', checked: !!state.showDesktop,
      icon: ICO.settings,
      onClick: () => { state.showDesktop = !state.showDesktop; try { localStorage.setItem('ccd-show-desktop', state.showDesktop ? '1' : ''); } catch {} renderSide(); },
    },
    { divider: true },
    { label: '언어 전환 (KO / EN)', icon: ICO.settings, onClick: () => toggleLang() },
    { label: '단축키 · 레이아웃 프리셋 (?)', icon: ICO.clock || ICO.settings, onClick: () => window.HUB_OPS?.openShortcutsModal?.() },
  ]);
};

window.openWorkspaceRulesDialog = async function openWorkspaceRulesDialog(explicitCwd = '') {
  const curTerm = state.sel?.kind === 'term' ? (state.terms || []).find((t) => String(t.id) === String(state.sel.id)) : null;
  const curRec = state.sel?.kind === 'recent' ? (state.recent || []).find((r) => r.sessionId === state.sel.id) : null;
  const cwd = explicitCwd || curTerm?.cwd || curRec?.cwd || '';
  if (!cwd) return toast('먼저 작업 폴더가 있는 세션을 선택하세요.');
  let data;
  try {
    data = await api(`/api/workspace/rules?cwd=${encodeURIComponent(cwd)}`, { requireOk: true });
  } catch (err) {
    return toast(err.message || '규칙 파일을 불러오지 못했습니다.', 4000, 'danger');
  }
  const files = data.files || [];
  const available = data.available || ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.cursorrules'];
  let activePath = files[0]?.path || available[0];
  const byPath = new Map(files.map((f) => [f.path, f.content]));
  const d = document.createElement('dialog');
  d.className = 'pj-dialog';
  d.style.cssText = 'width:min(760px,calc(100vw - 24px));max-height:88dvh';
  d.setAttribute('aria-label', '프로젝트 규칙 · 메모리 편집');
  const paint = () => {
    const names = [...new Set([...available, ...files.map((f) => f.path)])];
    const opts = names.map((n) => `<option value="${esc(n)}"${n === activePath ? ' selected' : ''}>${esc(n)}${byPath.has(n) ? '' : ' (새 파일)'}</option>`).join('');
    d.innerHTML = `<form style="display:flex;flex-direction:column;gap:10px">
      <div class="dlg-head"><h3 style="margin:0">프로젝트 규칙 · 메모리 편집</h3><button type="button" class="ghost icon-btn btn-sm" data-wr-close aria-label="닫기">${ICO.close}</button></div>
      <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">
        <select data-wr-file class="btn-sm" aria-label="규칙 파일">${opts}</select>
        <span class="ums" style="margin:0;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(cwd)}">${esc(cwd)}</span>
      </div>
      <textarea data-wr-text rows="16" style="width:100%;font-family:var(--font-mono,monospace);font-size:12.5px;line-height:1.5">${esc(byPath.get(activePath) || '')}</textarea>
      <div class="dlg-foot">
        <button type="button" data-wr-close>닫기</button>
        <button type="submit" class="primary">저장</button>
      </div>
    </form>`;
    d.querySelectorAll('[data-wr-close]').forEach((b) => { b.onclick = () => d.close(); });
    d.querySelector('[data-wr-file]').onchange = (ev) => {
      byPath.set(activePath, d.querySelector('[data-wr-text]').value);
      activePath = ev.target.value;
      paint();
    };
    d.querySelector('form').onsubmit = async (ev) => {
      ev.preventDefault();
      const content = d.querySelector('[data-wr-text]').value;
      try {
        await api('/api/workspace/rules', { method: 'POST', body: { cwd, path: activePath, content }, requireOk: true });
        byPath.set(activePath, content);
        toast(`${activePath} 저장 완료`);
      } catch (err) {
        toast(err.message || '저장 실패', 4000, 'danger');
      }
    };
  };
  document.body.append(d);
  d.onclose = () => d.remove();
  paint();
  d.showModal();
};

// ---------- boot ----------
function selectionFromHash() {
  const hm = /^#([a-z-]+)(?::([^:]+)(?::([a-z]+)(?::(\d+\.\d+\.\d+))?)?)?$/.exec(location.hash || '');
  const version = hm?.[1] === 'projects' && hm[4];
  return hm ? { sel: { kind: hm[1], ...(hm[2] ? { id: hm[2] } : {}), ...(version ? { version } : {}) }, tab: hm[3] || undefined } : null;
}

function terminalExists(id) {
  return state.terms.some((t) => String(t.id) === String(id));
}

// A missing first snapshot cannot identify a terminal. Keep the route until
// the user navigates away or a fresh overview confirms the target.
function restoreTerminalRoute(sel, tab, previous) {
  const terminal = sel.kind === 'term';
  const matches = item => String(item.id) === String(sel.id);
  const prior = previous?.sel?.kind === sel.kind && matches(previous.sel) ? previous : null;
  const gen = viewGen;
  let pane, checked = false, scheduled = false;
  function sync() {
    if (gen !== viewGen) return;
    const item = (terminal ? state.terms : state.consoles).find(matches);
    const bound = !terminal && item && sessionOfConsole(item)?.sessionId;
    const replaced = terminal ? prior?.termStartedAt && item?.startedAt && prior.termStartedAt !== item.startedAt
      : prior?.sel.session && bound && prior.sel.session !== bound;
    const pending = state.hubDown || (terminal && (item?.restoring || (!item && state.services?.ptyHost?.ok === false)));
    const ready = item && (terminal || !prior?.sel.session || bound);
    if (pending) checked = false;
    else if (replaced || (!ready && checked)) {
      select({kind:'home'});
      toast(replaced ? '이전에 열었던 세션이 변경됐습니다. 목록에서 다시 선택하세요.' : '열려 있던 세션을 찾을 수 없습니다.', 4500);
      return;
    }
    if (!pending && ready) return select(sel, tab);
    if (!pane) {
      const view = $('#view');
      view.innerHTML = `<div class="page-wrap" data-restore-session>
        <div class="h-empty-card"><b role="status"></b>
          <button type="button" class="btn-sm">세션 목록 보기</button></div></div>`;
      pane = view.firstElementChild;
      pane._restore = sync;
      $('button', pane).onclick = () => select({kind:'terms'});
    }
    const label = state.hubAuthRequired ? '허브 접속 인증이 필요합니다.' : state.hubDown
      ? '연결이 복구되면 세션을 엽니다.' : '열려 있던 세션을 확인하고 있습니다.';
    const status = $('[role=status]', pane);
    if (status.textContent !== label) status.textContent = label;
    if (state.hubDown || scheduled) return;
    scheduled = true;
    // Overview snapshots may be cached for 2.5 seconds during PTY recovery.
    viewTimer = setTimeout(() => {
      scheduled = false;
      if (gen !== viewGen || document.hidden) return;
      checked = !pending;
      void refreshChangedFeed('overview');
    }, 2700);
  }
  sync();
}

if (desktopInvoke) window.addEventListener('hashchange', () => {
  if (!booted || !/^#term:[1-9][0-9]{0,15}$/.test(location.hash)) return;
  const { sel } = selectionFromHash();
  select(terminalExists(sel.id) ? sel : { kind: 'home' });
});

function initialSelection(previous) {
  let restored = null;
  try {
    const fromHash = selectionFromHash();
    if (fromHash?.sel.kind === 'term' && previous?.sel?.kind === 'term' && previous.sel.id === fromHash.sel.id) {
      fromHash.sel = { ...previous.sel, ...fromHash.sel };
    }
    if (fromHash?.sel.kind === 'recent' && previous?.sel?.archivedRecord?.sessionId === fromHash.sel.id) {
      fromHash.sel.archivedRecord = previous.sel.archivedRecord;
    }
    const saved = fromHash || previous;
    const s = saved?.sel;
    if (s && ['home', 'terms', 'projects', 'appearance', 'usage', 'calendar', 'schedules', 'apps', 'gpu', 'vault', 'operator', 'recent', 'research', 'gemini', 'structured'].includes(s.kind)) restored = saved;
    else if (['term','console'].includes(s?.kind) && /^\d+$/.test(s.id)) restored = saved;
  } catch {}
  return restored;
}

(async () => {
  const open = qs.get('open') || '';
  let previous;
  try { previous = JSON.parse(localStorage.getItem('ach-last-sel') || 'null'); } catch {}
  const restored = initialSelection(previous);
  const openingSession = open ? /^(?:[tc]:\d+$|session:|switch:)/.test(open) : sessionKinds.includes(restored?.sel.kind);
  if (!openingSession) playHubSplash(false);
  const historyTarget = open.startsWith('session:') ? {kind:'recent', id:open.slice(8)}
    : !open && !qs.has('q') && restored?.sel.kind === 'recent' ? restored.sel : null;
  const historyId = historyTarget?.id;
  const needRecent = open.startsWith('switch:') || (historyId && !/^(chat-|gemini-)/.test(historyId));
  const needProjects = open.startsWith('research:');
  const startGen = viewGen;
  let loadingText = '허브에 연결하는 중…';
  const loading = setTimeout(() => {
    if (startGen !== viewGen || $('#view').firstElementChild) return;
    $('#view').innerHTML = '<div class="hub-skeleton session-loading" role="status">' + loadingText + '</div>';
  }, 220);
  const overview = refreshOverview();
  const index = (needRecent || !document.body.classList.contains('side-collapsed')) && refreshRecent();
  const tab = open ? qs.get('tab') : restored?.tab;
  const canReadHistory=historyId && !historyTarget.archivedRecord && !(historyTarget.at >= 0)
    && !['files','floorplan'].includes(tab) && !document.hidden && navigator.onLine!==false;
  // An explicit session ID is independent of the terminal inventory. Never guess a terminal binding.
  const early=index && remoteHubReads && canReadHistory && !recentSession(historyId)
    ? prepareOpeningTranscript(historyTarget,index,openingHistory=new AbortController()) : null;
  if(early)previewOpeningHistory(historyTarget,openingHistory.signal,startGen);
  const resume=!open && !qs.has('q') && remoteHubReads && restored?.sel.kind==='term'
    && previous?.sel?.kind==='term' && previous.sel.id===restored.sel.id && previous.termStartedAt
    && (restored.tab||previous.tab)==='chat' && previous.termSessionId && !document.hidden
    && navigator.onLine!==false ? restored.sel : null;
  if(resume)startOpeningTranscript(resume,previous.termSessionId,openingHistory=new AbortController());
  await Promise.all([overview, needProjects && refreshProjects()]);
  if(resume&&!state.terms.some(t=>String(t.id)===String(resume.id)&&t.startedAt===previous.termStartedAt
    && t.sessionId===previous.termSessionId && t.exited===null && !t.restoring)){
    openingHistory.abort();
    openingTranscripts.delete(resume);
  }
  // The CLI can come from a connected session, its transcript or the index.
  const linked = historyId && (state.terms.find(t => t.sessionId === historyId && t.exited === null) ||
    state.live.find(s => s.sessionId === historyId));
  if (index && !displayAgent(linked) && !historyTarget?.archivedRecord && startGen === viewGen) {
    loadingText = '대화 정보를 확인하는 중…';
    const label = $('#view > .session-loading');
    if (label) label.textContent = loadingText;
    // Navigation releases boot immediately. The shared index can still populate the sidebar.
    const route = openingHistory ??= new AbortController();
    const changed = new Promise(done=>route.signal.addEventListener('abort',done,{once:true}));
    const history = early || (canReadHistory && !recentSession(historyId) && !state.hubDown
      ? prepareOpeningTranscript(historyTarget, index, route) : index);
    await Promise.race([history,changed]);
  }
  openingHistory = null;
  clearTimeout(loading);
  setInterval(whenShown(() => { if (['home', 'calendar'].includes(state.sel.kind)) {
    const gen = viewGen;
    void loadCalendar().then(() => {
      if (gen === viewGen && state.sel.kind === 'calendar' && !document.querySelector('.drw-backdrop,dialog[open]')) paintCalendar();
    });
  } }), 60000);
  booted = true;
  bootedAt = Date.now();
  const checkDailyTokenBudget = async () => {
    let budget = 0;
    try { budget = Number(localStorage.getItem('ach-daily-token-budget') || 0); } catch {}
    if (!(budget > 0)) return;
    try {
      const res = await api('/api/codex/tokens');
      const todayKey = new Date().toISOString().slice(0, 10);
      const rows = Array.isArray(res?.daily) ? res.daily : (Array.isArray(res?.byDay) ? res.byDay : []);
      const todayRow = rows.find((x) => String(x?.day || x?.date || '').startsWith(todayKey));
      const used = Number(todayRow?.total ?? todayRow?.tokens ?? res?.today?.total ?? 0);
      if (!(used > 0)) return;
      const pct = Math.round((used / budget) * 100);
      const level = pct >= 100 ? 100 : pct >= 80 ? 80 : 0;
      if (!level) return;
      const warnKey = `ach-budget-warn-${todayKey}-${level}`;
      if (sessionStorage.getItem(warnKey)) return;
      sessionStorage.setItem(warnKey, '1');
      toast(
        `일일 토큰 예산 ${level >= 100 ? '초과' : '임박'} (${pct}% · ${used.toLocaleString()} / ${budget.toLocaleString()})`,
        6000,
        level >= 100 ? 'danger' : 'default',
      );
    } catch {}
  };
  setTimeout(() => { void checkDailyTokenBudget(); }, 4500);
  setInterval(whenShown(() => { void checkDailyTokenBudget(); }), 120000);
  function syncSharedUiPrefs() {
    if (uiPrefsWriting) return uiPrefsWriting.then(syncSharedUiPrefs);
    if (uiPrefsRead) return uiPrefsRead;
    const read = api('/api/ui-prefs', {signal:AbortSignal.timeout(10000)}).then(r => {
      if (uiPrefsRead !== read || !r?.prefs) return;
      applyRemoteUiPrefs(r.prefs, false, r.themes);
    }).catch(() => {}).finally(() => {
      if (uiPrefsRead === read) uiPrefsRead = null;
    });
    return uiPrefsRead = read;
  }
  window.__hubSyncUiPrefs = syncSharedUiPrefs;
  setInterval(whenShown(() => { void syncSharedUiPrefs(); }), 15000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void syncSharedUiPrefs();
  });
  setInterval(whenShown(() => {
    const attention = (state.terms || []).filter((t) => t && (t.state === 'input' || t.state === 'approval')).length;
    hubVfx.setBadge(attention);
  }), 5000);
  setInterval(whenShown(() => { if (state.sel.kind === 'research' || state.research?.length) void refreshVisibleFeed('research'); }), 10000);
  setInterval(whenShown(() => { if (['home', 'usage'].includes(state.sel.kind)) void refreshUsage(); }), 120000);
  if (startGen !== viewGen) resumeVisibleFeeds();
  else if (/^[tc]:\d+$/.test(open)) {
    const sel = {kind:open[0] === 't' ? 'term' : 'console', id:open.slice(2)};
    restoreTerminalRoute(sel, qs.get('tab') || undefined, location.hash ? previous : null);
  }
  else if (open.startsWith('session:')) select(historyTarget, qs.get('tab') || undefined);
  else if (open === 'projects') select({ kind: 'projects' });
  else if (open === 'usage') select({ kind: 'usage' });
  else if (open === 'calendar') select({ kind: 'calendar' });
  else if (open === 'schedules') select({ kind: 'schedules' });
  else if (open === 'appearance') select({ kind: 'appearance' });
  else if (open === 'chbook') {
    const url = new URL(location.href);
    url.searchParams.delete('open');
    history.replaceState(history.state, '', url);
    select({ kind: 'chbook' });
  }
  else if (open === 'apps') select({ kind: 'apps' });
  else if (open.startsWith('apps:')) select({ kind: 'apps', id: open.slice(5) });
  else if (open === 'store' || open.startsWith('store:')) { select({ kind: 'apps' }); setTimeout(() => window.viewAppStore?.(open.length > 6 ? { page: 'app', key: decodeURIComponent(open.slice(6)) } : null), 300); }
  else if (open.startsWith('switch:')) { const sid = open.slice(7); select({ kind: 'recent', id: sid }); setTimeout(() => openSwitch(sid), 900); } // from the phone alert
  else if (open === 'gpu') select({ kind: 'gpu' });
  else if (open === 'vault') select({ kind: 'vault' });
  else if (open === 'operator') select({ kind: 'operator' });
  else if (open.startsWith('research:')) { state.rtab = { [open.slice(9)]: qs.get('tab') || 'overview' }; select({ kind: 'research', id: open.slice(9) }); }
  else if (qs.get('q')) { runSearch(qs.get('q')); }
  else {
    if (['term','console'].includes(restored?.sel.kind)) restoreTerminalRoute(restored.sel, restored.tab, previous);
    else if (restored) select(restored.sel, restored.tab);
    else select({ kind: 'home' });
  }
  // Let the selected view claim the first network slots on a busy relay.
  if (!needRecent && !index) void refreshRecent();
  if (!needProjects && state.sel.kind !== 'projects') void refreshProjects();
  void syncSharedUiPrefs();
  window.HUB_OPS?.syncInboxBadge?.();
  api('/api/delegation/config').then((r) => { if (r?.config) window.__hubDelegationConfig = r.config; }).catch(() => {});
  window.HUB_OPS?.syncDelegationApprovals?.();
  if (state.sel.kind === 'home') {
    void refreshUsage();
    void refreshGpu();
  } else if (state.sel.kind === 'gpu') {
    void refreshGpu();
  } else if (state.sel.kind !== 'usage') {
    // viewUsage owns its initial load. Never duplicate it during a quick navigation.
    setTimeout(() => { if (!state.usage && state.sel.kind !== 'usage') void refreshUsage(); }, 150);
  }
  void refreshVisibleFeed('research');
  let disconnectTimer;
  const eventsOnline = window.startHubEvents({
    'term-seen': receiveTermSeen,
    'attention-seen': event => window.receiveAlertReads?.(event),
    'chat-progress': event => window.ChatProgress?.refresh(event),
    'project-collab': event => window.ProjectCollabUI?.refreshIfOpen?.(event),
    disconnected: () => {
      clearTimeout(disconnectTimer);
      disconnectTimer=setTimeout(()=>window.ChatProgress?.disconnect(),180);
      wakeVisibleView();
    },
    ready: event => {
      clearTimeout(disconnectTimer);
      state.transcriptEvents = !!event?.transcript;
      void window.ChatProgress?.refresh();
      wakeVisibleView(true,true);
    },
    overview: () => refreshChangedFeed('overview'),
    gpu: () => refreshChangedFeed('gpu'),
    recent: () => refreshChangedFeed('recent'),
    transcript: event => {
      if (!document.hidden && event.sessionId && event.sessionId === currentSessionId()) {
        $('.chat-scroll')?._notifyOutput?.();
      }
    },
    'project-reply': event => {
      for (const host of document.querySelectorAll('[data-project-reply]')) host.onProjectReply?.(event);
    },
    direct: (event) => {
      if (!document.hidden && ((event.sessionId && String(event.sessionId) === String(currentSessionId())) ||
          (state.sel.kind === 'term' && String(event.termId) === String(state.sel.id)))) $('.chat-scroll')?._triggerPoll?.();
    },
    git: (event) => {
      window.HUB_UX?.invalidateGit?.(event.cwd);
      if (!document.hidden) $('.chat-comp-host')?._syncWorkspaceState?.(event.cwd);
    },
    delegation: (event) => {
      window.HUB_OPS?.syncDelegationApprovals?.(event);
    },
    'ui-prefs': (event) => {
      if (event?.prefs) applyRemoteUiPrefs(event.prefs);
    },
  });
  state.chatEventsOnline = () => state.transcriptEvents && eventsOnline();
  const pollOverview = async () => {
    try {
      if ((!eventsOnline() || state.hubDown) && (!document.hidden || (desktopInvoke && state.notifyEnabled))) await refreshOverview();
    } finally {
      const active = !document.hidden && state.terms.some(t => termStateOf(t) === 'busy');
      setTimeout(pollOverview, state.hubDown ? 2000 : hubReadPace.delay(active ? 2000 : 4000));
    }
  };
  setTimeout(pollOverview, state.hubDown || state.terms.some(t => termStateOf(t) === 'busy') ? 2000 : 4000);
  setInterval(whenShown(() => { if (!eventsOnline()) void refreshVisibleFeed('recent'); }), 10000);
  setInterval(whenShown(() => { if (!eventsOnline() && ['home', 'gpu'].includes(state.sel.kind)) void refreshGpu(); }), 5000);
})();
