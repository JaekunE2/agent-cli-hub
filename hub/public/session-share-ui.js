// ---------- Zero-Inbound Session Share UI (Snapshot HTML / Secret Gist / E2EE Live Relay) ----------
'use strict';

(function () {
  function activeSessionKey() {
    if (typeof state === 'undefined' || !state?.sel) return '';
    if (state.sel.kind === 'term' || state.sel.kind === 'recent') {
      return `${state.sel.kind}:${state.sel.id}`;
    }
    return '';
  }

  function fmtTime(ts) {
    if (!ts) return '';
    try { return new Date(ts).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch { return ''; }
  }

  async function openSessionShareDrawer(explicitKey = '') {
    const sessionKey = explicitKey || activeSessionKey();
    if (!sessionKey) {
      toast('공유할 세션을 먼저 선택하세요.');
      return;
    }
    const d = openDrawer({
      title: '세션 공유 (인바운드 노출 없음)',
      focus: true,
      bodyHTML: `<div data-sh-root style="display:flex;flex-direction:column;gap:12px">
        <div class="ums">내 PC로 들어오는 포트를 열지 않고(Zero-Inbound) 안전하게 공유합니다. API 키·토큰·개인 경로는 자동 마스킹됩니다.</div>
        <div class="row" style="gap:12px;flex-wrap:wrap">
          <label class="row" style="gap:4px"><input type="checkbox" data-sh-diff> Git diff 포함</label>
          <label class="row" style="gap:4px"><input type="checkbox" data-sh-mask checked> 내 PC 경로(~/…) 마스킹</label>
        </div>

        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
            <strong>1. 단일 HTML 스냅샷</strong>
            <button type="button" class="btn-sm" data-sh-download>HTML 다운로드</button>
          </div>
          <div class="ums">외부 서버 전송 없이 단일 파일(.html)로 저장합니다.</div>
        </section>

        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
            <strong>2. Secret Gist 링크</strong>
            <button type="button" class="primary btn-sm" data-sh-gist-new>Secret Gist 발행</button>
          </div>
          <div class="ums">로그인된 GitHub CLI(<code>gh</code>)로 비공개(unlisted) Gist를 만듭니다. 언제든 갱신·즉시 삭제할 수 있습니다.</div>
          <div data-sh-gist-list></div>
        </section>

        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
            <strong>3. E2EE 실시간 릴레이 (Worker)</strong>
            <div class="row" style="gap:6px">
              <select class="btn-sm" data-sh-ttl aria-label="만료 시간">
                <option value="10">10분</option>
                <option value="30">30분</option>
                <option value="60" selected>1시간</option>
                <option value="180">3시간</option>
              </select>
              <button type="button" class="primary btn-sm" data-sh-relay-start>실시간 공유 시작</button>
            </div>
          </div>
          <div class="ums">복호화 키(<code>#k=…</code>)가 URL Fragment에만 있어 릴레이 서버도 내용을 볼 수 없습니다.</div>
          <details data-sh-cfg-details>
            <summary class="ums" style="cursor:pointer">릴레이 Worker URL 설정</summary>
            <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px">
              <input type="url" class="btn-sm" data-sh-relay-url placeholder="https://hub-share-relay.<subdomain>.workers.dev">
              <input type="password" class="btn-sm" data-sh-relay-secret placeholder="RELAY_SECRET (선택, 미입력 시 기존 유지)">
              <div class="row" style="justify-content:space-between">
                <span class="ums" data-sh-secret-hint></span>
                <button type="button" class="btn-sm" data-sh-cfg-save>설정 저장</button>
              </div>
            </div>
          </details>
          <div data-sh-relay-list></div>
        </section>

        <div data-sh-status role="status" class="ums"></div>
      </div>`,
    });

    const root = $('[data-sh-root]', d);
    const statusEl = $('[data-sh-status]', root);
    const diffCk = $('[data-sh-diff]', root);
    const maskCk = $('[data-sh-mask]', root);
    const gistListEl = $('[data-sh-gist-list]', root);
    const relayListEl = $('[data-sh-relay-list]', root);
    const relayUrlInp = $('[data-sh-relay-url]', root);
    const relaySecretInp = $('[data-sh-relay-secret]', root);
    const secretHint = $('[data-sh-secret-hint]', root);

    const copyText = (txt, msg) => navigator.clipboard?.writeText(txt).then(() => toast(msg)).catch(() => toast('복사 실패'));

    const loadAll = async () => {
      try {
        const [listRes, cfgRes] = await Promise.all([
          api(`/api/share/list?session=${encodeURIComponent(sessionKey)}`, { requireOk: true }),
          api('/api/share/config', { requireOk: true }),
        ]);
        if (!d.isConnected) return;
        relayUrlInp.value = cfgRes.relayUrl || '';
        secretHint.textContent = cfgRes.hasSecret ? '저장된 RELAY_SECRET 있음' : 'RELAY_SECRET 미설정';
        if (!cfgRes.relayUrl) $('[data-sh-cfg-details]', root).open = true;

        const shares = listRes.shares || [];
        const gists = shares.filter((s) => s.kind === 'gist');
        const relays = shares.filter((s) => s.kind === 'relay');

        gistListEl.innerHTML = gists.map((g) => `<div class="row" style="justify-content:space-between;gap:6px;flex-wrap:wrap;padding:6px 0;border-top:1px solid var(--line)">
          <div style="min-width:0;flex:1">
            <a href="${esc(g.url)}" target="_blank" rel="noopener noreferrer" style="word-break:break-all">${esc(g.url)}</a>
            <div class="ums">갱신 ${esc(fmtTime(g.updatedAt))}</div>
          </div>
          <div class="row" style="gap:4px">
            <button type="button" class="btn-sm ghost" data-sh-copy="${esc(g.url)}">복사</button>
            <button type="button" class="btn-sm" data-sh-gist-upd="${esc(g.id)}">갱신</button>
            <button type="button" class="btn-sm danger ghost" data-sh-gist-del="${esc(g.id)}">삭제</button>
          </div>
        </div>`).join('') || '<div class="ums">발행된 Gist 없음</div>';

        relayListEl.innerHTML = relays.map((r) => `<div style="padding:6px 0;border-top:1px solid var(--line)">
          <div class="row" style="justify-content:space-between;gap:6px;flex-wrap:wrap">
            <div style="min-width:0;flex:1">
              <div><span class="badge ${r.active ? 'ok' : 'warn'}">${r.active ? 'LIVE · E2EE' : '만료됨'}</span> <span class="ums">seq ${r.seq || 0} · 만료 ${esc(fmtTime(r.expiresAt))}</span></div>
              <div class="ums" style="word-break:break-all">${esc(r.viewUrl || '')}</div>
            </div>
            <div class="row" style="gap:4px">
              <button type="button" class="btn-sm ghost" data-sh-copy="${esc(r.viewUrl || '')}">링크 복사</button>
              ${r.active ? `<button type="button" class="btn-sm" data-sh-relay-sugs="${esc(r.id)}">제안 확인</button>` : ''}
              ${r.active ? `<button type="button" class="btn-sm" data-sh-relay-push="${esc(r.id)}">즉시 푸시</button>` : ''}
              <button type="button" class="btn-sm danger ghost" data-sh-relay-stop="${esc(r.id)}">중지·파기</button>
            </div>
          </div>
          <div data-sh-sug-host="${esc(r.id)}" style="margin-top:6px"></div>
        </div>`).join('') || '<div class="ums">활성 E2EE 릴레이 공유 없음</div>';
      } catch (err) {
        statusEl.textContent = err.message || '공유 정보를 불러오지 못했습니다.';
      }
    };

    root.onclick = async (ev) => {
      const btn = ev.target.closest('button');
      if (!btn || btn.disabled) return;
      try {
        if (btn.hasAttribute('data-sh-copy')) {
          return copyText(btn.dataset.shCopy, '공유 링크를 복사했습니다.');
        }
        if (btn.hasAttribute('data-sh-download')) {
          const qs = new URLSearchParams({
            session: sessionKey,
            diff: diffCk.checked ? '1' : '0',
            maskPaths: maskCk.checked ? '1' : '0',
          });
          const url = typeof hubAuthUrl === 'function' ? hubAuthUrl(`/api/share/snapshot.html?${qs}`) : `/api/share/snapshot.html?${qs}`;
          const a = document.createElement('a');
          a.href = url;
          a.download = '';
          document.body.appendChild(a);
          a.click();
          a.remove();
          toast('HTML 스냅샷 다운로드를 시작했습니다.');
          return;
        }
        if (btn.hasAttribute('data-sh-cfg-save')) {
          btn.disabled = true;
          const body = { relayUrl: relayUrlInp.value.trim() };
          if (relaySecretInp.value) body.relaySecret = relaySecretInp.value;
          await api('/api/share/config', { method: 'POST', requireOk: true, body });
          relaySecretInp.value = '';
          toast('릴레이 설정을 저장했습니다.');
          return loadAll();
        }
        if (btn.hasAttribute('data-sh-gist-new')) {
          btn.disabled = true;
          statusEl.textContent = 'Secret Gist 발행 중…';
          const res = await api('/api/share/gist', {
            method: 'POST', requireOk: true,
            body: { session: sessionKey, includeDiff: diffCk.checked, maskPaths: maskCk.checked },
          });
          statusEl.textContent = 'Secret Gist가 발행되었습니다.';
          if (res.share?.url) copyText(res.share.url, 'Secret Gist 링크가 복사되었습니다.');
          return loadAll();
        }
        if (btn.hasAttribute('data-sh-gist-upd')) {
          btn.disabled = true;
          statusEl.textContent = 'Gist 갱신 중…';
          await api('/api/share/gist/update', {
            method: 'POST', requireOk: true,
            body: { id: btn.dataset.shGistUpd, includeDiff: diffCk.checked, maskPaths: maskCk.checked },
          });
          statusEl.textContent = 'Secret Gist를 최신 상태로 갱신했습니다.';
          return loadAll();
        }
        if (btn.hasAttribute('data-sh-gist-del')) {
          if (!await confirmHubAction({ title: 'Secret Gist 삭제', target: 'GitHub Secret Gist', detail: '원격 Gist와 공유 기록을 즉시 삭제합니다.', action: '삭제' })) return;
          btn.disabled = true;
          await api(`/api/share/gist?id=${encodeURIComponent(btn.dataset.shGistDel)}`, { method: 'DELETE', requireOk: true });
          statusEl.textContent = 'Secret Gist가 삭제되었습니다.';
          return loadAll();
        }
        if (btn.hasAttribute('data-sh-relay-start')) {
          btn.disabled = true;
          statusEl.textContent = 'E2EE 실시간 방 생성 및 첫 암호화 푸시 중…';
          const res = await api('/api/share/relay/start', {
            method: 'POST', requireOk: true,
            body: {
              session: sessionKey,
              relayUrl: relayUrlInp.value.trim(),
              ttlMinutes: Number($('[data-sh-ttl]', root).value || 60),
              includeDiff: diffCk.checked,
              maskPaths: maskCk.checked,
            },
          });
          statusEl.textContent = 'E2EE 실시간 공유가 시작되었습니다.';
          if (res.share?.viewUrl) copyText(res.share.viewUrl, 'E2EE 공유 링크가 복사되었습니다.');
          return loadAll();
        }
        if (btn.hasAttribute('data-sh-relay-sugs')) {
          const shareId = btn.dataset.shRelaySugs;
          const sugHost = root.querySelector(`[data-sh-sug-host="${shareId}"]`);
          btn.disabled = true;
          const res = await api(`/api/share/relay/suggestions?id=${encodeURIComponent(shareId)}`, { requireOk: true });
          const list = res.suggestions || [];
          if (sugHost) {
            sugHost.innerHTML = list.length ? list.map((s) => `<div class="pg-card" style="padding:8px 10px;margin-top:4px;display:flex;flex-direction:column;gap:6px">
              <div class="ums"><strong>${esc(s.author || '뷰어')}</strong> · ${esc(fmtTime(s.at))}</div>
              <div style="white-space:pre-wrap;word-break:break-word;font-size:13px">${esc(s.text)}</div>
              <div class="row" style="gap:6px;justify-content:flex-end">
                <button type="button" class="btn-sm primary" data-sh-sug-ok="${esc(s.id)}" data-sh-sug-share="${esc(shareId)}" data-sh-sug-author="${esc(s.author || '뷰어')}" data-sh-sug-text="${esc(s.text)}">승인 후 전송</button>
                <button type="button" class="btn-sm ghost danger" data-sh-sug-no="${esc(s.id)}" data-sh-sug-share="${esc(shareId)}">거절</button>
              </div>
            </div>`).join('') : '<div class="ums">대기 중인 제안이 없습니다.</div>';
          }
          statusEl.textContent = `제안 ${list.length}건을 확인했습니다.`;
          return;
        }
        if (btn.hasAttribute('data-sh-sug-ok') || btn.hasAttribute('data-sh-sug-no')) {
          const approve = btn.hasAttribute('data-sh-sug-ok');
          const shareId = btn.dataset.shSugShare;
          const sugId = approve ? btn.dataset.shSugOk : btn.dataset.shSugNo;
          btn.disabled = true;
          await api('/api/share/relay/suggestions/resolve', {
            method: 'POST', requireOk: true,
            body: { id: shareId, suggestionId: sugId, action: approve ? 'approve' : 'dismiss', ...(approve ? { author: btn.dataset.shSugAuthor, text: btn.dataset.shSugText } : {}) },
          });
          statusEl.textContent = approve ? '제안을 승인해 세션에 전송했습니다.' : '제안을 거절했습니다.';
          btn.closest('.pg-card')?.remove();
          return;
        }
        if (btn.hasAttribute('data-sh-relay-push')) {
          btn.disabled = true;
          await api('/api/share/relay/push', { method: 'POST', requireOk: true, body: { id: btn.dataset.shRelayPush } });
          statusEl.textContent = '암호화 스냅샷을 즉시 푸시했습니다.';
          return loadAll();
        }
        if (btn.hasAttribute('data-sh-relay-stop')) {
          btn.disabled = true;
          await api('/api/share/relay/stop', { method: 'POST', requireOk: true, body: { id: btn.dataset.shRelayStop } });
          statusEl.textContent = '실시간 공유가 중지되고 원격 방이 파기되었습니다.';
          return loadAll();
        }
      } catch (err) {
        statusEl.textContent = err.message || '요청 실패';
      } finally {
        if (btn.isConnected) btn.disabled = false;
      }
    };

    await loadAll();
  }

  window.openSessionShareDrawer = openSessionShareDrawer;
})();
