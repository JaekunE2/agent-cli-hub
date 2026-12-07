// Browser side of the plugin host (see plugins.js) + fault isolation.
// Loaded after app.js; plugin scripts (/plugins/<id>/*.js) load after this file and call
//   HubPlugins.register({ id, nav: [{ key, icon, label, when?() }], views: { kind: fn }, open?(param) })
// nav entries appear in the sidebar's main menu while when() is true; select({ kind }) of a registered kind
// draws that plugin's view; ?open=<param> links are offered to each plugin's open() until one takes it.
// renderSide() / select() are wrapped so one broken panel shows an inline error instead of a blank page.
'use strict';

// ---------- fault isolation ----------
let pageUnloading = false;
window.addEventListener('beforeunload', () => { pageUnloading = true; });
window.addEventListener('pagehide', () => { pageUnloading = true; });
window.addEventListener('pageshow', () => { pageUnloading = false; });

const uiErrSeen = new Map();
function uiErr(where, e) {
  if (pageUnloading || e?.name === 'AbortError') return;
  console.error(`[ui] ${where}:`, e);
  const k = `${where}|${e && e.message}`, now = Date.now();
  if (now - (uiErrSeen.get(k) || 0) < 60000) return; // same error: at most one toast a minute
  uiErrSeen.set(k, now);
  try { toast(`⚠ ${where} 표시 중 오류 — 나머지는 계속 씁니다 (${(e && e.message) || e})`, 6000); } catch {}
}
function safeHTML(where, fn) {
  try { return fn() || ''; } catch (e) { uiErr(where, e); return `<div class="err">⚠ ${esc(where)}: 표시 오류 (${esc((e && e.message) || String(e))})</div>`; }
}
const safeMap = (where, list, fn) => (list || []).map((x) => { try { return fn(x); } catch (e) { uiErr(where, e); return ''; } });
window.uiErr = uiErr; window.safeHTML = safeHTML; window.safeMap = safeMap;
window.addEventListener('error', (ev) => { if (ev.error || ev.message) uiErr('화면', ev.error || ev.message); });
window.addEventListener('unhandledrejection', (ev) => {
  const r = ev.reason;
  const msg = String((r && r.message) || r || '');
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
    if (!pageUnloading) console.warn('[ui] transient fetch rejection:', r);
    return;
  }
  uiErr('요청', r);
});

// ---------- registry ----------
const HubPlugins = (() => {
  const plugins = [];
  const views = {};
  return {
    register(p) {
      if (!p || !p.id || plugins.some((x) => x.id === p.id)) return;
      plugins.push(p);
      Object.assign(views, p.views || {});
      try { renderSide(); } catch {}
    },
    views,
    nav() {
      const out = [];
      for (const p of plugins) for (const n of (typeof p.nav === 'function' ? p.nav() : p.nav) || []) {
        try { if (!n.when || n.when()) out.push(n); } catch (e) { uiErr(`${p.id} 메뉴`, e); }
      }
      return out;
    },
    open(param) { for (const p of plugins) { try { if (p.open && p.open(param)) return true; } catch (e) { uiErr(p.id, e); } } return false; },
  };
})();
window.HubPlugins = HubPlugins;

// sidebar: plugin nav entries; if the full sidebar throws, a minimal list so sessions can still be opened
(function guardSide() {
  if (typeof renderSide !== 'function') return;
  const inner = renderSide;
  renderSide = function renderSideGuarded() {
    try {
      const side = $('#side');
      inner();
      // the plugin entries go in at the top after the sidebar restored its scroll position; scroll
      // anchoring then pushed the list down by their height on every re-render (each poll), so put it back
      const top = side?.scrollTop;
      try { addPluginNav(); } catch (e) { uiErr('사이드바 연동 메뉴', e); }
      if (side && top != null && side.scrollTop !== top) side.scrollTop = top;
    } catch (e) {
      uiErr('사이드바', e);
      const it = (key, title, sub) => `<div class="srow" data-key="${esc(key)}"><div class="srow-main"><div class="srow-t">${esc(title)}</div><div class="srow-s">${esc(sub || '')}</div></div></div>`;
      let h = `<div class="err">⚠ 사이드바 일부를 그리지 못해 간단 목록으로 보여 줍니다 (${esc(e.message)})</div>${it('home', '홈')}`;
      h += safeMap('세션', state.live || [], (s) => it(`session:${s.sessionId}`, s.name || s.sessionId.slice(0, 8), s.status)).join('');
      h += safeMap('터미널', state.terms || [], (t) => it(`term:${t.id}`, t.title || `t:${t.id}`, t.exited === null ? '실행 중' : '종료됨')).join('');
      const side = $('#side'); if (side) side.innerHTML = h;
    }
  };
})();

// views: registered kinds join the view map; any view that throws shows an inline error
(function guardSelect() {
  if (typeof select !== 'function') return;
  const inner = select;
  select = function selectGuarded(sel, ...rest) {
    try {
      const own = sel && HubPlugins.views[sel.kind];
      // the original select() does the bookkeeping (state.sel, hash, sidebar) also for a kind it does not know
      const r0 = inner(sel, ...rest);
      const r = own ? own(sel) : r0;
      if (r && typeof r.catch === 'function') r.catch((e) => uiErr('화면', e));
      return r;
    } catch (e) {
      uiErr('화면', e);
      const v = $('#view');
      if (v) v.innerHTML = `<div class="err" style="padding:16px">⚠ 이 화면을 여는 중 오류가 났습니다: ${esc(e.message)}<br>왼쪽에서 다른 항목은 그대로 열 수 있습니다.</div>`;
    }
  };
})();

const SIDEBAR_APPS_PREF_KEY = 'hub.side.appsPins.v1';
let _sidebarInstalledApps = [];
let _sidebarAppsFetched = false;

function readSidebarAppPins() {
  try {
    const raw = JSON.parse(localStorage.getItem(SIDEBAR_APPS_PREF_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch { return {}; }
}
function writeSidebarAppPins(map) {
  try { localStorage.setItem(SIDEBAR_APPS_PREF_KEY, JSON.stringify(map)); } catch {}
}

window.HubSidebarApps = {
  listAllItems(installedApps = _sidebarInstalledApps) {
    const pins = readSidebarAppPins();
    const items = [];
    const seen = new Set();
    for (const n of HubPlugins.nav()) {
      const key = String(n.key);
      if (seen.has(key)) continue;
      seen.add(key);
      const pinned = key in pins ? !!pins[key] : true;
      items.push({ key, label: n.label, icon: n.icon || '🧩', kind: 'plugin', pinned });
    }
    if (!seen.has('apps:chatgpt-dots')) {
      seen.add('apps:chatgpt-dots');
      const key = 'apps:chatgpt-dots';
      items.push({ key, label: 'Dots', icon: '●', kind: 'builtin', pinned: key in pins ? !!pins[key] : true });
    }
    if (!seen.has('chbook')) {
      seen.add('chbook');
      const key = 'chbook';
      items.push({ key, label: 'CHBook', icon: '📘', kind: 'builtin', pinned: key in pins ? !!pins[key] : true });
    }
    for (const app of installedApps || []) {
      if (!app?.id || app.id === 'chatgpt-dots') continue;
      const key = `apps:${app.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const defPin = !!app.sidebar;
      items.push({ key, label: app.name || app.id, icon: '▦', kind: 'app', appId: app.id, pinned: key in pins ? !!pins[key] : defPin });
    }
    return items;
  },
  isPinned(key, defaultVal = false) {
    const pins = readSidebarAppPins();
    return key in pins ? !!pins[key] : defaultVal;
  },
  setPinned(key, on) {
    const pins = readSidebarAppPins();
    pins[key] = !!on;
    writeSidebarAppPins(pins);
    addPluginNav(true);
  },
  setInstalledApps(apps) {
    _sidebarInstalledApps = Array.isArray(apps) ? apps : [];
    _sidebarAppsFetched = true;
    addPluginNav(true);
  },
  refresh() { addPluginNav(true); },
};

function ensureSidebarAppsLoaded() {
  if (_sidebarAppsFetched || typeof api !== 'function') return;
  _sidebarAppsFetched = true;
  api('/api/apps').then((r) => {
    if (Array.isArray(r?.apps)) {
      _sidebarInstalledApps = r.apps;
      addPluginNav(true);
    }
  }).catch(() => {});
}

function addPluginNav(force = false) {
  ensureSidebarAppsLoaded();
  const host = $('#side [data-snav-chips]') || $('#side .snav');
  if (!host) return;
  if (!force && host.dataset.renderedChips === '1') return;
  host.dataset.renderedChips = '1';
  const isChip = host.hasAttribute('data-snav-chips');
  const cls = isChip ? 'snav-chip' : 'snav-item';
  const cur = state.sel || {};
  const visible = window.HubSidebarApps.listAllItems().filter((it) => it.pinned);
  if (!visible.length) {
    host.innerHTML = '<div class="srow-empty" style="grid-column:1/-1;padding:3px 6px;font-size:11.5px">Apps에서 사이드바에 고정할 앱을 선택하세요.</div>';
    return;
  }
  host.innerHTML = visible.map((it) => {
    const [kind, id] = it.key.split(':');
    const sel = cur.kind === kind && (!id || String(cur.id || '') === id);
    const icoHtml = it.key === 'apps:chatgpt-dots'
      ? '<span style="width:7px;height:7px;border-radius:50%;background:var(--accent);display:inline-block;flex:none" aria-hidden="true"></span>'
      : `<span class="snav-ico" aria-hidden="true">${esc(it.icon)}</span>`;
    return `<button type="button" class="${cls}${sel ? ' sel' : ''}" data-key="${esc(it.key)}" data-side-app-chip="1" title="${esc(it.label)}">${icoHtml}<span>${esc(it.label)}</span></button>`;
  }).join('');
}

$('#side')?.addEventListener('click', (e) => {
  const foldBtn = e.target.closest('[data-apps-fold]');
  if (foldBtn) {
    e.stopImmediatePropagation();
    const chips = $('#side [data-snav-chips]');
    const nextFolded = !(localStorage.getItem('hub.side.appsFolded') === '1');
    try { localStorage.setItem('hub.side.appsFolded', nextFolded ? '1' : '0'); } catch {}
    foldBtn.textContent = nextFolded ? '▸' : '▾';
    foldBtn.setAttribute('aria-expanded', String(!nextFolded));
    if (chips) chips.hidden = nextFolded;
    return;
  }
  const chip = e.target.closest('[data-side-app-chip]');
  if (!chip) return;
  e.stopImmediatePropagation();
  const key = chip.dataset.key || '';
  if (key === 'chbook') {
    window.HUB_OPS?.openCHBookWeb?.();
    return;
  }
  const [kind, id] = key.split(':');
  select(id ? { kind, id } : { kind });
}, true);

// ?open=<param> links (phone app, notifications) that the core does not know
(function openFromQuery() {
  const open = new URLSearchParams(location.search).get('open') || '';
  if (open) setTimeout(() => HubPlugins.open(open), 900);
})();
