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

// Built-in dedicated full-height plugin views for ChatGPT Dots & Gemini Notebook
function mountDedicatedFrame(titleHtml, iframeSrc, appId, extraBarHtml = '') {
  setBar(`<div class="row" style="gap:8px;align-items:center;width:100%">
    <h2 style="margin:0;flex:none;display:inline-flex;align-items:center;gap:6px">${titleHtml}</h2>
    <span style="flex:1"></span>
    ${extraBarHtml}
    ${appId ? `<button type="button" class="ghost btn-sm" data-ded-manage="${esc(appId)}" title="앱 시작/중지 · 설정 관리">앱 관리</button>` : ''}
  </div>`);
  $('#bar [data-ded-manage]')?.addEventListener('click', (e) => {
    select({ kind: 'apps', id: e.currentTarget.dataset.dedManage });
  });
  const v = $('#view');
  if (!v) return;
  v.innerHTML = `<div style="height:100%;width:100%;display:flex;flex-direction:column;min-height:0">
    <iframe src="${esc(iframeSrc)}" style="flex:1;width:100%;height:100%;min-height:calc(100vh - 52px);border:0;background:var(--bg)"></iframe>
  </div>`;
}

HubPlugins.register({
  id: 'chatgpt-dots',
  nav: [{ key: 'dots', icon: '●', label: 'Dots' }],
  views: {
    dots() {
      const tok = typeof TOKEN !== 'undefined' ? TOKEN : '';
      mountDedicatedFrame(
        '<span style="width:8px;height:8px;border-radius:50%;background:var(--accent);display:inline-block"></span> ChatGPT Dots',
        `/api/dots/app?t=${encodeURIComponent(tok)}`,
        'chatgpt-dots'
      );
    },
  },
  open(param) {
    if (param === 'dots' || param === 'chatgpt-dots') { select({ kind: 'dots' }); return true; }
    return false;
  },
});

HubPlugins.register({
  id: 'gemini-notebook',
  nav: [{ key: 'notebook', icon: '📒', label: '노트북' }],
  views: {
    notebook() {
      const tok = typeof TOKEN !== 'undefined' ? TOKEN : '';
      const src = state.webApps ? `/app-gemini-notebook/${encodeURIComponent(tok)}/` : 'http://127.0.0.1:4788/';
      mountDedicatedFrame(
        '📒 Gemini Notebook',
        src,
        'gemini-notebook',
        `<a class="btnlike btn-sm" href="${esc(src)}" target="_blank" rel="noopener noreferrer">새 창 ↗</a>`
      );
    },
  },
  open(param) {
    if (param === 'notebook' || param === 'gemini-notebook') { select({ kind: 'notebook' }); return true; }
    return false;
  },
});

HubPlugins.register({
  id: 'chbook',
  nav: [{ key: 'chbook', icon: '📘', label: 'CHBook' }],
  views: {
    async chbook() {
      setBar(`<div class="row" style="gap:8px;align-items:center;width:100%">
        <h2 style="margin:0;flex:none;display:inline-flex;align-items:center;gap:6px">📘 CHBook</h2>
        <span style="flex:1"></span>
        <span id="chbExtSlot"></span>
      </div>`);
      const v = $('#view');
      if (v) v.innerHTML = '<div class="empty" style="padding:24px">CHBook 불러오는 중…</div>';
      try {
        const cfg = await api('/api/chbook/config');
        const hasName = !!String(cfg?.displayName || '').trim();
        if (cfg?.launchUrl && hasName) {
          const ext = $('#chbExtSlot');
          if (ext) ext.innerHTML = `<a class="btnlike btn-sm" href="${esc(cfg.launchUrl)}" target="_blank" rel="noopener noreferrer">새 창 ↗</a>`;
          if (v) {
            v.innerHTML = `<div style="height:100%;width:100%;display:flex;flex-direction:column;min-height:0">
              <iframe src="${esc(cfg.launchUrl)}" style="flex:1;width:100%;height:100%;min-height:calc(100vh - 52px);border:0;background:var(--bg)"></iframe>
            </div>`;
          }
          return;
        }
        window.HUB_OPS?.openCHBookWeb?.();
      } catch (err) {
        if (v) v.innerHTML = `<div class="err" style="padding:16px">CHBook 연결 실패: ${esc(err.message)}</div>`;
      }
    },
  },
  open(param) {
    if (param === 'chbook') { select({ kind: 'chbook' }); return true; }
    return false;
  },
});

const SIDEBAR_APPS_PREF_KEY = 'hub.side.appsPins.v1';
const SIDEBAR_APPS_ORDER_KEY = 'hub.side.appsOrder.v1';
const SIDEBAR_APPS_ICONS_KEY = 'hub.side.appsIcons.v1';
let _sidebarInstalledApps = [];
let _sidebarAppsFetched = false;

function readSidebarAppIcons() {
  try {
    const raw = JSON.parse(localStorage.getItem(SIDEBAR_APPS_ICONS_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch { return {}; }
}
function writeSidebarAppIcons(map) {
  try { localStorage.setItem(SIDEBAR_APPS_ICONS_KEY, JSON.stringify(map)); } catch {}
}

function readSidebarAppPins() {
  try {
    const raw = JSON.parse(localStorage.getItem(SIDEBAR_APPS_PREF_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch { return {}; }
}
function writeSidebarAppPins(map) {
  try { localStorage.setItem(SIDEBAR_APPS_PREF_KEY, JSON.stringify(map)); } catch {}
}
function readSidebarAppOrder() {
  try {
    const raw = JSON.parse(localStorage.getItem(SIDEBAR_APPS_ORDER_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
}
function writeSidebarAppOrder(arr) {
  try { localStorage.setItem(SIDEBAR_APPS_ORDER_KEY, JSON.stringify(arr)); } catch {}
}
function isBottomFixedNav(it) {
  return /요청함/.test(String(it?.label || '')) || /^(requests?|inbox)$/i.test(String(it?.key || ''));
}

window.HubSidebarApps = {
  keyForApp(app) {
    if (!app) return '';
    if (app.id === 'chatgpt-dots') return 'dots';
    if (app.id === 'gemini-notebook') return 'notebook';
    if (/pickle\s*link/i.test(app.name || '')) {
      const pk = HubPlugins.nav().find((n) => /피클|pickle/i.test(`${n.key} ${n.label}`));
      if (pk) return String(pk.key);
    }
    return `apps:${app.id}`;
  },
  defaultPinnedForApp(app) {
    const key = this.keyForApp(app);
    if (key === 'dots' || key === 'notebook' || !key.startsWith('apps:')) return true;
    return !!app?.sidebar;
  },
  listAllItems(installedApps = _sidebarInstalledApps) {
    const pins = readSidebarAppPins();
    const order = readSidebarAppOrder();
    const items = [];
    const seen = new Set();
    for (const n of HubPlugins.nav()) {
      const key = String(n.key);
      if (seen.has(key)) continue;
      seen.add(key);
      const fixedBottom = isBottomFixedNav(n);
      const pinned = fixedBottom ? true : (key in pins ? !!pins[key] : true);
      items.push({ key, label: n.label, icon: n.icon || '🧩', kind: 'plugin', pinned, fixedBottom });
    }
    if (!seen.has('chbook')) {
      seen.add('chbook');
      const key = 'chbook';
      items.push({ key, label: 'CHBook', icon: '📘', kind: 'builtin', pinned: key in pins ? !!pins[key] : true, fixedBottom: false });
    }
    for (const app of installedApps || []) {
      if (!app?.id) continue;
      const key = this.keyForApp(app);
      if (seen.has(key)) continue;
      seen.add(key);
      const defPin = this.defaultPinnedForApp(app);
      items.push({ key, label: app.name || app.id, icon: '▦', kind: 'app', appId: app.id, pinned: key in pins ? !!pins[key] : defPin, fixedBottom: false });
    }
    const orderIdx = (k) => {
      const idx = order.indexOf(k);
      return idx === -1 ? 9999 : idx;
    };
    const normal = items.filter((it) => !it.fixedBottom).sort((a, b) => orderIdx(a.key) - orderIdx(b.key));
    const bottom = items.filter((it) => it.fixedBottom);
    return [...normal, ...bottom];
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
  reorder(fromKey, targetKey, placeAfter = false) {
    if (!fromKey || !targetKey || fromKey === targetKey) return;
    const keys = this.listAllItems().filter((it) => !it.fixedBottom).map((it) => it.key);
    const fi = keys.indexOf(fromKey);
    const ti = keys.indexOf(targetKey);
    if (fi < 0 || ti < 0) return;
    keys.splice(fi, 1);
    const nextIdx = keys.indexOf(targetKey) + (placeAfter ? 1 : 0);
    keys.splice(nextIdx, 0, fromKey);
    writeSidebarAppOrder(keys);
    addPluginNav(true);
  },
  setInstalledApps(apps) {
    _sidebarInstalledApps = Array.isArray(apps) ? apps : [];
    _sidebarAppsFetched = true;
    addPluginNav(true);
  },
  getCustomIcon(key) {
    return readSidebarAppIcons()[key] || '';
  },
  setCustomIcon(key, iconVal) {
    const map = readSidebarAppIcons();
    const v = String(iconVal || '').trim();
    if (v) map[key] = v;
    else delete map[key];
    writeSidebarAppIcons(map);
    addPluginNav(true);
  },
  renderIconHTML(key, fallbackIcon = '▦', imgCls = 'snav-app-img') {
    const custom = this.getCustomIcon(key);
    const val = custom || fallbackIcon;
    if (/^data:image\//i.test(val)) {
      return `<img class="${imgCls}" src="${esc(val)}" alt="" aria-hidden="true">`;
    }
    if (!custom && key === 'dots') {
      return '<span style="width:8px;height:8px;border-radius:50%;background:var(--accent);display:inline-block;flex:none" aria-hidden="true"></span>';
    }
    return `<span class="snav-ico" aria-hidden="true">${esc(val)}</span>`;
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

let _justDraggedAppAt = 0;
function addPluginNav(force = false) {
  ensureSidebarAppsLoaded();
  const host = $('#side [data-snav-chips]') || $('#side .snav');
  if (!host) return;
  if (!force && host.dataset.renderedChips === '1') return;
  host.dataset.renderedChips = '1';
  const cls = host.classList.contains('snav-sublist') ? 'snav-subitem' : 'snav-item';
  const cur = state.sel || {};
  const visible = window.HubSidebarApps.listAllItems().filter((it) => it.pinned);
  if (!visible.length) {
    host.innerHTML = '<div class="srow-empty" style="padding:3px 6px;font-size:11.5px">Apps에서 ★로 고정하세요</div>';
    return;
  }
  host.innerHTML = visible.map((it) => {
    const [kind, id] = it.key.split(':');
    const sel = cur.kind === kind && (!id || String(cur.id || '') === id);
    const icoHtml = window.HubSidebarApps.renderIconHTML(it.key, it.icon, 'snav-app-img');
    const bottomCls = it.fixedBottom ? ' is-pinned-bottom' : '';
    const grip = it.fixedBottom ? '' : '<span class="snav-sub-grip" aria-hidden="true">⋮⋮</span>';
    return `<button type="button" class="${cls}${sel ? ' sel' : ''}${bottomCls}" data-key="${esc(it.key)}" data-side-app-chip="1"${it.fixedBottom ? ' data-fixed-bottom="1"' : ' data-app-drag="1"'} title="${esc(it.label)}${it.fixedBottom ? ' (하단 고정)' : ' (드래그로 순서 변경)'}">${icoHtml}<span>${esc(it.label)}</span>${grip}</button>`;
  }).join('');

  // Reliable pointer-based drag-and-drop reordering (works smoothly for top & bottom slots)
  host.querySelectorAll('[data-app-drag="1"]').forEach((btn) => {
    btn.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      const fromKey = btn.dataset.key || '';
      const sx = ev.clientX, sy = ev.clientY;
      let started = false;
      let ghost = null;
      let dropTarget = null;
      let dropAfter = false;

      const clearMarks = () => host.querySelectorAll('.drop-before,.drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
      const onMove = (m) => {
        if (!started) {
          if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
          started = true;
          btn.classList.add('is-dragging');
          document.body.classList.add('is-side-dragging');
          ghost = document.createElement('div');
          ghost.className = 'side-drag-ghost';
          ghost.textContent = btn.querySelector('span:nth-child(2)')?.textContent || fromKey;
          document.body.appendChild(ghost);
        }
        if (ghost) ghost.style.transform = `translate(${m.clientX + 12}px, ${m.clientY - 14}px)`;
        clearMarks();
        dropTarget = null;
        const siblings = [...host.querySelectorAll('[data-app-drag="1"]')].filter((el) => el !== btn);
        for (const el of siblings) {
          const r = el.getBoundingClientRect();
          if (m.clientY >= r.top - 4 && m.clientY <= r.bottom + 4) {
            dropTarget = el;
            dropAfter = m.clientY > (r.top + r.height / 2);
            el.classList.add(dropAfter ? 'drop-after' : 'drop-before');
            break;
          }
        }
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        clearMarks();
        btn.classList.remove('is-dragging');
        document.body.classList.remove('is-side-dragging');
        if (ghost) ghost.remove();
        if (started) {
          _justDraggedAppAt = Date.now();
          if (dropTarget && dropTarget.dataset.key) {
            window.HubSidebarApps.reorder(fromKey, dropTarget.dataset.key, dropAfter);
          }
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  });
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
  if (Date.now() - _justDraggedAppAt < 250) { e.stopImmediatePropagation(); return; }
  e.stopImmediatePropagation();
  const key = chip.dataset.key || '';
  const [kind, id] = key.split(':');
  select(id ? { kind, id } : { kind });
}, true);

// ?open=<param> links (phone app, notifications) that the core does not know
(function openFromQuery() {
  const open = new URLSearchParams(location.search).get('open') || '';
  if (open) setTimeout(() => HubPlugins.open(open), 900);
})();
