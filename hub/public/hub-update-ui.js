'use strict';

(function initHubUpdateUI() {
  const hEsc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let latestData = null;
  let toastShownFor = '';
  let pollTimer = null;
  let reconnecting = false;

  async function reqJson(url, opts = {}) {
    if (typeof window.api === 'function') {
      return window.api(url, { requireOk: true, ...opts });
    }
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { data, status: res.status });
    return data;
  }

  function syncBannerState(data) {
    const model = typeof state === 'object' ? state : window.state;
    if (!model) return;
    model.hubUpdateAvailable = data?.pending && data?.available ? data.available : null;
    if (data?.local?.version) {
      model.hubDisplayVersion = 'v' + data.local.version;
      for (const label of document.querySelectorAll('[data-hub-version]')) {
        label.textContent = model.hubDisplayVersion;
      }
    }
    window.paintBrandStatus?.();
  }

  function renderStickyNote(note) {
    const existing = document.getElementById('hubUpdateStickyNote');
    if (!note) {
      existing?.remove();
      return;
    }
    if (existing && existing.dataset.version === note.version && existing.dataset.at === note.updatedAt) return;
    existing?.remove();

    const el = document.createElement('aside');
    el.id = 'hubUpdateStickyNote';
    el.className = 'hub-sticky-note';
    el.dataset.version = note.version || '';
    el.dataset.at = note.updatedAt || '';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', '업데이트 완료 메모');

    const titleText = note.name && note.name !== note.version ? `${note.version} · ${note.name}` : note.version;
    const bodyText = (note.notes || '').trim() || '최신 버전으로 업데이트되었습니다.';

    el.innerHTML = `
      <div class="hub-sticky-hd">
        <span class="hub-sticky-pin" aria-hidden="true">${window.UI_ICO.pin}</span>
        <div class="hub-sticky-title">
          <strong>업데이트 완료 · ${hEsc(titleText)}</strong>
          ${note.previousVersion ? `<span class="ums">${hEsc(note.previousVersion)} → ${hEsc(note.version)}</span>` : ''}
        </div>
        <button type="button" class="ghost icon-btn btn-sm" data-dismiss-note aria-label="메모 닫기" title="닫기">${window.UI_ICO.close}</button>
      </div>
      <div class="hub-sticky-body">${hEsc(bodyText)}</div>
      ${note.versionMismatch ? `<p class="ums hub-sticky-stash" style="color:var(--warn)">허브(${hEsc(note.versionMismatch.hub)})와 데스크톱 앱(${hEsc(note.versionMismatch.desktop)}) 버전이 다릅니다.${note.desktopAsset?.url ? ` <a href="${hEsc(note.desktopAsset.url)}" target="_blank" rel="noopener noreferrer">데스크톱 설치본 받기 ↗</a>` : ''}</p>` : ''}
      ${note.detachedHead ? '<p class="ums hub-sticky-stash">참고: 현재 <code>detached HEAD</code> 상태입니다.</p>' : ''}
      ${note.stashed ? '<p class="ums hub-sticky-stash">로컬 수정사항은 <code>git stash</code>에 임시 보관되었습니다.</p>' : ''}
      <div class="hub-sticky-ft">
        ${note.url ? `<a href="${hEsc(note.url)}" target="_blank" rel="noopener noreferrer" class="ums">릴리즈 노트 원문 ↗</a>` : '<span></span>'}
        <button type="button" class="btn-sm primary" data-dismiss-note>확인</button>
      </div>
    `;

    const dismiss = async () => {
      el.remove();
      if (latestData) latestData.postUpdateNote = null;
      await reqJson('/api/system/update/dismiss-note', { method: 'POST' }).catch(() => {});
    };

    el.querySelectorAll('[data-dismiss-note]').forEach((btn) => {
      btn.onclick = dismiss;
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') void dismiss();
    });

    document.body.appendChild(el);
  }

  function startReconnectPoll() {
    if (reconnecting) return;
    reconnecting = true;
    let tries = 0;
    const tick = async () => {
      tries++;
      try {
        const data = await reqJson('/api/system/update');
        if (data?.local && data.progress?.phase === 'idle') {
          location.reload();
          return;
        }
      } catch { /* server is restarting */ }
      if (tries < 75) setTimeout(tick, 800);
      else reconnecting = false;
    };
    setTimeout(tick, 1200);
  }

  async function refreshUpdateState({ notify = false } = {}) {
    try {
      const data = await reqJson('/api/system/update');
      latestData = data;
      syncBannerState(data);
      renderStickyNote(data.postUpdateNote);

      if (notify && data.pending && data.available && toastShownFor !== data.available.version) {
        toastShownFor = data.available.version;
        if (typeof window.toast === 'function') {
          window.toast(`허브 새 버전 ${data.available.tag}이 있습니다.`, 6500, 'default', {
            label: '업데이트 보기',
            onClick: () => window.select?.({ kind: 'appearance', focusSection: 'hub-update' }),
          });
        }
      }
      return data;
    } catch {
      return latestData;
    }
  }

  function mountHubUpdateSettings(slot, badgeEl) {
    if (!slot) return;
    let stashChecked = false;

    const paint = (data) => {
      if (!slot.isConnected) return;
      if (!data) {
        slot.innerHTML = '<p class="ums" style="margin:0">버전 정보를 불러올 수 없습니다.</p>';
        if (badgeEl) badgeEl.textContent = '확인 필요';
        return;
      }
      const { local = {}, available, policy = 'ask', skip, checkedAt, error, progress = {}, rollback, preflight = {} } = data;

      if (badgeEl) {
        if (progress.active) {
          badgeEl.className = 'badge warn';
          badgeEl.textContent = '업데이트 중…';
        } else if (available) {
          badgeEl.className = 'badge ok';
          badgeEl.textContent = `새 버전 ${available.tag}`;
        } else {
          badgeEl.className = 'badge';
          badgeEl.textContent = local.displayVersion || '최신';
        }
      }

      const checkedStr = checkedAt ? new Date(checkedAt).toLocaleString() : '확인 기록 없음';
      const dirtyCount = preflight.dirtyFiles?.length || 0;
      const atRiskCount = preflight.atRisk?.length || 0;
      const isSkipped = Boolean(available && skip === available.version);

      slot.innerHTML = `
        <div class="hub-upd-meta">
          <div>
            <strong>현재 버전 ${hEsc(local.displayVersion || '알 수 없음')}</strong>
            <span class="ums">${[local.branch, local.commit, local.repo].filter(Boolean).map(hEsc).join(' · ')}</span>
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
            <select id="hubUpdPolicy" aria-label="업데이트 알림 정책">
              <option value="ask"${policy === 'ask' ? ' selected' : ''}>새 버전 알림</option>
              <option value="auto"${policy === 'auto' ? ' selected' : ''}>자동 업데이트</option>
              <option value="off"${policy === 'off' ? ' selected' : ''}>업데이트 안 함</option>
            </select>
            <button type="button" class="btn-sm" id="hubUpdCheckBtn"${progress.active ? ' disabled' : ''}>지금 확인</button>
          </div>
        </div>
        <p class="ums" style="margin:0">마지막 확인: ${hEsc(checkedStr)}${error ? ` · <span style="color:var(--danger)">${hEsc(error)}</span>` : ''}</p>
        ${local.versionMismatch ? `<p class="ums" style="color:var(--warn);margin:0">⚠ 허브(${hEsc(local.versionMismatch.hub)})와 데스크톱 앱(${hEsc(local.versionMismatch.desktop)}) 버전이 다릅니다. 데스크톱 앱 재빌드 또는 릴리즈 설치가 필요할 수 있습니다.</p>` : ''}

        ${progress.active || progress.phase === 'done' || progress.phase === 'error' ? `
          <div class="hub-upd-progress" role="status" aria-live="polite">
            <div class="row" style="justify-content:space-between;align-items:center">
              <strong>${hEsc(progress.message || '진행 중…')}</strong>
              <span class="ums">${Number(progress.percent || 0)}%</span>
            </div>
            <div class="hub-upd-bar"><span style="width:${Math.max(0, Math.min(100, Number(progress.percent || 0)))}%"></span></div>
            ${progress.error ? `<p class="ums" style="color:var(--danger);margin:4px 0 0">${hEsc(progress.error)}</p>` : ''}
          </div>
        ` : ''}

        ${available ? `
          <div class="hub-upd-card">
            <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div>
                <strong>${hEsc(available.name || available.tag)}</strong>
                <span class="ums"> (${hEsc(local.displayVersion)} → ${hEsc(available.tag)})${isSkipped ? ' · 건너뜀' : ''}</span>
              </div>
              ${available.url ? `<a href="${hEsc(available.url)}" target="_blank" rel="noopener noreferrer" class="ums">릴리즈 보기 ↗</a>` : ''}
            </div>
            ${available.notes ? `<div class="hub-upd-notes">${hEsc(available.notes)}</div>` : ''}

            <div class="hub-upd-preflight ums">
              <span>• 실행 중 터미널 ${Number(preflight.runningTerms || 0)}개 (${preflight.ptySurvives ? '재시작 시 유지됨' : '재시작 시 종료 주의'})</span>
              ${preflight.branchWarning ? `<span style="color:var(--warn)">• ${hEsc(preflight.branchWarning)}</span>` : ''}
              ${atRiskCount ? `<span style="color:var(--warn)">• 위험 GPU 작업 ${atRiskCount}개 실행 중</span>` : ''}
              ${dirtyCount ? `<span style="color:var(--warn)">• 로컬 수정 파일 ${dirtyCount}개 감지됨</span>` : ''}
            </div>

            ${dirtyCount ? `
              <details class="hub-upd-dirty">
                <summary class="ums">수정된 파일 목록 (${dirtyCount}개)</summary>
                <pre>${hEsc(preflight.dirtyFiles.join('\n'))}</pre>
              </details>
              <label class="row" style="gap:6px;align-items:center;font-size:12px">
                <input type="checkbox" id="hubUpdStash"${stashChecked ? ' checked' : ''}>
                로컬 수정사항 임시 보관(<code>git stash</code>) 후 업데이트
              </label>
            ` : ''}

            <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
              <button type="button" class="btn-sm primary" id="hubUpdApplyBtn"${progress.active || !preflight.isGitRepo ? ' disabled' : ''}>지금 업데이트</button>
              <button type="button" class="btn-sm" id="hubUpdSkipBtn"${progress.active ? ' disabled' : ''}>${isSkipped ? '건너뛰기 해제' : '이 버전 건너뛰기'}</button>
              ${!data.capabilities?.cachedOnly && !preflight.isGitRepo ? '<span class="ums">Git 저장소가 아니어서 자동 설치를 지원하지 않습니다.</span>' : ''}
            </div>
          </div>
        ` : (!data.capabilities?.cachedOnly && !error && !progress.active ? '<p class="ums" style="margin:0">현재 최신 릴리즈를 사용 중입니다.</p>' : '')}

        ${rollback?.commit ? `
          <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:4px;border-top:1px solid var(--line)">
            <span class="ums">직전 버전: ${hEsc(rollback.version || rollback.commit.slice(0, 7))}</span>
            <button type="button" class="btn-sm" id="hubUpdRollbackBtn"${progress.active ? ' disabled' : ''}>이전 버전으로 되돌리기</button>
          </div>
        ` : ''}
      `;

      if (data.capabilities?.cachedOnly) {
        const hint = document.createElement('p');
        hint.className = 'ums';
        hint.textContent = '마지막으로 저장된 기록입니다. 이 서버에서는 새 버전을 조회하거나 설치할 수 없습니다.';
        slot.querySelector('.hub-upd-meta')?.after(hint);
        for (const el of slot.querySelectorAll('#hubUpdCheckBtn, #hubUpdApplyBtn, #hubUpdRollbackBtn')) el.hidden = true;
      }
      if (data.capabilities?.preferences === false) {
        for (const el of slot.querySelectorAll('#hubUpdPolicy, #hubUpdSkipBtn')) el.disabled = true;
      }
      const policySel = slot.querySelector('#hubUpdPolicy');
      if (policySel) {
        policySel.onchange = async () => {
          try {
            const next = await reqJson('/api/system/update/policy', { method: 'POST', body: { policy: policySel.value } });
            latestData = { ...latestData, ...next };
            syncBannerState(latestData);
            window.toast?.('업데이트 알림 설정을 저장했습니다.');
          } catch (e) {
            checkBtn.disabled = false;
            checkBtn.textContent = '지금 확인';
            window.toast?.(e.message, 4000, 'danger');
          }
        };
      }

      const checkBtn = slot.querySelector('#hubUpdCheckBtn');
      if (checkBtn) {
        checkBtn.onclick = async () => {
          checkBtn.disabled = true;
          checkBtn.textContent = '확인 중…';
          try {
            const next = await reqJson('/api/system/update/check', { method: 'POST' });
            latestData = next;
            syncBannerState(next);
            paint(next);
            if (!next.error) {
              window.toast?.(next.available ? `새 버전 ${next.available.tag}을 찾았습니다.` : '최신 버전입니다.');
            }
          } catch (e) {
            checkBtn.disabled = false;
            checkBtn.textContent = '지금 확인';
            window.toast?.(e.message, 4000, 'danger');
          }
        };
      }

      const stashBox = slot.querySelector('#hubUpdStash');
      if (stashBox) {
        stashBox.onchange = () => { stashChecked = stashBox.checked; };
      }

      const skipBtn = slot.querySelector('#hubUpdSkipBtn');
      if (skipBtn && available) {
        skipBtn.onclick = async () => {
          try {
            const next = await reqJson('/api/system/update/policy', {
              method: 'POST',
              body: { skip: !isSkipped },
            });
            latestData = { ...latestData, ...next };
            syncBannerState(latestData);
            paint(latestData);
          } catch (e) {
            checkBtn.disabled = false;
            checkBtn.textContent = '지금 확인';
            window.toast?.(e.message, 4000, 'danger');
          }
        };
      }

      const applyBtn = slot.querySelector('#hubUpdApplyBtn');
      if (applyBtn) {
        applyBtn.onclick = async () => {
          if (dirtyCount > 0 && !stashBox?.checked) {
            stashBox?.focus();
            window.toast?.('로컬 수정 파일이 있습니다. "git stash 후 업데이트"를 체크한 뒤 다시 눌러주세요.', 5000, 'danger');
            return;
          }
          if (atRiskCount && !await confirmHubMessage(`실행 중인 GPU 작업 ${atRiskCount}개가 중단될 수 있습니다. 계속 업데이트할까요?`)) return;
          applyBtn.disabled = true;
          applyBtn.textContent = '시작 중…';
          try {
            await reqJson('/api/system/update/apply', {
              method: 'POST',
              body: { stash: Boolean(stashBox?.checked), force: atRiskCount > 0 },
            });
            beginProgressPoll();
          } catch (e) {
            applyBtn.disabled = false;
            applyBtn.textContent = '지금 업데이트';
            window.toast?.(e.message, 5000, 'danger');
          }
        };
      }

      const rbBtn = slot.querySelector('#hubUpdRollbackBtn');
      if (rbBtn && rollback) {
        rbBtn.onclick = async () => {
          if (!await confirmHubMessage(`이전 버전(${rollback.version || rollback.commit.slice(0, 7)})으로 되돌리고 서버를 재시작할까요?`)) return;
          try {
            await reqJson('/api/system/update/rollback', { method: 'POST' });
            beginProgressPoll();
          } catch (e) {
            window.toast?.(e.message, 5000, 'danger');
          }
        };
      }
    };

    const beginProgressPoll = () => {
      clearInterval(pollTimer);
      const step = async () => {
        try {
          const data = await reqJson('/api/system/update');
          latestData = data;
          paint(data);
          if (data.progress?.phase === 'restarting' || data.progress?.phase === 'done') {
            clearInterval(pollTimer);
            startReconnectPoll();
          } else if (!data.progress?.active) {
            clearInterval(pollTimer);
          }
        } catch {
          clearInterval(pollTimer);
          startReconnectPoll();
        }
      };
      void step();
      pollTimer = setInterval(step, 600);
    };

    void refreshUpdateState().then((d) => {
      paint(d);
      if (d?.progress?.active) beginProgressPoll();
    });
  }

  window.mountHubUpdateSettings = mountHubUpdateSettings;
  window.refreshHubUpdateState = refreshUpdateState;

  setTimeout(() => { void refreshUpdateState({ notify: true }); }, 2500);
  setInterval(() => { void refreshUpdateState({ notify: true }); }, 10 * 60e3);
})();
