// ---------- Home: Minimal, Airy, Scannable Overview (Zero Sidebar Clutter) ----------
const terminalAttentionSince = new Map();
let activeTerminalListKey = '';
const sessionListTerms = () => state.terms.filter(t => t.agent || !t.windowParent);

function syncTerminalAttention() {
  const pending = new Set();
  for (const term of sessionListTerms()) {
    const reason = sideAttentionReason(term);
    if (!reason) continue;
    pending.add(term.id);
    if (terminalAttentionSince.get(term.id)?.reason !== reason) {
      terminalAttentionSince.set(term.id, { reason, at: Date.now() });
    }
  }
  for (const id of terminalAttentionSince.keys()) {
    if (!pending.has(id)) terminalAttentionSince.delete(id);
  }
}

function terminalAttentionAge(term) {
  const at = terminalAttentionSince.get(term.id)?.at;
  return at ? ago(at) : '';
}

function termAttentionBadge(term) {
  const reason = sideAttentionReason(term);
  const age = terminalAttentionAge(term);
  return reason ? '<span class="badge warn">' + esc([reason, age].filter(Boolean).join(' · ')) + '</span>' : '';
}

function previewIdentity(kind, item) {
  const session = kind === 'term' ? item : sessionOfConsole(item);
  return [kind, item.id, session?.sessionId, session?.pid, session?.startedAt];
}

function activeTerminalsKey() {
  return JSON.stringify([
    sessionListTerms().map(t => [previewIdentity('term', t), termStatusMeta(t).label, sideAttentionReason(t), terminalAttentionAge(t)]),
    visibleConsoles().map(c => [previewIdentity('console', c), consoleStateOf(c)]),
    (state.activeApiChats || []).map(c => [c.sessionId, c.status, c.title, c.accountId, !['working', 'stopping', 'waiting'].includes(c.status) && ago(c.mtime)]),
  ]);
}

let homeAttentionExpanded = false;

function homeAttentionHTML() {
  const { replies, attention } = attentionItems();
  const total = replies.length + attention.length;
  if (!total) return '';
  const shownReplies = homeAttentionExpanded ? replies : replies.slice(0, attention.length ? 4 : 5);
  const shownAttention = homeAttentionExpanded ? attention : attention.slice(0, Math.max(0, 5 - shownReplies.length));
  const group = (title, items) => items.length ? `<div class="home-attention-list" role="group" aria-label="${title}">
    <h3 class="${shownReplies.length && shownAttention.length ? 'ums' : 'sr-only'}">${title}</h3>
    ${items.map(({ title, reason, key, tab, target }) =>
      `<button type="button" class="ghost" data-home-attention="${esc(JSON.stringify({ key, tab, target }))}">
        <strong>${esc(title)}</strong><span class="badge warn">${esc(reason)}</span>
      </button>`).join('')}
  </div>` : '';
  return `<section class="home-attention sheet" aria-labelledby="home-attention-title">
    <div class="sheet-hd"><h2 id="home-attention-title">확인할 작업 <span class="badge lim">${total}</span></h2></div>
    <div id="homeAttentionItems">${group('입력 필요', shownReplies)}${group('실패·검토', shownAttention)}</div>
    ${total > 5 ? `<button type="button" class="ghost btn-sm" data-home-attention-more
      aria-controls="homeAttentionItems" aria-expanded="${homeAttentionExpanded}">${homeAttentionExpanded ? '접기' : `${total - 5}건 더 보기`}</button>` : ''}
  </section>`;
}

function updateHomeStats(host, html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const cards = [...template.content.children];
  if (!cards[0]?.dataset.hnav || cards.length !== host.children.length ||
      cards.some((card,i) => card.dataset.hnav !== host.children[i].dataset.hnav)) {
    host.replaceChildren(template.content);
    return;
  }
  for (const [i, next] of cards.entries()) {
    const card = host.children[i];
    for (const selector of ['.h-stat-lbl', '.h-stat-sub', '.h-dots']) {
      const old = card.querySelector(selector), part = next.querySelector(selector);
      if (!old.isEqualNode(part)) old.replaceWith(part);
    }
    const dial = card.querySelector('sakuga-dial'), fresh = next.querySelector('sakuga-dial');
    if (!fresh) dial?.remove();
    else if (!dial) card.querySelector('.h-stat-val').after(fresh);
    else if (dial.getAttribute('value') !== fresh.getAttribute('value'))
      dial.setAttribute('value', fresh.getAttribute('value'));
    const value = card.querySelector('.h-stat-val');
    const text = next.querySelector('.h-stat-val').textContent;
    // Only newly mounted cards count up. A newer reading supersedes the pending frame.
    if ((value._statTarget ?? value.textContent) === text) continue;
    cancelAnimationFrame(value._statFrame);
    value._statTarget = text;
    if (value.textContent !== text) value.textContent = text;
  }
}

function updateHomeWidget(id, html) {
  const host = document.getElementById(id);
  if (!host || host._homeHTML === html) return;
  if (id === 'homeStats') updateHomeStats(host, html);
  else {
    if (host.contains(document.activeElement)) return;
    if (!patchWidgetReadings(host, host._homeHTML, html)) {
      const positions = new Map([...host.querySelectorAll('[data-home-scroll]')].map(el => [el.dataset.homeScroll, el.scrollTop]));
      host.innerHTML = html;
      for (const list of host.querySelectorAll('[data-home-scroll]')) list.scrollTop = positions.get(list.dataset.homeScroll) || 0;
    }
  }
  host._homeHTML = html;
}

function homeStatsHTML() {
  const u = state.usage;
  const okAccs = (u?.accounts || []).filter((a) => a.ok && a.meters?.length);
  const swapAccs = state.agySwapAccounts || [];
  const agyGroups = state.agyQuota?.groups || [];
  const remaining = new Map();
  const record = (name, used) => {
    if (!Number.isFinite(used)) return;
    remaining.set(name, Math.min(remaining.get(name) ?? 100, usageLeft(used)));
  };
  for (const a of okAccs) for (const m of a.meters) record(usageMeterGroup(m), m.usedPercent);
  const groups = swapAccs.length ? swapAccs.flatMap(a => a.groups || []) : agyGroups;
  for (const g of groups) {
    record('5시간', g.fiveH);
    record('주간', g.weekly);
  }
  const windows = [...remaining].sort((a, b) => a[1] - b[1]);
  const minRemaining = windows[0]?.[1] ?? null;
  const low = windows.filter(([,left]) => left <= 10).map(([name]) => name);

  const calendar = typeof CAL !== 'undefined' ? CAL.data : null;
  const calItems = (calendar?.items || []).filter((x) => !(x.kind === 'task' && x.done));
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const todayList = calItems.filter((x) => x.date === today).sort((a, b) => String(a.time || '99:99').localeCompare(String(b.time || '99:99')));
  const overN = calItems.filter((x) => x.kind === 'task' && !x.done && x.date < today).length;
  const nextEv = todayList[0] || calItems.filter((x) => x.date > today).sort((a, b) => a.date.localeCompare(b.date))[0];

  const g = state.gpu;
  const g0 = (g?.gpus || []).find((x) => x.index >= 0 && x.enabled !== false);

  const displayRem = minRemaining;
  const remTone = displayRem == null ? 'lo' : displayRem <= 10 ? 'hi' : displayRem <= 30 ? 'mid' : 'lo';
  const usageTitle = low.length ? low.join('·') + ' 한도 임박' : 'AI 남은 한도';
  const usageSub = displayRem == null ? (!u ? '불러오는 중…' : '한도 정보 없음')
    : windows.map(([name, left]) => `${name === '5시간' ? '5h' : name} 최저 ${left}%`).join(' · ');
  const gpuWait = g?.waiting?.length || 0;
  const gpuUtil = g0?.util != null && Number.isFinite(Number(g0.util)) ? Number(g0.util) : null;
  if (minRemaining == null && !g0 && !gpuWait && !nextEv && !overN && !calendar?.error
      && !state.recent?.length && !state.activeApiChats?.length) {
    return '<span class="ums" data-hstats-empty>표시할 사용량과 예정된 일정이 없습니다.</span>';
  }
  // Draw the small dot display separately from the animated numeric value.
  const dots = rows => {
    let path = '';
    rows.forEach((row,y) => [...row].forEach((cell,x) => {
      if (cell === '#') path += `M${x + 0.5} ${y + 0.5}h.01`;
    }));
    return `<svg class="h-dots" aria-hidden="true" viewBox="0 0 10 5"><path d="${path}" stroke="currentColor" stroke-width=".68" stroke-linecap="round"/></svg>`;
  };
  const meter = (pct, fallback) => Number.isFinite(pct)
    ? `<span class="h-dots h-load" aria-hidden="true" style="--level:${Math.max(0,Math.min(100,pct))}%"></span>`
    : dots(fallback);
  const dateMark = `<time class="h-dots" datetime="${today}" aria-label="${'오늘'} ${now.getDate()}일">${now.getDate()}</time>`;
  return `
    <button type="button" class="h-stat h-stat-usage" data-hnav="usage">
      <div class="h-stat-lbl"><span class="h-stat-title"><span class="h-stat-ico ${remTone === 'hi' ? 'err' : remTone === 'mid' ? 'warn' : 'ok'}">${ICO.chart}</span>${usageTitle}</span></div>
      <div class="h-reading"><div class="h-stat-val">${displayRem != null ? `${displayRem}%` : '—'}</div>${meter(displayRem, ['   #    # ','  ###     ',' #####    ','  ###   # ','   #      '])}</div>
      <div class="h-stat-sub">${usageSub}</div>
    </button>
    <button type="button" class="h-stat h-stat-cal" data-hnav="calendar">
      <div class="h-stat-lbl"><span class="h-stat-title"><span class="h-stat-ico cal">${ICO.calendar}</span>오늘 일정</span>${overN ? `<span class="badge lim">지연 ${overN}건</span>` : ''}</div>
      <div class="h-reading"><div class="h-stat-val">${calendar && !calendar.error ? todayList.length + '건' : '—'}</div>${dateMark}</div>
      <div class="h-stat-sub">${!calendar ? '불러오는 중…' : calendar.error ? '일정 조회 실패' : nextEv ? `${nextEv.date === today ? '' : esc(nextEv.date.slice(5)) + ' · '}${nextEv.time ? esc(nextEv.time) + ' ' : ''}${esc(nextEv.title)}` : '예정된 일정 없음'}</div>
    </button>
    <button type="button" class="h-stat h-stat-gpu" data-hnav="gpu">
      <div class="h-stat-lbl"><span class="h-stat-title"><span class="h-stat-ico ${gpuWait ? 'warn' : 'gpu'}">${ICO.gpu}</span>${gpuWait ? `GPU 대기 ${gpuWait}건` : 'GPU 사용률'}</span></div>
      <div class="h-reading"><div class="h-stat-val">${gpuUtil != null ? `${gpuUtil}%` : '—'}</div>${gpuUtil != null ? `<sakuga-dial hub inert aria-hidden="true" label="GPU 사용률" value="${gpuUtil}"></sakuga-dial>` : ''}${meter(gpuUtil, ['   # # #  ','  ####### ',' ##  #  ##','  ####### ','   # # #  '])}</div>
      <div class="h-stat-sub">${g0 ? `VRAM ${fmtMB(g0.usedMB)} / ${fmtMB(g0.totalMB)}` : !g ? '확인 중…' : '활성 GPU 없음'}</div>
    </button>`;
}

function homeSessionTarget(sid) {
  if (!sid) return;
  const t = state.terms.find((t) => t.exited === null && resolveTermSessionId(t) === sid);
  if (t) return { kind: 'term', id: t.id };
  const con = visibleConsoles().find((c) => sessionOfConsole(c)?.sessionId === sid);
  if (con) return { kind: 'console', id: con.id };
  if (state.live.some((s) => s.sessionId === sid)) return { kind: 'session', id: sid };
}

function homeListsHTML() {
  const recents = visibleRecentSessions(state.recentAgent).slice(0,50);
  const recentRows = recents.map((r) => {
    const linked = homeSessionTarget(r.sessionId);
    const ag = displayAgent(r);
    return `<div class="m-row" data-hrecent="${esc(r.sessionId)}">
      ${agentIcon(ag)}
      <div class="m-row-main"><button type="button" class="ghost m-row-t">${esc(sessionLabel(r))}</button><div class="m-row-s">${esc(ago(r.lastUserAt || r.mtime))}</div></div>
      <div class="m-row-end"><button class="btn-sm" data-hresume="${esc(r.sessionId)}">${linked ? '열린 세션으로' : '이어하기'}</button>${!linked && !IS_REMOTE ? `<button type="button" class="record-delete danger ghost icon-btn btn-sm" data-hide-record="${esc(r.sessionId)}" title="기록 삭제" aria-label="${esc(`기록 삭제: ${sessionLabel(r)}`)}">${ICO.trash}</button>` : ''}</div>
    </div>`;
  }).join('') || '<div class="empty" style="padding:24px 16px;text-align:center">최근 대화 기록이 없습니다.</div>';

  const installed = state.homeApps || [];
  const nav = window.HubSidebarApps;
  const pinned = nav ? nav.listAllItems(installed).filter((it) => it.pinned && !it.fixedBottom)
    : installed.slice(0, 4).map(a => ({ key: a.id, appId: a.id, label: a.name, kind: 'app' }));
  const appRows = pinned.map((it) => {
    const a = installed.find((x) => (nav ? nav.keyForApp(x) : x.id) === it.key);
    const st = a?.status === 'running' ? 'running' : a?.latestRun?.status || a?.status;
    const bCls = st === 'running' ? 'warn' : st === 'error' ? 'lim' : st === 'ok' ? 'ok' : '';
    const bTxt = st === 'running' ? '실행 중' : st === 'error' ? '오류' : st === 'ok' ? '완료' : '대기';
    const key = it.kind === 'app' ? `data-open-app="${esc(it.appId)}"` : `data-home-plugin="${esc(it.key)}"`;
    return `<div class="m-row" ${key}>
      ${nav?.renderIconHTML(it.key, it.icon, 'snav-app-img') || ICO.grid}
      <div class="m-row-main"><button type="button" class="ghost m-row-t">${esc(nav?.displayLabel(it.key, it.label) || it.label)}</button>${a ? `<div class="m-row-s">${esc(a.description || a.type || '')}</div>` : ''}</div>
      ${st ? `<div class="m-row-end"><span class="badge ${bCls}">${bTxt}</span></div>` : ''}
    </div>`;
  }).join('');
  const appsNote = state.homeAppsError ? '앱을 불러오지 못했습니다.' : !appRows ? '앱 목록에서 ★로 고정하세요.' : '';

  const failed = (s) => s.confirmationRequired || ['failed', 'interrupted'].includes(s.lastRun?.status);
  const schedList = [...(state.homeSchedules || [])].sort((a, b) => Number(failed(b)) - Number(failed(a))).slice(0, 12);
  const schedRows = schedList.map((s) => {
    const active = s.state === 'active';
    const trig = s.trigger ? formatScheduleCadence(s.trigger) : '';
    const app = s.target?.appId && installed.find((x) => x.id === s.target.appId);
    const tgt = app?.name || s.target?.appId || (s.target?.projectId
      ? ((state.projects || []).find((p) => p.id === s.target.projectId)?.name || s.target.projectId)
      : base(s.target?.cwd || ''));
    const reason = failed(s) && (s.lastRun?.failureHint || s.lastRun?.error);
    const status = s.confirmationRequired ? '종료 확인 필요' : s.held ? '보류 중' : active ? '활성' : '일시정지됨';
    return `<div class="m-row home-schedule" data-hnav="schedules">
      <div class="m-row-main"><button type="button" class="ghost m-row-t">${esc(s.name)}</button>
        ${reason ? `<div class="home-failure" title="${esc(reason)}">${esc(reason)}</div>` : ''}
        <div class="m-row-s">${esc([tgt, s.target?.cli, trig].filter(Boolean).join(' · '))}</div>
        ${s.lastRun ? `<div class="home-result">${scheduleRunBadge(s.lastRun)}${app ? `<button type="button" class="btn-sm" data-home-runs="${esc(app.id)}">앱 실행 이력 →</button>` : ''}</div>` : ''}
      </div>
      <div class="m-row-end"><span class="badge ${s.confirmationRequired || s.held ? 'warn' : active ? 'ok' : ''}">${status}</span></div>
    </div>`;
  }).join('') || `<div class="empty">${state.homeSchedulesError ? '스케줄을 불러오지 못했습니다.' : state.homeSchedules ? '등록된 스케줄이 없습니다.' : '불러오는 중…'}</div>`;

  const scheduleCard = `
    <section class="sheet${state.homeSchedules && !state.homeSchedulesError && !schedList.length ? ' schedule-empty' : ''}">
      <div class="sheet-hd"><h2><span class="sheet-ico ok">${ICO.clock}</span>스케줄</h2><button class="ghost btn-sm" data-hnav="schedules">전체 보기 →</button></div>
      <div data-home-scroll="schedules" role="region" aria-label="스케줄 목록" tabindex="0">${schedRows}</div>
    </section>`;
  if (!state.recent?.length && !state.activeApiChats?.length && !installed.length
      && !schedList.length && !state.homeAppsError && !state.homeSchedulesError) {
    return `<section class="h-empty-card" data-hfirst>
      <b>어떤 작업을 시작할까요?</b>
      <button class="primary" data-hopen-new="1">${ICO.plus} 첫 대화 시작</button>
      <div class="row"><button data-hnav="terms-recent" class="ghost">최근 대화 보기</button>
        <button data-hfolder class="ghost">작업 폴더 선택</button></div></section>`;
  }
  const alertFirst = schedList.some(failed);
  return `
    ${alertFirst ? scheduleCard : ''}
    <section class="sheet">
      <div class="sheet-hd"><h2><span class="sheet-ico cal">${ICO.chat}</span>최근 대화</h2><button class="ghost btn-sm" data-hnav="terms-recent">전체 보기 →</button></div>
      <div data-home-scroll="recent" role="region" aria-label="최근 대화 목록" tabindex="0">${recentRows}</div>
    </section>
    ${alertFirst ? '' : scheduleCard}
    <section class="sheet">
      <div class="sheet-hd"><h2><span class="sheet-ico gpu">${ICO.grid}</span>${nav ? '앱 · 고정됨' : '앱'}</h2><button class="ghost btn-sm" data-hnav="apps">전체 보기 →</button></div>
      <div>${appRows}${appsNote ? `<div class="empty">${appsNote}</div>` : ''}</div>
    </section>`;
}

let homeExtrasAt = 0;
let homeGroupMetricsAt = 0;
function loadHomeGroupMetrics(force = false) {
  const now = Date.now();
  if (!force && now - homeGroupMetricsAt < 5_000) return;
  homeGroupMetricsAt = now;
  api(`/api/session-groups/metrics${force ? '?force=1' : ''}`).then((r) => {
    if (r?.byGroup) {
      state.groupMetrics = r.byGroup;
      state.groupMetricsTotalRam = Number(r.totalRamBytes || 0);
      state.groupMetricsSummary = r.summary || null;
      state.canRemoveDriver = r.canRemoveDriver === true;
      state.groupMetricsAt = r.at || Date.now();
      if (state.sel.kind === 'home') refreshHomeWidget('homeGroupResources', false);
    }
  }).catch(() => {});
}
function loadHomeExtras() {
  const now = Date.now();
  if (now - homeExtrasAt < 10_000) return;
  homeExtrasAt = now;
  Promise.all([
    api('/api/apps', { requireOk: true }).then((r) => { state.homeApps = r?.apps || []; state.homeAppsError = false; }).catch(() => { state.homeAppsError = true; }),
    api('/api/schedules', { requireOk: true }).then((r) => { state.homeSchedules = r?.items || []; state.homeSchedulesError = false; }).catch(() => { state.homeSchedulesError = true; }),
  ]).then(() => {
    if (state.sel.kind === 'home') refreshHomeWidget('homeLists', false);
  });
}

const GROUP_RES_ROLES = {
  dataset: '데이터셋',
  workspace: '작업 폴더',
  model: '모델 · 가중치',
  server: '웹 · API 서버',
  program: '프로그램 · 도구',
  other: '기타 리소스',
};

async function removeOrphanDriver(button) {
  const pid=Number(button.dataset.orphanDriver), born=Number(button.dataset.born);
  if (!window.confirm(`부모가 없는 Playwright 드라이버 PID ${pid}를 다시 확인한 뒤 종료할까요? 실행 중인 자동화가 중단될 수 있습니다.`)) return;
  button.disabled=true;
  try {
    await api('/api/session-groups/orphan-driver',{method:'POST',body:{pid,born}});
    toast(`드라이버 PID ${pid} 종료 완료`);
  } catch (err) { toast(err.message,5000,'danger'); }
  finally { button.disabled=false; loadHomeGroupMetrics(true); }
}

function homeGroupResourcesHTML() {
  const sg = typeof getSessionGroupsData === 'function' ? getSessionGroupsData() : (state.sessionGroups || { groups: [], assignments: {} });
  const groups = Array.isArray(sg.groups) ? sg.groups.filter((g) => !g.hidden) : [];
  const servers = Array.isArray(state.gpu?.servers) ? state.gpu.servers : [];
  const srvMap = new Map(servers.map((s) => [s.id, s]));
  const runTerms = (state.terms || []).filter((t) => t.exited === null && !t.operator);
  const assignments = sg.assignments || {};

  const groupTerms = (gid) => runTerms.filter((t) => {
    const k1 = `term:${t.id}`;
    const k2 = t.sessionId ? `sid:${t.sessionId}` : '';
    return assignments[k1] === gid || (k2 && assignments[k2] === gid);
  });

  const srvBadge = (hid) => {
    if (!hid || hid === 'local') return '<span class="badge c">로컬</span>';
    const s = srvMap.get(hid);
    if (!s) return `<span class="badge">${esc(hid)}</span>`;
    const cls = s.reachable === true ? 'ok' : s.reachable === false ? 'lim' : '';
    return `<button type="button" class="badge ${cls}" data-hgrp-go-srv="${esc(s.id)}" style="cursor:pointer" title="서버 상세 보기">${esc(s.name || s.id)} · ${s.reachable ? '온라인' : s.reachable === false ? '오프라인' : '확인 중'} ↗</button>`;
  };

  const fmtMemBytes = (b) => {
    const n = Number(b || 0);
    if (n <= 0) return '0 MB';
    if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    if (n >= 1024 * 1024) return `${Math.round(n / (1024 * 1024))} MB`;
    return `${Math.max(1, Math.round(n / 1024))} KB`;
  };
  const fmtGpuMb = (mb) => {
    const n = Number(mb || 0);
    if (n <= 0) return '0 MB';
    if (n >= 1024) return `${(n / 1024).toFixed(1)} GB`;
    return `${Math.round(n)} MB`;
  };
  const fmtIoBps = (bps) => {
    const n = Number(bps || 0);
    if (n <= 0) return '';
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB/s`;
    return `${Math.max(1, Math.round(n / 1024))} KB/s`;
  };
  const agentLabel = (t) => {
    const a = String(t.agent || '').toLowerCase();
    if (a === 'claude' || t.claude) return 'Claude';
    if (a === 'codex' || t.codex) return 'Codex';
    if (a === 'agy' || t.agy) return 'AGY';
    return '셸';
  };

  const metricsMap = state.groupMetrics && typeof state.groupMetrics === 'object' ? state.groupMetrics : null;
  const totalRam = Number(state.groupMetricsTotalRam || 0) || (32 * 1024 * 1024 * 1024);
  const totalGpuMb = (Array.isArray(state.gpu?.gpus) && state.gpu.gpus.length)
    ? state.gpu.gpus.reduce((s, x) => s + Number(x.memTotal || x.memoryTotal || 0), 0) || 16384
    : 16384;
  const gpuAll = [...(state.gpu?.active || []), ...(state.gpu?.waiting || [])];

  const barHtml = (pct, tone = '') => {
    const w = Math.max(0, Math.min(100, Math.round(pct)));
    return `<div class="grp-bar"><i class="${tone}" style="width:${w}%"></i></div>`;
  };

  const groupIdSet = new Set(groups.map((g) => g.id));
  const unassignedTerms = runTerms.filter((t) => {
    const k1 = `term:${t.id}`;
    const k2 = t.sessionId ? `sid:${t.sessionId}` : '';
    const gid = assignments[k1] || (k2 ? assignments[k2] : '');
    return !gid || !groupIdSet.has(gid);
  });

  const renderLocalRow = (g, terms, { isOther = false } = {}) => {
    const resList = Array.isArray(g.resources) ? g.resources : [];
    const hostIds = new Set(resList.map((r) => r.hostId).filter((x) => x && x !== 'local'));
    const m = metricsMap ? metricsMap[g.id] : null;

    let busyN = 0, inputN = 0;
    const cliCounts = new Map();
    const cwds = new Set();
    for (const t of terms) {
      const st = typeof termStateOf === 'function' ? termStateOf(t) : t.status;
      if (st === 'busy' || t.status === 'busy') busyN++;
      if (t.needsInput) inputN++;
      const al = agentLabel(t);
      cliCounts.set(al, (cliCounts.get(al) || 0) + 1);
      const nc = String(t.cwd || '').replace(/\\/g, '/').toLowerCase();
      if (nc) cwds.add(nc);
    }

    const jobs = gpuAll.filter((j) => {
      const jc = String(j.cwd || '').replace(/\\/g, '/').toLowerCase();
      if (jc && [...cwds].some((c) => jc === c || jc.startsWith(`${c}/`))) return true;
      const gh = String(j.gpu || j.asked || '').split(':')[0];
      return gh && hostIds.has(gh);
    });

    const hasActive = terms.length > 0;
    const loading = hasActive && !m;
    const cpuPct = m ? Number(m.cpuPct || 0) : 0;
    const ramBytes = m ? Number(m.ramBytes || 0) : 0;
    const ramPct = Math.min(100, (ramBytes / totalRam) * 100);
    const gpuMb = m ? Number(m.gpuMemMb || 0) : 0;
    const gpuPct = Math.min(100, (gpuMb / totalGpuMb) * 100);
    const diskBps = m ? Number(m.diskBps || 0) : 0;
    const diskBytes = m ? Number(m.diskBytes || 0) : 0;
    const netEst = m ? Number(m.netEstablished || 0) : 0;
    const ports = m && Array.isArray(m.netListenPorts) ? m.netListenPorts : [];

    const cpuCell = !hasActive
      ? '<span class="grp-res-val is-dim">—</span>'
      : loading
        ? '<span class="grp-res-val is-dim">…</span>'
        : `<span class="grp-res-val${cpuPct >= 40 ? ' is-hot' : cpuPct >= 5 ? ' is-act' : cpuPct === 0 ? ' is-dim' : ''}">${cpuPct.toFixed(1)}%</span>${barHtml(cpuPct, cpuPct >= 40 ? 'hot' : cpuPct >= 15 ? 'warn' : 'ok')}`;

    const ramCell = !hasActive
      ? '<span class="grp-res-val is-dim">—</span>'
      : loading
        ? '<span class="grp-res-val is-dim">…</span>'
        : `<span class="grp-res-val${ramBytes >= 2 * 1024 * 1024 * 1024 ? ' is-hot' : ramBytes === 0 ? ' is-dim' : ''}">${ramBytes > 0 ? fmtMemBytes(ramBytes) : '—'}</span>${ramBytes > 0 ? barHtml(Math.max(ramPct, 3), ramPct >= 25 ? 'warn' : '') : ''}`;

    const gpuCell = !hasActive || loading
      ? `<span class="grp-res-val is-dim">${loading ? '…' : '—'}</span>`
      : gpuMb > 0
        ? `<span class="grp-res-val is-act">${fmtGpuMb(gpuMb)}</span>${barHtml(Math.max(gpuPct, 4), gpuPct >= 70 ? 'hot' : 'ok')}`
        : '<span class="grp-res-val is-dim">—</span>';

    const bpsTxt = fmtIoBps(diskBps);
    const diskCell = !hasActive || loading
      ? `<span class="grp-res-val is-dim">${loading ? '…' : '—'}</span>`
      : bpsTxt
        ? `<span class="grp-res-val is-act">${bpsTxt}</span>`
        : diskBytes > 0
          ? `<span class="grp-res-val is-dim" title="누적 디스크 I/O">${fmtMemBytes(diskBytes)}</span>`
          : '<span class="grp-res-val is-dim">—</span>';

    const netCell = !hasActive || loading
      ? `<span class="grp-res-val is-dim">${loading ? '…' : '—'}</span>`
      : ports.length
        ? `<span class="grp-res-val is-act" title="${esc(`${'리스닝 포트 · 활성 연결'} ${netEst}`)}">${ports.map((p) => `:${p}`).join(' ')}</span>`
        : netEst > 0
          ? `<span class="grp-res-val" title="활성 TCP 연결 수">연결 ${netEst}</span>`
          : '<span class="grp-res-val is-dim">—</span>';

    const statusTxt = busyN ? `작업 중 ${busyN}` : inputN ? `입력 대기 ${inputN}` : terms.length ? `대기 ${terms.length}` : '세션 없음';
    const cliTxt = cliCounts.size ? [...cliCounts.entries()].map(([k, n]) => `${k} ${n}`).join(' · ') : '';
    const procTxt = m && m.procCount > 0 ? `프로세스 ${m.procCount}` : '';
    const topProcTxt = m && Array.isArray(m.topProcs) && m.topProcs.length
      ? m.topProcs.map((tp) => `${tp.name} ${fmtMemBytes(tp.ramBytes)}${tp.count > 1 ? `(${tp.count})` : ''}`).join(' · ')
      : '';
    const subParts = [statusTxt, cliTxt, procTxt].filter(Boolean).join(' · ');

    const extraParts = [];
    if (m && m.playwrightProcs > 0) {
      extraParts.push(`<div class="row" style="gap:6px;flex-wrap:wrap;align-items:center;padding:3px 0;border-top:1px dashed var(--line);font-size:12px">
        <span class="badge warn">Playwright 브라우저</span>
        <span class="ums" style="margin:0;font-variant-numeric:tabular-nums">${m.playwrightProcs}개 프로세스 · ${fmtMemBytes(m.playwrightRamBytes)} (그룹 메모리에 포함)</span>
      </div>`);
    }
    // Show remote server(s) actually used by or linked to this session group (auto-detected via SSH/TCP + manual links + GPU jobs)
    const usedRemoteIds = new Set(hostIds);
    for (const rid of (m?.remoteHosts || [])) {
      if (rid && rid !== 'local') usedRemoteIds.add(rid);
    }
    for (const j of jobs) {
      const gh = String(j.gpu || j.asked || '').split(':')[0];
      if (gh && gh !== 'local') usedRemoteIds.add(gh);
    }
    for (const rid of usedRemoteIds) {
      const srv = srvMap.get(rid);
      const rJobs = jobs.filter((j) => String(j.gpu || j.asked || '').split(':')[0] === rid);
      const rGpuList = allGpus.filter((x) => x.host === rid);
      const rGpuUsed = rGpuList.reduce((a, x) => a + Number(x.usedMB || 0), 0);
      const rGpuTot = rGpuList.reduce((a, x) => a + Number(x.totalMB || 0), 0);
      const hs = srv?.hostStats || {};
      const jobTxt = rJobs.length ? ` · 작업 ${rJobs.map((j) => esc(j.label || j.id)).join(', ')}` : '';
      const statTxt = srv?.reachable
        ? `CPU ${hs.cpuPct ?? 0}% · RAM ${hs.ramUsedMB ? `${(hs.ramUsedMB / 1024).toFixed(0)}/${(hs.ramTotalMB / 1024).toFixed(0)}GB` : '—'}${rGpuTot ? ` · GPU ${fmtGpuMb(rGpuUsed)}/${fmtGpuMb(rGpuTot)}` : ''}`
        : (srv?.reachable === false ? '오프라인' : '확인 중');
      extraParts.push(`<div class="row" style="justify-content:space-between;align-items:center;gap:6px;padding:3px 0;border-top:1px dashed var(--line);font-size:12px">
        <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
          <span class="badge c">원격 · ${esc(srv?.name || rid)}</span>
          <span class="ums" style="margin:0;font-variant-numeric:tabular-nums">${statTxt}${jobTxt}</span>
        </div>
        <button type="button" class="ghost btn-sm" data-hgrp-go-srv="${esc(rid)}" style="min-height:22px;height:22px;padding:0 6px;font-size:11px">서버 ↗</button>
      </div>`);
    }
    const localJobs = jobs.filter((j) => !String(j.gpu || j.asked || '').includes(':') || String(j.gpu || j.asked || '').startsWith('local:'));
    if (localJobs.length) {
      extraParts.push(`<div class="ums" style="margin:0">로컬 GPU 작업: ${localJobs.map((j) => `${esc(j.label || j.id)} (${j.status === 'active' ? '실행' : '대기'})`).join(', ')}</div>`);
    }
    for (const r of resList) {
      extraParts.push(`<div class="row" style="justify-content:space-between;align-items:center;gap:6px;padding:3px 0;border-top:1px dashed var(--line)">
        <div class="row" style="gap:6px;flex-wrap:wrap;min-width:0;align-items:center">
          <span class="badge">${esc(GROUP_RES_ROLES[r.role] || r.role)}</span>
          ${srvBadge(r.hostId)}
          ${r.path ? `<code style="font-size:11.5px;word-break:break-all">${esc(r.path)}</code>` : ''}
          ${r.note ? `<span class="ums" style="margin:0">${esc(r.note)}</span>` : ''}
        </div>
        <button type="button" class="danger ghost btn-sm" data-hgrp-del-res="${esc(r.id)}" data-hgrp-id="${esc(g.id)}" style="min-height:22px;height:22px;padding:0 6px;font-size:11px">삭제</button>
      </div>`);
    }

    return `<div class="grp-res-item" data-home-grp-card="${esc(g.id)}">
      <div class="grp-res-row">
        <div class="grp-res-name">
          <div class="grp-res-title">
            <span class="grp-res-dot" style="background:${esc(g.color || 'var(--muted)')}"></span>
            <b>${esc(g.name)}</b>
            ${busyN ? '<span class="badge ok" style="font-size:10.5px;padding:1px 6px">실행 중</span>' : ''}
          </div>
          <div class="grp-res-sub">${esc(subParts)}</div>
          ${topProcTxt ? `<div class="grp-res-sub" style="opacity:.85">${esc(topProcTxt)}</div>` : ''}
        </div>
        <div class="grp-res-cell" data-label="CPU">${cpuCell}</div>
        <div class="grp-res-cell" data-label="메모리">${ramCell}</div>
        <div class="grp-res-cell" data-label="GPU">${gpuCell}</div>
        <div class="grp-res-cell" data-label="디스크 I/O">${diskCell}</div>
        <div class="grp-res-cell grp-res-net" data-label="네트워크">${netCell}</div>
        <div class="grp-res-act">
          ${isOther ? '<span class="grp-res-val is-dim" style="font-size:11.5px">미배정</span>' : `<button type="button" class="ghost btn-sm" data-hgrp-add-res="${esc(g.id)}" title="서버 · 데이터 · 프로그램 리소스 수동 연결">+ 연결</button>`}
        </div>
      </div>
      ${extraParts.length ? `<div class="grp-res-extra">${extraParts.join('')}</div>` : ''}
    </div>`;
  };

  const allGpus = Array.isArray(state.gpu?.gpus) ? state.gpu.gpus : [];
  const cards = [
    ...groups.map((g) => renderLocalRow(g, groupTerms(g.id))),
    ...(unassignedTerms.length ? [renderLocalRow({ id: '__other__', name: '기타 (미배정 터미널)', color: 'var(--muted)', resources: [] }, unassignedTerms, { isOther: true })] : []),
  ].join('');

  const orphanPwBanner = (state.groupMetricsSummary?.orphanDrivers || []).map(d =>
    `<div class="row" style="flex-wrap:wrap;gap:var(--sp-2)">
      <span class="badge lim">Playwright 드라이버 · 부모 없음</span>
      <span>PID ${Number(d.pid)} · ${fmtMemBytes(Number(d.bytes))}</span>
      ${state.canRemoveDriver ? `<button type="button" class="ghost btn-sm" data-orphan-driver="${Number(d.pid)}" data-born="${Number(d.born)}">확인 후 종료</button>` : '로컬에서만 종료 가능'}
    </div>`).join('');

  if (!cards && !orphanPwBanner) return '<button type="button" class="ghost btn-sm" data-hgrp-manage="1">그룹 관리</button>';
  const bodyHtml = cards
    ? `<div class="grp-res-list">
        <div class="grp-res-hd">
          <span>세션 그룹 (로컬)</span><span>CPU</span><span>메모리</span><span>GPU</span><span>디스크 I/O</span><span>네트워크</span><span style="text-align:right">리소스</span>
        </div>
        ${cards}
      </div>${orphanPwBanner}`
    : `<div class="empty" style="padding:16px">세션 그룹을 만들면 그룹별 리소스를 확인할 수 있습니다.</div>${orphanPwBanner}`;

  return `<section class="sheet" style="margin-top:14px">
    <div class="sheet-hd">
      <h2>세션 그룹별 사용 리소스 <span class="badge">${groups.length}</span></h2>
      <button type="button" class="ghost btn-sm" data-hgrp-manage="1">그룹 관리</button>
    </div>
    ${bodyHtml}
  </section>`;
}

function openGroupResourceDrawer(groupId) {
  const sg = typeof getSessionGroupsData === 'function' ? getSessionGroupsData() : (state.sessionGroups || { groups: [] });
  const grp = (sg.groups || []).find((g) => g.id === groupId);
  if (!grp) return;
  const servers = Array.isArray(state.gpu?.servers) ? state.gpu.servers : [];
  const srvOpts = `<option value="local">이 PC (로컬)</option>${servers.map((s) => `<option value="${esc(s.id)}">${esc(s.name || s.id)} (${esc(s.ssh || s.id)})</option>`).join('')}`;
  const roleOpts = Object.entries(GROUP_RES_ROLES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  const d = openDrawer({
    title: `리소스 연결 · ${grp.name}`,
    width: 440,
    focus: true,
    bodyHTML: `<form id="grpResForm" style="display:flex;flex-direction:column;gap:10px">
      <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">종류
        <select id="grpResRole">${roleOpts}</select>
      </label>
      <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">호스트 / 서버
        <select id="grpResHost">${srvOpts}</select>
      </label>
      <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">경로 · 프로그램명 · 주소
        <input id="grpResPath" type="text" required placeholder="예: /data/dataset, Blender 4.2, http://localhost:3001">
      </label>
      <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">메모 (선택)
        <input id="grpResNote" type="text" placeholder="예: 학습 데이터셋 / 전처리 도구">
      </label>
      <div class="row" style="justify-content:flex-end;gap:8px;margin-top:4px">
        <button type="button" data-drw-close>취소</button>
        <button type="submit" class="primary">연결 추가</button>
      </div>
    </form>`,
  });
  const form = $('#grpResForm', d);
  if (form) {
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const item = {
        id: `gres-${Date.now().toString(36)}`,
        role: $('#grpResRole', form).value,
        hostId: $('#grpResHost', form).value,
        path: $('#grpResPath', form).value.trim(),
        note: $('#grpResNote', form).value.trim(),
      };
      if (!item.path) return;
      const cur = Array.isArray(grp.resources) ? grp.resources : [];
      const r = await mutateSessionGroups({ action: 'set-resources', id: grp.id, resources: [...cur, item] }).catch((e) => ({ error: e.message }));
      if (r?.error) return toast(r.error, 5000, 'danger');
      d.close();
      toast(`'${grp.name}'에 리소스를 연결했습니다`);
      refreshHomeWidgets();
    };
  }
}

const homeWidgets = {
  homeAttention: homeAttentionHTML, homeStats: homeStatsHTML,
  homeLists: homeListsHTML, homeGroupResources: homeGroupResourcesHTML,
};
let homeObserver;
function refreshHomeWidget(id, load = true) {
  const host = document.getElementById(id);
  if (!host || document.hidden || host._offscreen) return;
  updateHomeWidget(id, homeWidgets[id]());
  if (!load) return;
  if (id === 'homeLists') loadHomeExtras();
  if (id === 'homeGroupResources') loadHomeGroupMetrics();
}
function refreshHomeGpuWidgets() {
  refreshHomeWidget('homeStats');
  refreshHomeWidget('homeGroupResources');
}
function refreshHomeWidgets() {
  if (state.sel.kind !== 'home') return;
  for (const id in homeWidgets) refreshHomeWidget(id);
}
function observeHomeWidgets() {
  if (!window.IntersectionObserver) return refreshHomeWidgets();
  homeObserver?.disconnect();
  homeObserver = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!target.isConnected) continue;
      target._offscreen = !isIntersecting;
      if (isIntersecting) refreshHomeWidget(target.id);
    }
  }, { rootMargin: '100px 0px' });
  for (const id in homeWidgets) {
    const host = document.getElementById(id);
    // Keep initial geometry stable, then defer recurring work below the fold.
    updateHomeWidget(id, homeWidgets[id]());
    host._offscreen = true;
    homeObserver.observe(host);
  }
}

function miniOutputButton(label) {
  return `<button type="button" class="mini-output"><span class="sr-only">${esc(label)} · 출력 확대 </span><span>출력 대기 중</span></button>`;
}

function setMiniOutput(button, text) {
  if (!button || button._screen === text) return;
  button._screen = text.trim() ? text : '';
  const label = button._screen
    ? text.split(/\r?\n/).filter(line => line.trim()).slice(-3).join('\n')
    : '출력 대기 중';
  if (button.lastElementChild.textContent !== label) button.lastElementChild.textContent = label;
}

function expandMiniOutput(button) {
  const card = button.closest('.card');
  const text = button._screen;
  const drawer = openDrawer({
    title: $('.t', card).textContent, width: 680, focus: true,
    bodyHTML: `<pre class="mini-snapshot" tabindex="0">${esc(text || '아직 출력이 없습니다.')}</pre>`,
    footerHTML: `<button type="button" data-mini-copy${text ? '' : ' disabled'}>${ICO.copy} 출력 복사</button>
      <button type="button" class="primary" data-mini-go>터미널 열기</button>`,
  });
  $('[data-mini-copy]', drawer).onclick = e => copyText(text, e.currentTarget);
  $('[data-mini-go]', drawer).onclick = () => {
    drawer.close();
    select(card.dataset.term ? { kind: 'term', id: card.dataset.term } : { kind: 'console', id: card.dataset.id }, 'screen');
  };
}

function termCardHTML(t, extraBadge = '') {
  const meta = termStatusMeta(t);
  const st = meta.state;
  const dot = meta.dot;
  const kind = t.operator ? 'operator' : t.agent || 'shell';
  const pj = projectOfTerm(t);
  const pjBadge = pj && !extraBadge ? `<span class="badge c" title="Project: ${esc(pj.name)}">${esc(pj.name)}</span>` : '';
  const kindBadge = `<span class="badge">${esc(t.operator ? '관제' : t.agent ? '터미널' : '셸')}</span>`;
  const stBadge = termAttentionBadge(t) || `<span class="badge ${meta.badgeClass}" title="${esc(meta.title)}">${esc(meta.shortLabel)}</span>`;
  const closeBtn = st === 'exited'
    ? `<button class="ghost icon-btn btn-sm" data-term-close="${esc(t.id)}" aria-label="종료된 터미널 닫기" title="종료된 터미널 제거">${ICO.close}</button>`
    : '';
  return `<div class="card" data-term="${t.id}"><div class="hd">${agentIcon(kind, dot)}
    <button type="button" class="t ghost">${esc(termLabel(t))}</button>
    ${calledSessionTag(t)}${branchTagHTML(t.branch)}${pjBadge}${extraBadge}${kindBadge}${stBadge}${closeBtn}</div>
    <div class="mini" id="mini-${t.id}"><div class="mini-in"></div></div>${miniOutputButton(termLabel(t))}</div>`;
}
function conCardHTML(c) {
  const s = sessionOfConsole(c);
  const st = consoleStateOf(c);
  return `<div class="card" data-id="${c.id}"><div class="hd"><span class="dot ${st === 'busy' ? 'busy' : 'idle'}"></span>
    <button type="button" class="t ghost">${esc(consoleLabel(c))}</button>${s?.limit ? '<span class="badge lim">한도</span>' : ''}<span class="badge agy">외부 콘솔</span><span class="badge ${st === 'busy' ? 'warn' : 'ok'}">${st === 'busy' ? '실행 중' : '대기'}</span></div>
    <pre class="screen" id="scr-${c.id}">불러오는 중…</pre>${miniOutputButton(consoleLabel(c))}</div>`;
}
// External cards use HTTP snapshots. Only visible cards enter the queue.
// A slow relay response may occupy one slot without holding up all other cards.
function watchConsoleCards(signal) {
  const cards = new Set(), visible = new Map(), waiting = new Set();
  let active = 0;
  const drop = card => {
    const slot = visible.get(card);
    if (!slot) return;
    waiting.delete(card);
    visible.delete(card);
    clearTimeout(slot.timer);
    slot.read?.abort();
  };
  function drain() {
    if (signal.aborted || document.hidden) return;
    for (const card of waiting) {
      if (active >= 2) break;
      waiting.delete(card);
      if (!card.isConnected) { drop(card); continue; }
      refresh(card, visible.get(card));
    }
  }
  async function refresh(card, slot) {
    const read = slot.read = new AbortController();
    active++;
    const frame = await readConsoleFrame(card.dataset.id, read.signal).catch(e => ({error:e.message}));
    active--;
    if (!read.signal.aborted && !document.hidden && card.isConnected) {
      slot.read = null;
      const el = $('.screen', card);
      paintScreen(el, frame, 40);
      setMiniOutput(el.nextElementSibling, el.textContent);
      slot.timer = setTimeout(() => { waiting.add(card); drain(); }, 2000);
    }
    drain();
  }
  const observer = new IntersectionObserver(entries => {
    if (signal.aborted || document.hidden) return;
    for (const {target, isIntersecting} of entries) {
      if (!cards.has(target) || !target.isConnected) continue;
      if (!isIntersecting) drop(target);
      else if (!visible.has(target)) {
        visible.set(target, {});
        waiting.add(target);
      }
    }
    drain();
  });
  const reset = () => {
    observer.disconnect();
    for (const card of visible.keys()) drop(card);
    if (!document.hidden && !signal.aborted) for (const card of cards) observer.observe(card);
  };
  signal.addEventListener('abort', reset, {once:true});
  document.addEventListener('visibilitychange', reset, {signal});
  return {
    add(card) {
      cards.add(card);
      if (!document.hidden) observer.observe(card);
    },
    remove(card) {
      cards.delete(card);
      observer.unobserve(card);
      drop(card);
    },
  };
}

let miniView;
function stopMiniPreviews() {
  miniView?.abort();
  miniView = null;
  for (const m of [...minis]) unmountMini(m);
}

function bindMiniTerminals(gen, terms, cons) {
  stopMiniPreviews();
  const life = new AbortController();
  const {signal} = life;
  const managed = new Map();
  let external, settle;
  const pending = new Set();
  const start = () => {
    settle = null;
    if (signal.aborted || gen !== viewGen || document.hidden) return;
    for (const slot of pending) {
      pending.delete(slot);
      if (slot.card.isConnected) slot.mirror = mountMini(slot.term, $('.mini', slot.card));
    }
  };
  // Skip cards crossed while the user is scrolling or the view is still gliding.
  const afterScroll = () => {
    clearTimeout(settle);
    if (pending.size) settle = setTimeout(start, 80);
  };
  $('#view').addEventListener('scroll', afterScroll, {passive:true, signal});
  function release(slot) {
    pending.delete(slot);
    if (slot.mirror) unmountMini(slot.mirror);
    slot.mirror = null;
  }
  // On a narrow screen the xterm host is a hidden 1px box. Observe the actual card.
  const observer = new IntersectionObserver(entries => {
    if (signal.aborted || gen !== viewGen || document.hidden) return;
    for (const {target, isIntersecting, intersectionRect} of entries) {
      const slot = managed.get(target);
      if (!slot) continue;
      if (!isIntersecting || !target.isConnected || !intersectionRect.height || !intersectionRect.width) {
        release(slot);
        continue;
      }
      if (!slot.mirror) pending.add(slot);
    }
    afterScroll();
  }, {threshold:[0,0.001]});
  function add(card, term) {
    if (!card) return;
    if (!term) {
      external ||= watchConsoleCards(signal);
      return external.add(card);
    }
    managed.set(card, {card,term});
    if (!document.hidden) observer.observe(card);
  }
  function remove(card) {
    const slot = managed.get(card);
    if (!slot) return external?.remove(card);
    observer.unobserve(card);
    release(slot);
    managed.delete(card);
  }
  function reset() {
    clearTimeout(settle);
    observer.disconnect();
    for (const [card, slot] of managed) {
      release(slot);
      if (!document.hidden && !signal.aborted) observer.observe(card);
    }
  }
  miniView = {add, remove, abort: () => life.abort()};
  for (const t of terms) add(document.getElementById('mini-' + t.id)?.parentElement, t);
  if (cons.length) for (const card of document.querySelectorAll('#termsBody .card[data-id]')) add(card);
  document.addEventListener('visibilitychange', reset, {signal});
  hubNarrow.addEventListener('change', reset, {signal});
  signal.addEventListener('abort', reset, {once:true});
  window.addEventListener('resize', () => minis.forEach(fitMini), {signal});
}

async function resumeRecentSession(sid, btn) {
  const linked = homeSessionTarget(sid);
  if (linked) return select(linked, 'chat');
  if (/^(chat-|gemini-)/.test(sid)) return select({ kind: 'recent', id: sid }, 'chat');
  const r = recentSession(sid);
  const body = r?.agent === 'codex'
    ? { kind: 'codex', resume: sid, cwd: r.cwd, recoverMissingSource: true }
    : ['agy','cursor'].includes(r?.agent)
      ? { kind: r.agent, resume: sid, cwd: r.cwd }
      : { kind: 'claude', resume: sid, cwd: r?.cwd, skipPermissions: !r?.folderContext?.managed };
  if (btn) btn.disabled = true;
  const t = await api('/api/term/new', { method: 'POST', body }).catch((er) => ({ error: er.message }));
  if (btn) btn.disabled = false;
  if (t.error) return toast(t.error, 6000, 'danger');
  await refreshOverview();
  return openResumedTerm(t, t.recovered ? { kind: 'codex' } : body);
}

function viewHome() {
  setBar('');
  $('#view').innerHTML = `<div class="page-wrap">
    <header class="h-hero">
      <div class="h-hero-txt">
        <h1>홈</h1>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <button type="button" class="primary" data-hopen-new="1">${ICO.plus} 새 AI 대화</button>
      </div>
    </header>
    <div id="homeAttention"></div>
    <div class="h-stats" id="homeStats"></div>
    <div class="h-two" id="homeLists"></div>
    <div id="homeGroupResources"></div>
  </div>`;
  window.hubAsciiLandscape?.($('#view .h-hero'));
  window.hubNeural?.();
  observeHomeWidgets();
  void loadCalendar();
  $('#view').onclick = async (e) => {
    if (e.target.closest('[data-hfolder]')) return openFolderPickerDialog('', folder => openNewTermDrawer(folder));
    if (e.target.closest('[data-hopen-new]')) return openNewTermDrawer();
    if (e.target.closest('[data-hgrp-manage]')) return openSessionGroupModal();
    const orphan=e.target.closest('[data-orphan-driver]');
    if (orphan) return removeOrphanDriver(orphan);
    const addGrpRes = e.target.closest('[data-hgrp-add-res]');
    if (addGrpRes) { e.stopPropagation(); return openGroupResourceDrawer(addGrpRes.dataset.hgrpAddRes); }
    const delGrpRes = e.target.closest('[data-hgrp-del-res]');
    if (delGrpRes) {
      e.stopPropagation();
      const gid = delGrpRes.dataset.hgrpId;
      const rid = delGrpRes.dataset.hgrpDelRes;
      const sg = typeof getSessionGroupsData === 'function' ? getSessionGroupsData() : (state.sessionGroups || { groups: [] });
      const grp = (sg.groups || []).find((g) => g.id === gid);
      if (!grp) return;
      const next = (grp.resources || []).filter((x) => x.id !== rid);
      await mutateSessionGroups({ action: 'set-resources', id: gid, resources: next }).catch((err) => toast(err.message, 5000, 'danger'));
      return refreshHomeWidgets();
    }
    const goGrpSrv = e.target.closest('[data-hgrp-go-srv]');
    if (goGrpSrv) {
      e.stopPropagation();
      state.gpuTab = 'devices';
      state.gpuHostTab = goGrpSrv.dataset.hgrpGoSrv;
      return select({ kind: 'gpu' });
    }
    const attention = e.target.closest('[data-home-attention]');
    if (attention) return openAttentionItem(JSON.parse(attention.dataset.homeAttention));
    if (e.target.closest('[data-home-attention-more]')) {
      homeAttentionExpanded = !homeAttentionExpanded;
      $('#homeAttention').innerHTML = homeAttentionHTML();
      $('[data-home-attention-more]')?.focus();
      return;
    }
    const remove = e.target.closest('[data-hide-record]');
    if (remove) { e.stopPropagation(); return hideRecentRecord(remove.dataset.hideRecord, remove); }
    const resBtn = e.target.closest('[data-hresume]');
    if (resBtn) { e.stopPropagation(); return resumeRecentSession(resBtn.dataset.hresume, resBtn); }
    const plugin = e.target.closest('[data-home-plugin]');
    if (plugin) return select({ kind: plugin.dataset.homePlugin });
    const runs = e.target.closest('[data-home-runs]');
    if (runs) return select({ kind: 'apps', id: runs.dataset.homeRuns, appTab: 'runs' });
    const openApp = e.target.closest('[data-open-app]');
    if (openApp) {
      const appId = openApp.dataset.openApp;
      if (appId === 'gemini-notebook' && HubPlugins?.views?.notebook) return select({ kind: 'notebook' });
      if (appId === 'chatgpt-dots' && HubPlugins?.views?.dots) return select({ kind: 'dots' });
      if (appId === 'ai-relay' && HubPlugins?.views?.['ai-relay']) return window.openRelayFloat ? window.openRelayFloat('dot') : select({ kind: 'ai-relay' });
      return select({ kind: 'apps', id: appId });
    }
    const openProj = e.target.closest('[data-open-proj]');
    if (openProj) return typeof openProject === 'function' ? openProject(openProj.dataset.openProj) : select({ kind: 'projects', id: openProj.dataset.openProj });
    const hrec = e.target.closest('[data-hrecent]');
    if (hrec) return select(homeSessionTarget(hrec.dataset.hrecent) || { kind: 'recent', id: hrec.dataset.hrecent }, 'chat');
    const nav = e.target.closest('[data-hnav]');
    if (nav) {
      const target = nav.dataset.hnav;
      if (target === 'terms-recent') { state.termsTab = 'recent'; return select({ kind: 'terms' }); }
      return select({ kind: target });
    }
  };
}

// ---------- Unified Terminals & Sessions Workspace (Active | Recent | Favorites) ----------
const recentPageSize = 20;
let recentVisibleCount = recentPageSize;

async function setListedFavorite(key, keys, on, trigger) {
  try {
    const r = await api('/api/favorites', { method: 'POST', body: on ? { key, on: true } : { key, keys, on: false } });
    if (!r.favs) return;
    state.favs = new Set(r.favs);
    const shouldRestore = document.activeElement === trigger;
    renderSide();
    if (state.sel.kind === 'terms') {
      paintTermsBody();
      if (shouldRestore) {
        const attr = trigger.hasAttribute('data-recent-actions') ? 'data-recent-actions' : 'data-fav';
        const replacement = $(`#termsBody [${attr}="${CSS.escape(trigger.getAttribute(attr))}"]`);
        (replacement || $('[data-terms-tab][aria-selected="true"]'))?.focus({ preventScroll: true });
      }
    }
  } catch (error) { toast(error.message, 5000, 'danger'); }
}

function recentRowData(r, opened) {
  const ag = displayAgent(r);
  const on = state.favs.has(`sid:${r.sessionId}`);
  const sub = [base(r.cwd), ago(r.lastUserAt || r.mtime)].filter(Boolean).join(' · ') || providerName(ag);
  return {sessionId:r.sessionId, label:sessionLabel(r), branch:branchTagHTML(r.branch), ag, on, sub, opened};
}

function recentRowHTML({sessionId, label, branch, ag, on, sub, opened}) {
  return `<div class="m-row" data-key="recent:${esc(sessionId)}">
    ${agentIcon(ag)}
    <div class="m-row-main"><button type="button" class="ghost m-row-t" aria-label="${esc(label)} · 기록 열기">${esc(label)}</button><div class="m-row-s">${branch}${on ? '<span class="recent-favorite" role="img" aria-label="즐겨찾기">★</span> ' : ''}${esc(sub)}</div></div>
    <div class="m-row-end">
      <button type="button" class="btn-sm" data-hresume="${esc(sessionId)}">${opened ? '열린 세션' : '이어하기'}</button>
      ${!opened && !IS_REMOTE ? `<button type="button" class="record-delete danger ghost icon-btn btn-sm" data-hide-record="${esc(sessionId)}" title="기록 삭제" aria-label="${esc(`기록 삭제: ${label}`)}">${ICO.trash}</button>` : ''}
      <button type="button" class="ghost icon-btn btn-sm" data-recent-actions="${esc(sessionId)}" aria-label="${esc(`대화 메뉴: ${label}`)}" aria-haspopup="menu" aria-expanded="false">${ICO.more}</button>
    </div>
  </div>`;
}

// Only the same launch can keep its output. Drop old readers before reusing an id.
function syncTerminalRows(host, header, entries, listRows) {
  const rows = entries.map(({kind, item}, i) => ({
    key: JSON.stringify(previewIdentity(kind, item)),
    term: kind === 'term' ? item : null,
    html: listRows ? listRows[i] : kind === 'term' ? termCardHTML(item) : conCardHTML(item),
  }));
  const layout = listRows ? 'sheet' : 'grid';
  const grid = host.lastElementChild;
  const prior = grid?._sessionRows;
  if (!prior || !grid.classList.contains(layout) || (!listRows && !miniView)) {
    stopMiniPreviews();
    host.innerHTML = header + '<div class="' + layout + '">' + rows.map(row => row.html).join('') + '</div>';
    const next = host.lastElementChild;
    next._header = header;
    next._sessionRows = new Map(rows.map(({key, html}, i) => [key, {html, card:next.children[i]}]));
    return false;
  }
  const focused = document.activeElement;
  let keep = grid.contains(focused) ? focused : null;
  const keys = new Set(rows.map(row => row.key));
  for (const [key, {card}] of prior) {
    if (keys.has(key)) continue;
    if (!listRows) miniView.remove(card);
    card.remove();
    prior.delete(key);
  }
  let cursor = grid.firstElementChild;
  for (const {key, html, term} of rows) {
    const row = prior.get(key);
    const card = row?.card;
    if (row?.html !== html) {
      const template = document.createElement('template');
      template.innerHTML = html;
      const fresh = template.content.firstElementChild;
      if (!row) {
        grid.insertBefore(fresh, cursor);
        prior.set(key, {card:fresh, html});
        if (!listRows) miniView.add(fresh, term);
        continue;
      }
      if (listRows) {
        if (typeof patchWidgetReadings === 'function' && patchWidgetReadings(card, row.html, html)) { row.html = html; }
        else {
          if (card.contains(focused)) {
            const selector = focused.matches('[data-fav]') ? '[data-fav]' : focused.matches('[data-term-close]') ? '[data-term-close]' : '.m-row-t';
            keep = $(selector, fresh) || $('.m-row-t', fresh);
          }
          card.replaceChildren(...fresh.childNodes);
        }
      } else {
        if (card.firstElementChild.contains(focused)) keep = $('.t', fresh);
        card.firstElementChild.replaceWith(fresh.firstElementChild);
        $('.mini-output .sr-only', card).textContent = $('.mini-output .sr-only', fresh).textContent;
      }
      row.html = html;
    }
    if (cursor === card) cursor = cursor.nextElementSibling;
    else if (grid.moveBefore) grid.moveBefore(card, cursor);
    else grid.insertBefore(card, cursor);
  }
  if (grid._header !== header) {
    while (grid.previousSibling) grid.previousSibling.remove();
    grid.insertAdjacentHTML('beforebegin', header);
    grid._header = header;
  }
  if (keep?.isConnected && document.activeElement !== keep) keep.focus({preventScroll:true});
  return true;
}

function setTermsCount(count) {
  const label = $('[data-terms-tab][aria-selected="true"] .seg-cnt');
  if (label && label.textContent !== String(count)) label.textContent = count;
}

function rowFavoriteAction(row) {
  const star = row.querySelector('[data-fav]');
  if (star) return {label:star.classList.contains('on')?'즐겨찾기 해제':'즐겨찾기', icon:ICO.star, onClick:()=>star.click()};
  const recent = row.querySelector('[data-recent-actions]');
  if (!recent) return null;
  const key = 'sid:' + recent.dataset.recentActions;
  const on = state.favs.has(key);
  return {label:on?'즐겨찾기 해제':'즐겨찾기', icon:ICO.star, onClick:()=>setListedFavorite(key,[key],!on,recent)};
}

function favoriteOrderKey() {
  return 'hub.side.favsOrder:' + hubRelayPrefix;
}
function favoriteKeys(entry) {
  const sid = entry.sid || (entry.kind === 'term' && entry.item.sessionId);
  return [...new Set([...(sid ? ['sid:'+sid] : []), entry.key, ...entry.allKeys])];
}
function orderFavorites(rows) {
  try {
    const rank = new Map(JSON.parse(localStorage.getItem(favoriteOrderKey()) || '[]').map((key,i)=>[key,i]));
    if (!rank.size) return rows;
    const pos = row => rank.get(favoriteKeys(row).find(key=>rank.has(key))) ?? -1;
    return rows.sort((a,b)=>pos(a)-pos(b));
  } catch { return rows; }
}
function saveFavoritesOrder(rows) {
  try { localStorage.setItem(favoriteOrderKey(),JSON.stringify(rows.flatMap(favoriteKeys))); }
  catch { toast('즐겨찾기 순서를 저장하지 못했습니다.'); return; }
  renderSide();
  if (state.termsTab==='favs') paintTermsBody();
}
function dropFavorite(key, target, pos) {
  const rows = resolvedFavs();
  const from = rows.findIndex(r=>r.key===key);
  if (from<0 || target===key) return;
  const [row] = rows.splice(from,1);
  const to = rows.findIndex(r=>r.key===target);
  if (to<0) return;
  rows.splice(to+Number(pos==='after'),0,row);
  saveFavoritesOrder(rows);
}
function showFavoriteOrder() {
  const rows = resolvedFavs();
  const title = r => r.kind==='term' ? termLabel(r.item) : r.kind==='proj' ? r.item.name : r.item ? sessionLabel(r.item) : r.sid;
  const d = openDrawer({title:'즐겨찾기 순서 변경',focus:true,bodyHTML:'<div data-order-list></div>',
    footerHTML:'<button data-drw-close>취소</button><button class="primary" data-save-order>저장</button>'});
  const list = $('[data-order-list]',d);
  function paint() {
    list.innerHTML = rows.map((r,i)=>`<div class="m-row"><div class="m-row-main">${esc(title(r))}</div>
      ${[-1,1].map(step=>`<button data-step="${step}" aria-label="${esc(title(r))} ${step<0?'위로':'아래로'}" ${rows[i+step]?'':'disabled'}>${step<0?'↑':'↓'}</button>`).join('')}</div>`).join('');
  }
  paint();
  list.onclick = e=>{
    const b=e.target.closest('[data-step]');
    if (!b) return;
    const i=[...list.children].indexOf(b.parentElement), j=i+Number(b.dataset.step);
    if (!rows[j]) return;
    [rows[i],rows[j]]=[rows[j],rows[i]];
    paint();
    (list.children[j].querySelector(`[data-step="${b.dataset.step}"]:enabled`) || list.children[j].querySelector(':enabled')).focus();
  };
  $('[data-save-order]',d).onclick=()=>{ d.close(); saveFavoritesOrder(rows); };
}

function paintTermsBody() {
  const host = $('#termsBody');
  if (!host) return;
  const gen = viewGen;
  const tab = state.termsTab || 'active';
  if (tab !== 'active') stopMiniPreviews();
  if (tab === 'active') {
    const cons = visibleConsoles();
    const terms = sessionListTerms();
    activeTerminalListKey = activeTerminalsKey();
    const focusedFilter = host.contains(document.activeElement) ? document.activeElement.dataset.tviewFilt : undefined;
    const focusedMode = host.contains(document.activeElement) && document.activeElement.dataset.tviewMode;
    const mobileFilterFocused = document.activeElement === $('.terms-mobile-filter', host);
    const tf = state.termFilter || '';
    const apiChats = state.activeApiChats || [];
    const pendingChats = apiChats.filter(chat => chat.status === 'waiting');
    const finishedLabels = { done: '완료', failed: '실패', stopped: '중단' };
    const runningChats = apiChats.filter(chat => ['working', 'stopping'].includes(chat.status));
    const completedChats = apiChats.filter(chat => chat.status==='done');
    const finishedChats = apiChats.filter(chat => ['failed','stopped'].includes(chat.status));
    const shownChats = tf === 'input' ? pendingChats : tf === 'busy' ? runningChats : tf === 'done' ? completedChats : tf === 'exited' ? finishedChats : tf ? [] : apiChats;
    const counts = { all: terms.length + cons.length + apiChats.length, busy: runningChats.length, idle: 0, input: pendingChats.length, done: completedChats.length, exited: finishedChats.length };
    setTermsCount(counts.all);
    if (!counts.all) {
      stopMiniPreviews();
      host.innerHTML = '<div class="h-empty-card" data-tfirst><b>열려 있는 터미널이 없습니다</b><button class="primary" data-hopen-new="1">첫 터미널 열기</button></div>';
      return;
    }
    const workState=new Map(terms.map(t=>{
      const meta=termStatusMeta(t);
      return [t,meta.state==='exited'?'exited':sideAttentionReason(t)||meta.needsInput||meta.outcome?'input':meta.completed?'done':meta.state];
    }));
    for (const key of workState.values()) counts[key]++;
    for (const c of cons) counts[consoleStateOf(c)]++;
    const shownTerms = tf ? terms.filter(t=>workState.get(t)===tf) : terms;
    const shownCons = tf === 'exited' || tf === 'input' ? [] : tf ? cons.filter((c) => consoleStateOf(c) === tf) : cons;
    const recentMap = new Map((state.recent || []).map((r) => [r.sessionId, r]));
    const mergedActive = [
      ...shownTerms.map((t) => ({ kind: 'term', rank: STATE_RANK[termStateOf(t)] ?? 9, item: t })),
      ...shownCons.map((c) => ({ kind: 'console', rank: STATE_RANK[consoleStateOf(c)] ?? 9, item: c })),
    ].sort((a, b) => compareUnifiedEntries(a, b, recentMap));
    const segBtn = (val, label, cnt) => `<button data-tview-filt="${val}" data-empty="${!cnt}" aria-pressed="${tf === val}" class="${tf === val ? 'on' : ''}">${label} <span class="seg-cnt">${cnt}</span></button>`;
    const controls = `<div class="row terms-controls" style="justify-content:space-between;gap:10px">
      <select class="terms-mobile-filter" aria-label="터미널 상태 필터"></select>
      <div class="seg terms-status" role="group" aria-label="터미널 상태 필터">
        ${segBtn('', '전체', counts.all)}
        ${segBtn('input', '확인 필요', counts.input)}
        ${segBtn('busy', '실행 중', counts.busy)}
        ${segBtn('idle', '대기', counts.idle)}
        ${segBtn('done', '완료', counts.done)}
        ${segBtn('exited', '종료됨', counts.exited)}
      </div>
      <div class="row" style="gap:8px">
        ${terms.some(t => termStateOf(t) === 'exited' || canOfferDormantCleanup(t)) ? `<button class="ghost btn-sm" id="btnCleanExited" aria-label="터미널 정리" title="터미널 정리">${ICO.trash} 터미널 정리</button>` : ''}
        <div class="seg" role="group" aria-label="보기 방식">
          <button data-tview-mode="list" aria-pressed="${state.termsView === 'list'}" class="${state.termsView === 'list' ? 'on' : ''}">목록</button>
          <button data-tview-mode="cards" aria-pressed="${state.termsView !== 'list'}" class="${state.termsView !== 'list' ? 'on' : ''}">미리보기</button>
        </div>
      </div>
    </div>`;

    let body = '', listRows;
    if (!mergedActive.length && shownChats.length) {
      body = '';
    } else if (!mergedActive.length) {
      body = `<div class="h-empty-card"><b>${tf ? '선택한 상태의 터미널이 없습니다' : '열려 있는 터미널이 없습니다'}</b><div class="empty">${tf ? '다른 상태 탭을 선택하거나 새 터미널을 열어보세요.' : '새 세션을 열어보세요.'}</div></div>`;
    } else if (state.termsView === 'list') {
      listRows = mergedActive.map((entry) => {
        if (entry.kind === 'term') {
          const t = entry.item;
          const meta = termStatusMeta(t);
          const st = meta.state;
          const kind = t.operator ? 'operator' : t.agent || 'shell';
          const pj = projectOfTerm(t);
          const fk = favKeyOf(`term:${t.id}`), on = !!fk && (state.favs || new Set()).has(fk);
          const last = termActivityTs(t, recentMap);
          const status = termAttentionBadge(t) || `<span class="badge ${meta.badgeClass}" title="${esc(meta.title)}">${esc(meta.shortLabel)}</span>`;
          return `<div class="m-row" data-open-term="${esc(t.id)}">
            ${agentIcon(kind, meta.dot)}
            <div class="m-row-main">
              <div class="session-row-head"><button type="button" class="ghost m-row-t">${esc(termLabel(t))}</button>${status}</div>
              <div class="m-row-s">${calledSessionTag(t)}${branchTagHTML(t.branch)}${esc([pj?.name || base(t.cwd), termKindLabel(t), last && ago(last)].filter(Boolean).join(' · '))}</div>
            </div>
            <div class="m-row-end">
              ${st === 'exited' ? `<button class="ghost icon-btn btn-sm" data-term-close="${esc(t.id)}" aria-label="닫기">${ICO.close}</button>` : ''}
              ${fk ? `<button type="button" class="ghost fav${on ? ' on' : ''}" data-fav="${esc(fk)}" aria-label="${on ? '즐겨찾기 해제' : '즐겨찾기'}">${on ? ICO.starFill : ICO.star}</button>` : ''}
            </div>
          </div>`;
        }
        const c = entry.item;
        const st = consoleStateOf(c);
        return `<div class="m-row" data-open-con="${esc(c.id)}">
          ${agentIcon(displayAgent(sessionOfConsole(c)) || 'shell', st === 'busy' ? 'busy' : 'idle')}
          <div class="m-row-main"><button type="button" class="ghost m-row-t">${esc(consoleLabel(c))}</button><div class="m-row-s">외부 콘솔</div></div>
          <div class="m-row-end">${folderBadge(folderTarget(sessionOfConsole(c) || c, false, true))}<span class="badge agy">외부 콘솔</span><span class="badge ${st === 'busy' ? 'warn' : 'ok'}">${st === 'busy' ? '실행 중' : '대기'}</span></div>
        </div>`;
      });
    }
    const apiRows = shownChats.map(chat => `<button type="button" class="ghost m-row" data-open-api-chat="${esc(chat.sessionId)}">
      ${agentIcon(chat.agent === 'gemini' ? 'bot' : chat.agent)}<span class="m-row-main"><span class="m-row-t">${esc(chat.title || '새 대화')}</span>
      <span class="m-row-s">${esc(chat.accountId || providerName(chat.agent))}${Object.hasOwn(finishedLabels, chat.status) && chat.mtime ? ` · <span data-session-age>${esc(ago(chat.mtime))}</span>` : ''}</span></span>
      ${Object.hasOwn(finishedLabels, chat.status) ? `<span class="srow-tag${chat.status === 'done' ? ' done' : ''}">` + finishedLabels[chat.status] + '</span>' : sideLiveStateTag(chat.status === 'waiting' ? 'approval' : 'busy')}</button>`).join('');
    const header = controls + (apiRows ? `<div class="sheet">${apiRows}</div>` : '');
    if (mergedActive.length) {
      const previousControls = host.firstElementChild;
      const retained = syncTerminalRows(host, header, mergedActive, listRows);
      if (!retained && !listRows) bindMiniTerminals(gen, shownTerms, shownCons);
      if (previousControls === host.firstElementChild) return;
    } else {
      stopMiniPreviews();
      host.innerHTML = header + body;
    }
    const statusGroup = $('.terms-status', host);
    const compactFilter = $('.terms-mobile-filter', host);
    for(const btn of statusGroup.querySelectorAll('[data-tview-filt]')) {
      const attention = btn.dataset.tviewFilt==='' && counts.input ? ' · 확인 '+counts.input : '';
      compactFilter.add(new Option(btn.textContent.trim()+attention,btn.dataset.tviewFilt,false,btn.dataset.tviewFilt===tf));
    }
    compactFilter.onchange=()=>{
      state.termFilter=compactFilter.value;
      paintTermsBody();
      $('.terms-mobile-filter',host)?.focus({preventScroll:true});
    };
    const chosen = $('.on', statusGroup);
    if (chosen) statusGroup.scrollLeft = chosen.offsetLeft - statusGroup.offsetLeft - (statusGroup.clientWidth - chosen.offsetWidth) / 2;
    if (focusedMode) $(`[data-tview-mode="${focusedMode}"]`, host)?.focus({preventScroll:true});
    if (mobileFilterFocused) compactFilter.focus({preventScroll:true});
    if (focusedFilter !== undefined) {
      [...host.querySelectorAll('[data-tview-filt]')].find(button => button.dataset.tviewFilt === focusedFilter)
        ?.focus({ preventScroll: true });
    }
    return;
  }

  if (tab === 'recent') {
    let inp = $('#recFilter', host);
    if (inp?.dataset.composing) return;
    const pickerHTML = sessionAgentPicker();
    if (!inp) {
      host.innerHTML = `<div class="row recent-controls">
        ${pickerHTML}
        <div class="row" style="gap:6px">
          <input id="recFilter" class="btn-sm" type="search" value="${esc(state.recentQuery || '')}" aria-label="최근 대화 목록 필터" placeholder="목록 필터…">
          <button class="ghost icon-btn btn-sm" data-rrefresh="1" aria-label="세션 새로고침" title="세션 새로고침">${ICO.refresh}</button>
        </div>
      </div>`;
      inp = $('#recFilter', host);
      const update = e => {
        if (e.type === 'compositionend') delete inp.dataset.composing;
        if (e.isComposing || inp.dataset.composing) return;
        if (state.recentQuery !== inp.value) {
          state.recentQuery = inp.value;
          recentVisibleCount = recentPageSize;
        } else if (e.type !== 'compositionend') return;
        paintTermsBody();
      };
      inp.addEventListener('compositionstart', () => { inp.dataset.composing = '1'; });
      inp.addEventListener('compositionend', update);
      inp.addEventListener('input', update);
      const picker = $('[data-session-agent]', host);
      picker.onchange = () => chooseSessionAgent(picker.value);
    } else if (host._pickerHTML !== pickerHTML) {
      const picker = $('[data-session-agent]', host);
      const template = document.createElement('template');
      template.innerHTML = pickerHTML;
      picker.replaceChildren(...template.content.firstElementChild.children);
      picker.value = state.recentAgent || '';
    }
    host._pickerHTML = pickerHTML;
    if (inp.value !== state.recentQuery) inp.value = state.recentQuery || '';
    const rf = state.recentAgent || '';
    const qTerms = termsOf(state.recentQuery);
    const list = visibleRecentSessions(rf)
      .filter((r) => !qTerms.length || qTerms.every((q) => `${sessionLabel(r)} ${r.cwd || ''}`.toLowerCase().includes(q)));
    const bucketOf = (ms) => {
      if (!ms) return '이전';
      const d = new Date(ms), now = new Date();
      const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      if (d.getTime() >= startToday) return '오늘';
      if (d.getTime() >= startToday - 864e5) return '어제';
      if (d.getTime() >= startToday - 6 * 864e5) return '이번 주';
      return '이전';
    };
    setTermsCount(list.length);
    const grouped = [];
    const openIds = new Set(state.live.map(s => s.sessionId));
    for (const t of state.terms) if (t.exited === null) openIds.add(resolveTermSessionId(t));
    for (const r of list.slice(0, recentVisibleCount)) {
      const b = bucketOf(r.lastUserAt || r.mtime);
      if (!grouped.length || grouped[grouped.length - 1][0] !== b) grouped.push([b, []]);
      grouped[grouped.length - 1][1].push(recentRowData(r, openIds.has(r.sessionId)));
    }
    const more = list.length > recentVisibleCount;
    const key = JSON.stringify([grouped, more, state.agyQuota?.account]);
    if (host._recentView === key) return;
    const groupsHTML = grouped.map(([b, xs]) => `<div><div class="dayhdr">${b}</div><div class="sheet">${xs.map(recentRowHTML).join('')}</div></div>`).join('')
      || '<div class="h-empty-card"><b>일치하는 최근 대화 기록이 없습니다</b></div>';
    const nextList = `${groupsHTML}${more ? '<button type="button" class="btn-sm recent-more" data-recent-more>이전 대화 더 보기</button>' : ''}`;
    const container = $('#view');
    const top = container.scrollTop && container.getBoundingClientRect().top;
    const anchor = container.scrollTop > 0 && [...host.querySelectorAll('[data-key]')].find(el => el.getBoundingClientRect().bottom > top);
    const anchorTop = anchor && anchor.getBoundingClientRect().top;
    const controls = host.firstElementChild;
    while (controls.nextSibling) controls.nextSibling.remove();
    controls.insertAdjacentHTML('afterend', nextList);
    host._recentView = key;
    if (anchor) {
      const next = host.querySelector('[data-key="' + CSS.escape(anchor.dataset.key) + '"]');
      container.scrollTo({top:next ? container.scrollTop + next.getBoundingClientRect().top - anchorTop : 0, behavior:'instant'});
    }
    return;
  }

  // Favorites tab
  const favorites = resolvedFavs();
  setTermsCount(favorites.length);
  const favRows = favorites.map((entry) => {
    const f = entry.key;
    if (entry.kind === 'proj') {
      const p = entry.item;
      const done = (p.tasks || []).filter((t) => t.stage === 'done').length;
      return `<div class="m-row" data-open-proj="${esc(p.id)}"><span class="pj-dot" style="margin:0 6px"></span><div class="m-row-main"><button type="button" class="ghost m-row-t">${esc(p.name)}</button><div class="m-row-s">Project · ${done}/${(p.tasks || []).length} 완료</div></div><div class="m-row-end"><span class="fav on" data-fav="${esc(f)}" role="button" tabindex="0">${ICO.starFill}</span><span class="badge c">Project</span></div></div>`;
    }
    if (entry.kind === 'term') {
      const t = entry.item;
      const meta = termStatusMeta(t);
      return `<div class="m-row" data-open-term="${esc(t.id)}">${agentIcon(t.operator ? 'operator' : t.agent || 'shell', meta.dot)}<div class="m-row-main"><button type="button" class="ghost m-row-t">${esc(termLabel(t))}</button><div class="m-row-s">${calledSessionTag(t)}${esc(base(t.cwd))}</div></div><div class="m-row-end"><span class="fav on" data-fav="${esc(f)}" data-fav-keys="${esc((entry.allKeys || [f]).join(','))}" role="button" tabindex="0">${ICO.starFill}</span><span class="badge ${meta.badgeClass}" title="${esc(meta.title)}">${esc(meta.label)}</span></div></div>`;
    }
    if (entry.kind === 'sid') {
      const sid = entry.sid;
      const r = entry.item;
      if (r) return recentRowHTML(recentRowData(r, !!homeSessionTarget(r.sessionId)));
      return `<div class="m-row" data-key="recent:${esc(sid)}"><span class="dot dead"></span><div class="m-row-main"><button type="button" class="ghost m-row-t">${esc(sid.slice(0, 8))}</button><div class="m-row-s">세션 기록</div></div><div class="m-row-end"><span class="fav on" data-fav="${esc(f)}" role="button" tabindex="0">${ICO.starFill}</span></div></div>`;
    }
    return '';
  }).filter(Boolean).join('');
  if (host._favRows === favRows) return;
  host._favRows = favRows;
  const favHTML = favRows
    ? `${favorites.length>1?'<button class="btn-sm" data-sort-favs>즐겨찾기 순서 변경</button>':''}<div class="sheet">${favRows}</div>`
    : '<div class="h-empty-card"><b>즐겨찾기한 항목이 없습니다</b><div class="empty">프로젝트·터미널·최근 대화에서 ★로 고정하세요.</div><button type="button" data-pick-favorite>★ 최근 대화에서 선택</button></div>';
  if (typeof patchWidgetReadings !== 'function' || !patchWidgetReadings(host, host._favHTML, favHTML)) host.innerHTML = favHTML;
  host._favHTML = favHTML;
}

function viewTerms() {
  setBar('');
  const tab = state.termsTab || 'active';
  const tbtn = (id, label) => `<button role="tab" data-terms-tab="${id}" aria-selected="${tab === id}" tabindex="${tab === id ? 0 : -1}" class="${tab === id ? 'on' : ''}">${label}${tab === id ? ' <span class="seg-cnt"></span>' : ''}</button>`;

  $('#view').innerHTML = `<div class="page-wrap terms-page">
    <header class="page-hd">
      <h1>세션</h1>
      <button data-hopen-new="1" class="primary">${ICO.plus} 새 세션</button>
    </header>
    <div class="seg terms-tabs" role="tablist" data-keyboard-tabs aria-label="세션 영역">
      ${tbtn('active', '터미널')}
      ${tbtn('recent', '최근 대화')}
      ${tbtn('favs', '즐겨찾기')}
    </div>
    <div id="termsBody"></div>
  </div>`;
  paintTermsBody();

  $('#view').onclick = async (e) => {
    if (e.target.closest('[data-hopen-new]')) return openNewTermDrawer();
    if (e.target.closest('[data-hgrp-manage]')) return openSessionGroupModal();
    const orphan=e.target.closest('[data-orphan-driver]');
    if (orphan) return removeOrphanDriver(orphan);
    const addGrpRes = e.target.closest('[data-hgrp-add-res]');
    if (addGrpRes) { e.stopPropagation(); return openGroupResourceDrawer(addGrpRes.dataset.hgrpAddRes); }
    const delGrpRes = e.target.closest('[data-hgrp-del-res]');
    if (delGrpRes) {
      e.stopPropagation();
      const gid = delGrpRes.dataset.hgrpId;
      const rid = delGrpRes.dataset.hgrpDelRes;
      const sg = typeof getSessionGroupsData === 'function' ? getSessionGroupsData() : (state.sessionGroups || { groups: [] });
      const grp = (sg.groups || []).find((g) => g.id === gid);
      if (!grp) return;
      const next = (grp.resources || []).filter((x) => x.id !== rid);
      await mutateSessionGroups({ action: 'set-resources', id: gid, resources: next }).catch((err) => toast(err.message, 5000, 'danger'));
      return refreshHomeWidgets();
    }
    const goGrpSrv = e.target.closest('[data-hgrp-go-srv]');
    if (goGrpSrv) {
      e.stopPropagation();
      state.gpuTab = 'devices';
      state.gpuHostTab = goGrpSrv.dataset.hgrpGoSrv;
      return select({ kind: 'gpu' });
    }
    if (e.target.closest('[data-pick-favorite]')) {
      state.termsTab = 'recent';
      state.recentQuery = '';
      return viewTerms();
    }
    if (e.target.closest('[data-sort-favs]')) return showFavoriteOrder();
    const tabBtn = e.target.closest('[data-terms-tab]');
    if (tabBtn) {
      state.termsTab = tabBtn.dataset.termsTab;
      viewTerms();
      return $(`[data-terms-tab="${state.termsTab}"]`)?.focus({ preventScroll: true });
    }
    const fbtn = e.target.closest('[data-tview-filt]');
    if (fbtn) {
      state.termFilter = fbtn.dataset.tviewFilt;
      paintTermsBody();
      return $(`[data-tview-filt="${state.termFilter}"]`)?.focus({ preventScroll: true });
    }
    const mbtn = e.target.closest('[data-tview-mode]');
    if (mbtn) {
      state.termsView = mbtn.dataset.tviewMode;
      paintTermsBody();
      return $(`[data-tview-mode="${state.termsView}"]`)?.focus({ preventScroll: true });
    }
    if (e.target.closest('#btnCleanExited')) {
      return openTerminalCleanup(() => { if (state.sel.kind === 'terms') paintTermsBody(); });
    }
    const apiChat = e.target.closest('[data-open-api-chat]');
    if (apiChat) return select({ kind: 'recent', id: apiChat.dataset.openApiChat });
    const closeBtn = e.target.closest('[data-term-close]');
    if (closeBtn) {
      e.stopPropagation();
      return confirmAndCloseTerm(closeBtn.dataset.termClose, { triggerBtn: closeBtn, onClosed: () => { if (state.sel.kind === 'terms') paintTermsBody(); } });
    }
    const rrBtn = e.target.closest('[data-rrefresh]');
    if (rrBtn) { e.stopPropagation(); rrBtn.disabled = true; return sessionRefresh.run(true).finally(() => { rrBtn.disabled = false; }); }
    if (e.target.closest('[data-recent-more]')) {
      const firstNew = recentVisibleCount;
      recentVisibleCount += recentPageSize;
      paintTermsBody();
      return $('#termsBody').querySelectorAll('.m-row-t')[firstNew]?.focus();
    }
    const recentActions = e.target.closest('[data-recent-actions]');
    if (recentActions) {
      const id = recentActions.dataset.recentActions;
      const key = `sid:${id}`;
      const on = state.favs.has(key);
      return openMoreMenu(recentActions, [
        !homeSessionTarget(id) && !/^(chat-|gemini-)/.test(id) ? { label: '보관함으로 이동', icon: ICO.folder, onClick: () => archiveSessionRecord(id) } : null,
        { label: on ? '즐겨찾기 해제' : '즐겨찾기', icon: on ? ICO.starFill : ICO.star, onClick: () => setListedFavorite(key, [key], !on, recentActions) },
        { label: '기록 삭제', icon: ICO.trash, tone: 'danger', onClick: () => hideRecentRecord(id, recentActions) },
      ]);
    }
    const star = e.target.closest('[data-fav]');
    if (star) {
      e.stopPropagation();
      const key = star.dataset.fav;
      const keys = star.dataset.favKeys ? star.dataset.favKeys.split(',').filter(Boolean) : [key];
      const on = !keys.some((k) => (state.favs || new Set()).has(k));
      return setListedFavorite(key, keys, on, star);
    }
    const remove = e.target.closest('[data-hide-record]');
    if (remove) { e.stopPropagation(); return hideRecentRecord(remove.dataset.hideRecord, remove); }
    const resBtn = e.target.closest('[data-hresume]');
    if (resBtn) { e.stopPropagation(); return resumeRecentSession(resBtn.dataset.hresume, resBtn); }
    const openProj = e.target.closest('[data-open-proj]');
    if (openProj) return typeof openProject === 'function' ? openProject(openProj.dataset.openProj) : select({ kind: 'projects', id: openProj.dataset.openProj });
    const openT = e.target.closest('[data-open-term]');
    if (openT) return select({ kind: 'term', id: openT.dataset.openTerm }, state.termFilter === 'input' ? 'screen' : undefined);
    const openC = e.target.closest('[data-open-con]');
    if (openC) return select({ kind: 'console', id: openC.dataset.openCon });
    const recRow = e.target.closest('[data-key^="recent:"]');
    if (recRow) return select({ kind: 'recent', id: recRow.dataset.key.slice(7) }, 'chat');
    const mini = e.target.closest('.mini-output');
    if (mini) return expandMiniOutput(mini);
    const card = e.target.closest('.card');
    if (!card) return;
    if (card.dataset.term) select({ kind: 'term', id: card.dataset.term }, state.termFilter === 'input' ? 'screen' : undefined);
    else select({ kind: 'console', id: card.dataset.id });
  };
}
