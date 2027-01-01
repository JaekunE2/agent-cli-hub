// ---------- CHBook Fixed-URL Relay & External Device Pairing UI ----------
'use strict';

(function () {
  function fmtTime(ts) {
    if (!ts) return '';
    try { return new Date(ts).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch { return ''; }
  }

  async function openCHBookRelayDrawer({boardUrl=''}={}) {
    const life = new AbortController();
    const local = !window.HUB_RELAY && !window.HUB_RELAY_BASE && !location.pathname.startsWith('/h/')
      && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
    let retryStatus, pairTimer, pairExpiry = 0, revision = 0, saving = false;
    const d = openDrawer({
      title: '릴레이 · 외부 기기',
      width: 520,
      onClose: () => { clearTimeout(retryStatus); clearTimeout(pairTimer); life.abort(); },
      focus: true,
      bodyHTML: `<div data-rl-root style="display:flex;flex-direction:column;gap:var(--sp-3);overflow-wrap:anywhere">
        <div class="ums" data-rl-note>릴레이 설정과 기기 등록·해제는 허브 PC에서 할 수 있습니다.</div>
        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">
            <span data-rl-state-badge role="status" class="badge" style="margin-inline-end:auto">확인 중…</span>
            <button type="button" class="ghost icon-btn btn-sm" data-rl-refresh title="새로고침" aria-label="새로고침">${ICO.refresh}</button>
            <button type="button" class="primary btn-sm" data-rl-manage data-rl-toggle disabled>릴레이 켜기</button>
          </div>
          <div class="row" style="gap:6px;align-items:center">
            <code data-rl-url style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px">-</code>
            <button type="button" class="btn-sm ghost" data-rl-copy disabled>주소 복사</button>
          </div>
          <details data-rl-manage>
            <summary class="ums" style="cursor:pointer">릴레이 서버 주소 설정</summary>
            <button type="button" class="btn-sm" data-rl-board hidden>저장된 CHBook 주소 불러오기</button>
            <p class="ums">신뢰하는 서버만 연결하세요. 주소 변경 시 새 인증값을 발급하며 기기를 다시 등록해야 합니다.</p>
            <div class="row" style="gap:6px;margin-top:6px">
              <input type="url" class="btn-sm" data-rl-server aria-label="릴레이 서버 주소 설정" style="flex:1;min-width:0" placeholder="https://relay.example.org">
              <button type="button" class="btn-sm" data-rl-save-url disabled>적용</button>
            </div>
          </details>
          <div class="ums" data-rl-err style="color:var(--danger,#f87171)" hidden></div>
        </section>

        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <strong data-rl-dev-title>등록된 외부 기기</strong>
          <div data-rl-dev-list><div class="ums">불러오는 중…</div></div>
        </section>

        <section class="pg-card" data-rl-manage style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <strong>새 기기 페어링 (5분 1회용 코드 · QR)</strong>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <input class="btn-sm" data-rl-label aria-label="기기 별칭" placeholder="기기 별칭" style="flex:1;min-width:140px">
            <select class="btn-sm" data-rl-role aria-label="권한">
              <option value="readonly">읽기 전용</option>
              <option value="full">전체 권한</option>
            </select>
            <button type="button" class="primary btn-sm" data-rl-pair-new disabled>코드·QR 발급</button>
          </div>
          <small class="ums">읽기 전용 기기는 세션을 열람할 수 있습니다. 제어는 전체 권한이 필요하며 알림 답장은 기기에서 별도로 허용합니다.</small>
          <div data-rl-pair-box hidden style="display:flex;flex-direction:column;gap:8px;align-items:center;padding-top:6px;border-top:1px solid var(--line)">
            <img data-rl-qr alt="기기 페어링 QR" style="width:180px;height:180px;border-radius:8px;background:#fff;padding:6px">
            <div style="font-family:var(--mono);font-size:20px;font-weight:700;letter-spacing:2px" data-rl-code></div>
            <div class="row" style="gap:6px;width:100%">
              <input class="btn-sm" aria-label="기기 페어링 링크" readonly data-rl-pair-url style="min-width:0;flex:1;font-size:11.5px">
              <button type="button" class="btn-sm" data-rl-copy-pair>링크 복사</button>
            </div>
          </div>
          <div class="ums" role="status" data-rl-pair-exp hidden></div>
        </section>
      </div>`,
    });

    const root = $('[data-rl-root]', d);
    const badge = $('[data-rl-state-badge]', root);
    const toggleBtn = $('[data-rl-toggle]', root);
    const urlEl = $('[data-rl-url]', root);
    const serverInp = $('[data-rl-server]', root);
    const errEl = $('[data-rl-err]', root);
    const devTitle = $('[data-rl-dev-title]', root);
    const devList = $('[data-rl-dev-list]', root);
    const pairBtn = $('[data-rl-pair-new]', root);
    const pairBox = $('[data-rl-pair-box]', root);
    const pairInfo = $('[data-rl-pair-exp]', root);
    const clearPair = (expired=false) => {
      clearTimeout(pairTimer);
      pairExpiry=0;
      pairBox.hidden=true;
      $('[data-rl-pair-url]', root).value='';
      $('[data-rl-code]', root).textContent='';
      $('[data-rl-qr]', root).removeAttribute('src');
      pairInfo.textContent=expired?'페어링 코드가 만료됐습니다. 새 코드를 발급하세요.':'';
      pairInfo.hidden=!expired;
    };
    const showControls = allowed => {
      $('[data-rl-note]', root).hidden = allowed;
      for (const el of root.querySelectorAll('[data-rl-manage]')) el.hidden = !allowed;
    };
    showControls(local);
    let curStatus = null;

    const copyText = (txt, msg) => window.writeHubClipboard(txt).then(() => toast(msg)).catch(() => toast('복사 실패'));

    const refreshBtn = $('[data-rl-refresh]', root);
    const useBoard=$('[data-rl-board]',root);
    useBoard.hidden=!boardUrl;
    useBoard.onclick=()=>{
      serverInp.value=boardUrl;
      serverInp.dataset.edited='1';
      serverInp.focus();
    };
    serverInp.oninput = () => { serverInp.dataset.edited = '1'; };
    const unavailable = () => {
      devTitle.textContent = '등록된 외부 기기';
      devList.textContent = '기기 목록을 확인하지 못했습니다. 새로고침으로 다시 확인하세요.';
      pairBtn.title = '';
    };
    const retry = () => {
      clearTimeout(retryStatus);
      if (!d.isConnected || document.hidden) return;
      retryStatus = setTimeout(() => { if (d.isConnected && !document.hidden) void reload(); }, 5000);
    };
    const paint = (st) => {
      clearTimeout(retryStatus);
      if (!st.enabled || st.relayUrl!==curStatus?.relayUrl || st.canManage===false) clearPair();
      curStatus = st;
      if (!d.isConnected) return;
      const canManage = st.canManage ?? local;
      showControls(canManage);
      const unknown = st.remoteVerified === false;
      badge.className = 'badge ' + (!st.enabled ? '' : st.connected && !unknown ? 'ok' : 'warn');
      badge.textContent = !st.enabled ? '꺼짐' : unknown ? '외부 연결 미확인' : st.connected ? '고정 URL 연결됨' : '재연결 중…';
      $('[data-rl-copy]',root).disabled = !st.fixedUrl;
      $('[data-rl-save-url]',root).disabled = false;
      toggleBtn.disabled = false;
      toggleBtn.textContent = st.enabled ? '릴레이 끄기' : '릴레이 켜기';
      toggleBtn.className = `btn-sm ${st.enabled ? 'ghost danger' : 'primary'}`;
      urlEl.textContent = st.fixedUrl || '-';
      urlEl.title = st.fixedUrl || '';
      if(!st.relayUrl && !serverInp.dataset.edited){
        serverInp.closest('details').open=true;
        if(boardUrl && canManage)serverInp.value=boardUrl;
      }
      if (document.activeElement !== serverInp && !serverInp.dataset.edited) serverInp.value = st.relayUrl || (canManage?boardUrl:'');
      if (st.enabled && (!st.connected || unknown)) retry();
      if (st.lastError) {
        errEl.hidden = false;
        errEl.textContent = st.lastError;
      } else {
        errEl.hidden = true;
      }
      const devs = st.devices || [];
      const maxDev = st.maxDevices || 3;
      if (unknown || st.devicesVerified === false) {
        pairBtn.disabled = true;
        return unavailable();
      }
      devTitle.textContent = `등록된 외부 기기 (${devs.length} / ${maxDev})`;
      pairBtn.disabled = !st.enabled || devs.length >= maxDev;
      pairBtn.title = devs.length >= maxDev ? `최대 ${maxDev}대 제한에 도달했습니다. 기존 기기의 등록을 해제하세요.` : '';
      devList.innerHTML = devs.length ? devs.map((dev) => `<div class="row" style="justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--line);flex-wrap:wrap">
        <div style="min-width:0;flex:1">
          <div><strong>${esc(dev.label || '외부 기기')}</strong> <span class="badge ${dev.role === 'full' ? 'c' : ''}">${dev.expiresAt && dev.expiresAt<=Date.now() ? '만료됨' : dev.role === 'readonly' ? '읽기 전용' : dev.role === 'full' ? '전체' : '권한 확인 불가'}</span></div>
          <div class="ums">${[dev.lastSeenAt && `최근 접속 ${esc(fmtTime(dev.lastSeenAt))}`, dev.expiresAt && `만료 ${esc(fmtTime(dev.expiresAt))}`].filter(Boolean).join(' · ')}</div>
        </div>
        ${canManage ? `<button type="button" class="btn-sm danger ghost" data-rl-revoke="${esc(dev.id)}">등록 해제</button>` : ''}
      </div>`).join('') : '<div class="ums">등록된 외부 기기가 없습니다.</div>';
    };

    const reload = async () => {
      if (!d.isConnected || saving || refreshBtn.disabled) return;
      clearTimeout(retryStatus);
      refreshBtn.disabled = true;
      const current = ++revision;
      try {
        const signal = AbortSignal.any([life.signal, AbortSignal.timeout(10000)]);
        const st = await api('/api/relay/status', { requireOk: true, signal });
        if (current !== revision || !d.isConnected) return;
        paint(st);
        window.syncRelayFallbackSW?.(st);
      } catch (err) {
        if (current !== revision || !d.isConnected) return;
        retry();
        badge.className = 'badge warn';
        badge.textContent = '상태 확인 실패';
        unavailable();
        pairBtn.disabled = toggleBtn.disabled = $('[data-rl-save-url]', root).disabled = true;
        errEl.hidden = false;
        errEl.textContent = err.message || '상태를 불러오지 못했습니다.';
      } finally {
        refreshBtn.disabled = false;
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearTimeout(retryStatus);
      else void reload();
    }, {signal:life.signal});

    root.onclick = async (ev) => {
      const btn = ev.target.closest('button');
      if (!btn || btn.disabled || saving) return;
      if (btn === refreshBtn) {
        badge.textContent = '확인 중…';
        return reload();
      }
      const changing = btn.matches('[data-rl-toggle],[data-rl-save-url]');
      if (changing) {
        if (!curStatus) return;
        saving = true;
        revision++;
        clearTimeout(retryStatus);
      }
      try {
        if(changing && curStatus.relayUrl && (btn.hasAttribute('data-rl-save-url')||!curStatus.enabled)){
          const target=serverInp.value.trim().replace(/\/+$/,'');
          if(target!==curStatus.relayUrl && !await confirmHubAction({
            title:'릴레이 서버 변경',target:target||'주소 삭제',
            detail:'기존 앱 연결이 끊기며 새 서버에서 기기를 다시 등록해야 합니다.',action:'변경'
          }))return;
          if(life.signal.aborted||serverInp.value.trim().replace(/\/+$/,'')!==target)return;
        }
        if (btn.hasAttribute('data-rl-copy')) {
          return copyText(curStatus?.fixedUrl || '', '고정 URL을 복사했습니다.');
        }
        if (btn.hasAttribute('data-rl-copy-pair')) {
          if (pairExpiry<=Date.now()) return clearPair(true);
          return copyText($('[data-rl-pair-url]', root).value || '', '페어링 링크를 복사했습니다.');
        }
        if (btn.hasAttribute('data-rl-toggle')) {
          btn.disabled = true;
          const next = !curStatus?.enabled;
          const st = await api('/api/relay/toggle', { method: 'POST', requireOk: true, body: { enabled: next, ...(next && {relayUrl:serverInp.value.trim()}) } });
          paint(st);
          window.syncRelayFallbackSW?.(st);
          toast(next ? '고정 URL 릴레이를 켰습니다.' : '고정 URL 릴레이를 껐습니다.');
          return;
        }
        if (btn.hasAttribute('data-rl-save-url')) {
          btn.disabled = true;
          const relayUrl = serverInp.value.trim();
          const st = await api('/api/relay/toggle', { method: 'POST', requireOk: true, body: { enabled: !!curStatus?.enabled, relayUrl } });
          if (serverInp.value.trim() === relayUrl) delete serverInp.dataset.edited;
          paint(st);
          window.syncRelayFallbackSW?.(st);
          toast('릴레이 서버 주소를 저장했습니다.');
          return;
        }
        if (btn.hasAttribute('data-rl-pair-new')) {
          btn.disabled = true;
          clearPair();
          const relay=curStatus.relayUrl, role=$('[data-rl-role]', root).value;
          const res = await api('/api/relay/pair-code', {
            method: 'POST', requireOk: true,
            body: { label: $('[data-rl-label]', root).value.trim(), role },
          });
          if (!d.isConnected || relay!==curStatus.relayUrl || !curStatus.enabled) return;
          if (!Number.isSafeInteger(res.expiresAt) || res.expiresAt<=Date.now()) return clearPair(true);
          pairExpiry=res.expiresAt;
          pairTimer=setTimeout(()=>clearPair(true),pairExpiry-Date.now()+10);
          pairBox.hidden = false;
          $('[data-rl-code]', root).textContent = res.code || '';
          $('[data-rl-pair-url]', root).value = res.pairUrl || '';
          const qrImg = $('[data-rl-qr]', root);
          if (res.qrDataUrl) { qrImg.src = res.qrDataUrl; qrImg.hidden = false; } else { qrImg.hidden = true; }
          pairInfo.hidden=false;
          pairInfo.textContent=`${role==='full'?'전체 권한':'읽기 전용'} · ${fmtTime(pairExpiry)} 만료 (1회용)`;
          toast('5분 1회용 페어링 코드를 발급했습니다.');
          return;
        }
        const revokeId = btn.dataset.rlRevoke;
        if (revokeId) {
          if (!await confirmHubAction({ title: '외부 기기 등록 해제', target: curStatus.devices.find(dev => String(dev.id) === revokeId)?.label || '등록된 기기', detail: '이 기기의 접속 권한을 즉시 차단하고 빈 자리를 확보합니다.', action: '등록 해제' })) return;
          btn.disabled = true;
          await api(`/api/relay/devices?id=${encodeURIComponent(revokeId)}`, { method: 'DELETE', requireOk: true });
          toast('기기 등록을 해제했습니다.');
          await reload();
        }
      } catch (err) {
        if (changing) retry();
        errEl.hidden = false;
        errEl.textContent = err.message || '요청 실패';
      } finally {
        if (changing) saving = false;
        if (btn.isConnected) btn.disabled = false;
      }
    };

    await reload();
  }

  window.openCHBookRelayDrawer = openCHBookRelayDrawer;
})();
