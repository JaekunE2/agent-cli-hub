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
      if (!p || !p.id || p.id === 'requests' || plugins.some((x) => x.id === p.id)) return;
      plugins.push(p);
      Object.assign(views, p.views || {});
      try { renderSide(); } catch {}
    },
    views,
    // Trusted UI plugins may declare artifactActions: [{label, extensions, open(item, url, refresh)}].
    artifactActions(item) {
      const ext = String(item.ext || item.name?.split('.').pop() || '').toLowerCase();
      return plugins.flatMap(p => Array.isArray(p.artifactActions) ? p.artifactActions : [])
        .filter(a => a?.label && typeof a.open === 'function' && Array.isArray(a.extensions) && (a.extensions.includes(ext) || a.extensions.includes('*')));
    },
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
  renderSide = function renderSideGuarded(refreshLists) {
    try {
      // Insert apps before scroll restoration. A retained list needs no layout read.
      let filled = false;
      const fillNav = () => {
        filled = true;
        try { addPluginNav(); } catch (e) { uiErr('사이드바 연동 메뉴', e); }
      };
      inner(refreshLists, fillNav);
      if (!filled) fillNav();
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

// Built-in dedicated full-height plugin views for ChatGPT Dots, Gemini Notebook & CHBook
function currentHubTheme() {
  const explicit = document.documentElement.getAttribute('data-theme');
  if (explicit === 'light') return 'light';
  if (explicit === 'dark' || explicit === 'black' || explicit === 'matrix' || explicit === 'sakuga') return 'dark';
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function withHubThemeParam(rawUrl) {
  try {
    const u = new URL(rawUrl, location.origin);
    u.searchParams.set('theme', currentHubTheme());
    return u.origin === location.origin ? `${u.pathname}${u.search}${u.hash}` : u.toString();
  } catch {
    return rawUrl;
  }
}
function broadcastThemeToDedicatedFrames() {
  const theme = currentHubTheme();
  document.querySelectorAll('iframe[data-hub-frame]').forEach((f) => {
    try { f.contentWindow?.postMessage({ type: 'hub-theme', theme }, '*'); } catch {}
  });
}
if (!window.__hubFrameThemeObs) {
  window.__hubFrameThemeObs = new MutationObserver(() => broadcastThemeToDedicatedFrames());
  window.__hubFrameThemeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', broadcastThemeToDedicatedFrames);
}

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
  const framedSrc = withHubThemeParam(iframeSrc);
  v.innerHTML = `<div class="hub-ded-wrap">
    <iframe data-hub-frame="1" title="${esc($('#bar h2')?.textContent.trim() || appId || '앱')}" src="${esc(framedSrc)}" class="hub-ded-frame"></iframe>
  </div>`;
  const fr = v.querySelector('iframe[data-hub-frame]');
  fr?.addEventListener('load', () => {
    try { fr.contentWindow?.postMessage({ type: 'hub-theme', theme: currentHubTheme() }, '*'); } catch {}
  });
}

const SIDEBAR_APPS_PREF_KEY = 'hub.side.appsPins.v1';
const SIDEBAR_APPS_ORDER_KEY = 'hub.side.appsOrder.v1';
const SIDEBAR_APPS_ICONS_KEY = 'hub.side.appsIcons.v1';
const SIDEBAR_APPS_LABELS_KEY = 'hub.side.appsLabels.v1';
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
function readSidebarAppLabels() {
  try {
    const raw = JSON.parse(localStorage.getItem(SIDEBAR_APPS_LABELS_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch { return {}; }
}
function writeSidebarAppLabels(map) {
  try { localStorage.setItem(SIDEBAR_APPS_LABELS_KEY, JSON.stringify(map)); } catch {}
}
function resizeSidebarIconFile(file, size = 64) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('유효한 이미지 파일이 아닙니다.'));
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2, sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(c.toDataURL('image/webp', 0.86));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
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
    if (app === window.hubConvert?.app) return 'convert';
    if (app.id === 'chatgpt-dots') return 'dots';
    if (app.aiRelay || app.id === 'ai-relay') return 'ai-relay';
    if (app.id === 'gemini-notebook') return 'notebook';
    if (app.id === 'chbook' || app.storeSource?.manifestId === 'chbook' || /^chbook$/i.test(app.name || '')) return 'chbook';
    if (/pickle\s*link/i.test(app.name || '')) {
      const pk = HubPlugins.nav().find((n) => /피클|pickle/i.test(`${n.key} ${n.label}`));
      if (pk) return String(pk.key);
    }
    return `apps:${app.id}`;
  },
  defaultPinnedForApp(app) {
    const key = this.keyForApp(app);
    if (key === 'convert') return true;
    if (key === 'chbook') return Boolean(window.HUB_ADDONS?.isChbookConfigured?.());
    if (key === 'dots' || key === 'notebook' || !key.startsWith('apps:')) return true;
    return key === 'apps:muse-dots' || !!app?.sidebar;
  },
  listAllItems(installedApps = _sidebarInstalledApps) {
    const pins = readSidebarAppPins();
    const order = readSidebarAppOrder();
    const chbookReady = Boolean(window.HUB_ADDONS?.isChbookConfigured?.());
    const items = [];
    const seen = new Set();
    for (const n of HubPlugins.nav()) {
      const key = String(n.key);
      if ((key === 'dots' || key === 'pickle') && installedApps?.some(a=>a.aiRelay||a.id==='ai-relay')) continue;
      if (key === 'ai-relay' && !installedApps?.some(a=>a.aiRelay||a.id==='ai-relay')) continue;
      if (key === 'chbook' && !chbookReady) continue;
      if (seen.has(key)) continue;
      seen.add(key);
      const fixedBottom = isBottomFixedNav(n);
      const pinned = key === 'convert' ? (key in pins ? !!pins[key] : true) : (fixedBottom ? true : (key in pins ? !!pins[key] : true));
      items.push({ key, label: n.label, icon: n.icon || '🧩', kind: 'plugin', pinned, fixedBottom });
    }
    if (!seen.has('chbook') && chbookReady) {
      seen.add('chbook');
      const key = 'chbook';
      items.push({ key, label: 'CHBook', icon: '📘', kind: 'builtin', pinned: key in pins ? !!pins[key] : true, fixedBottom: false });
    }
    for (const app of installedApps || []) {
      if (!app?.id || app.enabled===false || app.installed===false) continue;
      const key = this.keyForApp(app);
      if (key === 'chbook' && !chbookReady) continue;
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
  getCustomLabel(key) {
    return readSidebarAppLabels()[key] || '';
  },
  setCustomLabel(key, labelVal) {
    const map = readSidebarAppLabels();
    const v = String(labelVal || '').trim().slice(0, 32);
    if (v) map[key] = v;
    else delete map[key];
    writeSidebarAppLabels(map);
    addPluginNav(true);
  },
  displayLabel(key, defaultLabel) {
    return this.getCustomLabel(key) || defaultLabel;
  },
  openCustomize(key, defaultLabel, onDone) {
    const curIcon = this.getCustomIcon(key);
    const curLabel = this.getCustomLabel(key);
    const presets = ['🚀', '🤖', '📒', '📊', '🎨', '🧠', '💬', '⚡', '🔧', '📁', '🌐', '🔬'];
    let pendingIcon = curIcon;
    const d = openDrawer({
      title: `명칭 · 아이콘 설정 (${defaultLabel})`,
      width: 390,
      focus: true,
      bodyHTML: `<form id="sideAppCustomForm" style="display:flex;flex-direction:column;gap:12px">
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">표시 명칭 (비우면 기본 이름 사용)
          <input id="sideAppNameIn" type="text" maxlength="32" placeholder="${esc(defaultLabel)}" value="${esc(curLabel)}">
        </label>
        <div style="display:flex;align-items:center;gap:10px">
          <div class="app-icon-sample"><div id="sideAppIcoPrev" style="width:40px;height:40px;border-radius:10px;border:1px solid var(--line);display:flex;align-items:center;justify-content:center;font-size:20px;overflow:hidden;background:var(--panel2)">
            ${/^data:image\//i.test(curIcon) ? `<img src="${esc(curIcon)}" style="width:100%;height:100%;object-fit:cover">` : esc(curIcon || '▦')}
          </div>
          <strong data-name-preview></strong></div></div>
        <div class="row"><label class="btnlike btn-sm" style="cursor:pointer">사진 파일 선택<input type="file" id="sideAppIcoFile" accept="image/*" hidden></label>
          <button type="button" class="ghost btn-sm" id="sideAppIcoReset">아이콘 초기화</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">
          ${presets.map((em) => `<button type="button" class="ghost btn-sm" data-sico-preset="${em}" style="width:34px;height:34px;font-size:16px;padding:0">${em}</button>`).join('')}
        </div>
        <input id="sideAppIcoText" type="text" maxlength="4" placeholder="이모지 또는 글자 직접 입력" value="${/^data:image\//i.test(curIcon) ? '' : esc(curIcon)}">
        <div class="row" style="justify-content:flex-end;gap:6px;margin-top:4px">
          <button type="button" class="ghost btn-sm" data-drw-close>취소</button>
          <button type="submit" class="primary btn-sm">저장</button>
        </div>
      </form>`,
    });
    const name = $('#sideAppNameIn',d);
    name.oninput = () => {
      const sample = $('[data-name-preview]',d);
      sample.textContent = sample.title = name.value.trim() || defaultLabel;
    };
    name.oninput();
    const setPreview = (v) => {
      pendingIcon = v;
      const pv = $('#sideAppIcoPrev', d);
      if (pv) pv.innerHTML = /^data:image\//i.test(v) ? `<img src="${esc(v)}" style="width:100%;height:100%;object-fit:cover">` : esc(v || '▦');
      const txt = $('#sideAppIcoText', d);
      if (txt) txt.value = /^data:image\//i.test(v) ? '' : v;
      d.querySelectorAll('[data-sico-preset]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.sicoPreset === v)));
    };
    d.querySelectorAll('[data-sico-preset]').forEach((b) => { b.onclick = () => setPreview(b.dataset.sicoPreset); });
    setPreview(curIcon);
    $('#sideAppIcoReset', d).onclick = () => { setPreview(''); $('#sideAppIcoFile',d).value=''; };
    $('#sideAppIcoText', d).oninput = (ev) => { pendingIcon = ev.target.value.trim(); setPreview(pendingIcon); };
    $('#sideAppIcoFile', d).onchange = async (ev) => {
      const f = ev.target.files?.[0];
      if (!f) return;
      try { setPreview(await resizeSidebarIconFile(f, 64)); }
      catch (err) { toast(err.message, 4000, 'danger'); }
    };
    $('#sideAppCustomForm', d).onsubmit = (ev) => {
      ev.preventDefault();
      this.setCustomLabel(key, $('#sideAppNameIn', d).value);
      this.setCustomIcon(key, pendingIcon);
      d.close();
      onDone?.();
      toast('앱 명칭과 아이콘을 저장했습니다.');
    };
  },
  renderIconHTML(key, fallbackIcon = '▦', imgCls = 'snav-app-img') {
    const custom = this.getCustomIcon(key);
    const val = custom || fallbackIcon;
    if (/^data:image\//i.test(val)) {
      return `<img class="${imgCls}" src="${esc(val)}" alt="" aria-hidden="true">`;
    }
    if (!custom && key === 'ai-relay') {
      return '<span class="assistant-icon" aria-hidden="true"></span>';
    }
    if (!custom && key === 'dots') {
      return '<span style="width:8px;height:8px;border-radius:50%;background:var(--card-face,var(--accent));display:inline-block;flex:none" aria-hidden="true"></span>';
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
  if (force && state.sel?.kind === 'home' && $('#homeLists')) refreshHomeWidgets();
  const host = $('#side [data-snav-chips]') || $('#side .snav');
  if (!host) return;
  if (!force && host.dataset.renderedChips === '1') {
    const cur = state.sel || {};
    host.querySelectorAll('[data-side-app-chip]').forEach((btn) => {
      const [kind, id] = String(btn.dataset.key || '').split(':');
      const sel = cur.kind === kind && (!id || String(cur.id || '') === id);
      btn.classList.toggle('sel', sel);
    });
    return;
  }
  host.dataset.renderedChips = '1';
  const cls = host.classList.contains('snav-sublist') ? 'snav-subitem' : 'snav-item';
  const cur = state.sel || {};
  const visible = window.HubSidebarApps.listAllItems().filter((it) => it.pinned);
  const showAll = localStorage.getItem('hub.side.allApps') === '1';
  const see = $('#side [data-see-apps]');
  if (see) {
    see.hidden = visible.length <= 2 || host.hidden;
    see.setAttribute('aria-expanded', String(showAll));
    see.textContent = showAll ? '줄이기' : '모두 보기';
    see.setAttribute('aria-label', (showAll ? '고정한 앱 줄이기' : '고정한 앱 모두 보기') + ' (' + visible.length + ')');
  }
  const editLabel = '명칭 · 아이콘 변경';
  if (!visible.length) {
    host.innerHTML = '<div class="srow-empty" style="padding:3px 6px;font-size:11.5px">앱에서 ★로 고정하세요</div>';
    return;
  }
  host.innerHTML = (showAll ? visible : visible.slice(0, 2)).map((it) => {
    const [kind, id] = it.key.split(':');
    const sel = cur.kind === kind && (!id || String(cur.id || '') === id);
    const icoHtml = window.HubSidebarApps.renderIconHTML(it.key, it.icon, 'snav-app-img');
    const shownLabel = window.HubSidebarApps.displayLabel(it.key, it.label);
    const bottomCls = it.fixedBottom ? ' is-pinned-bottom' : '';
    const grip = it.fixedBottom ? '' : '<span class="snav-sub-grip" aria-hidden="true">⋮⋮</span>';
    const editBtn = `<button type="button" class="snav-sub-edit" data-side-app-edit="${esc(it.key)}" data-side-app-def="${esc(it.label)}" title="${esc(editLabel)}" aria-label="${esc(`${shownLabel} ${editLabel}`)}">${window.UI_ICO.edit}</button>`;
    return `<div class="snav-app-row"><button type="button" class="${cls}${sel ? ' sel' : ''}${bottomCls}" data-key="${esc(it.key)}" data-side-app-chip="1"${it.fixedBottom ? ' data-fixed-bottom="1"' : ' data-app-drag="1"'} title="${esc(shownLabel)}${it.fixedBottom ? ' (하단 고정)' : ' (드래그로 순서 변경)'}">${icoHtml}<span>${esc(shownLabel)}</span>${grip}</button>${editBtn}</div>`;
  }).join('');

  // Reliable pointer-based drag-and-drop reordering (works smoothly for top & bottom slots)
  host.querySelectorAll('[data-app-drag="1"]').forEach((btn) => {
    btn.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || !ev.isPrimary || ev.target.closest('[data-side-app-edit]')) return;
      const fromKey = btn.dataset.key || '';
      const sx = ev.clientX, sy = ev.clientY;
      let started = false;
      let ghost = null;
      let dropTarget = null;
      let dropAfter = false;

      const clearMarks = () => host.querySelectorAll('.drop-before,.drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
      const onMove = (m) => {
        if (m.pointerId !== ev.pointerId) return;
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
          if (m.clientX >= r.left && m.clientX <= r.right && m.clientY >= r.top - 4 && m.clientY <= r.bottom + 4) {
            dropTarget = el;
            dropAfter = m.clientY > (r.top + r.height / 2);
            el.classList.add(dropAfter ? 'drop-after' : 'drop-before');
            break;
          }
        }
      };
      const onUp = (end) => {
        if (end.pointerId != null && end.pointerId !== ev.pointerId) return;
        if (end.type === 'keydown') {
          if (!started || end.key !== 'Escape') return;
          end.preventDefault();
          end.stopPropagation();
        }
        const commit = end.type === 'pointerup' && btn.isConnected;
        if (started && commit) onMove(end);
        window.removeEventListener('keydown', onUp, true);
        window.removeEventListener('blur', onUp);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        clearMarks();
        btn.classList.remove('is-dragging');
        document.body.classList.remove('is-side-dragging');
        if (ghost) ghost.remove();
        if (started) {
          _justDraggedAppAt = Date.now();
          if (commit && dropTarget?.dataset.key) {
            window.HubSidebarApps.reorder(fromKey, dropTarget.dataset.key, dropAfter);
          }
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      window.addEventListener('blur', onUp);
      window.addEventListener('keydown', onUp, true);
    });
  });
}

$('#side')?.addEventListener('click', (e) => {
  const foldBtn = e.target.closest('[data-apps-fold]');
  if (e.target.closest('[data-see-apps]')) {
    e.stopImmediatePropagation();
    localStorage.setItem('hub.side.allApps', localStorage.getItem('hub.side.allApps') === '1' ? '0' : '1');
    return addPluginNav(true);
  }
  if (foldBtn) {
    e.stopImmediatePropagation();
    const chips = $('#side [data-snav-chips]');
    const nextFolded = !(localStorage.getItem('hub.side.appsFolded') === '1');
    try { localStorage.setItem('hub.side.appsFolded', nextFolded ? '1' : '0'); } catch {}
    foldBtn.innerHTML = nextFolded ? ICO.chevRight : ICO.chevDown;
    foldBtn.setAttribute('aria-expanded', String(!nextFolded));
    if (chips) chips.hidden = nextFolded;
    addPluginNav(true);
    return;
  }
  const editEl = e.target.closest('[data-side-app-edit]');
  if (editEl) {
    e.stopImmediatePropagation();
    e.preventDefault();
    window.HubSidebarApps.openCustomize(editEl.dataset.sideAppEdit, editEl.dataset.sideAppDef || '');
    return;
  }
  const chip = e.target.closest('[data-side-app-chip]');
  if (!chip) return;
  if (Date.now() - _justDraggedAppAt < 250) { e.stopImmediatePropagation(); return; }
  e.stopImmediatePropagation();
  const key = chip.dataset.key || '';
  const [kind, id] = key.split(':');
  if (kind === 'ai-relay' && window.openRelayFloat) {
    if (hubNarrow.matches) setSidebarOpen(false);
    return window.openRelayFloat('dot');
  }
  select(id ? { kind, id } : { kind });
}, true);

// Register built-in dedicated plugin views AFTER sidebar state is initialized (prevents TDZ)
if (window.openOfficeSheet) HubPlugins.register({
  id: 'artifact-editor',
  artifactActions: [{
    label: '편집기로 열기',
    extensions: ['csv','tsv','xlsx','json','jsonl','yaml','yml','xml','pdf','docx','pptx','mmd','mermaid'],
    open(item,url) {
      const sid = new URL(url,location.href).searchParams.get('session') || '';
      return openArtifact(sid,item,url,undefined,true);
    }
  }]
});
HubPlugins.register({
  id: 'ai-relay',
  nav: [{ key: 'ai-relay', icon: '⇄', label: 'AI Relay' }],
  views: {
    'ai-relay'(sel) {
      const pane = ['settings','muse','pickle','integrated','duet','grok','bird'].includes(sel.pane) ? '?'+sel.pane : '';
      const local = window.HUB_NATIVE_WEB_APPS && !window.HUB_RELAY && !hubRelayPrefix &&
        ['127.0.0.1:7777','localhost:7777'].includes(location.host);
      if (local && !pane) {
        mountDedicatedFrame('AI 대화',hubAuthUrl('/api/dots/app'),'ai-relay',
          '<button class="btn-sm" data-ai-muse>Muse</button><button class="btn-sm" data-ai-pickle>피클</button><button class="btn-sm" data-ai-settings>연결 설정</button>');
        $('#bar [data-ai-muse]').onclick=()=>select({kind:'ai-relay',pane:'muse'});
        $('#bar [data-ai-pickle]').onclick=()=>select({kind:'pickle'});
        $('#bar [data-ai-settings]').onclick=()=>select({kind:'ai-relay',pane:'settings'});
        return;
      }
      if (local && sel.pane==='pickle') return select({kind:'pickle'});
      const team = ['integrated','duet','grok','bird'].includes(sel.pane);
      const src = local&&!team ? 'http://127.0.0.1:4792/'+(sel.pane==='muse'?'muse/':pane) : hubWebAppBase('ai-relay') + '/' + pane;
      mountDedicatedFrame('AI 대화', src, 'ai-relay',
        (local ? '<button class="btn-sm" data-ai-back>Dot · 피클</button>' : '') +
        (!local||team ? '<button type="button" class="ghost btn-sm" data-relay-float>작은 창</button>' : ''));
      if (local) {
        $('#bar [data-ai-back]').onclick=()=>select({kind:'ai-relay'});
        if (!team) return;
      }
      $('#bar [data-relay-float]').onclick=()=>{
        const doc=$('#view iframe[data-hub-frame]')?.contentDocument;
        const active=doc?.querySelector('[role=tab][aria-selected=true]')?.id;
        if(!window.openRelayFloat)return toast('플로팅 위젯이 비활성화되었거나 준비 중입니다.');
        window.openRelayFloat(['duetTab','grokTab','birdTab','integratedTab'].includes(active)?active.slice(0,-3):active==='museTab'?'muse':active==='pickleTab'?'pickle':active==='configTab'?'settings':'dot');
      };
    },
  },
  open(param) {
    if (param !== 'ai-relay') return false;
    select({ kind: 'ai-relay' });
    return true;
  },
});

// Only pass counts and service health to the embedded settings screen.
window.hubPickleFunnel = async action=>{
  const path='/api/dots/relay/funnel';
  if(!action)return api(path,{requireOk:true});
  if(!['on','off','link'].includes(action))throw Error('연결 방식을 확인하세요.');
  const state=await api(path,{requireOk:true});
  if(action==='link'){
    if(!state.active||!state.ready||state.blocked)throw Error('443 게이트웨이 상태를 확인하세요.');
    if(!await confirmHubMessage('피클 공개 주소를 이 PC의 Tailscale HTTPS 443 /pickle 경로로 변경할까요?'))return state;
    await api('/api/plugins/pickle/config',{method:'POST',body:{publicUrl:state.url},requireOk:true});
    return state;
  }
  if(!await confirmHubMessage(action==='on'?'피클 /pickle 경로를 인터넷에 공개합니다. 주소와 인증 정보를 보호하세요. 계속할까요?':'443 게이트웨이를 끄면 해당 경로의 연결이 끊깁니다. 계속할까요?'))return state;
  return api(path,{method:'POST',body:{action},requireOk:true});
};
window.hubPickleStatus = async () => {
  const inbox = state.pickleInbox;
  const s = await api('/api/dots/relay/status', {requireOk:true,signal:AbortSignal.timeout(5000)}).catch(()=>null);
  const health = !s ? '상태 확인 실패' : s.offline ? '중계 꺼짐' : s.paused ? '전체 일시정지'
    : s.connection?.error ? '동기화 실패' : !s.connection?.at ? '동기화 대기'
    : Date.now()-s.connection.at>90000 ? '동기화 지연' : '동기화 중';
  const paused=(s?.threads||[]).filter(t=>t.paused);
  return {inbox:inbox && {waiting:inbox.waiting,doing:inbox.doing,asks:inbox.asks},
    health,limit:s?.maxTurns,paused:paused.length,user:paused.filter(t=>t.state==='paused_user').length,
    uncertain:paused.filter(t=>t.state==='paused_delivery').length};
};

HubPlugins.register({
  id: 'chatgpt-dots',
  nav: [{ key: 'dots', icon: '●', label: 'Dots' }],
  views: {
    dots() {
      if (_sidebarInstalledApps?.some(a=>a.aiRelay||a.id==='ai-relay')) return select({kind:'ai-relay'});
      const tok = typeof TOKEN !== 'undefined' ? TOKEN : '';
      mountDedicatedFrame(
        '<span style="width:8px;height:8px;border-radius:50%;background:var(--accent);display:inline-block"></span> ChatGPT Dots',
        typeof hubAuthUrl === 'function' ? hubAuthUrl('/api/dots/app') : `/api/dots/app?t=${encodeURIComponent(tok)}`,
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
      const src = state.webApps ? hubWebAppBase('gemini-notebook') + '/' : 'http://127.0.0.1:4788/';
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
  nav: [{ key: 'chbook', icon: '📘', label: 'CHBook', when: () => Boolean(window.HUB_ADDONS?.isChbookConfigured?.()) }],
  views: {
    async chbook() {
      setBar(`<div class="ops-toolbar chbook-head">
        <h2>CHBook</h2>
        <span style="flex:1"></span>
        <span id="chbExtSlot"></span>
        ${['127.0.0.1','localhost','[::1]'].includes(location.hostname) ? '<button id="chbActivity" class="btn-sm">에이전트 활동</button>' : ''}
      </div>`);
      const v = $('#view');
      const activity = $('#chbActivity');
      if (activity) activity.hidden = true;
      if (v) v.innerHTML = '<div class="empty" style="padding:24px">CHBook 불러오는 중…</div>';
      const gen=viewGen;
      const retry=()=>{if(gen===viewGen)select({kind:'chbook'});};
      const slot=$('#chbExtSlot');
      let cfg;
      try{
        cfg=await api('/api/chbook/config',{requireOk:true,signal:AbortSignal.timeout(9000)});
      }catch{
        if(gen!==viewGen)return;
        v.innerHTML=`<div class="empty chbook-connect">CHBook 설정을 불러오지 못했습니다.
          <button data-retry>다시 시도</button><button data-config>설정 열기</button></div>`;
        $('[data-retry]',v).onclick=retry;
        $('[data-config]',v).onclick=()=>select({kind:'appearance',focusSection:'chbook'});
        return;
      }
      if(gen!==viewGen||!slot?.isConnected)return;
      window.HUB_ADDONS?.setChbook?.(cfg);
      if(cfg?.enabled===false || !cfg?.launchUrl && cfg?.url===''){
        v.innerHTML='<div class="empty chbook-connect">연결된 게시판이 없습니다. <button data-config>게시판 주소 설정</button></div>';
        $('[data-config]',v).onclick=()=>select({kind:'appearance',focusSection:'chbook'});
        return;
      }
      const setName=()=>window.HUB_OPS.openCHBookWeb({config:cfg,onSave:retry});
      if(!cfg?.launchUrl||!cfg.displayName?.trim()){
        v.innerHTML=`<div class="empty chbook-connect">접속 명칭을 설정하면 외부 CHBook을 열 수 있습니다.
          <button data-chbook-connect>접속 명칭 설정</button></div>`;
        $('[data-chbook-connect]',v).onclick=setName;
        if(!activity||state.sel.id!=='inbox')setName();
        return;
      }
      if (activity && typeof openCHBookActivity==='function' && window.HUB_ADDONS?.isChbookConfigured?.()) {
        activity.hidden=false;
        activity.onclick=()=>openCHBookActivity();
        if (state.sel.id==='inbox') openCHBookActivity();
      }
      slot.innerHTML=`<button class="btn-sm" data-edit>이름 변경</button>
        <a class="btnlike btn-sm" href="${esc(cfg.launchUrl)}" target="_blank" rel="noopener noreferrer">새 창 ↗</a>`;
      $('[data-edit]',slot).onclick=setName;
      v.innerHTML=`<div class="hub-ded-wrap"><div class="chbook-connect" hidden>연결이 지연되고 있습니다.
        <button data-retry>다시 시도</button></div>
        <iframe title="CHBook" data-hub-frame="1" src="${esc(withHubThemeParam(cfg.launchUrl))}" class="hub-ded-frame"></iframe></div>`;
      const frame=$('iframe',v),note=$('.chbook-connect',v);
      $('[data-retry]',note).onclick=retry;
      const wait=setTimeout(()=>{if(frame.isConnected)note.hidden=false;},9000);
      frame.onload=()=>{
        clearTimeout(wait);
        note.hidden=true;
        frame.contentWindow?.postMessage({type:'hub-theme',theme:currentHubTheme()},new URL(cfg.launchUrl,location.href).origin);
      };
    },
  },
  open(param) {
    if (param === 'chbook') { select({ kind: 'chbook' }); return true; }
    return false;
  },
});

// Re-evaluate addon-gated sidebar entries (e.g., CHBook) when addon configuration changes.
window.addEventListener('hub:addons-updated', () => {
  try { addPluginNav(true); } catch {}
});

// ?open=<param> links (phone app, notifications) that the core does not know
(function openFromQuery() {
  const open = new URLSearchParams(location.search).get('open') || '';
  // The core may have selected CHBook before this script registered its view.
  if (state.sel.kind === 'chbook') HubPlugins.views.chbook();
  if (open && open !== 'chbook') setTimeout(() => HubPlugins.open(open), 900);
})();
