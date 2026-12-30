// ---------- Hub Settings Backup & Migration UI ----------
'use strict';

(function () {
  function openSettingsBackupDrawer() {
    const d = openDrawer({
      title: '설정 백업 · PC 간 마이그레이션',
      width: 520,
      focus: true,
      bodyHTML: `<div data-bk-root style="display:flex;flex-direction:column;gap:12px">
        <div class="ums">프로젝트 위키는 각 위키의 문서 목록에서 따로 백업하고 복원합니다. UI 설정·세션 그룹·프롬프트 스니펫·플레이북(SKILL.md)을 단일 JSON으로 백업/복원합니다. <b>토큰·API 키·웹훅 시크릿·대화 기록은 포함되지 않습니다.</b></div>
        <section class="pg-card" style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <strong>1. 현재 설정 내보내기</strong>
          <button type="button" class="primary btn-sm" data-bk-export>JSON 백업 다운로드</button>
        </section>
        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <strong>2. 백업 파일 가져오기</strong>
          <input type="file" accept=".json,application/json" data-bk-file aria-label="백업 JSON 파일 선택">
          <div data-bk-preview class="ums" hidden></div>
          <div class="row" style="justify-content:flex-end;gap:6px">
            <button type="button" class="primary btn-sm" data-bk-apply disabled>가져오기 적용</button>
          </div>
        </section>
        <section class="pg-card">
          <strong>설치본으로 화면 배치 이전</strong>
          <p class="ums">기존 허브에서 한 번 저장한 뒤 설치본의 데이터 가져오기를 선택하세요. 글꼴, 사이드바, 분할 창 순서와 크기를 옮깁니다.</p>
          <button type="button" class="ghost btn-sm" data-bk-layout>현재 화면 배치 저장</button>
        </section>
        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px" data-bk-session-sec>
          <div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
            <strong>3. 세션 백업 (외부/저장 드라이브)</strong>
            <span class="badge dormant">원본 보존</span>
          </div>
          <label for="bkSessFolder" class="ums" style="margin:0">대상 폴더 경로</label>
          <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
            <input id="bkSessFolder" type="text" data-bk-sess-folder placeholder="예: E:\HubBackups" style="flex:1;min-width:160px">
            <button type="button" class="btn-sm" data-bk-sess-validate>경로 검증</button>
            <button type="button" class="btn-sm ghost" data-bk-sess-list>목록 조회</button>
          </div>
          <div data-bk-sess-diag class="ums" role="status" aria-live="polite" hidden></div>
          <div data-bk-sess-list-host style="display:flex;flex-direction:column;gap:6px;max-height:180px;overflow:auto" hidden></div>
          <div data-bk-sess-preview class="ums" style="border:1px solid var(--line);border-radius:8px;padding:8px;background:var(--panel);white-space:pre-wrap;overflow-wrap:anywhere;max-height:160px;overflow:auto" hidden></div>
          <div data-bk-gdrive-wrap data-addon-gate="gdrive"${window.HUB_ADDONS?.isDriveConnected?.() ? '' : ' hidden'} style="padding-top:6px;border-top:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="ums" style="margin:0">☁ Google Drive 연결됨</span>
            <button type="button" class="btn-sm" data-bk-gdrive>Google Drive로 백업</button>
          </div>
        </section>
        <div data-bk-status role="status" class="ums"></div>
      </div>`,
    });

    const root = $('[data-bk-root]', d);
    const fileInp = $('[data-bk-file]', root);
    const previewEl = $('[data-bk-preview]', root);
    const applyBtn = $('[data-bk-apply]', root);
    const statusEl = $('[data-bk-status]', root);
    const sessFolderEl = $('[data-bk-sess-folder]', root);
    const sessDiagEl = $('[data-bk-sess-diag]', root);
    const sessListEl = $('[data-bk-sess-list-host]', root);
    const sessPrevEl = $('[data-bk-sess-preview]', root);
    const gdriveWrap = $('[data-bk-gdrive-wrap]', root);
    let parsedBundle = null;

    const fmtBytes = (b) => {
      const n = Number(b);
      if (!Number.isFinite(n) || n < 0) return '';
      if (n < 1024) return `${n} B`;
      if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
      if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MiB`;
      return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
    };
    const syncDriveGate = () => {
      if (gdriveWrap) gdriveWrap.hidden = !window.HUB_ADDONS?.isDriveConnected?.();
    };
    window.addEventListener('hub:addons-updated', syncDriveGate);
    d.addEventListener('close', () => window.removeEventListener('hub:addons-updated', syncDriveGate), { once: true });

    const renderSessionList = (items, folder) => {
      const list = Array.isArray(items) ? items : (Array.isArray(items?.backups) ? items.backups : (Array.isArray(items?.items) ? items.items : []));
      sessListEl.hidden = false;
      if (!list.length) {
        sessListEl.innerHTML = '<p class="ums" style="margin:0">표시할 .gz 세션 백업 파일이 없습니다.</p>';
        return;
      }
      sessListEl.innerHTML = list.map((it) => {
        const name = String(it?.name || '');
        const when = it?.mtime ? new Date(it.mtime).toLocaleString() : '';
        const sizeTxt = fmtBytes(it?.bytes ?? it?.size);
        return `<div style="display:flex;flex-direction:column;gap:4px;padding:7px 9px;border:1px solid var(--line);border-radius:8px;background:var(--panel)">
          <div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
            <code style="font-size:11.5px;min-width:0;overflow-wrap:anywhere">${esc(name)}</code>
            ${sizeTxt ? `<span class="badge" style="font-variant-numeric:tabular-nums">${esc(sizeTxt)}</span>` : ''}
          </div>
          ${when ? `<span class="ums" style="margin:0">${esc(when)}${it?.agent ? ` · ${esc(it.agent)}` : ''}</span>` : ''}
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <button type="button" class="btn-sm ghost" data-bk-sess-open="${esc(name)}" data-bk-sess-dir="${esc(folder)}">임시 열기 (읽기 전용)</button>
            <button type="button" class="btn-sm" data-bk-sess-seed="${esc(name)}" data-bk-sess-dir="${esc(folder)}">요약으로 새 세션</button>
          </div>
        </div>`;
      }).join('');
    };

    fileInp.onchange = async () => {
      parsedBundle = null;
      applyBtn.disabled = true;
      previewEl.hidden = true;
      const f = fileInp.files?.[0];
      if (!f) return;
      try {
        const text = await f.text();
        const json = JSON.parse(text);
        if (json?.hubLayout === 1) {
          if (!json.desktopLayout || typeof json.desktopLayout !== 'object' || Array.isArray(json.desktopLayout) || f.size > 16384)
            throw Error('화면 배치 파일을 확인하세요.');
          parsedBundle = json;
          previewEl.hidden = false;
          previewEl.textContent = '화면 설정과 창 배치만 적용합니다. 적용 후 앱 화면을 새로고침하세요.';
          applyBtn.disabled = false;
          return;
        }
        const res = await api('/api/system/backup/import', {
          method: 'POST', requireOk: true, body: { bundle: json, dryRun: true },
        });
        parsedBundle = json;
        const s = res.summary || {};
        previewEl.hidden = false;
        previewEl.textContent = `검증 통과: UI 설정 ${s.uiPrefsKeys || 0}키 · 그룹 ${s.groupsCount || 0}개 · 스니펫 ${s.snippetsCount || 0}개 · 플레이북 ${s.playbooksCount || 0}개`;
        applyBtn.disabled = false;
      } catch (err) {
        statusEl.textContent = err.message || '백업 파일을 읽을 수 없습니다.';
      }
    };

    root.onclick = async (ev) => {
      const valBtn = ev.target.closest('[data-bk-sess-validate]');
      if (valBtn) {
        const folder = sessFolderEl.value.trim();
        valBtn.disabled = true;
        sessDiagEl.hidden = false;
        sessDiagEl.textContent = '경로를 검증하는 중…';
        try {
          const r = await api('/api/session/backup', {
            method: 'POST', requireOk: true, body: { action: 'validate', folder },
          });
          const writable = r?.writable !== false && r?.ok !== false;
          const freeTxt = fmtBytes(r?.freeBytes);
          const msg = r?.message || r?.error || (writable ? '쓰기 가능한 백업 폴더입니다.' : '이 폴더에 쓸 수 없습니다.');
          sessDiagEl.innerHTML = `<span class="badge ${writable ? 'ok' : 'lim'}">${writable ? '✓ 쓰기 가능' : '✕ 쓰기 불가'}</span>`
            + `${freeTxt ? ` <span class="badge" style="font-variant-numeric:tabular-nums">여유 ${esc(freeTxt)}</span>` : ''}`
            + ` <span style="margin-left:4px">${esc(msg)}</span>`;
        } catch (err) {
          sessDiagEl.innerHTML = `<span class="badge lim">✕ 검증 실패</span> <span style="margin-left:4px">${esc(err?.message || '경로를 확인할 수 없습니다.')}</span>`;
        } finally {
          valBtn.disabled = false;
        }
        return;
      }
      const listBtn = ev.target.closest('[data-bk-sess-list]');
      if (listBtn) {
        const folder = sessFolderEl.value.trim();
        listBtn.disabled = true;
        sessDiagEl.hidden = false;
        sessDiagEl.textContent = '.gz 백업 목록을 조회하는 중…';
        sessPrevEl.hidden = true;
        try {
          const r = await api('/api/session/backup', {
            method: 'POST', requireOk: true, body: { action: 'list', ...(folder ? { folder } : {}) },
          });
          const count = Array.isArray(r) ? r.length : ((r?.backups || r?.items || []).length);
          sessDiagEl.innerHTML = `<span class="badge ok">✓ 목록 조회 완료</span> <span style="font-variant-numeric:tabular-nums">${count}개</span>`;
          renderSessionList(r, folder);
        } catch (err) {
          sessDiagEl.innerHTML = `<span class="badge lim">✕ 목록 실패</span> ${esc(err?.message || '목록을 불러오지 못했습니다.')}`;
        } finally {
          listBtn.disabled = false;
        }
        return;
      }
      const openBtn = ev.target.closest('[data-bk-sess-open]');
      if (openBtn) {
        const name = openBtn.dataset.bkSessOpen;
        const folder = openBtn.dataset.bkSessDir || sessFolderEl.value.trim();
        openBtn.disabled = true;
        sessPrevEl.hidden = false;
        sessPrevEl.textContent = '읽기 전용으로 여는 중…';
        try {
          const r = await api('/api/session/backup', {
            method: 'POST', requireOk: true, body: { action: 'preview', name, ...(folder ? { folder } : {}) },
          });
          const rows = Array.isArray(r?.rows) ? r.rows : [];
          const bodyTxt = rows.length
            ? rows.map((row) => `${row.role === 'user' ? '나' : 'AI'} · ${row.text}`).join('\n\n')
            : (r?.summary || r?.text || '표시할 대화 내용이 없습니다.');
          sessPrevEl.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px">
            <span class="badge c">👁 임시 열기 · 읽기 전용</span>
            <button type="button" class="btn-sm ghost" data-bk-sess-clear>닫기</button>
          </div><div>${esc(bodyTxt)}</div>`;
        } catch (err) {
          sessPrevEl.innerHTML = `<span class="badge lim">✕ 열기 실패</span> ${esc(err?.message || '백업을 열지 못했습니다.')}`;
        } finally {
          openBtn.disabled = false;
        }
        return;
      }
      if (ev.target.closest('[data-bk-sess-clear]')) {
        sessPrevEl.hidden = true;
        sessPrevEl.replaceChildren();
        return;
      }
      const seedBtn = ev.target.closest('[data-bk-sess-seed]');
      if (seedBtn) {
        const name = seedBtn.dataset.bkSessSeed;
        const folder = seedBtn.dataset.bkSessDir || sessFolderEl.value.trim();
        seedBtn.disabled = true;
        sessPrevEl.hidden = false;
        sessPrevEl.textContent = '비파괴 시드 요약을 생성하는 중…';
        try {
          const r = await api('/api/session/backup', {
            method: 'POST', requireOk: true, body: { action: 'seed', name, ...(folder ? { folder } : {}) },
          });
          const promptText = String(r?.seedPrompt || r?.prompt || r?.summary || '');
          const lineageObj = r?.lineage && typeof r.lineage === 'object' ? r.lineage : null;
          const lineageLabel = lineageObj
            ? `${lineageObj.sourceBackup || name}${lineageObj.verifiedSha256 ? ` · ${String(lineageObj.verifiedSha256).slice(0, 8)}` : ''}`
            : (r?.lineage || r?.parentId || name);
          const turnBadge = lineageObj && Number.isFinite(Number(lineageObj.turnCount))
            ? `<span class="badge" style="font-variant-numeric:tabular-nums">대화 ${Number(lineageObj.turnCount)}턴</span>`
            : '';
          sessPrevEl.innerHTML = `<div style="display:flex;flex-direction:column;gap:6px">
            <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
              <span class="badge ok">🌱 비파괴 시드 생성됨</span>
              <span class="badge dormant">원본: ${esc(lineageLabel)}</span>
              ${turnBadge}
            </div>
            <div style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(promptText || '요약 텍스트가 비어 있습니다.')}</div>
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <button type="button" class="btn-sm primary" data-bk-seed-copy>시드 프롬프트 복사</button>
              <button type="button" class="btn-sm ghost" data-bk-seed-insert>입력창에 넣기</button>
            </div>
          </div>`;
          const copyBtn = $('[data-bk-seed-copy]', sessPrevEl);
          const insertBtn = $('[data-bk-seed-insert]', sessPrevEl);
          if (copyBtn) {
            copyBtn.onclick = () => {
              if (typeof window.copyText === 'function') void window.copyText(promptText, copyBtn);
              else navigator.clipboard?.writeText(promptText).then(() => toast('시드 프롬프트를 복사했습니다.'));
            };
          }
          if (insertBtn) {
            insertBtn.onclick = () => {
              const target = document.querySelector('#chatInput, [data-chat-input], textarea[name="prompt"]');
              if (!target) { toast('현재 열린 대화 입력창이 없습니다. 복사해서 새 세션에 붙여넣으세요.'); return; }
              target.value = target.value ? `${target.value}\n\n${promptText}` : promptText;
              target.dispatchEvent(new Event('input', { bubbles: true }));
              target.focus();
              toast('시드 프롬프트를 입력창에 넣었습니다.');
            };
          }
        } catch (err) {
          sessPrevEl.innerHTML = `<span class="badge lim">✕ 시드 실패</span> ${esc(err?.message || '시드 요약을 만들지 못했습니다.')}`;
        } finally {
          seedBtn.disabled = false;
        }
        return;
      }
      const gdriveBtn = ev.target.closest('[data-bk-gdrive]');
      if (gdriveBtn) {
        gdriveBtn.disabled = true;
        statusEl.textContent = 'Google Drive 백업을 준비하는 중…';
        try {
          const r = await api('/api/session/backup', {
            method: 'POST', requireOk: true, body: { action: 'gdrive', folder: sessFolderEl.value.trim() },
          });
          statusEl.textContent = r?.message || 'Google Drive 백업을 완료했습니다.';
          toast('Google Drive 백업을 완료했습니다.');
        } catch (err) {
          statusEl.textContent = err?.message || 'Google Drive 백업에 실패했습니다.';
        } finally {
          gdriveBtn.disabled = false;
        }
        return;
      }
      const layoutButton = ev.target.closest('[data-bk-layout]');
      if (layoutButton) {
        layoutButton.disabled = true;
        try {
          const desktopLayout = {};
          for (const key of ['ach-show-proj-terms','ach-term-group','ach-matrix-speed','ach-font','ach-side-width','ach-side-collapsed','ach-side-branches',
            'ccd.dockCollapsed','ccd.tuiKeysOpen','ach.chatLiveScreen','ach-term-tab','ach.sidechat.width.v1',
            'ach.chatPvPct.v1','hub.side.allApps','hub.side.appsFolded','hub.side.allFavs','ach.dockOrder.v1',
            'ach.dockSizes.v1','ach.dockOpen.term.v1','ach.dockOpen.recent.v1','ach.dockOpen.term.v1:compact',
            'ach.dockOpen.recent.v1:compact']) {
            const value = localStorage.getItem(key);
            if (value !== null) desktopLayout[key] = value;
          }
          const body = {desktopLayout};
          for (const key of ['theme','style','matrixRain','neuralMode','neuralFlow','motion','vfx','navEffect','alertCue']) {
            const value = localStorage.getItem('ach-'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()));
            if (value !== null) body[key] = value;
          }
          const res = await api('/api/ui-prefs',{method:'POST',requireOk:true,body});
          if (!res.prefs?.layoutSavedAt) {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([JSON.stringify({hubLayout:1,...body})],{type:'application/json'}));
            a.download = 'hub-layout.json';
            a.click();
            setTimeout(()=>URL.revokeObjectURL(a.href),30000);
            statusEl.textContent = '구버전 서버입니다. 다운로드한 hub-layout.json을 설치본의 백업 파일 가져오기에서 선택하세요.';
            return;
          }
          statusEl.textContent = '화면 배치를 저장했습니다. 설치본에서 데이터 가져오기를 선택하세요.';
        } catch (err) { statusEl.textContent = err.message; }
        finally { layoutButton.disabled = false; }
        return;
      }
      if (ev.target.closest('[data-bk-export]')) {
        const url = typeof hubAuthUrl === 'function' ? hubAuthUrl('/api/system/backup/export') : '/api/system/backup/export';
        const a = document.createElement('a');
        a.href = url;
        a.download = '';
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast('설정 백업 JSON 다운로드를 시작했습니다.');
        return;
      }
      if (ev.target.closest('[data-bk-apply]') && parsedBundle) {
        applyBtn.disabled = true;
        try {
          if (parsedBundle.hubLayout === 1) {
            const body = {desktopLayout:parsedBundle.desktopLayout};
            for (const k of ['theme','style','matrixRain','neuralMode','neuralFlow','motion','vfx','navEffect','alertCue'])
              if (typeof parsedBundle[k] === 'string') body[k] = parsedBundle[k];
            const r = await api('/api/ui-prefs',{method:'POST',requireOk:true,body});
            if (!r.prefs?.layoutSavedAt) throw Error('새 설치본에서 적용하세요.');
            statusEl.textContent = '화면 설정 저장 완료. 작성 중인 내용을 저장한 뒤 새로고침하세요.';
            return;
          }
          const res = await api('/api/system/backup/import', {
            method: 'POST', requireOk: true, body: { bundle: parsedBundle, dryRun: false },
          });
          const s = res.summary || {};
          statusEl.textContent = `가져오기 완료: UI 설정 ${s.uiPrefsKeys || 0}키 · 그룹 ${s.groupsCount || 0}개 · 스니펫 ${s.snippetsCount || 0}개 · 플레이북 ${s.playbooksCount || 0}개`;
          toast('설정을 복원했습니다. 화면을 새로고침하면 모두 반영됩니다.');
          parsedBundle = null;
        } catch (err) {
          statusEl.textContent = err.message || '복원 실패';
          applyBtn.disabled = false;
        }
      }
    };
  }

  window.openSettingsBackupDrawer = openSettingsBackupDrawer;
})();
