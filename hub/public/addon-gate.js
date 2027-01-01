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
  const remote = () => window.HUB_RELAY_NATIVE || window.HUB_RELAY_READONLY ||
    (typeof IS_REMOTE !== 'undefined' && IS_REMOTE);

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
    return cfg?.enabled !== false && typeof cfg?.displayName === 'string' &&
      !!cfg.displayName.trim() && Boolean(cfg.launchUrl || cfg.url || cfg.enabled === true);
  }

  function isDriveConnected() {
    return addonState.drive?.connected === true;
  }

  function isAddonEnabled(id) {
    const key = String(id || '').trim().toLowerCase();
    if (!key) return false;
    if (key === 'convert' || key === 'f-converter' || key === 'f_converter') return true;
    if (key === 'chbook') return isChbookConfigured();
    if (key === 'gdrive-settings') return !remote() && (isDriveConnected() || addonState.drive?.configured === true);
    if (key === 'gdrive' || key === 'drive' || key === 'google-drive') return isDriveConnected();
    const apps = window.state?.apps || window.state?.plugins || [];
    if (Array.isArray(apps)) {
      const found = apps.find((a) => String(a?.id || a?.key || '').toLowerCase() === key);
      if (found) return found.enabled !== false && found.installed !== false && found.connected !== false;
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
    if (remote()) {
      addonState.chbook = null;
      addonState.drive = null;
      addonState.loaded = true;
      addonState.checkedAt = Date.now();
      applyDomGates();
      return getState();
    }
    inflight = (async () => {
      const { chbook, drive } = addonState;
      const [chbRes, drvRes] = await Promise.allSettled([
        reqJson('/api/chbook/config'),
        reqJson('/api/drive/status'),
      ]);
      // A settings save can finish while the initial status calls are pending.
      if (addonState.chbook === chbook) addonState.chbook = chbRes.status === 'fulfilled' ? chbRes.value : null;
      if (addonState.drive === drive) addonState.drive = drvRes.status === 'fulfilled' ? drvRes.value : null;
      addonState.loaded = true;
      addonState.checkedAt = Date.now();
      applyDomGates();
      return getState();
    })().finally(() => {
      inflight = null;
    });
    return inflight;
  }

  function update(key, value) {
    if (remote()) return;
    addonState[key] = value;
    addonState.checkedAt = Date.now();
    applyDomGates();
  }

  async function uploadDrive(body, selected, current) {
    const changed = 'Drive 연결이나 파일 선택이 바뀌어 전송하지 않았습니다. 다시 확인하세요.';
    if (!selected || remote() || !isDriveConnected() || selected !== addonState.drive || !current()) throw Error(changed);
    const status = await reqJson('/api/drive/status').catch(() => null);
    if (selected !== addonState.drive || !current()) throw Error(changed);
    if (!status) throw Error('Drive 연결을 확인하지 못해 전송하지 않았습니다.');
    if (status.connected !== true || status.account !== selected.account) {
      update('drive',status);
      throw Error(changed);
    }
    const response = await actionFetch('/api/drive/upload', {
      method: 'POST', headers: { 'x-token': TOKEN, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
    const result = await response?.json().catch(() => null);
    if (response?.ok && result?.ok === true) return result;
    if (result?.code === 'NOT_CONNECTED' || result?.code === 'NOT_CONFIGURED') {
      if (addonState.drive === selected) update('drive', {connected:false,configured:result.code === 'NOT_CONNECTED'});
      throw Error(result.code === 'NOT_CONNECTED' ? '설정의 연결 메뉴에서 Google Drive를 다시 연결하세요.' :
        '이 PC에서 Google Drive 연결 설정을 확인하세요.');
    }
    if (response?.status >= 400 && response.status < 500) throw Error(result?.error || 'Drive 업로드 요청이 거부되었습니다.');
    throw Error('업로드 완료 여부를 확인할 수 없습니다. 재시도 전에 Google Drive에서 파일을 확인하세요.');
  }

  function mountSettings(view) {
    const button = view.querySelector('#gdSettings');
    if (!button) return;
    button.hidden = !isAddonEnabled('gdrive-settings');
    button.onclick = () => {
      if (!isAddonEnabled('gdrive-settings')) return;
      const d = openDrawer({
        title: 'Google Drive 연결 관리', width: 440, focus: true,
        bodyHTML: `<p>허브가 만든 파일과 허브에서 연 파일만 관리할 수 있도록 허용합니다. 업로드할 때마다 동의를 요청합니다.</p>
          <p role="status"></p>
          <a id="gdAuthBtn" class="btnlike primary" target="_blank" rel="noopener noreferrer" hidden>Google 로그인 열기 ↗</a>`,
        footerHTML: '<button id="gdCheck">연결 확인</button><button id="gdAction"></button>',
      });
      const login = d.querySelector('#gdAuthBtn'), status = d.querySelector('[role=status]');
      const action = d.querySelector('#gdAction'), check = d.querySelector('#gdCheck');
      const paint = () => {
        const connected = isDriveConnected();
        login.hidden = true;
        login.removeAttribute('href');
        status.textContent = connected ? '연결됨' : '미연결';
        action.textContent = connected ? '연결 해제' : '로그인 링크 받기';
        action.hidden = !isAddonEnabled('gdrive-settings');
      };
      paint();
      action.onclick = check.onclick = async e => {
        if (remote() || action.disabled) return;
        action.disabled = check.disabled = true;
        try {
          if (e.currentTarget === action) {
            if (!isDriveConnected()) {
              status.textContent = '로그인 링크를 준비하고 있습니다…';
              const { url } = await reqJson('/api/drive/auth');
              if (new URL(url).origin !== 'https://accounts.google.com') throw Error();
              login.href = url;
              login.hidden = false;
              status.textContent = 'Google에 로그인한 뒤 돌아와 연결 확인을 누르세요.';
              login.focus();
              return;
            }
            if (!await confirmHubMessage('이 PC에서 Google Drive 연결을 해제할까요? 업로드한 파일은 그대로 유지됩니다.') || !d.isConnected) return;
            await api('/api/drive/disconnect', {method:'POST',requireOk:true,body:{}});
            update('drive', {configured:true,connected:false});
          }
          const result = await reqJson('/api/drive/status');
          update('drive', result);
          if (isDriveConnected() || login.hidden) paint();
          else status.textContent = '아직 연결되지 않았습니다. Google 로그인을 완료하세요.';
        } catch {
          status.textContent = 'Google Drive 연결 상태를 확인할 수 없습니다. 다시 시도하세요.';
        } finally {
          action.disabled = check.disabled = false;
        }
      };
    };
  }

  window.HUB_ADDONS = {
    refresh, mountSettings, uploadDrive,
    setChbook: cfg => update('chbook', cfg),
    setDrive: status => update('drive', status),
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
      parsed = new URL(rawUrl);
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
    for (const [index,item] of list.entries()) {
      const info = classifyUrl(item);
      if (!info || seen.has(info.url)) continue;
      seen.add(info.url);
      ranked.push({ ...info, index });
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
    if (!navigator.clipboard?.writeText) return window.toast?.('주소를 복사할 수 없습니다. QR 코드를 사용하세요.', 4000, 'danger');
    navigator.clipboard.writeText(text).then(() => {
      window.toast?.('주소를 복사했습니다.');
    }).catch(() => {
      window.toast?.('복사하지 못했습니다. 주소를 직접 선택하세요.', 4000, 'danger');
    });
  }

  function approvedRelay(data) {
    const r = data.relayFallback;
    if (data.nativeRemote !== true || data.enabled === false || r?.enabled !== true || r.connected !== true) return null;
    const link = classifyUrl({url:r.fixedUrl, kind:'relay', label:'CHBook Relay'});
    if (!link || link.protocol !== 'https:') return null;
    const { origin, pathname } = new URL(link.url);
    if (link.url !== origin + pathname || !/\/h\/chb-[a-z0-9-]{4,32}\/$/i.test(pathname)) return null;
    return { ...link, fixed: true };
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
    const resolve = entry => {
      if (entry.fixed || !data.nativeRemote) return entry.url;
      const ttl = data.validForSeconds;
      if (data.enabled === false || data.listening === false || !Number.isFinite(ttl) || ttl <= 0 || ttl > 300) return null;
      const target = data.targets?.[entry.index], prefix = entry.origin + '/?t=';
      return typeof target === 'string' && target.startsWith(prefix) && /^[a-f0-9]{64}$/.test(target.slice(prefix.length))
        ? target : null;
    };
    const picked = pickBestUrl(candidates)?.ranked.filter(resolve) || [];
    if (!picked.length) {
      const relay = approvedRelay(data);
      if (relay) picked.push(relay);
    }
    const chbookReady = isChbookConfigured();

    if (!picked?.length) {
      container.innerHTML = `<div class="hp-simple">
        <div class="hp-primary" role="status">
          <span class="badge warn">⚠ 연결 주소 없음</span>
          <p class="ums" style="margin:0">${hEsc(data.error || 'Tailscale 또는 내부 네트워크에 연결된 뒤 다시 확인하세요.')}</p>
        </div>
        <div class="quick-tunnel" data-hp-quick-slot></div>
        ${chbookReady ? `<details class="hp-details"><summary>다른 주소 · 릴레이 설정</summary><div class="hp-alt-list" data-hp-relay-slot></div></details>` : ''}
      </div>`;
      helpers.mountQuickTunnel?.(container.querySelector('[data-hp-quick-slot]'));
      if (chbookReady && typeof helpers.mountRelay === 'function') {
        helpers.mountRelay(container.querySelector('[data-hp-relay-slot]'));
      }
      return null;
    }

    const [best,...secondary] = picked;
    const canExpire = data.nativeRemote && !best.fixed;
    const deadline = canExpire ? Date.now()+data.validForSeconds*1000 : Infinity;
    const qr = best.fixed ? String(data.relayFallback.qr || '').trim()
      : data.nativeRemote && best.index!==(data.qrIndex??0) ? '' : String(data.qr||'').trim();
    const src = qr.startsWith('<svg') ? 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(qr)
      : /^data:image\/(?:png|svg\+xml);base64,/.test(qr) ? qr : '';
    const qrContent = helpers.renderQr?.(resolve(best), best)
      ?? (src ? `<img src="${hEsc(src)}" alt="접속 QR 코드">` : '');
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
        <output class="ums" data-hp-expiry ${canExpire ? '' : 'hidden'}>${canExpire ? '접속 링크 유효 시간 '+Math.ceil(data.validForSeconds/60)+'분' : ''}</output>
        ${best.fixed ? '<p class="ums" style="margin:0">승인된 기기에서만 열 수 있습니다.</p>' : ''}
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
          <div class="quick-tunnel" data-hp-quick-slot></div>
          ${chbookReady ? '<div data-hp-relay-slot></div>' : ''}
        </div>
      </details>` : ''}
    </div>`;

    const expire = () => {
      container.querySelector('.hp-qr')?.remove();
      container.querySelector('.hp-primary .badge.ok').textContent='주소 만료';
      container.querySelector('[data-hp-expiry]').textContent='새 링크를 받으려면 이 창을 다시 여세요.';
      container.querySelectorAll('[data-hp-copy-best],[data-hp-copy-alt]').forEach(b=>{b.disabled=true});
    };
    if (canExpire) {
      const timer=setTimeout(expire,deadline-Date.now());
      container.closest('.drw-backdrop')?.addEventListener('close',()=>clearTimeout(timer),{once:true});
    }
    const copy=(item,btn)=>{
      if(Date.now()>=deadline)return expire();
      const link=resolve(item);
      if(link)copyLink(link,btn);
    };
    container.querySelector('[data-hp-copy-best]').onclick=e=>copy(best,e.currentTarget);
    container.querySelectorAll('[data-hp-copy-alt]').forEach((btn,i)=>{btn.onclick=()=>copy(secondary[i],btn)});
    const quickSlot = container.querySelector('[data-hp-quick-slot]');
    if (quickSlot && typeof helpers.mountQuickTunnel === 'function') helpers.mountQuickTunnel(quickSlot);
    const relaySlot = container.querySelector('[data-hp-relay-slot]');
    if (relaySlot && typeof helpers.mountRelay === 'function') helpers.mountRelay(relaySlot);
    return best;
  }

  window.HUB_PHONE_UI = { pickBestUrl, renderSimpleDrawer };
})();
