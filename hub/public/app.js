// ---------- Routing, Search, Command Palette & Boot ----------
// ---------- views ----------
function stopView() {
  stopSchedulesView();
  if (typeof stopStructuredChatView === 'function') stopStructuredChatView();
  window.ACH_DOCK?.closeWindowTerminal();
  if (window.closeMoreMenu) closeMoreMenu();
  viewGen++;
  clearTimeout(viewTimer);
  if (xws) { xws.close(); xws = null; }
  if (xterm) { xterm.dispose(); xterm = null; }
  for (const m of minis) { m.ws.close(); m.term.dispose(); }
  if (miniObserver) { miniObserver.disconnect(); miniObserver = null; }
  minis = [];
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

function select(sel, tab, persistTab = false) {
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
    state.sel.version !== sel.version || (tab && state.tab !== tab));
  if (sel.kind !== state.sel.kind || String(sel.id) !== String(state.sel.id)) closeWorkspacePanel();
  stopView();
  if (leaving) setTimeout(() => {
    if (state.sel.kind === 'term' && String(state.sel.id) === String(leaving.id)) return;
    api('/api/term/discard-unused', { method: 'POST', body: { id: leaving.id } })
      .then(r => { if (r.removed) return refreshOverview(); }).catch(() => {});
  }, 1750);
  state.sel = sel;
  if (sel.kind === 'term') { state.unreadTerms.delete(String(sel.id)); updateDocTitle(); }
  if (persistTab && tab) {
    if (sel.kind === 'term' || sel.kind === 'console') {
      saveTermTab(tab);
      if (tab === 'screen') window.ACH_DOCK?.saveDockOpen('term', ['term']);
      else if (tab === 'split') window.ACH_DOCK?.saveDockOpen('term', ['term', 'chat']);
      else if (tab === 'chat') window.ACH_DOCK?.saveDockOpen('term', ['chat']);
    } else if (sel.kind === 'recent') saveRecentTab(tab);
  }
  if (sel.kind === 'term' || sel.kind === 'console') {
    state.tab = (tab && TERM_TABS.has(tab)) ? tab : getSavedTermTab('dock');
  } else if (sel.kind === 'recent') {
    state.tab = (tab && RECENT_TABS.has(tab)) ? tab : getSavedRecentTab('dock');
  } else {
    state.tab = tab || 'dock';
  }
  if (booted && sel.kind !== 'search') {
    const payload = { sel, tab: state.tab };
    try { localStorage.setItem('ach-last-sel', JSON.stringify(payload)); } catch {}
    try {
      const version = sel.kind === 'projects' && sel.version ? `:${sel.version}` : '';
      const h = sel.id ? `#${sel.kind}:${sel.id}:${state.tab}${version}` : `#${sel.kind}`;
      if (location.hash !== h) history.replaceState(null, '', h);
    } catch {}
  }
  renderSide();
  window.ACH_PREVIEW?.setActiveController(null);
  if (pageChanged && !['term', 'recent', 'console', 'operator'].includes(sel.kind) &&
      matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    $('#view').animate([{ opacity: 0.78 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
  }
  if (sel.kind === 'schedules') return viewSchedules();
  if (sel.kind === 'appearance' || sel.kind === 'operator') return viewAppearance({ focusSection: sel.kind === 'operator' ? 'operator' : sel.focusSection });
  if (sel.kind === 'gemini' && typeof viewGeminiChat === 'function') return viewGeminiChat(sel);
  if (sel.kind === 'structured' && typeof viewStructuredChat === 'function') return viewStructuredChat(sel);
  return ({ home: viewHome, terms: viewTerms, projects: window.viewProjects || (() => { setBar('<h2>Project</h2>'); $('#view').textContent = 'Project 기능을 반영하려면 허브 서버를 재시작해야 합니다.'; }), console: viewConsole, recent: viewTranscript, term: viewTerm, search: viewSearch, usage: viewUsage, research: viewResearch, gpu: viewGpu, operator: window.viewOperator || (() => { setBar('<h2>관제 세션</h2>'); }), 'trusted-folders': viewUsage, calendar: viewCalendar, apps: () => (window.viewApps ? window.viewApps(sel.id || '') : setBar('<h2>Apps</h2>')), vault: window.viewVault || (() => { setBar('<h2>공통 자원</h2>'); $('#view').textContent = '공통 자원 기능을 반영하려면 허브 서버를 재시작해야 합니다.'; }) })[sel.kind]?.();
}

function setBar(html) {
  unmountSubagents?.();
  window.ACH_TOOL_STREAM?.destroyAll();
  $('#bar').innerHTML = html || '';
}


// ---------- search ----------
function runSearch(q) {
  q = (q || '').trim();
  if (!q) return;
  state.search.q = q;
  select({ kind: 'search' });
}

let lastSearchCounts;

function viewSearch() {
  const gen = viewGen;
  const S = state.search;
  setBar(`<h2 style="flex:none">${ICO.search} 전체 검색</h2><input id="sq" class="btn-sm search-query" type="search" value="${esc(S.q)}" placeholder="검색어 (공백 = AND)"><button class="primary btn-sm" id="sGo">검색</button>`);
  const filterBar = `<div class="subtoolbar">
    <div class="filters">
      <select id="sRole" class="btn-sm" aria-label="화자 필터"><option value="all">전체</option><option value="user">내 입력</option><option value="assistant">에이전트 답변·명령</option></select>
      <input id="sCwd" class="btn-sm" placeholder="폴더 포함 (예: myproject)" value="${esc(S.cwd)}" style="width:170px">
      <label><input type="checkbox" id="sScreens" ${S.screens ? 'checked' : ''}> 열린 창 화면</label>
      <label><input type="checkbox" id="sAuto" ${S.auto ? 'checked' : ''}> 자동 실행(sdk)</label>
    </div>
  </div>`;
  $('#view').innerHTML = `${filterBar}<div id="searchBody" class="results">${S.q ? '검색 중…' : '<div class="empty" style="padding:12px 0">검색어를 입력하세요.</div>'}</div>`;
  $('#sRole').value = S.role;
  const go = () => {
    Object.assign(S, { q: $('#sq').value.trim(), role: $('#sRole').value, cwd: $('#sCwd').value.trim(), screens: $('#sScreens').checked, auto: $('#sAuto').checked });
    select({ kind: 'search' });
  };
  $('#sGo').onclick = go;
  $('#sq').onkeydown = $('#sCwd').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) go(); };
  $('#sRole').onchange = $('#sScreens').onchange = $('#sAuto').onchange = go;
  $('#bar').onclick = null;
  if (!S.q) { setTimeout(() => $('#sq')?.focus(), 0); return; }

  const params = new URLSearchParams({ q: S.q, role: S.role, cwd: S.cwd, auto: S.auto ? '1' : '0', screens: S.screens ? '1' : '0' });
  api('/api/search?' + params).then((d) => {
    if (gen !== viewGen) return;
    S.sessions = d.sessions;
    const terms = termsOf(S.q);
    const nHits = d.sessions.reduce((a, r) => a + r.total, 0);
    const snippets = (preview, other, render) => preview.map(render).join('') + (other.length
      ? `<details class="search-more"><summary>추가 일치 항목 <span class="badge">${other.length}</span></summary>${other.map(render).join('')}</details>` : '');
    const counts = [String(params), d.sessions.length, nHits, d.screens.length].join(':');
    const changed = !state.sel.restoreScroll && counts !== lastSearchCounts;
    lastSearchCounts = counts;
    let h = `<div class="empty search-summary" role="status"><span class="search-result-count${changed ? ' search-count-arrived' : ''}">세션 ${d.sessions.length}개 · 메시지 ${nHits}건 · 창 ${d.screens.length}개</span> · ${d.ms}ms</div>`;
    if (!d.ready) h += `<div class="empty">인덱스 구축 중 (${d.progress?.done || 0}/${d.progress?.total || '?'} 파일) — 결과가 일부만 나올 수 있습니다.</div>`;
    if (d.screens.length) {
      h += '<h3>열린 창 화면</h3>' + d.screens.map((c) => `<div class="rgroup">
        <div class="rh" data-console="${c.id}"><span class="t">${esc(c.title || 'pid ' + c.id)}</span><span class="badge">${c.total}줄</span></div>
        ${snippets(c.hits.slice(0, 2), c.hits.slice(2), (x) => `<div class="hit mono" data-console="${c.id}"><span class="r">화면</span><span class="x">${hl(x.text, terms)}</span></div>`)}</div>`).join('');
    }
    if (d.sessions.length) {
      h += '<h3>세션 대화 기록</h3>' + d.sessions.map((r) => {
        const live = state.live.some((s) => s.sessionId === r.sessionId);
        const isToolHit = (x) => x.role === 'assistant' && /^\s*⚙|^\s*…\s*(?:text\(|await tools\.|tools\.exec_command|[\w.]+patch\()/i.test(x.snippet);
        const preview = r.hits.filter((x) => !isToolHit(x)).slice(0, 2);
        const other = r.hits.filter((x) => !preview.includes(x));
        return `<div class="rgroup">
        <div class="rh" data-sid="${r.sessionId}" data-at="-1"><span class="dot ${live ? 'idle' : 'dead'}" style="margin-top:0"></span>
        <span class="t">${hl(sessionLabel(r), terms)}</span>
          ${r.idMatch ? '<span class="badge lim">세션 ID 일치</span>' : ''}${branchTagHTML(r.branch)}${r.auto ? '<span class="badge">sdk</span>' : ''}${agentBadge(r.agent)}
          <span class="ums" style="margin:0">${esc([base(r.cwd), ago(r.mtime)].filter(Boolean).join(' · '))}</span>
          <span class="badge c">${r.idMatch ? `메시지 ${r.total}개` : `${r.total}건`}</span></div>
        ${snippets(preview, other, (x) => `<div class="hit${isToolHit(x) ? ' mono' : ''}" data-sid="${r.sessionId}" data-at="${x.i}">
          <span class="r">${x.role === 'user' ? '사용자' : r.agent === 'codex' ? 'Codex' : r.agent === 'agy' ? 'Antigravity' : 'Claude'}</span><span class="x">${hl(x.snippet, terms)}</span></div>`)}
        ${!r.idMatch && r.total > r.hits.length ? `<div class="hit" data-sid="${r.sessionId}" data-at="${r.hits.at(-1)?.i ?? -1}"><span class="r"></span><span class="x" style="color:var(--muted)">대화에서 나머지 ${r.total - r.hits.length}건 보기 →</span></div>` : ''}
      </div>`;
      }).join('');
    }
    if (!d.sessions.length && !d.screens.length) h += '<div class="empty" style="padding:12px 0">결과 없음</div>';
    const host = $('#searchBody');
    if (host) {
      host.innerHTML = h;
      if (state.sel.restoreScroll) $('#view').scrollTo({ top: S.scrollTop || 0, behavior: 'instant' });
    }
  }).catch((e) => {
    if (gen !== viewGen) return;
    const host = $('#searchBody');
    if (host) host.innerHTML = `<div class="err">${esc(e.message)}</div>`;
  });

  $('#view').onclick = (e) => {
    const el = e.target.closest('[data-sid],[data-console]');
    if (!el) return;
    if (el.dataset.console) return select({ kind: 'console', id: el.dataset.console, hl: S.q });
    S.scrollTop = $('#view').scrollTop;
    select({ kind: 'recent', id: el.dataset.sid, at: Number(el.dataset.at), q: S.q, fromSearch: true }, 'chat');
  };
  setTimeout(() => $('#sq')?.focus(), 0);
}

// ---------- Instant Command Palette ----------
function openArchivedSessions() {
  const drawer = openDrawer({ title: '보관된 대화', width: 600, focus: true,
    bodyHTML: '<button type="button" data-archive-bulk disabled>14일 이상 지난 완료 대화 보관</button><div class="empty" data-archive-list>불러오는 중…</div>' });
  const list = $('[data-archive-list]', drawer);
  const bulk = $('[data-archive-bulk]', drawer);
  let sessions = [];
  const load = async () => {
    try {
      const result = await api('/api/session/archive', { requireOk: true });
      sessions = result.sessions;
      bulk.disabled = !result.eligibleCount;
      bulk.textContent = `14일 이상 지난 완료 대화 보관 (${result.eligibleCount})`;
      list.innerHTML = sessions.map(row => `<div class="cw-actions row">
        <button type="button" data-archive-open="${esc(row.sessionId)}">${esc(row.title || base(row.cwd) || row.sessionId)}</button>
        <button type="button" class="ghost" data-archive-restore="${esc(row.sessionId)}">복원</button>
      </div>`).join('') || '<p>보관된 대화가 없습니다.</p>';
    } catch (e) { list.textContent = e.message; }
  };
  const change = async (action, id, button) => {
    button.disabled = true;
    try {
      await api('/api/session/archive', { method: 'POST', requireOk: true, body: { action, id } });
      await Promise.all([load(), refreshRecent()]);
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
  for (const r of state.recent || []) add('recent', r.sessionId, sessionLabel(r), r.sessionId);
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
      if (preview) return openArtifact(null, item, `/api/code/preview?${qs}&raw=1&t=${encodeURIComponent(TOKEN)}`);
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
  const workspaces = fileOnly ? fileSearchWorkspaces() : [];
  const wrap = document.createElement('div');
  wrap.className = 'cmdk-backdrop';
  wrap.innerHTML = `<div class="cmdk-box" role="dialog" aria-modal="true" aria-label="${fileOnly ? '파일 검색' : '빠른 이동 및 검색'}">
    <div class="cmdk-top">${ICO.search}<input id="cmdkIn" type="search" aria-label="${fileOnly ? '파일 검색' : '빠른 이동 및 검색'}" placeholder="${fileOnly ? '파일 이름 검색…' : '터미널 · Project · 최근 대화 · 메뉴로 즉시 이동…'}" autocomplete="off"><span class="snav-kbd">Esc</span></div>
    ${fileOnly && workspaces.length ? `<label class="cmdk-workspace"><span>작업 폴더</span><select data-file-workspace>${workspaces.map(cwd => `<option value="${esc(cwd)}">${esc(cwd)}</option>`).join('')}</select></label>` : ''}
    <div class="cmdk-list" id="cmdkList" role="listbox"></div>
    <div class="cmdk-foot"><span>↑↓ 이동 · Enter 실행</span>${fileOnly ? '' : '<span>전체 대화 검색도 여기서 바로 가능</span>'}</div>
  </div>`;
  document.body.appendChild(wrap);
  const inp = $('#cmdkIn', wrap), listEl = $('#cmdkList', wrap);
  inp.value = typeof initialQuery === 'string' ? initialQuery : '';
  let items = [], idx = 0;
  let fileHits = [], fileError = '', fileEngine = '', fileRequest = null, fileMode = false;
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
      for (const x of arr) out.push(x);
    };
    const cwd = searchCwd();
    if (fileOnly || /^files?:\s*/i.test(q)) {
      pushGrp(fileEngine === 'everything' ? 'Everything 검색 결과' : '프로젝트 파일', fileHits.map(file => ({
        icon: ICO.folder, title: base(file), sub: file,
        run: () => openFile ? openFile(file) : openFileSearchActions(cwd, file),
      })));
      return out;
    }

    const matchingTerms = sortTermsByState(state.terms || [])
      .filter((t) => hit(termLabel(t), t.cwd || '', projectOfTerm(t)?.name || '', '터미널'))
      .slice(0, 8);
    const visibleSessionIds = new Set(matchingTerms.map((t) => t.sessionId).filter(Boolean));
    const termHits = matchingTerms.map((t) => {
        const pj = projectOfTerm(t);
        const st = termStateOf(t);
        return {
          icon: agentIcon(t.operator ? 'operator' : t.agent || 'shell', st === 'exited' ? 'dead' : st === 'busy' ? 'busy' : 'idle'),
          title: termLabel(t),
          sub: [pj ? `Project: ${pj.name}` : '', termKindLabel(t), termStatusLabel(t)].filter(Boolean).join(' · '),
          run: () => select({ kind: 'term', id: t.id }),
        };
      });
    pushGrp('열린 터미널', termHits);

    const pjHits = (state.projects || [])
      .filter((p) => hit(p.name, p.cwd || '', 'project', '프로젝트'))
      .slice(0, 8)
      .map((p) => ({
        icon: '<span class="pj-dot" style="margin:0 5px"></span>',
        title: p.name,
        sub: `${(p.tasks || []).filter((x) => x.stage === 'done').length}/${(p.tasks || []).length} 완료 · ${base(p.cwd)}`,
        run: () => (typeof openProject === 'function' ? openProject(p.id) : select({ kind: 'projects', id: p.id })),
      }));
    pushGrp('Project', pjHits);

    const recHits = (state.recent || [])
      .filter((r) => !visibleSessionIds.has(r.sessionId) && hit(sessionLabel(r), r.cwd || '', r.agent || ''))
      .slice(0, 6)
      .map((r) => ({
        icon: agentIcon(r.agent || 'claude'),
        title: sessionLabel(r),
        sub: [base(r.cwd), ago(r.mtime)].filter(Boolean).join(' · '),
        run: () => select({ kind: 'recent', id: r.sessionId }, 'chat'),
      }));
    pushGrp('최근 대화', recHits);

    const actions = [
      { icon: ICO.home, title: '홈', sub: '대시보드 개요 (Ctrl+Shift+1)', keys: 'home 홈 대시보드 overview', run: () => select({ kind: 'home' }) },
      { icon: ICO.plus, title: '새 터미널 열기', sub: 'Claude · Codex · Antigravity · 셸', keys: 'new terminal 새 터미널', run: () => openNewTermDrawer() },
      { icon: ICO.term || ICO.grid, title: '터미널 전체 목록', sub: '열린 터미널 · 최근 대화 · 즐겨찾기', keys: 'terms terminals 터미널 목록', run: () => select({ kind: 'terms' }) },
      { icon: ICO.folder, title: '새 Project 만들기', sub: '목표 · 작업 흐름 설계', keys: 'new project 새 프로젝트', run: () => (typeof projectForm === 'function' ? projectForm() : select({ kind: 'projects' })) },
      { icon: ICO.clock || ICO.calendar, title: '스케줄', sub: '정기 자동 실행 관리', keys: 'schedule schedules 스케줄 자동 실행 cron', run: () => select({ kind: 'schedules' }) },
      { icon: ICO.grid, title: 'Apps', sub: '설치된 웹·리포트 앱 (Ctrl+Shift+4)', keys: 'apps 앱 앱스', run: () => select({ kind: 'apps' }) },
      { icon: ICO.sun || ICO.grid, title: 'ChatGPT Dots 열기', sub: 'Dot 대화 · 자동화 · MCP 관제', keys: 'dot dots 닷 chatgpt', run: () => select({ kind: 'apps', id: 'chatgpt-dots' }) },
      { icon: ICO.send || ICO.grid, title: 'Dot에 빠른 작업 지시', sub: '현재 화면에서 바로 Dot에게 메시지 전송', keys: 'dot send 닷 지시 전달', run: () => {
        const msg = prompt('ChatGPT Dot에 보낼 작업 지시를 입력하세요:');
        if (msg && msg.trim()) runSlashDot(msg.trim(), {});
      } },
      { icon: ICO.calendar, title: '캘린더', sub: '일정 · 할 일 (Ctrl+Shift+2)', keys: 'calendar 캘린더 일정', run: () => select({ kind: 'calendar' }) },
      { icon: ICO.settings, title: '기본 설정', sub: '화면 · 터미널 · 검색 · 관제 세션', keys: 'appearance font 글꼴 폰트 화면 설정 기본 설정 settings', run: () => select({ kind: 'appearance' }) },
      { icon: ICO.chart, title: 'AI 사용량', sub: '설정', keys: 'usage ai 사용량 한도 설정 settings', run: () => select({ kind: 'usage' }) },
      { icon: ICO.gpu, title: 'GPU 대기열', sub: '설정', keys: 'gpu vram 대기열 설정 settings', run: () => select({ kind: 'gpu' }) },
      { icon: ICO.layers, title: '공통 자원', sub: '설정 · 스킬/MCP/하네스', keys: 'vault shared resources skills mcp harness 공통 자원 통합 볼트 스킬 하네스 설정 settings', run: () => select({ kind: 'vault' }) },
      { icon: ICO.settings, title: '관제 세션', sub: '기본 설정 · CLI/주기', keys: 'operator 관제 세션 cli claude codex agy 설정 settings', run: () => select({ kind: 'operator' }) },
      { icon: ICO.clock || ICO.sun, title: '통합 이벤트 인박스', sub: '승인 대기 · 실패 · 한도 경고 (Ctrl+Shift+I)', keys: 'inbox events 알림 인박스 이벤트 확인 필요', run: () => window.HUB_OPS?.openEventInbox() },
      { icon: ICO.clock || ICO.sun, title: '외부 알림 (Webhook) 설정', sub: 'Telegram · Dooray · Slack · Discord · 일반 웹훅', keys: 'webhook telegram dooray slack discord 알림 웹훅', run: () => window.HUB_OPS?.openWebhookSettings() },
      { icon: ICO.grid, title: '멀티 세션 관제 & 병렬 비교', sub: '2~4개 세션 동시 감시 · 프롬프트 비교 전송 (Ctrl+Shift+M)', keys: 'monitor compare multi 멀티 세션 관제 비교 브로드캐스트', run: () => window.HUB_OPS?.openMultiMonitor() },
      { icon: ICO.folder, title: '코드 워크스페이스 (파일 트리 · 편집)', sub: '작업 폴더 파일 탐색 · 줄 번호 편집 (Ctrl+S)', keys: 'code editor files tree 코드 편집기 파일 트리', run: () => window.HUB_CODE?.open({ mode: 'files' }) },
      { icon: ICO.search, title: '파일 빠른 열기', sub: '프로젝트 파일명 검색 · 최근 수정 파일 (Ctrl+P)', keys: 'files quick open 파일 검색', run: openHubFileSearch },
      { icon: ICO.folder, title: '보관된 대화', sub: '보관함 열기 · 복원', keys: 'archive 보관함 아카이브', run: () => openArchivedSessions() },
      { icon: ICO.search, title: '워크스페이스 코드 검색', sub: '프로젝트 전체 파일 텍스트 · 정규식 검색 (Ctrl+Shift+F)', keys: 'code search grep find 코드 검색 찾기', run: () => window.HUB_CODE?.open({ mode: 'search' }) },
      { icon: ICO.monitor, title: '단축키 & 레이아웃 프리셋', sub: '코딩 · 리뷰 · 터미널 집중 프리셋 (?)', keys: 'shortcuts presets layout 단축키 프리셋 레이아웃', run: () => window.HUB_OPS?.openShortcutsModal() },
      { icon: ICO.sun, title: '테마 전환 (시스템 · 라이트 · 다크)', sub: '화면 밝기 변경', keys: 'theme dark light 테마 다크 라이트', run: () => cycleTheme() },
    ].filter((a) => hit(a.title, a.sub, a.keys));
    pushGrp('빠른 이동 · 작업', actions);

    if (q) {
      out.push({ grp: '전체 본문 검색' });
      out.push({ icon: ICO.search, title: `“${q}” 모든 대화 기록 · 화면에서 검색`, sub: 'Enter로 전체 검색 페이지 열기', run: () => runSearch(q) });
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
      return `<button type="button" role="option" aria-selected="${myI === idx}" class="cmdk-item${myI === idx ? ' on' : ''}" data-ci="${myI}">${x.icon || ''}<span class="cmdk-item-main"><span class="cmdk-item-t">${tHtml}</span>${sHtml ? `<span class="cmdk-item-s">${sHtml}</span>` : ''}</span></button>`;
    }).join('') || `<div class="empty" role="status">${esc(fileError || '일치하는 항목이 없습니다')}</div>`;
    listEl.querySelector('.cmdk-item.on')?.scrollIntoView({ block: 'nearest' });
  };

  const runIdx = (i) => { const it = items[i]; if (!it) return; close(); it.run(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.target === workspace) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (items.length) { idx = (idx + 1) % items.length; render(); } return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { idx = (idx - 1 + items.length) % items.length; render(); } return; }
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); runIdx(idx); }
  };
  document.addEventListener('keydown', onKey, true);
  wrap.onclick = (e) => {
    if (e.target === wrap) return close();
    const b = e.target.closest('[data-ci]');
    if (b) runIdx(Number(b.dataset.ci));
  };
  inp.oninput = () => {
    clearTimeout(timer);
    fileRequest?.abort();
    idx = 0;
    fileHits = [];
    fileMode = fileOnly || /^files?:/i.test(inp.value.trim());
    fileError = fileMode ? '파일을 찾는 중…' : '';
    render();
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

function toggleTuiGuiFace() {
  const kind = state.sel?.kind;
  if (kind === 'term') {
    const open = window.ACH_DOCK ? window.ACH_DOCK.getDockOpen('term', state.tab) : ['term', 'chat'];
    const isTuiOnly = open.includes('term') && !open.includes('chat');
    const next = isTuiOnly ? ['chat'] : ['term'];
    window.ACH_DOCK?.saveDockOpen('term', next);
    select(state.sel, 'dock', true);
    toast(isTuiOnly ? 'GUI 대화 모드로 전환 (Alt+J)' : 'TUI 터미널 모드로 전환 (Alt+J)', 1800);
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
  if (altOnly && !e.shiftKey && e.code === 'KeyO') {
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
      /^(term|recent|console):/.test(row.dataset.key) && !row.closest('[hidden]'));
    const keys = [...new Set(rows.map(row => row.dataset.key))];
    if (!keys.length) return;
    const current = keys.indexOf(`${state.sel.kind}:${state.sel.id}`);
    const next = e.key === 'ArrowDown' ? current + 1 : (current < 0 ? keys.length : current) - 1;
    if (next < 0 || next >= keys.length) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    rows.find(row => row.dataset.key === keys[next])?.click();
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
    const sessionId = termId ? resolveTermSessionId(state.terms.find(t => String(t.id) === termId))
      : apiChat || ['recent', 'session'].includes(kind) ? id : kind === 'console' ? (consoleSession?.sessionId || session) : '';
    if (!termId && !sessionId) return toast('터미널 창을 열 세션을 먼저 선택하세요.', 3500);
    const cwd = apiChat ? '' : currentViewCwd() || consoleSession?.cwd || (sessionId && recentSession(sessionId)?.cwd) || '';
    await refreshOverview();
    if (gen !== viewGen) return;
    let term = state.terms.find(t => t.exited === null && !t.agent && t.windowParent
      && ((termId && String(t.windowParent.termId) === termId) || (sessionId && t.windowParent.sessionId === sessionId)));
    if (!term) {
      term = await api('/api/term/new', { method: 'POST', requireOk: true,
        body: { kind: terminalShortcutShell(), cwd, windowParent: { termId, sessionId: sessionId || '' } } });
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
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshOverview(); refreshGpu(); refreshResearch(); } });

// ---------- new terminal drawer ----------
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
    <span class="nt-tile-txt"><span class="nt-tile-name">${esc(name)}</span><span class="nt-tile-sub">${esc(enabled ? sub : '계정 미등록 · 설정에서 추가')}</span></span>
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
      ${showStructured ? `<label class="nt-chat-option" id="nStructuredRow" hidden>
        <input type="checkbox" id="nStructured" aria-describedby="nStructuredHint">
        <span class="nt-tile-txt"><span class="nt-tile-name">채팅 화면으로 열기</span>
          <span class="nt-tile-sub" id="nStructuredHint">터미널 대신 Hub에서 답변과 승인 요청을 확인합니다.</span></span>
      </label>` : ''}
    </div>
    ${showGemini || showLocalLlm ? `<div class="nt-sec">
      <div class="drw-lbl">터미널 없이 채팅</div>
      <div class="nt-grid nt-grid-chat">
        ${showGemini ? agTile('gemini', 'agy', 'Gemini API', 'Google 클라우드 · API 키 사용', '', enabledAgent.gemini) : ''}
        ${showLocalLlm ? agTile('local', 'local', '로컬 LLM', '내 서버에서 실행 · 작업 폴더 파일 편집') : ''}
      </div>
    </div>` : ''}
    ${groupName ? '' : `<div class="nt-sec">
      <div class="drw-lbl">시스템 터미널 셸${state.researchEnabled ? ' · 자율 연구' : ''}</div>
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
        <select id="nRemoteHost" style="width:100%;font-weight:400;color:var(--text)">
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
          <div style="font-size:11px;color:var(--muted)">Claude Code · Codex 전용 · Hub 계정·스킬 격리 주입 (원격 계정 미사용)</div>
        </div>
      </div>
      <label id="nLocalCwdRow" style="display:flex;flex-direction:column;gap:5px;font-size:12.5px;font-weight:600;color:var(--muted)">작업 폴더
        <div class="fp-input-row">
          <input id="nCwd" list="cwdl" style="width:100%;font-weight:400;color:var(--text)" value="${esc(projectCwd || cwds[0] || '')}" placeholder="비우면 홈 폴더">
          <button type="button" class="btn-sm" id="nPickDir" title="호스트 컴퓨터 경로 탐색기 열기">${ICO.folder || ''} 폴더 선택</button>
        </div>
        <datalist id="cwdl">${cwds.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <details class="new-term-options">
        <summary>모델 및 추론 옵션</summary>
        <div id="nMeHost" style="display:flex;flex-direction:column;gap:8px">${typeof projectModelEffortFields === 'string' ? projectModelEffortFields : ''}</div>
      </details>
      <label class="row" style="font-size:12.5px;cursor:pointer"><input type="checkbox" id="nSkip" checked> YOLO 모드 자동 승인 (Claude · Codex · Antigravity)</label>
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
  d.classList.add('drw-compact');
  const kindOf = () => $('input[name=k]:checked', d).value;
  const supportsME = (k) => k === 'claude' || k === 'codex' || k === 'agy';
  const nMeCtl = typeof createCliModelEffortController === 'function'
    ? createCliModelEffortController({
      modelPick: d.querySelector('[name=modelPick]'),
      modelIn: d.querySelector('[name=model]'),
      effortSel: d.querySelector('[name=effort]'),
      hintEl: d.querySelector('[data-cli-opt-hint]'),
      initialKind: supportsME(resolvedKind) ? resolvedKind : 'claude',
      useSavedDefaults: true,
      persistDefaults: true,
    })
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
    if (remoteCwdIn && host) remoteCwdIn.value = host.remoteDir || paths[0] || '';
  };
  const remoteHosts = [];
  const remoteProbes = new Map();
  const remoteHostId = () => remoteHostSel?.value || '';
  d.querySelectorAll('input[name=k]').forEach((r) => {
    r.dataset.origDisabled = r.disabled ? '1' : '';
    const tile = r.closest('.nt-tile');
    if (tile) tile.dataset.origTitle = tile.title || '';
  });
  const updateRemoteTiles = () => {
    const isRemote = !!remoteHostId();
    const kind = kindOf();
    const structured = !isRemote && agentKind(kind) && kind !== 'local' && !!$('#nStructured', d)?.checked;
    d.querySelectorAll('input[name=k]').forEach((r) => {
      const tile = r.closest('.nt-tile');
      const origDis = r.dataset.origDisabled === '1';
      if (isRemote && !isRemoteCli(r.value)) {
        r.disabled = true;
        tile?.classList.add('is-disabled');
        if (tile) tile.title = '원격 격리 실행은 Claude Code · Codex만 지원합니다';
      } else {
        r.disabled = origDis && !(structured && agentKind(r.value));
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
      structuredRow.hidden = !agentKind(k) || isLocal || isRemote || !!$('#nAdmin', d)?.checked;
      if (structuredRow.hidden) $('#nStructured', d).checked = false;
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
    if (skipRow) skipRow.hidden = !isAgent || structured;
    if (isAgent) nMeCtl?.setCli(k);
    const extBtn = $('#nExt', d);
    const ownedShell = !!windowParent && !isRes && !agentKind(k);
    if (extBtn) extBtn.style.display = isRes || isGemini || isLocal || groupName || ownedShell || isRemote || structured ? 'none' : '';
    const adminBox = $('#nAdmin', d);
    if (adminBox) {
      adminBox.closest('label').hidden = ownedShell || isGemini || isLocal || isRemote;
      if (adminBox.closest('label').hidden) adminBox.checked = false;
    }
    const okBtn = $('#nOk', d);
    if (okBtn) okBtn.textContent = isRes ? '자율 연구 시작' : isGemini ? 'Gemini API 대화 열기' : isLocal ? '로컬 LLM 채팅 열기' : structured ? '채팅 열기' : isRemote ? '원격 세션 열기' : ($('#nAdmin', d)?.checked ? '관리자 외부 창으로 열기' : '대시보드에서 열기');
    renderRemoteStatus();
  };
  d.querySelectorAll('input[name=k]').forEach((r) => (r.onchange = syncKindUI));
  $('#nManageAcc', d)?.addEventListener('click', () => { d.close(); select({ kind: 'usage' }); });
  $('#nManageHosts', d)?.addEventListener('click', () => { d.close(); select({ kind: 'gpu' }); });
  $('#nAdmin', d)?.addEventListener('change', syncKindUI);
  $('#nStructured', d)?.addEventListener('change', syncKindUI);
  remoteHostSel?.addEventListener('change', () => {
    syncKindUI();
    const hid = remoteHostId();
    if (hid) {
      syncRemotePathOptions(hid);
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
  api('/api/remote-cli/hosts').then((r) => {
    if (!d.isConnected || !remoteHostSel || !Array.isArray(r?.hosts)) return;
    remoteHosts.push(...r.hosts);
    for (const h of r.hosts) {
      const opt = document.createElement('option');
      opt.value = h.id;
      opt.textContent = `원격 · ${h.name || h.id}${h.ssh ? ` (${h.ssh})` : ''}`;
      remoteHostSel.appendChild(opt);
      if (h.probe) remoteProbes.set(h.id, h.probe);
    }
  }).catch(() => {});
  syncKindUI();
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
        openFolderPickerDialog($('#nCwd', d).value.trim(), (chosen) => { $('#nCwd', d).value = chosen; });
      }
    };
  }
  const launchParams = (kind) => {
    try { localStorage.setItem('ach.lastNewTermKind', kind); } catch {}
    const me = supportsME(kind) && nMeCtl ? nMeCtl.getValues() : { model: '', effort: '' };
    const rHost = remoteHostId();
    return {
      kind,
      cwd: $('#nCwd', d).value,
      skipPermissions: $('#nSkip', d).checked,
      admin: rHost ? false : !!$('#nAdmin', d)?.checked,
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
      d.close();
      return select({ kind: 'gemini', cwd: $('#nCwd', d).value.trim(), group: groupId });
    }
    if (kind === 'local') {
      const cwd = $('#nCwd', d).value.trim();
      if (!cwd) return toast('로컬 LLM이 작업할 폴더를 선택하세요.', 4000, 'danger');
      launchParams(kind);
      d.close();
      return select({ kind: 'structured', agent: kind, cwd, group: groupId });
    }
    if ($('#nStructured', d)?.checked && agentKind(kind) && !remoteHostId()) {
      d.close();
      return select({ kind: 'structured', agent: kind, cwd: $('#nCwd', d).value.trim(), group: groupId });
    }
    if (kind === 'research') {
      const payload = { name: $('#rName', d).value.trim(), direction: $('#rDir', d).value.trim(), venue: $('#rVenue', d).value.trim(), goal: $('#rGoal', d).value };
      if (windowParent) payload.windowParent = windowParent;
      if (!payload.name || !payload.direction) return toast('프로젝트 이름과 연구 방향을 입력하세요', 4000, 'danger');
      okBtn.disabled = true;
      const r = await api('/api/research/new', { method: 'POST', body: payload });
      if (r.error) { okBtn.disabled = false; return toast(r.error, 6000, 'danger'); }
      d.close();
      await Promise.all([refreshOverview(), refreshResearch()]);
      if (windowParent && onCreated && r.term?.id) return onCreated(r.term);
      return select({ kind: 'research', id: r.slug });
    }
    okBtn.disabled = true;
    const p = launchParams(kind);
    let t;
    try {
      const body = windowParent && !p.admin ? { ...p, parentTermId: windowParent.termId, windowParent } : p;
      t = await api('/api/term/new', { method: 'POST', body, requireOk: true });
      if (t.error) throw new Error(t.error);
    }
    catch (error) { okBtn.disabled = false; return toast(error.message, 6000, 'danger'); }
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
  try { localStorage.setItem('ach-side-collapsed', on ? '1' : ''); } catch {}
  setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
}
try { if (localStorage.getItem('ach-side-collapsed') === '1') document.body.classList.add('side-collapsed'); } catch {}

async function toggleLang() {
  const next = (window.__ACH_LANG || (await api('/api/lang').catch(() => ({}))).lang) === 'en' ? 'ko' : 'en';
  if (!confirm(next === 'en' ? 'Switch to English? The hub restarts (terminals stay open).' : '한국어로 바꿀까요? 허브가 다시 시작됩니다 (터미널은 그대로).')) return;
  await api('/api/lang', { method: 'POST', body: { lang: next } }).catch(() => {});
  toast(next === 'en' ? 'Restarting in English…' : '한국어로 다시 시작하는 중…', 8000);
  setTimeout(() => location.reload(), 4000);
}
async function openPhoneDrawer() {
  const d = openDrawer({ title: '다른 기기에서 열기', bodyHTML: '<div class="remote-share" data-remote-share aria-busy="true">확인 중…</div>', width: 360, focus: true });
  d.classList.add('drw-compact', 'remote-share-drawer');
  const r = await api('/api/remote').catch((e) => ({ error: e.message }));
  if (!d.isConnected) return;
  const body = $('[data-remote-share]', d);
  body.removeAttribute('aria-busy');
  const links = Array.isArray(r.urls) ? r.urls.flatMap(url => {
    try {
      const link = new URL(url);
      return ['http:', 'https:'].includes(link.protocol) ? [link] : [];
    } catch { return []; }
  }) : [];
  if (r.error || !links.length) {
    body.textContent = r.error || (r.tailscaleInstalled
      ? 'Tailscale은 설치됐지만 아직 연결되지 않았습니다. 트레이 아이콘에서 로그인/Connect 하세요.'
      : 'Tailscale이 아직 설치되지 않았습니다.');
    return;
  }
  body.innerHTML = `<p>Tailscale에 같은 계정으로 연결된 기기에서 여세요.</p>
    ${r.qr ? `<div class="qr" role="img" aria-label="접속 QR 코드">${r.qr}</div>` : ''}
    <div class="remote-share-links">${links.map((link, index) => `<button type="button" class="${index === 0 ? 'primary' : ''}" data-remote-copy="${index}">${ICO.copy}
      <span>토큰 포함 링크 복사</span>${links.length > 1 ? `<small>${esc(link.host)}</small>` : ''}</button>`).join('')}</div>
    <small class="remote-share-note">QR과 복사한 링크에는 접속 토큰이 들어 있습니다. 다른 사람에게 보내지 마세요.</small>`;
  body.querySelectorAll('[data-remote-copy]').forEach((button) => {
    button.onclick = () => {
      const link = links[Number(button.dataset.remoteCopy)];
      link.searchParams.set('t', TOKEN);
      void copyText(link.href);
    };
  });
}
function bindPreferenceGroups(view, focus) {
  const input = $('.settings-find input', view);
  const basics = $('.settings-basics', view);
  const info = {
    sgTheme: [null, '화면 밝기 theme light dark'],
    sgAppearance: [null, '화면 폰트 font'],
    sgTerminal: [null, '기본 셸 shell terminal cmd'],
    sgLocalLlm: [ICO.server, '서버 추가 · 명령 및 삭제 승인', 'local llm api 도구 한도'],
    sgDelegation: [ICO.branch, '사용할 AI와 승인 방식', 'claude codex agy 호출 계정 모델 추론'],
    sgOperator: [ICO.monitor, '담당 AI와 자동 점검 주기', 'operator 모델 실행'],
    sgEverything: [ICO.search, '파일 검색 도구 연결', '파일 이름 경로'],
    sgCHBook: [ICO.chat, '접속 이름과 연결 상태', 'chbook 동기화'],
  };
  const groups = [...view.querySelectorAll('.settings-group')];
  const sections = $('.settings-groups', view);
  for (const key of Object.keys(info)) {
    const group = $('#'+key, sections)?.closest('.settings-group');
    if (group && group.parentElement === sections) sections.append(group);
  }
  const initial = {'local-llm':'sgLocalLlm',operator:'sgOperator'}[focus];
  const expanded = new Set([initial]);
  const items = groups.map(group => {
    const id = group.getAttribute('aria-labelledby');
    const [icon, help, extra] = info[id] || [];
    const body = $('.settings-group-body', group);
    const heading = $('h2',group);
    let button;
    if (body) {
      body.id ||= id + 'Body';
      heading.innerHTML = `<button type="button" class="ghost settings-disclosure" aria-controls="${body.id}">
        ${icon || ICO.settings}<span class="settings-label">${esc(heading.textContent)}<small>${esc(help || '')}</small></span>${ICO.chevDown}</button>`;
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
      };
      toggle(id === initial);
    }
    return {group,body,button,id,extra,help};
  });
  const links = [
    ['AI 사용량', '계정 한도 quota usage', ICO.chart, () => select({kind:'usage'})],
    ['GPU 대기열', '그래픽 메모리 gpu queue', ICO.gpu, () => select({kind:'gpu'})],
    ['공통 자원', '스킬 도구 skill mcp vault', ICO.layers, () => select({kind:'vault'})],
    ['외부 알림 (Webhook) 설정', '알림 웹훅 slack discord telegram', ICO.send, window.HUB_OPS?.openWebhookSettings],
    ['단축키', '키보드 shortcut keyboard', ICO.terminal, window.HUB_OPS?.openShortcutsModal],
  ].flatMap(([label,keywords,icon,open]) => {
    if (!open) return [];
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'ghost settings-link';
    link.innerHTML = icon + '<span class="settings-label">' + esc(label) + '</span>' + ICO.chevRight;
    link.onclick = open;
    link.hidden = true;
    sections.append(link);
    return [{link,keywords:(label+' '+keywords).toLowerCase()}];
  });
  const advanced = $('.settings-advanced',view);
  let restoreDetails;
  input.oninput = () => {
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
    basics.hidden = !$('.settings-group:not([hidden])',basics);
    if (words.length) {
      restoreDetails ??= advanced.open;
      advanced.open = true;
    } else if (restoreDetails !== undefined) {
      advanced.open = restoreDetails;
      restoreDetails = undefined;
    }
    $('.settings-find [role=status]',view).textContent = !words.length ? '' : count ? `${count}개` : '결과 없음';
  };
  input.onkeydown = e => {
    if (e.key === 'Escape' && input.value) {
      e.preventDefault(); e.stopPropagation(); input.value=''; input.oninput();
    }
  };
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
        <div class="settings-caption"><strong>자주 쓰는 설정</strong><span class="muted" role="status" data-quick-status>이 기기에 바로 저장</span></div>
        <section class="settings-group" aria-labelledby="sgTheme">
          <h2 id="sgTheme"><label for="hubTheme">${ICO.sun} 테마</label></h2>
          <select id="hubTheme"><option value="system">시스템 기본</option><option value="light">라이트</option><option value="dark">다크</option></select>
        </section>
        <section class="settings-group" aria-labelledby="sgAppearance">
          <h2 id="sgAppearance"><label for="hubFont">${ICO.font} 전체 글꼴</label></h2>
          <select id="hubFont">
            <option value="jetbrains">JetBrains Mono</option>
            <option value="system">시스템 기본</option>
            <option value="mono">시스템 고정폭</option>
          </select>
        </section>
        <section class="settings-group" aria-labelledby="sgTerminal">
          <div><h2 id="sgTerminal"><label for="terminalShortcutShell">${ICO.terminal}터미널 · 단축키</label></h2>
            <small class="muted">Ctrl + Shift + <kbd>&#96;</kbd></small></div>
          <select id="terminalShortcutShell" aria-label="터미널 단축키 기본 셸">
            ${terminalShellChoices.map(([kind, name]) => `<option value="${kind}">${esc(name)}</option>`).join('')}
          </select>
        </section>
      </div>
      ${localFolderUI() ? `<section class="settings-group" aria-labelledby="sgEverything">
        <div class="settings-group-hd"><h2 id="sgEverything">파일 검색 (Everything)</h2></div>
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
      <section class="settings-group" id="settingsCHBookGroup" aria-labelledby="sgCHBook">
        <div class="settings-group-hd"><h2 id="sgCHBook">CHBook · 외부 소통</h2><span id="chbIdBadge" class="badge">확인 중…</span></div>
        <form class="settings-group-body" id="chbookSettings">
          <p class="ums" style="margin:0">Hub에 기본 연결된 CHBook 웹과 자동 발급 ID로 연동됩니다. 접속 명칭만 설정하면 바로 참여할 수 있습니다.</p>
          <label style="display:flex;flex-direction:column;gap:4px">접속 명칭
            <input id="chbName" type="text" placeholder="예: 재근" autocomplete="off">
          </label>
          <div class="row" style="gap:8px;flex-wrap:wrap;justify-content:space-between;align-items:center">
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <button type="submit" class="btn-sm primary" id="chbSave">저장</button>
              <button type="button" class="btn-sm" id="chbPing">접속 확인</button>
              <button type="button" class="btn-sm" id="chbSyncVault" title="Claude · Codex · Antigravity 공통 모듈에 chbook 스킬과 하네스 지침을 적용합니다">에이전트 공통 적용</button>
            </div>
            <a id="chbOpenLink" class="btn-sm" href="#" target="_blank" rel="noopener noreferrer" hidden style="text-decoration:none;border:1px solid var(--line);padding:4px 10px;border-radius:6px">CHBook 열기 ↗</a>
          </div>
          <p class="ums" role="status" id="chbStatus" style="margin:0"></p>
        </form>
      </section>
      <section class="settings-group" id="settingsDelegationGroup" aria-labelledby="sgDelegation">
        <div class="settings-group-hd"><h2 id="sgDelegation">AI 간 호출</h2><span id="delModeBadge" class="badge">불러오는 중…</span></div>
        <form class="settings-group-body" id="delegationSettings">
          <p class="ums" style="margin:0">AI가 다른 AI에 일을 요청할 때의 권한입니다. 요청을 받은 AI는 다시 다른 AI를 호출할 수 없습니다.</p>
          <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
            <span class="ums" style="margin:0;min-width:68px">권한 모드</span>
            <div class="seg" role="radiogroup" aria-label="AI 간 호출 권한 모드" id="delModeSeg">
              <button type="button" data-del-mode="off">끄기 (수동 @만)</button>
              <button type="button" data-del-mode="confirm">승인 후 실행</button>
              <button type="button" data-del-mode="auto">자동 허용</button>
            </div>
          </div>
          <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center">
            <span class="ums" style="margin:0;min-width:68px">사용할 AI</span>
            <label class="row" style="gap:4px"><input type="checkbox" name="delAgent" value="claude">Claude</label>
            <label class="row" style="gap:4px"><input type="checkbox" name="delAgent" value="codex">Codex</label>
            <label class="row" style="gap:4px"><input type="checkbox" name="delAgent" value="agy">Antigravity</label>
            <label class="row" style="gap:4px"><input type="checkbox" name="delAgent" value="gflow">Google Flow</label>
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
            <label class="row" style="gap:6px">세션당 상한 <input id="delMaxSess" type="number" min="1" max="20" value="3" style="width:64px"></label>
            <label class="row" style="gap:6px">일일 상한 <input id="delMaxDay" type="number" min="1" max="500" value="30" style="width:72px"></label>
            <label class="row" style="gap:5px"><input id="delRedact" type="checkbox" checked>시크릿·토큰 자동 마스킹</label>
          </div>
          </details>
          <div class="row" style="gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap">
            <button type="submit" class="btn-sm primary" id="delSaveBtn">정책 저장</button>
            <span class="ums" id="delStatus" role="status" style="margin:0"></span>
          </div>
        </form>
      </section>
      <section class="settings-group" id="settingsLocalLlm" aria-labelledby="sgLocalLlm">
        <div class="settings-group-hd"><h2 id="sgLocalLlm">로컬 LLM 서버</h2></div>
        <div class="settings-group-body" data-local-server-settings></div>
      </section>
      <section class="settings-group" id="settingsOperatorGroup" aria-labelledby="sgOperator">
        <div class="settings-group-hd"><h2 id="sgOperator">관제 세션</h2><span id="opStatusBadgeSlot"></span></div>
        <div class="settings-group-body"><div id="operatorSettingsSlot" class="ums" style="margin:0">불러오는 중…</div></div>
      </section>
    </section></div></div>`;
  bindPreferenceGroups(view, focusSection);
  const theme = $('#hubTheme', view);
  theme.value = document.documentElement.dataset.theme || 'system';
  theme.onchange = () => applyTheme(theme.value);
  const localSlot = $('[data-local-server-settings]', view);
  if (typeof mountLocalServerSettings === 'function') void mountLocalServerSettings(localSlot);
  if (focusSection === 'local-llm') $('#settingsLocalLlm', view)?.scrollIntoView({ block: 'start' });
  const opSlot = $('#operatorSettingsSlot', view);
  if (opSlot && typeof window.mountOperatorSettings === 'function') {
    window.mountOperatorSettings(opSlot).then(() => {
      if (focusSection === 'operator' && opSlot.isConnected) {
        $('#settingsOperatorGroup', view)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }
  const delForm = $('#delegationSettings', view);
  if (delForm) {
    let curDelMode = 'confirm';
    const modeLabels = { off: '끄기', confirm: '승인 후 실행', auto: '자동 허용' };
    const modeTone = { off: '', confirm: 'warn', auto: 'ok' };
    const paintDelMode = (m) => {
      curDelMode = ['off', 'confirm', 'auto'].includes(m) ? m : 'confirm';
      for (const b of delForm.querySelectorAll('[data-del-mode]')) {
        b.classList.toggle('on', b.dataset.delMode === curDelMode);
        b.setAttribute('role','radio');
        const current = b.dataset.delMode === curDelMode;
        b.setAttribute('aria-checked', String(current));
        b.tabIndex = current ? 0 : -1;
      }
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
        }
        if (stEl) stEl.textContent = '저장했습니다.';
        toast('AI 간 호출 정책을 저장했습니다');
      } catch (er) {
        if (stEl) stEl.textContent = er.message || '저장 실패';
        toast(er.message || '저장 실패', 4000, 'danger');
      } finally { save.disabled = false; }
    };
  }
  const chbForm = $('#chbookSettings', view);
  if (chbForm) {
    const badge = $('#chbIdBadge', view);
    const nameIn = $('#chbName', chbForm);
    const openLink = $('#chbOpenLink', chbForm);
    const statusEl = $('#chbStatus', chbForm);
    const pingBtn = $('#chbPing', chbForm);
    const syncVaultBtn = $('#chbSyncVault', chbForm);
    const syncChbookToAgents = async () => api('/api/vault/sync', {
      method: 'POST',
      body: { clis: ['claude', 'codex', 'agy'], refreshBundled: true },
    });
    const paintChb = (d) => {
      if (!d || !chbForm.isConnected) return;
      if (badge) {
        badge.textContent = d.synced ? '연결됨' : d.syncError ? '연결 확인' : d.displayName ? '등록됨' : '미설정';
        badge.title = d.hubId || '';
      }
      nameIn.value = d.displayName || '';
      if (d.launchUrl) { openLink.href = d.launchUrl; openLink.hidden = false; }
      else openLink.hidden = true;
      if (d.synced) statusEl.textContent = 'CHBook 서버와 연결되었습니다.';
      else if (d.syncError) statusEl.textContent = `연결 확인 필요: ${d.syncError}`;
      else statusEl.textContent = d.displayName ? '접속 확인 버튼으로 서버 연결 상태를 확인할 수 있습니다.' : '접속 명칭을 입력하고 저장하세요.';
    };
    api('/api/chbook/config').then(paintChb).catch((e) => { if (statusEl) statusEl.textContent = e.message; });
    chbForm.onsubmit = async (ev) => {
      ev.preventDefault();
      statusEl.textContent = '저장 중…';
      try {
        const r = await api('/api/chbook/config', {
          method: 'POST',
          requireOk: true,
          body: { displayName: nameIn.value },
        });
        paintChb(r);
        let vaultOk = false;
        try {
          const vs = await syncChbookToAgents();
          vaultOk = !!vs?.ok;
        } catch {}
        if (vaultOk) statusEl.textContent = `${statusEl.textContent} (에이전트 공통 스킬/하네스 적용 완료)`;
        toast(vaultOk ? 'CHBook 설정을 저장하고 에이전트 공통 모듈에 적용했습니다' : 'CHBook 접속 명칭을 저장했습니다');
      } catch (err) { statusEl.textContent = err.message; }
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
            statusEl.textContent = 'Claude · Codex · Antigravity 공통 모듈에 CHBook 스킬과 하네스 지침을 적용했습니다.';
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
    const inspect = async initial => {
      lock(true);
      download.hidden = official.hidden = true;
      status.textContent = 'Everything 실행 상태를 확인하는 중…';
      try {
        const result = await api('/api/code/search-settings?discover=1', { requireOk: true });
        if (initial) input.value = result.executable || '';
        if (!result.desktop) status.textContent = 'Hub 서버를 다시 시작하면 자동 찾기를 사용할 수 있습니다.';
        else if (result.desktop.running === null) status.textContent = 'Everything 실행 상태를 확인하지 못했습니다. 다시 찾아보세요.';
        else if (!result.desktop.running && result.desktop.executable) status.textContent = 'Everything이 설치되어 있습니다. Everything을 실행한 뒤 다시 찾으세요.';
        else if (!result.desktop.running) {
          status.textContent = 'Everything 본체를 찾지 못했습니다. Everything을 설치하거나 실행한 뒤 다시 찾으세요.';
          official.hidden = false;
        } else if (result.candidate) {
          if (!initial || !input.value) input.value = result.candidate;
          status.textContent = 'Everything이 실행 중입니다. 저장하면 연결을 확인합니다.';
        } else {
          status.textContent = 'Everything이 실행 중입니다. es.exe를 내려받거나 경로를 직접 입력할 수 있습니다.';
          download.hidden = !result.canDownload;
          official.hidden = result.canDownload;
        }
      } catch (error) { status.textContent = error.message; }
      finally { lock(false); }
    };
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
        status.textContent = settings.executable ? 'Everything 연결을 확인했습니다.' : '기본 파일 검색을 사용합니다.';
      } catch (error) { status.textContent = error.message; }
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

// ---------- Theme Switcher (System / Light / Dark) ----------
function applyTheme(mode) {
  const m = mode === 'light' || mode === 'dark' ? mode : 'system';
  if (m === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = m;
  const pref = $('#hubTheme');
  if (pref) pref.value = m;
  const metaScheme = $('meta[name="color-scheme"]');
  if (metaScheme) metaScheme.content = m === 'system' ? 'light dark' : m;
  try { localStorage.setItem('ach-theme', m); } catch {}
  const btn = $('#btnTheme');
  if (btn) {
    btn.innerHTML = m === 'dark' ? ICO.moon : m === 'light' ? ICO.sun : ICO.monitor;
    const lbl = m === 'dark' ? '다크' : m === 'light' ? '라이트' : '시스템';
    btn.title = `테마: ${lbl} (클릭하여 전환)`;
    btn.setAttribute('aria-label', `테마 전환 (현재: ${lbl})`);
  }
}
function cycleTheme() {
  const cur = (() => { try { return localStorage.getItem('ach-theme') || 'system'; } catch { return 'system'; } })();
  const next = cur === 'system' ? 'light' : cur === 'light' ? 'dark' : 'system';
  applyTheme(next);
  toast(`테마를 ${next === 'dark' ? '다크' : next === 'light' ? '라이트' : '시스템 자동'} 모드로 변경했습니다`, 2200);
}
applyTheme((() => { try { return localStorage.getItem('ach-theme') || 'system'; } catch { return 'system'; } })());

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
  if (!open && document.body.classList.contains('drawer') && $('.side').contains(document.activeElement)) button.focus();
  document.body.classList.toggle('drawer', open);
  button.setAttribute('aria-expanded', String(open));
  if (open) $('#brandHome').focus();
}
$('#btnMenu').onclick = () => setSidebarOpen(!document.body.classList.contains('drawer'));
$('#backdrop').onclick = () => setSidebarOpen(false);
$('.side').addEventListener('keydown', e => {
  if (e.key === 'Escape' && !e.defaultPrevented && document.body.classList.contains('drawer')) setSidebarOpen(false);
});
matchMedia('(max-width: 760px)').addEventListener('change', () => setSidebarOpen(false));
$('#btnTheme').onclick = () => cycleTheme();
$('#btnLang').onclick = () => toggleLang();
$('#btnPhone').onclick = () => openPhoneDrawer();
const sideFilterIn = $('#sideFilter');
if (sideFilterIn) {
  let sideComposing = false;
  sideFilterIn.addEventListener('compositionstart', () => { sideComposing = true; });
  sideFilterIn.addEventListener('compositionend', () => { sideComposing = false; state.sideFilter = sideFilterIn.value; renderSide(); });
  sideFilterIn.addEventListener('input', (e) => { if (sideComposing || e.isComposing) return; state.sideFilter = sideFilterIn.value; renderSide(); });
  sideFilterIn.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { sideFilterIn.value = ''; state.sideFilter = ''; renderSide(); }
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
  sideResize.addEventListener('focus', () => sideResize.setAttribute('aria-valuenow', String(Math.round(currentWidth()))));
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
    { label: 'Windows Sandbox', icon: ICO.monitor || ICO.terminal, onClick: () => openSandboxDialog(opener) },
    { divider: true },
    {
      label: desktopInvoke
        ? (state.notifyEnabled ? '✓ 작업 완료·확인 필요 알림 켜짐' : '작업 완료·확인 필요 알림 켜기')
        : (state.notifyEnabled ? '✓ 작업 완료 데스크톱 알림 켜짐' : '작업 완료 데스크톱 알림 켜기'),
      icon: ICO.bell,
      onClick: async () => {
        if (!desktopInvoke && !state.notifyEnabled && typeof Notification !== 'undefined' && Notification.permission === 'default') {
          await Notification.requestPermission().catch(() => {});
        }
        state.notifyEnabled = !state.notifyEnabled;
        try { localStorage.setItem('ach-notify', state.notifyEnabled ? '1' : '0'); } catch {}
        toast(desktopInvoke
          ? (state.notifyEnabled ? '작업 완료·확인 필요 알림을 켰습니다' : '작업 완료·확인 필요 알림을 껐습니다')
          : (state.notifyEnabled ? '작업 완료 알림을 켰습니다' : '작업 완료 알림을 껐습니다'));
      },
    },
    { divider: true },
    {
      label: state.showHidden ? '✓ 숨은 콘솔 창 표시 중' : '숨은 콘솔 창 표시',
      icon: ICO.terminal,
      onClick: () => { state.showHidden = !state.showHidden; renderSide(); if (state.sel.kind === 'terms') viewTerms(); else if (state.sel.kind === 'home') refreshHomeWidgets(); },
    },
    {
      label: state.showDesktop ? '✓ Claude 데스크톱 세션 표시 중' : 'Claude 데스크톱 세션 표시',
      icon: ICO.settings,
      onClick: () => { state.showDesktop = !state.showDesktop; try { localStorage.setItem('ccd-show-desktop', state.showDesktop ? '1' : ''); } catch {} renderSide(); },
    },
    { divider: true },
    { label: '언어 전환 (KO / EN)', icon: ICO.settings, onClick: () => toggleLang() },
    { label: '단축키 · 레이아웃 프리셋 (?)', icon: ICO.clock || ICO.settings, onClick: () => window.HUB_OPS?.openShortcutsModal?.() },
  ]);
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

if (desktopInvoke) window.addEventListener('hashchange', () => {
  if (!booted || !/^#term:[1-9][0-9]{0,15}$/.test(location.hash)) return;
  const { sel } = selectionFromHash();
  select(terminalExists(sel.id) ? sel : { kind: 'home' });
});

(async () => {
  await refreshOverview();
  const open = qs.get('open') || '';
  if (open.startsWith('session:')) await refreshRecent();
  else void refreshRecent();
  if (open === 'projects' || open.startsWith('research:')) await refreshProjects();
  else void refreshProjects();
  setInterval(whenShown(() => { if (['home', 'calendar'].includes(state.sel.kind)) void loadCalendar(); }), 60000);
  booted = true;
  bootedAt = Date.now();
  window.HUB_OPS?.syncInboxBadge?.();
  api('/api/delegation/config').then((r) => { if (r?.config) window.__hubDelegationConfig = r.config; }).catch(() => {});
  window.HUB_OPS?.syncDelegationApprovals?.();
  setInterval(whenShown(() => { if (state.sel.kind === 'research' || state.research?.length) void refreshResearch(); }), 10000);
  setInterval(whenShown(() => { if (['home', 'usage'].includes(state.sel.kind)) void refreshUsage(); }), 120000);
  if (/^t:\d+$/.test(open)) select({ kind: 'term', id: open.slice(2) }, qs.get('tab') || undefined);
  else if (/^c:\d+$/.test(open)) select({ kind: 'console', id: open.slice(2) }, qs.get('tab') || undefined);
  else if (open.startsWith('session:')) select({ kind: 'recent', id: open.slice(8) }, qs.get('tab') || undefined);
  else if (open === 'usage') select({ kind: 'usage' });
  else if (open === 'calendar') select({ kind: 'calendar' });
  else if (open === 'schedules') select({ kind: 'schedules' });
  else if (open === 'appearance') select({ kind: 'appearance' });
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
    let restored = null;
    try {
      const fromHash = selectionFromHash();
      const previous = JSON.parse(localStorage.getItem('ach-last-sel') || 'null');
      if (fromHash?.sel.kind === 'term' && previous?.sel?.kind === 'term' && previous.sel.id === fromHash.sel.id) {
        fromHash.sel = { ...previous.sel, ...fromHash.sel };
      }
      if (fromHash?.sel.kind === 'recent' && previous?.sel?.archivedRecord?.sessionId === fromHash.sel.id) {
        fromHash.sel.archivedRecord = previous.sel.archivedRecord;
      }
      const saved = fromHash || previous;
      const s = saved?.sel;
      if (s && ['home', 'terms', 'projects', 'appearance', 'usage', 'calendar', 'schedules', 'apps', 'gpu', 'vault', 'operator', 'recent', 'research', 'gemini', 'structured'].includes(s.kind)) restored = saved;
      else if (s?.kind === 'term' && terminalExists(s.id)) restored = saved;
      else if (s?.kind === 'console' && state.consoles.some((c) => String(c.id) === String(s.id))) restored = saved;
    } catch {}
    if (restored) select(restored.sel, restored.tab);
    else select({ kind: 'home' });
  }
  if (state.sel.kind === 'home') {
    void loadCalendar();
    void refreshUsage();
    void refreshGpu();
  } else if (state.sel.kind === 'usage') {
    void refreshUsage();
  } else if (state.sel.kind === 'gpu') {
    void refreshGpu();
  } else {
    // Pre-warm AI usage state in background even when starting in a terminal/project view
    setTimeout(() => { void refreshUsage(); }, 150);
  }
  void refreshResearch();
  const eventsOnline = window.startHubEvents({
    ready: () => {
      if (document.hidden) return;
      void refreshOverview();
      void refreshGpu();
      void refreshRecent();
      $('.chat-scroll')?._triggerPoll?.();
    },
    overview: () => { if (!document.hidden || (desktopInvoke && state.notifyEnabled)) return refreshOverview(); },
    gpu: async () => {
      if (document.hidden) return;
      await refreshGpu();
      window.HUB_UX?.syncGpuChip?.();
    },
    recent: () => { if (!document.hidden) return refreshRecent(); },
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
  });
  const pollOverview = async () => {
    try {
      if (!eventsOnline() && (!document.hidden || (desktopInvoke && state.notifyEnabled))) await refreshOverview();
    } finally {
      const active = !document.hidden && state.terms.some(t => termStateOf(t) === 'busy');
      setTimeout(pollOverview, active ? 2000 : 4000);
    }
  };
  setTimeout(pollOverview, state.terms.some(t => termStateOf(t) === 'busy') ? 2000 : 4000);
  setInterval(whenShown(() => { if (!eventsOnline()) void refreshRecent(); }), 10000);
  setInterval(whenShown(() => { if (!eventsOnline() && ['home', 'gpu'].includes(state.sel.kind)) void refreshGpu(); }), 5000);
})();
