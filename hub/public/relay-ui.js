// ---------- CHBook Fixed-URL Relay & External Device Pairing UI ----------
'use strict';

(function () {
  function fmtTime(ts) {
    if (!ts) return '';
    try { return new Date(ts).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch { return ''; }
  }

  async function openCHBookRelayDrawer() {
    const d = openDrawer({
      title: '고정 URL 릴레이 · 외부 기기 관리',
      width: 520,
      focus: true,
      bodyHTML: `<div data-rl-root style="display:flex;flex-direction:column;gap:12px">
        <div class="ums">Tailscale 주소 변경이나 외부망 제한 없이 <b>CHBook 고정 URL 1개</b>로 접속합니다. Google 로그인 없이 <b>5분 1회용 코드/QR</b>로 허브당 <b>외부 기기 최대 <span data-rl-cap>3</span>대</b>까지 등록할 수 있습니다.</div>
        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">
            <span data-rl-state-badge class="badge">확인 중…</span>
            <button type="button" class="primary btn-sm" data-rl-toggle disabled>릴레이 켜기</button>
          </div>
          <div class="row" style="gap:6px;align-items:center">
            <code data-rl-url style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px">-</code>
            <button type="button" class="btn-sm ghost" data-rl-copy>주소 복사</button>
          </div>
          <details>
            <summary class="ums" style="cursor:pointer">릴레이 서버 주소 설정</summary>
            <div class="row" style="gap:6px;margin-top:6px">
              <input type="url" class="btn-sm" data-rl-server style="flex:1" placeholder="https://web--chbook--2h22nb99gs2g.code.run">
              <button type="button" class="btn-sm" data-rl-save-url>적용</button>
            </div>
          </details>
          <div class="ums" data-rl-err style="color:var(--danger,#f87171)" hidden></div>
        </section>

        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <strong data-rl-dev-title>등록된 외부 기기 (0 / 2)</strong>
          <div data-rl-dev-list><div class="ums">불러오는 중…</div></div>
        </section>

        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <strong>새 기기 페어링 (5분 1회용 코드 · QR)</strong>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <input class="btn-sm" data-rl-label placeholder="기기 별칭 (예: 내 아이폰)" style="flex:1;min-width:140px">
            <select class="btn-sm" data-rl-role aria-label="권한">
              <option value="full">전체 권한</option>
              <option value="readonly">읽기 전용</option>
            </select>
            <button type="button" class="primary btn-sm" data-rl-pair-new>코드·QR 발급</button>
          </div>
          <div data-rl-pair-box hidden style="display:flex;flex-direction:column;gap:8px;align-items:center;padding-top:6px;border-top:1px solid var(--line)">
            <img data-rl-qr alt="기기 페어링 QR" style="width:180px;height:180px;border-radius:8px;background:#fff;padding:6px">
            <div style="font-family:var(--mono);font-size:20px;font-weight:700;letter-spacing:2px" data-rl-code></div>
            <div class="row" style="gap:6px;width:100%">
              <input class="btn-sm" readonly data-rl-pair-url style="flex:1;font-size:11.5px">
              <button type="button" class="btn-sm" data-rl-copy-pair>링크 복사</button>
            </div>
            <div class="ums" data-rl-pair-exp></div>
          </div>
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
    let curStatus = null;

    const copyText = (txt, msg) => window.writeHubClipboard(txt).then(() => toast(msg)).catch(() => toast('복사 실패'));

    let retryStatus;
    const paint = (st) => {
      clearTimeout(retryStatus);
      curStatus = st;
      if (!d.isConnected) return;
      badge.className = `badge ${st.connected ? 'ok' : st.enabled ? 'warn' : ''}`;
      badge.textContent = st.connected ? '고정 URL 연결됨' : st.enabled ? '재연결 중…' : '꺼짐';
      toggleBtn.disabled = false;
      toggleBtn.textContent = st.enabled ? '릴레이 끄기' : '릴레이 켜기';
      toggleBtn.className = `btn-sm ${st.enabled ? 'ghost danger' : 'primary'}`;
      urlEl.textContent = st.fixedUrl || '-';
      urlEl.title = st.fixedUrl || '';
      if (document.activeElement !== serverInp && !serverInp.dataset.edited) serverInp.value = st.relayUrl || '';
      serverInp.oninput = () => { serverInp.dataset.edited = '1'; };
      if (st.enabled && !st.connected) retryStatus = setTimeout(() => {
        if (d.isConnected) void reload();
      }, 5000);
      if (st.lastError) {
        errEl.hidden = false;
        errEl.textContent = st.lastError;
      } else {
        errEl.hidden = true;
      }
      const devs = st.devices || [];
      const maxDev = st.maxDevices || 3;
      $('[data-rl-cap]', root).textContent = maxDev;
      devTitle.textContent = `등록된 외부 기기 (${devs.length} / ${maxDev})`;
      pairBtn.disabled = devs.length >= maxDev;
      pairBtn.title = devs.length >= maxDev ? `최대 ${maxDev}대 제한에 도달했습니다. 기존 기기를 추방하세요.` : '';
      devList.innerHTML = devs.length ? devs.map((dev) => `<div class="row" style="justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--line);flex-wrap:wrap">
        <div style="min-width:0;flex:1">
          <div><strong>${esc(dev.label || '외부 기기')}</strong> <span class="badge ${dev.role === 'readonly' ? '' : 'c'}">${dev.role === 'readonly' ? '읽기 전용' : '전체'}</span></div>
          <div class="ums">최근 접속 ${esc(fmtTime(dev.lastSeenAt))} · 만료 ${esc(fmtTime(dev.expiresAt))}</div>
        </div>
        <button type="button" class="btn-sm danger ghost" data-rl-revoke="${esc(dev.id)}">추방</button>
      </div>`).join('') : '<div class="ums">등록된 외부 기기가 없습니다.</div>';
    };

    let revision = 0, saving = false;
    const reload = async () => {
      const current = ++revision;
      try {
        const st = await api('/api/relay/status', { requireOk: true });
        if (current !== revision || !d.isConnected) return;
        paint(st);
        window.syncRelayFallbackSW?.(st);
      } catch (err) {
        if (current !== revision || !d.isConnected) return;
        retryStatus = setTimeout(() => { if (d.isConnected) void reload(); }, 5000);
        errEl.hidden = false;
        errEl.textContent = err.message || '상태를 불러오지 못했습니다.';
      }
    };

    root.onclick = async (ev) => {
      const btn = ev.target.closest('button');
      if (!btn || btn.disabled || saving) return;
      const changing = btn.matches('[data-rl-toggle],[data-rl-save-url]');
      if (changing) {
        if (!curStatus) return;
        saving = true;
        revision++;
        clearTimeout(retryStatus);
      }
      try {
        if (btn.hasAttribute('data-rl-copy')) {
          return copyText(curStatus?.fixedUrl || '', '고정 URL을 복사했습니다.');
        }
        if (btn.hasAttribute('data-rl-copy-pair')) {
          return copyText($('[data-rl-pair-url]', root).value || '', '페어링 링크를 복사했습니다.');
        }
        if (btn.hasAttribute('data-rl-toggle')) {
          btn.disabled = true;
          const next = !curStatus?.enabled;
          const st = await api('/api/relay/toggle', { method: 'POST', requireOk: true, body: { enabled: next, relayUrl: serverInp.value.trim() || undefined } });
          paint(st);
          window.syncRelayFallbackSW?.(st);
          toast(next ? '고정 URL 릴레이를 켰습니다.' : '고정 URL 릴레이를 껐습니다.');
          return;
        }
        if (btn.hasAttribute('data-rl-save-url')) {
          btn.disabled = true;
          const st = await api('/api/relay/toggle', { method: 'POST', requireOk: true, body: { enabled: !!curStatus?.enabled, relayUrl: serverInp.value.trim() } });
          paint(st);
          window.syncRelayFallbackSW?.(st);
          toast('릴레이 서버 주소를 저장했습니다.');
          return;
        }
        if (btn.hasAttribute('data-rl-pair-new')) {
          btn.disabled = true;
          const res = await api('/api/relay/pair-code', {
            method: 'POST', requireOk: true,
            body: { label: $('[data-rl-label]', root).value.trim(), role: $('[data-rl-role]', root).value },
          });
          pairBox.hidden = false;
          $('[data-rl-code]', root).textContent = res.code || '';
          $('[data-rl-pair-url]', root).value = res.pairUrl || '';
          const qrImg = $('[data-rl-qr]', root);
          if (res.qrDataUrl) { qrImg.src = res.qrDataUrl; qrImg.hidden = false; } else { qrImg.hidden = true; }
          $('[data-rl-pair-exp]', root).textContent = `만료 시각: ${fmtTime(res.expiresAt)} (1회용)`;
          toast('5분 1회용 페어링 코드를 발급했습니다.');
          return;
        }
        const revokeId = btn.dataset.rlRevoke;
        if (revokeId) {
          if (!await confirmHubAction({ title: '외부 기기 추방', target: '등록된 기기', detail: '이 기기의 접속 권한을 즉시 차단하고 빈 자리를 확보합니다.', action: '추방' })) return;
          btn.disabled = true;
          await api(`/api/relay/devices?id=${encodeURIComponent(revokeId)}`, { method: 'DELETE', requireOk: true });
          toast('기기를 추방했습니다.');
          await reload();
        }
      } catch (err) {
        if (changing && d.isConnected) retryStatus = setTimeout(() => {
          if (d.isConnected) void reload();
        }, 5000);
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
