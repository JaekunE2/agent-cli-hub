'use strict';

(function initHubUpdateUI() {
  const hEsc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let latestData = null;
  let toastShownFor = '';
  let pollTimer = null, generation = 0;
  function cancelPoll() {
    generation++;
    clearTimeout(pollTimer);
  }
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

  // Coalesce concurrent reads. A new action still needs a fresh response after the old read.
  let stateRead, policyWrite;
  function readUpdate() {
    if (stateRead?.generation === generation) return stateRead.promise;
    const pending = { generation };
    const get = async () => {
      if (policyWrite) await policyWrite.catch(() => {});
      return pending.generation === generation ? reqJson('/api/system/update') : latestData;
    };
    const result = stateRead ? stateRead.promise.then(get, get) : get();
    pending.promise = result.finally(() => {
      if (stateRead === pending) stateRead = null;
    });
    stateRead = pending;
    return pending.promise;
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
        const data = await readUpdate();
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
    const request = generation;
    try {
      const data = await readUpdate();
      if (request !== generation) return latestData;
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

  function fmtBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n < 0) return '';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function resolveUpdateState(data) {
    const progress = data?.progress || {};
    if (data?.recoveryRequired) return { key: 'recovery', cls: 'badge warn', icon: '↶', text: '복구 필요' };
    if (progress.phase === 'error' || Boolean(data?.error)) {
      return { key: 'error', cls: 'badge lim', icon: '✕', text: '오류' };
    }
    if (progress.active && progress.phase !== 'restarting') {
      return { key: 'downloading', cls: 'badge warn', icon: '↓', text: '다운로드 중' };
    }
    if (data?.restartPending || progress.phase === 'restarting') {
      return { key: 'restart', cls: 'badge warn', icon: '↻', text: '재시작 대기' };
    }
    if (data?.available) {
      return { key: 'available', cls: 'badge ok', icon: '↑', text: '업데이트 가능' };
    }
    if (!data?.checkedAt) return { key: 'unchecked', cls: 'badge', icon: '○', text: '확인 전' };
    return { key: 'latest', cls: 'badge', icon: '✓', text: '최신' };
  }

  function summarizeNotes(notes) {
    const clean = String(notes || '').trim();
    if (!clean) return { summary: '', full: '', collapsible: false };
    const firstLine = clean.split(/\r?\n/).find((l) => l.trim())?.trim() || clean;
    const summary = firstLine.length > 140 ? `${firstLine.slice(0, 140)}…` : firstLine;
    return { summary, full: clean, collapsible: clean.length > 220 };
  }

  function renderAssetHTML(asset, local) {
    if (!asset || typeof asset !== 'object') return '';
    const name = asset.name || asset.filename || asset.file || '';
    const digest = String(asset.sha256 || asset.checksum || '');
    const sha = /^[a-f0-9]{64}$/i.test(digest) ? digest.toLowerCase() : '';
    const sizeTxt = fmtBytes(asset.size ?? asset.bytes);
    const label = /\.(exe|msi)$/i.test(name) ? '설치 파일' : '업데이트 패키지';
    if (!name && !sha && !sizeTxt) return '';
    const shortSha = sha.length > 20 ? `${sha.slice(0, 12)}…${sha.slice(-8)}` : sha;
    return `<div class="hub-upd-asset" data-upd-size="${Number(asset.size ?? asset.bytes) || 0}" style="display:flex;flex-direction:column;gap:4px;padding:8px 10px;border-radius:8px;background:var(--panel);border:1px solid var(--line);font-size:12px">
      <div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <strong>${label}</strong>
        ${sizeTxt ? `<span class="badge" style="font-variant-numeric:tabular-nums">${hEsc(sizeTxt)}</span>` : ''}
      </div>
      ${name ? `<div class="ums" style="margin:0;overflow-wrap:anywhere">파일: <code>${hEsc(name)}</code></div>` : ''}
      ${sha ? `<div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <span class="ums" style="margin:0;overflow-wrap:anywhere">SHA-256: <code title="${hEsc(sha)}">${hEsc(shortSha)}</code></span>
        <button type="button" class="btn-sm ghost" data-hub-upd-copy-sha="${hEsc(sha)}">해시 복사</button>
        ${local && window.crypto?.subtle ? `
          <button type="button" class="btn-sm" data-upd-verify>받은 파일 검증</button>
          <input type="file" data-upd-file hidden>
          <output class="ums" data-upd-result aria-live="polite">이 기기에서만 해시를 비교합니다.</output>` : ''}
      </div>` : '<span class="ums">공개된 파일 해시가 없습니다.</span>'}
    </div>`;
  }

  function mountFileCheck(slot) {
    const size = Number(slot.dataset.updSize);
    const verify = slot.querySelector('[data-upd-verify]');
    if (!verify) return;
    const input = slot.querySelector('[data-upd-file]');
    const out = slot.querySelector('[data-upd-result]');
    const expected = slot.querySelector('[data-hub-upd-copy-sha]').dataset.hubUpdCopySha;
    verify.onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files[0];
      if (!file || verify.disabled) return;
      input.value = '';
      verify.disabled = true;
      out.textContent = '해시 확인 중…';
      try {
        if (size > 0 && file.size !== size) {
          out.textContent = '파일 크기가 다릅니다. 설치를 중단하세요.';
          return;
        }
        if (file.size > 256 * 1024 * 1024) {
          out.textContent = '256MB를 초과하는 파일은 해시를 복사해 별도로 확인하세요.';
          return;
        }
        const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        const actual = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
        out.textContent = actual === expected ? '파일 해시 일치 · 수동 설치 대기' : '파일 해시 불일치 · 설치를 중단하세요.';
      } catch {
        out.textContent = '파일을 확인하지 못했습니다. 다시 선택하세요.';
      } finally {
        verify.disabled = false;
      }
    };
  }

  function renderAuditHTML(audit) {
    if (!audit || typeof audit !== 'object' || audit.scope === 'update-state') return '';
    if (audit.scope === 'release-metadata') {
      return '<p class="ums" data-update-audit>릴리스 정보를 조회했습니다. 내려받은 파일은 별도로 검증하세요.</p>';
    }
    if (audit.scope === 'git-worktree') {
      const label = audit.stage === 'rollback' ? '소스 복구' : '소스 적용';
      const checked = audit.sourceVerified === true ? '대상 커밋 일치' : '대상 커밋 미확인';
      return `<p class="ums" data-update-audit>${label} · ${checked}
        <br><code>${hEsc(audit.beforeCommit)} → ${hEsc(audit.afterCommit)}</code>
        ${Number.isInteger(audit.changedFiles) ? ' · 변경 파일 ' + audit.changedFiles + '개' : ''}</p>`;
    }
    const statusOf = (part) => {
      if (!part) return null;
      const raw = String(part.status || (part.ok === false ? 'fail' : part.warning ? 'warn' : part.ok === true ? 'ok' : '')).toLowerCase();
      if (raw === 'fail' || raw === 'error') return { cls: 'badge lim', icon: '✕', text: '실패' };
      if (raw === 'warn' || raw === 'warning') return { cls: 'badge warn', icon: '△', text: '경고' };
      if (['ok','pass','passed'].includes(raw)) return { cls: 'badge ok', icon: '✓', text: '통과' };
      return { cls: 'badge', icon: '○', text: '미확인' };
    };
    const pre = audit.pre || audit.before || null;
    const post = audit.post || audit.after || null;
    const overall = statusOf(audit);
    const items = [
      ...(Array.isArray(audit.checks) ? audit.checks : []),
      ...(Array.isArray(pre?.checks) ? pre.checks.map((c) => ({ ...c, stage: '사전' })) : []),
      ...(Array.isArray(post?.checks) ? post.checks.map((c) => ({ ...c, stage: '사후' })) : []),
    ];
    const summaryText = audit.summary || audit.message || (items.length ? `점검 항목 ${items.length}건` : '');
    return `<details class="hub-upd-dirty" style="padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--panel)">
      <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;font-weight:600">
        <span>업데이트 전/후 감사 (I4)</span>
        <span class="row" style="gap:4px;flex-wrap:wrap">
          ${pre ? `<span class="${statusOf(pre).cls}">${statusOf(pre).icon} 사전 ${statusOf(pre).text}</span>` : ''}
          ${post ? `<span class="${statusOf(post).cls}">${statusOf(post).icon} 사후 ${statusOf(post).text}</span>` : ''}
          ${!pre && !post && overall ? `<span class="${overall.cls}">${overall.icon} ${overall.text}</span>` : ''}
        </span>
      </summary>
      <div style="margin-top:6px;display:flex;flex-direction:column;gap:4px">
        ${summaryText ? `<div class="ums" style="margin:0">${hEsc(summaryText)}</div>` : ''}
        ${audit.checkedAt ? `<div class="ums" style="margin:0">시각: ${hEsc(new Date(audit.checkedAt).toLocaleString())}</div>` : ''}
        ${items.length ? `<ul style="margin:4px 0 0;padding-left:18px;font-size:12px;display:flex;flex-direction:column;gap:2px">${items.map((c) => {
          const label = typeof c === 'string' ? c : (c.name || c.label || c.id || '항목');
          const detail = typeof c === 'object' ? (c.detail || c.message || '') : '';
          const ok = typeof c === 'string' ? true : (c.ok !== false && c.status !== 'fail');
          const prefix = typeof c === 'object' && c.stage ? `[${c.stage}] ` : '';
          return `<li>${ok ? '✓' : '✕'} ${hEsc(prefix + label)}${detail ? ` — <span class="ums">${hEsc(detail)}</span>` : ''}</li>`;
        }).join('')}</ul>` : ''}
      </div>
    </details>`;
  }

  function mountHubUpdateSettings(slot, badgeEl) {
    if (!slot) return;
    cancelPoll();
    let stashChecked = false;

    const paint = (data) => {
      if (!slot.isConnected) return;
      if (!data) {
        slot.innerHTML = '<p class="ums" style="margin:0">버전 정보를 불러올 수 없습니다.</p>';
        if (badgeEl) {
          badgeEl.className = 'badge lim';
          badgeEl.textContent = '✕ 오류';
        }
        return;
      }
      const { local = {}, available, policy = 'ask', skip, checkedAt, error, progress = {}, rollback, preflight = {}, restartPending = false, audit = null } = data;
      const updateState = resolveUpdateState(data);
      const assetInfo = data.updateAsset || available?.updateAsset || available?.desktopAsset || available?.asset || null;
      const assets = [assetInfo];
      if (!preflight.isGitRepo && available?.desktopAsset?.name && available.desktopAsset.name !== assetInfo?.name) {
        assets.push(available.desktopAsset);
      }
      const assetHtml = assets.map(asset => renderAssetHTML(asset, !data.capabilities?.cachedOnly)).join('');

      if (badgeEl) {
        badgeEl.className = updateState.cls;
        badgeEl.textContent = updateState.key === 'available' && available?.tag
          ? `${updateState.icon} ${updateState.text} · ${available.tag}`
          : `${updateState.icon} ${updateState.text}`;
      }

      const checkedStr = checkedAt ? new Date(checkedAt).toLocaleString() : '확인 기록 없음';
      const dirtyCount = preflight.dirtyFiles?.length || 0;
      const atRiskCount = preflight.atRisk?.length || 0;
      const isSkipped = Boolean(available && skip === available.version);
      const noteInfo = summarizeNotes(available?.notes);
      const hasFailure = data.recoveryRequired || progress.phase === 'error' || Boolean(error);

      slot.innerHTML = `
        <div class="hub-upd-meta">
          <div>
            <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">
              <strong>현재 버전 ${hEsc(local.displayVersion || '알 수 없음')}</strong>
              <span class="${updateState.cls}">${updateState.icon} ${updateState.text}</span>
            </div>
            <span class="ums">${[local.branch, local.commit, local.repo].filter(Boolean).map(hEsc).join(' · ')}</span>
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
            <select id="hubUpdPolicy" aria-label="업데이트 알림 정책">
              <option value="ask"${policy === 'ask' ? ' selected' : ''}>새 버전 알림</option>
              <option value="auto"${policy === 'auto' ? ' selected' : ''}${!preflight.isGitRepo ? ' disabled' : ''}>자동 업데이트</option>
              <option value="off"${policy === 'off' ? ' selected' : ''}>업데이트 안 함</option>
            </select>
            <button type="button" class="btn-sm" id="hubUpdCheckBtn"${progress.active ? ' disabled' : ''}>지금 확인</button>
          </div>
        </div>
        <p class="ums" style="margin:0">마지막 확인: ${hEsc(checkedStr)}${error ? ` · <span style="color:var(--danger)">${hEsc(error)}</span>` : ''}</p>
        ${restartPending ? `<div role="alert" style="display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border-radius:8px;border:1px solid color-mix(in srgb,var(--warn) 42%,var(--line));background:color-mix(in srgb,var(--warn) 12%,var(--panel));font-size:12.5px">
          <span aria-hidden="true">↻</span>
          <div><strong>재시작 필요 — 디스크와 실행 바이너리가 다릅니다</strong><div class="ums" style="margin-top:2px">허브를 재시작하면 새 버전이 적용됩니다. 실행 중인 작업 저장 후 재시작하세요.</div></div>
        </div>` : ''}
        ${local.versionMismatch ? `<p class="ums" style="color:var(--warn);margin:0">⚠ 허브(${hEsc(local.versionMismatch.hub)})와 데스크톱 앱(${hEsc(local.versionMismatch.desktop)}) 버전이 다릅니다. 데스크톱 앱 재빌드 또는 릴리즈 설치가 필요할 수 있습니다.</p>` : ''}

        ${progress.active || progress.phase === 'done' || progress.phase === 'error' ? `
          <div class="hub-upd-progress" role="status" aria-live="polite">
            <div class="row" style="justify-content:space-between;align-items:center">
              <strong>${hEsc(progress.message || '진행 중…')}</strong>
              <span class="ums" style="font-variant-numeric:tabular-nums">${Number(progress.percent || 0)}%</span>
            </div>
            <div class="hub-upd-bar"><span style="width:${Math.max(0, Math.min(100, Number(progress.percent || 0)))}%"></span></div>
            ${progress.error ? `<p class="ums" style="color:var(--danger);margin:4px 0 0">${hEsc(progress.error)}</p>` : ''}
          </div>
        ` : ''}

        ${hasFailure ? `<div role="alert" style="display:flex;flex-direction:column;gap:4px;padding:8px 10px;border-radius:8px;border:1px solid color-mix(in srgb,var(--danger) 40%,var(--line));background:color-mix(in srgb,var(--danger) 8%,var(--panel));font-size:12px">
          <strong>${data.recoveryRequired ? '업데이트가 중단되었습니다. 복구할 버전을 확인하세요.' : '업데이트 오류 · 복구 안내'}</strong>
          <span class="ums" style="margin:0">${rollback?.commit
            ? `<b>이전 버전으로 되돌리기</b>를 누르면 변경 이력을 확인한 뒤 ${hEsc(rollback.version || rollback.commit.slice(0, 7))} 소스로 복구합니다. 이후 편집한 파일이나 새 커밋이 있으면 중단합니다.`
            : '실행 바이너리나 저장소 상태를 무결성 검사에서 확인한 뒤, 네트워크/권한 문제를 해결하고 다시 시도하세요.'}</span>
          ${dirtyCount ? '<span class="ums" style="margin:0">로컬 수정 파일이 있다면 <code>git stash list</code>로 임시 보관본을 확인하세요.</span>' : ''}
        </div>` : ''}

        ${available ? `
          <div class="hub-upd-card">
            <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div>
                <strong>${hEsc(available.name || available.tag)}</strong>
                <span class="ums" style="font-variant-numeric:tabular-nums"> (${hEsc(local.displayVersion)} → ${hEsc(available.tag)})${isSkipped ? ' · 건너뜀' : ''}</span>
              </div>
              ${available.url ? `<a href="${hEsc(available.url)}" target="_blank" rel="noopener noreferrer" class="ums">릴리즈 보기 ↗</a>` : ''}
            </div>
            ${noteInfo.summary ? (noteInfo.collapsible
              ? `<div class="ums" style="margin:0;color:var(--text)">${hEsc(noteInfo.summary)}</div>
                 <details class="hub-upd-dirty"><summary class="ums" style="cursor:pointer">릴리즈 노트 전체 보기</summary><div class="hub-upd-notes" style="margin-top:6px">${hEsc(noteInfo.full)}</div></details>`
              : `<div class="hub-upd-notes">${hEsc(noteInfo.full)}</div>`) : ''}

            ${assetHtml}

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
              <button type="button" class="btn-sm primary" id="hubUpdApplyBtn"${progress.active || data.recoveryRequired || !data.capabilities?.apply || !preflight.isGitRepo ? ' disabled' : ''}>지금 업데이트</button>
              <button type="button" class="btn-sm" id="hubUpdSkipBtn"${progress.active ? ' disabled' : ''}>${isSkipped ? '건너뛰기 해제' : '이 버전 건너뛰기'}</button>
              ${!data.capabilities?.cachedOnly && !preflight.isGitRepo ? '<span class="ums">설치본은 수동으로 업데이트합니다. 릴리스에서 설치 파일을 받아 해시를 확인한 뒤 실행하세요.</span>' : ''}
            </div>
          </div>
        ` : `${assetHtml}${updateState.key === 'latest' && !data.capabilities?.cachedOnly ? '<p class="ums" style="margin:0">현재 최신 릴리즈를 사용 중입니다.</p>' : ''}`}

        ${renderAuditHTML(audit)}

        ${rollback?.commit ? `
          <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:4px;border-top:1px solid var(--line)">
            <span class="ums">직전 버전: ${hEsc(rollback.version || rollback.commit.slice(0, 7))}</span>
            <button type="button" class="btn-sm" id="hubUpdRollbackBtn"${progress.active ? ' disabled' : ''}>이전 버전으로 되돌리기</button>
          </div>
        ` : ''}
      `;

      slot.querySelectorAll('.hub-upd-asset').forEach(row => {
        mountFileCheck(row);
        const copyShaBtn = row.querySelector('[data-hub-upd-copy-sha]');
        if (!copyShaBtn) return;
        copyShaBtn.onclick = () => {
          const sha = copyShaBtn.dataset.hubUpdCopySha || '';
          if (typeof window.copyText === 'function') void window.copyText(sha, copyShaBtn);
          else navigator.clipboard?.writeText(sha).then(() => window.toast?.('SHA-256 해시를 복사했습니다.')).catch(() => {});
        };
      });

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
      const checkBtn = slot.querySelector('#hubUpdCheckBtn');
      const policySel = slot.querySelector('#hubUpdPolicy');
      if (policySel) {
        let saved = policy;
        policySel.onchange = async () => {
          const selected = policySel.value;
          const controls = [policySel, checkBtn, skipBtn].filter(el => el && !el.disabled);
          controls.forEach(el => { el.disabled = true; });
          try {
            policyWrite = reqJson('/api/system/update/policy', { method: 'POST', body: { policy: selected } });
            const next = await policyWrite;
            if (next?.policy !== selected) throw Error('설정을 저장하지 못했습니다.');
            saved = selected;
            latestData = { ...latestData, ...next };
            syncBannerState(latestData);
            window.toast?.('업데이트 알림 설정을 저장했습니다.');
          } catch (e) {
            policySel.value = saved;
            window.toast?.(e.message, 4000, 'danger');
          } finally {
            policyWrite = null;
            controls.forEach(el => { el.disabled = false; });
          }
        };
      }

      if (checkBtn) {
        checkBtn.onclick = async () => {
          cancelPoll();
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
          if (!await confirmHubAction({title:'소스 업데이트', target:available.tag,
            detail:'현재 Git 작업 폴더의 소스를 변경합니다. 실행 중인 서버는 그대로 유지됩니다.',action:'적용'})) return;
          if (atRiskCount && !await confirmHubMessage(`실행 중인 GPU 작업 ${atRiskCount}개가 중단될 수 있습니다. 계속 업데이트할까요?`)) return;
          cancelPoll();
          applyBtn.disabled = true;
          applyBtn.textContent = '시작 중…';
          try {
            await reqJson('/api/system/update/apply', {
              method: 'POST',
              body: { tag: available.tag, stash: Boolean(stashBox?.checked), force: atRiskCount > 0 },
            });
            beginProgressPoll();
          } catch (e) {
            applyBtn.disabled = false;
            applyBtn.textContent = '지금 업데이트';
            if (slot.isConnected) paint(await refreshUpdateState());
            window.toast?.(e.message, 5000, 'danger');
          }
        };
      }

      const rbBtn = slot.querySelector('#hubUpdRollbackBtn');
      if (rbBtn && rollback) {
        rbBtn.onclick = async () => {
          if (!await confirmHubMessage(`이전 소스 버전(${rollback.version || rollback.commit.slice(0, 7)})으로 되돌릴까요? 실행 중인 서버는 유지됩니다.`)) return;
          try {
            cancelPoll();
            rbBtn.disabled = true;
            await reqJson('/api/system/update/rollback', { method: 'POST' });
            beginProgressPoll();
          } catch (e) {
            rbBtn.disabled = false;
            window.toast?.(e.message, 5000, 'danger');
          }
        };
      }
    };

    const beginProgressPoll = () => {
      cancelPoll();
      const request = generation;
      const step = async () => {
        if (request !== generation || !slot.isConnected) return;
        try {
          const data = await readUpdate();
          if (request !== generation || !slot.isConnected) return;
          latestData = data;
          paint(data);
          syncBannerState(data);
          if (data.progress?.phase === 'restarting') startReconnectPoll();
          else if (data.progress?.active) pollTimer = setTimeout(step, 600);
        } catch {
          if (request === generation) startReconnectPoll();
        }
      };
      void step();
    };

    const mount = generation;
    void refreshUpdateState().then((d) => {
      if (!slot.isConnected || mount !== generation) return;
      paint(d);
      if (d?.progress?.active) beginProgressPoll();
    });
  }

  window.mountHubUpdateSettings = mountHubUpdateSettings;
  window.refreshHubUpdateState = refreshUpdateState;

  setTimeout(() => { void refreshUpdateState({ notify: true }); }, 2500);
  setInterval(() => { void refreshUpdateState({ notify: true }); }, 10 * 60e3);
})();
