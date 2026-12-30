'use strict';

(function initHubAddonsAndPhoneUI() {
  const hEsc = (v) => (typeof window.esc === 'function'
    ? window.esc(v)
    : String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  const addonState = {
    loaded: false,
    chbook: null,
    drive: null,
    checkedAt: 0,
  };
  let inflight = null;

  async function reqJson(url) {
    if (typeof window.api === 'function') {
      return window.api(url, { requireOk: true, signal: AbortSignal.timeout(8000) });
    }
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function isChbookConfigured() {
    const cfg = addonState.chbook;
    return Boolean(cfg?.displayName?.trim() && (cfg?.launchUrl || cfg?.url || cfg?.enabled));
  }

  function isDriveConnected() {
    return Boolean(addonState.drive?.connected);
  }

  function isAddonEnabled(id) {
    const key = String(id || '').trim().toLowerCase();
    if (!key) return false;
    if (key === 'convert' || key === 'f-converter' || key === 'f_converter') return true;
    if (key === 'chbook') return isChbookConfigured();
    if (key === 'gdrive' || key === 'drive' || key === 'google-drive') return isDriveConnected();
    const apps = window.state?.apps || window.state?.plugins || [];
    if (Array.isArray(apps)) {
      const found = apps.find((a) => String(a?.id || a?.key || '').toLowerCase() === key);
      if (found) return Boolean(found.enabled ?? found.installed ?? found.connected ?? true);
    }
    const catalog = window.state?.addonCatalog || window.state?.pluginCatalog;
    if (catalog && typeof catalog === 'object' && key in catalog) {
      const entry = catalog[key];
      return typeof entry === 'boolean' ? entry : Boolean(entry?.enabled ?? entry?.installed);
    }
    return Boolean(window.HubPlugins?.views?.[key]);
  }

  function getState() {
    return {
      loaded: addonState.loaded,
      chbook: addonState.chbook,
      drive: addonState.drive,
      chbookConfigured: isChbookConfigured(),
      driveConnected: isDriveConnected(),
      checkedAt: addonState.checkedAt,
    };
  }

  function applyDomGates() {
    for (const el of document.querySelectorAll('[data-addon-gate]')) {
      const id = el.dataset.addonGate;
      el.hidden = !isAddonEnabled(id);
    }
    window.dispatchEvent(new CustomEvent('hub:addons-updated', { detail: getState() }));
  }

  async function refresh() {
    if (inflight) return inflight;
    if (window.HUB_RELAY_NATIVE || window.HUB_RELAY_READONLY || (typeof IS_REMOTE !== 'undefined' && IS_REMOTE)) {
      addonState.chbook = null;
      addonState.drive = null;
      addonState.loaded = true;
      addonState.checkedAt = Date.now();
      applyDomGates();
      return getState();
    }
    inflight = (async () => {
      const [chbRes, drvRes] = await Promise.allSettled([
        reqJson('/api/chbook/config'),
        reqJson('/api/drive/status'),
      ]);
      addonState.chbook = chbRes.status === 'fulfilled' ? chbRes.value : null;
      addonState.drive = drvRes.status === 'fulfilled' ? drvRes.value : null;
      addonState.loaded = true;
      addonState.checkedAt = Date.now();
      applyDomGates();
      return getState();
    })().finally(() => {
      inflight = null;
    });
    return inflight;
  }

  window.HUB_ADDONS = {
    refresh,
    isChbookConfigured,
    isDriveConnected,
    isAddonEnabled,
    applyDomGates,
    getState,
  };

  // Single boot check — intentionally no background polling when unconfigured.
  const bootRefresh = () => { void refresh(); };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootRefresh, 0), { once: true });
  } else {
    setTimeout(bootRefresh, 0);
  }

  // ---------- Simplified Phone / Mobile Access UI ----------
  function classifyUrl(rawEntry) {
    const rawUrl = typeof rawEntry === 'string' ? rawEntry : (rawEntry?.url || rawEntry?.href || '');
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    let parsed;
    try {
      parsed = new URL(rawUrl, location.origin);
    } catch {
      return null;
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    const isHttps = parsed.protocol === 'https:';
    const isTsDomain = host.endsWith('.ts.net');
    const isTsIp = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) || host.startsWith('[fd7a:115c:a1e0:');
    const isLan = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|\[f[cd])/.test(host) || host.endsWith('.local');
    const hint = `${typeof rawEntry === 'object' ? `${rawEntry.kind || ''} ${rawEntry.type || ''} ${rawEntry.label || ''}` : ''} ${host}`.toLowerCase();
    const isRelayOrTunnel = /relay|trycloudflare|tunnel|cloudflare/.test(hint);

    let priority = 5;
    let kind = 'other';
    let label = '외부 접속';
    if (isTsDomain && isHttps) {
      priority = 1; kind = 'tailscale-https'; label = 'Tailscale HTTPS (권장)';
    } else if (isTsDomain || isTsIp) {
      priority = 2; kind = 'tailscale'; label = isHttps ? 'Tailscale IP (HTTPS)' : 'Tailscale (HTTP)';
    } else if (isLan) {
      priority = 3; kind = 'lan'; label = '내부 네트워크 (LAN)';
    } else if (isRelayOrTunnel) {
      priority = 4; kind = 'relay'; label = /tunnel|trycloudflare/.test(hint) ? 'Quick Tunnel' : 'Relay';
    }
    return {
      url: rawUrl,
      origin: parsed.origin,
      host: parsed.host,
      protocol: parsed.protocol,
      priority,
      kind,
      label: (typeof rawEntry === 'object' && rawEntry?.label) || label,
      raw: rawEntry,
    };
  }

  function pickBestUrl(urls) {
    const list = Array.isArray(urls) ? urls : [];
    const seen = new Set();
    const ranked = [];
    for (const item of list) {
      const info = classifyUrl(item);
      if (!info || seen.has(info.url)) continue;
      seen.add(info.url);
      ranked.push(info);
    }
    ranked.sort((a, b) => a.priority - b.priority);
    if (!ranked.length) return null;
    return { ...ranked[0], ranked };
  }

  function ensurePhoneStyles() {
    if (document.getElementById('hub-phone-simple-styles')) return;
    const style = document.createElement('style');
    style.id = 'hub-phone-simple-styles';
    style.textContent = `
      .hp-simple { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
      .hp-primary { border: 1px solid var(--line-strong); border-radius: 12px; background: var(--panel2); padding: 14px; display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; }
      .hp-url { font-size: 12.5px; overflow-wrap: anywhere; max-width: 100%; margin: 0; color: var(--text); }
      .hp-qr { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px; display: inline-flex; align-items: center; justify-content: center; max-width: 220px; }
      .hp-qr svg, .hp-qr img { display: block; width: 184px; height: 184px; max-width: 100%; height: auto; }
      .hp-details { border: 1px solid var(--line); border-radius: 10px; background: var(--panel); padding: 8px 12px; }
      .hp-details summary { cursor: pointer; font-size: 12.5px; font-weight: 600; color: var(--text); }
      .hp-alt-list { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
      .hp-alt-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 8px; background: var(--panel2); border: 1px solid var(--line); min-width: 0; flex-wrap: wrap; }
      .hp-alt-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; text-align: left; }
      .hp-alt-meta small { color: var(--muted); overflow-wrap: anywhere; font-size: 11.5px; }
      .hp-simple button:focus-visible, .hp-details summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    `;
    document.head.appendChild(style);
  }

  function copyLink(text, btn) {
    if (typeof window.copyText === 'function') {
      void window.copyText(text, btn);
      return;
    }
    navigator.clipboard?.writeText(text).then(() => {
      window.toast?.('주소를 복사했습니다.');
    }).catch(() => {
      window.toast?.('복사하지 못했습니다. 주소를 직접 선택하세요.', 4000, 'danger');
    });
  }

  function renderSimpleDrawer(container, data = {}, helpers = {}) {
    if (!container) return null;
    ensurePhoneStyles();
    const candidates = [
      ...(Array.isArray(data.urls) ? data.urls : []),
      ...(Array.isArray(data.links) ? data.links : []),
      ...(data.quickUrl ? [{ url: data.quickUrl, kind: 'tunnel', label: 'Quick Tunnel' }] : []),
      ...(data.relayUrl && isChbookConfigured() ? [{ url: data.relayUrl, kind: 'relay', label: 'CHBook Relay' }] : []),
    ];
    const picked = pickBestUrl(candidates);
    const chbookReady = isChbookConfigured();

    if (!picked) {
      container.innerHTML = `<div class="hp-simple">
        <div class="hp-primary" role="status">
          <span class="badge warn">⚠ 연결 주소 없음</span>
          <p class="ums" style="margin:0">${hEsc(data.error || 'Tailscale 또는 내부 네트워크에 연결된 뒤 다시 확인하세요.')}</p>
        </div>
        ${chbookReady ? `<details class="hp-details"><summary>다른 주소 · 릴레이 설정</summary><div class="hp-alt-list" data-hp-relay-slot></div></details>` : ''}
      </div>`;
      if (chbookReady && typeof helpers.mountRelay === 'function') {
        helpers.mountRelay(container.querySelector('[data-hp-relay-slot]'));
      }
      return null;
    }

    const best = picked;
    const secondary = picked.ranked.slice(1);
    const targetUrl = typeof helpers.resolveTarget === 'function' ? (helpers.resolveTarget(best) || best.url) : best.url;
    const qrContent = typeof helpers.renderQr === 'function'
      ? helpers.renderQr(targetUrl, best)
      : (data.qr ? (String(data.qr).trim().startsWith('<svg') ? data.qr : `<img src="${hEsc(data.qr)}" alt="접속 QR 코드">`) : '');
    const copyLabel = helpers.copyLabel || '주소 복사';
    const showDetails = secondary.length > 0 || Boolean(data.quickUrl) || typeof helpers.mountQuickTunnel === 'function' || (chbookReady && typeof helpers.mountRelay === 'function');

    container.innerHTML = `<div class="hp-simple">
      <section class="hp-primary" aria-label="권장 모바일 접속 주소">
        <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:center">
          <span class="badge ok">✓ 연결 가능</span>
          <span class="badge c">${hEsc(best.label)}</span>
        </div>
        ${qrContent ? `<div class="hp-qr" role="img" aria-label="모바일 접속 QR 코드">${qrContent}</div>` : '<span class="badge dormant">QR 미제공</span>'}
        <p class="hp-url"><code>${hEsc(best.host)}</code> · ${best.protocol === 'https:' ? 'HTTPS' : 'HTTP'}</p>
        <button type="button" class="primary" data-hp-copy-best style="min-height:40px;width:100%;max-width:260px">${window.ICO?.copy || '⧉'} ${hEsc(copyLabel)}</button>
        ${data.note ? `<p class="ums" style="margin:0">${hEsc(data.note)}</p>` : ''}
      </section>
      ${showDetails ? `<details class="hp-details">
        <summary>다른 주소 · 릴레이 설정${secondary.length ? ` (${secondary.length})` : ''}</summary>
        <div class="hp-alt-list">
          ${secondary.map((item, i) => `<div class="hp-alt-row">
            <div class="hp-alt-meta">
              <strong style="font-size:12px">${hEsc(item.label)}</strong>
              <small>${hEsc(item.host)} · ${item.protocol === 'https:' ? 'HTTPS' : 'HTTP'}</small>
            </div>
            <button type="button" class="btn-sm ghost" data-hp-copy-alt="${i}">복사</button>
          </div>`).join('')}
          <div data-hp-quick-slot></div>
          ${chbookReady ? '<div data-hp-relay-slot></div>' : ''}
        </div>
      </details>` : ''}
    </div>`;

    container.querySelector('[data-hp-copy-best]')?.addEventListener('click', (ev) => {
      const btn = ev.currentTarget;
      const resolved = typeof helpers.resolveTarget === 'function' ? (helpers.resolveTarget(best) || best.url) : best.url;
      copyLink(resolved, btn);
    });
    container.querySelectorAll('[data-hp-copy-alt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = secondary[Number(btn.dataset.hpCopyAlt)];
        if (!item) return;
        const resolved = typeof helpers.resolveTarget === 'function' ? (helpers.resolveTarget(item) || item.url) : item.url;
        copyLink(resolved, btn);
      });
    });
    const quickSlot = container.querySelector('[data-hp-quick-slot]');
    if (quickSlot && typeof helpers.mountQuickTunnel === 'function') helpers.mountQuickTunnel(quickSlot);
    const relaySlot = container.querySelector('[data-hp-relay-slot]');
    if (relaySlot && typeof helpers.mountRelay === 'function') helpers.mountRelay(relaySlot);
    return best;
  }

  window.HUB_PHONE_UI = { pickBestUrl, renderSimpleDrawer };
})();
