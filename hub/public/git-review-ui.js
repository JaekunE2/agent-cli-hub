// ---------- Unified Safe Git Change Review, Per-Turn Checkpoint Rollback & Worktree Cleanup UI ----------
'use strict';

(function () {
  function diffLineClass(line) {
    if (line.startsWith('+') && !line.startsWith('+++')) return 'pg-dl-add';
    if (line.startsWith('-') && !line.startsWith('---')) return 'pg-dl-del';
    return line.startsWith('@@') ? 'pg-dl-hunk' : '';
  }

  function fmtCkTime(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch { return ''; }
  }

  function sourceBadge(src) {
    if (src === 'turn') return '<span class="badge c">턴 시작</span>';
    if (src === 'backup') return '<span class="badge warn">복원 백업</span>';
    return '<span class="badge">수동</span>';
  }

  function wtSafetyBadge(wt) {
    if (wt.isMain) return '<span class="badge c">메인 저장소</span>';
    if (wt.safety === 'safe') return '<span class="badge ok">안전 정리 가능</span>';
    if (wt.safety === 'referenced') return '<span class="badge warn">프로젝트 참조</span>';
    return '<span class="badge lim">보호됨</span>';
  }

  async function showEditOverlaps(host, cwd, root = cwd) {
    if (!host) return;
    const request = host._overlapRequest = Symbol();
    host.hidden = true;
    host.replaceChildren();
    if (!cwd) return;
    const qs = new URLSearchParams({ cwd, root });
    const result = await api(`/api/session/edit-overlaps?${qs}`).catch(() => null);
    if (!host.isConnected || host._overlapRequest !== request || !result?.overlaps?.length) return;
    const rows = result.overlaps;
    host.innerHTML = `<details style="overflow-wrap:anywhere">
      <summary><span class="badge warn">수정 파일 겹침</span> (${rows.length}) · <bdi>${esc(rows[0].path)}</bdi></summary>
      <div class="ums">여러 에이전트가 최근 같은 파일을 수정했습니다. 작업을 분리하려면 새 세션에서 다른 작업 폴더나 별도 Git worktree를 선택하세요.</div>
      <div style="max-height:10em;overflow:auto">${rows.map(row =>
        `<div><code>${esc(row.path)}</code> · ${esc(row.agents.join(', '))}</div>`).join('')}</div>
    </details>`;
    host.hidden = false;
  }
  window.showEditOverlaps = showEditOverlaps;

  async function mountGitReviewPanel(host, { projectId = '', cwd = '', compact = false, initialTab = 'changes', memo = '', sessionKey = '', repoDirs = null } = {}) {
    if (!host) return;
    let activeTab = initialTab, checkpointDraft;
    let activeCwd = cwd;
    let selectedFile = null, messageDraft = '', wrapDiff = false, reading = 0;
    let postPushCleanup = null;
    let lastTurnOnly = false, lastTurnInfo = null;
    let repoChoices = Array.isArray(repoDirs) ? [...new Set(repoDirs.filter(Boolean))] : [];
    const normPath = (p) => String(p || '').replace(/[\\/]+$/, '').toLowerCase();

    const currentSessionAgent = () => {
      if (typeof state === 'undefined' || !state?.sel) return '';
      if (state.sel.kind === 'term') {
        const t = (state.overview?.terms || []).find((x) => String(x.id) === String(state.sel.id));
        return t?.agent || '';
      }
      if (state.sel.kind === 'recent') {
        const rItem = (state.overview?.recent || []).find((x) => x.id === state.sel.id);
        return rItem?.agent || '';
      }
      return '';
    };

    const currentTermId = () => (typeof state !== 'undefined' && state?.sel?.kind === 'term' ? String(state.sel.id) : '');

    const openGenericCiDrawer = async () => {
      const d = openDrawer({ title: 'PR · CI (일반 세션)', focus: true, bodyHTML: '<p role="status">PR·MR 상태 확인 중…</p><section></section>' });
      const st = $('p[role="status"]', d);
      try {
        const result = await api(`/api/git/ci?${querySuffix()}`, { requireOk: true });
        if (!d.isConnected) return;
        const labels = { passed: '통과', failed: '실패', pending: '실행 대기/진행 중', uncertain: '확인 필요',
          'different-commit': '현재 작업 커밋과 요청 커밋이 다릅니다.', 'no-checks': '보고된 CI 검사 없음' };
        st.textContent = result.reason || labels[result.state] || '상태 확인 필요';
        if (result.pull) {
          const area = $('section', d);
          const tid = currentTermId();
          area.innerHTML = `<p><a href="${esc(result.pull.url)}" target="_blank" rel="noopener noreferrer">${result.pull.url.includes('/-/merge_requests/') ? 'MR' : 'PR'} #${esc(result.pull.number)}</a> · <code title="${esc(result.pull.commit)}">${esc(result.pull.commit.slice(0, 8))}</code> <span class="badge">${esc(result.pull.state || '')}</span></p>
            <ul>${(result.checks || []).map((c) => `<li>${esc(c.name)} · ${esc(labels[c.status] || c.status)}</li>`).join('') || '<li class="ums">보고된 검사 없음</li>'}</ul>
            <p role="status" data-gci-watch-state class="ums"></p>
            ${result.canWatch && tid ? '<button type="button" class="btn-sm" data-gci-watch hidden></button>' : ''}`;
          const watchState = $('[data-gci-watch-state]', area);
          const watchBtn = $('[data-gci-watch]', area);
          const watchLabels = {
            watching: 'CI 실패 감시 중 (실패 시 현재 세션에 1회 수정 요청)',
            passed: 'CI 통과',
            sent: '수정 요청 전송됨',
            uncertain: '수정 요청 상태 확인 필요',
            error: '수정 요청 전송 실패',
            stale: 'PR 또는 커밋이 변경됨',
            cancelled: '감시 해제됨',
          };
          let watch = result.watch || null;
          const paintWatch = () => {
            if (watchState) watchState.textContent = watch ? (watchLabels[watch.state] || '') : '';
            if (!watchBtn) return;
            const show = watch?.state === 'watching' || (result.pull.state === 'OPEN' && ['pending', 'failed', 'no-checks', 'uncertain'].includes(result.state));
            watchBtn.hidden = !show;
            watchBtn.textContent = watch?.state === 'watching' ? '자동 감시 끄기' : '이 커밋의 CI 실패 시 1회 자동 수정 요청';
          };
          paintWatch();
          if (watchBtn) {
            watchBtn.onclick = async () => {
              watchBtn.disabled = true;
              try {
                const res = await api('/api/git/ci/watch', {
                  method: 'POST', requireOk: true,
                  body: { ...bodyBase(), termId: tid, commit: result.pull.commit, enabled: watch?.state !== 'watching' },
                });
                watch = res.watch || null;
                paintWatch();
              } catch (err) {
                if (watchState) watchState.textContent = err.message || '감시 설정 실패';
              } finally {
                watchBtn.disabled = false;
              }
            };
          }
        }
      } catch (err) {
        if (d.isConnected) st.textContent = err.message || 'CI 상태를 확인할 수 없습니다.';
      }
    };

    const openPrCreateDrawer = async (branchName, dirtyCount) => {
      const d = openDrawer({ title: '원클릭 PR 만들기', focus: true, bodyHTML: '<p role="status">PR 초안을 불러오는 중…</p><div data-pr-body></div>' });
      const st = $('p[role="status"]', d);
      const wrapEl = $('[data-pr-body]', d);
      try {
        const draft = await api(`/api/git/pr/draft?${querySuffix()}`, { requireOk: true });
        if (!d.isConnected) return;
        st.textContent = '';
        wrapEl.innerHTML = `<form data-pr-form style="display:flex;flex-direction:column;gap:8px">
          <div class="ums">브랜치 <code>${esc(draft.branch || branchName)}</code> → 대상 <code>${esc(draft.base)}</code>${draft.dirtyCount ? ` · 미커밋 ${draft.dirtyCount}건` : ''}</div>
          ${draft.dirtyCount ? `<label style="display:flex;flex-direction:column;gap:4px"><span class="ums">커밋 메시지 (미커밋 파일 함께 커밋)</span><input type="text" class="btn-sm" name="commitMessage" placeholder="비워두면 미커밋 파일 제외"></label>` : ''}
          <label style="display:flex;flex-direction:column;gap:4px"><span class="ums">PR 제목</span><input type="text" class="btn-sm" name="title" required value="${esc(draft.title || '')}"></label>
          <label style="display:flex;flex-direction:column;gap:4px"><span class="ums">PR 본문</span><textarea class="btn-sm" name="body" rows="8" style="font-family:var(--mono);resize:vertical">${esc(draft.body || '')}</textarea></label>
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <label class="row" style="gap:4px"><input type="checkbox" name="autoPush" checked> 자동 푸시</label>
            <label class="row" style="gap:4px"><input type="checkbox" name="draft"> Draft PR로 생성</label>
            <label class="row" style="gap:4px"><span class="ums">base:</span><input type="text" class="btn-sm" name="base" style="width:120px" value="${esc(draft.base || 'main')}"></label>
          </div>
          <div class="row" style="justify-content:flex-end;gap:6px">
            <button type="submit" class="primary btn-sm" data-pr-submit>커밋 · 푸시 · PR 생성</button>
          </div>
          <div data-pr-result role="status"></div>
        </form>`;
        const form = $('[data-pr-form]', wrapEl);
        form.onsubmit = async (ev) => {
          ev.preventDefault();
          const btn = $('[data-pr-submit]', form);
          const out = $('[data-pr-result]', form);
          btn.disabled = true;
          out.textContent = 'PR 생성 중…';
          try {
            const fd = new FormData(form);
            const res = await api('/api/git/pr/create', {
              method: 'POST', requireOk: true,
              body: {
                ...bodyBase(),
                title: String(fd.get('title') || '').trim(),
                body: String(fd.get('body') || ''),
                base: String(fd.get('base') || '').trim(),
                draft: !!fd.get('draft'),
                autoPush: !!fd.get('autoPush'),
                commitMessage: String(fd.get('commitMessage') || '').trim(),
                stageAll: true,
              },
            });
            out.innerHTML = res.url
              ? `<span class="badge ok">생성 완료</span> <a href="${esc(res.url)}" target="_blank" rel="noopener noreferrer">${esc(res.url)}</a>`
              : `<span class="badge ok">완료</span> ${esc(res.output || '')}`;
            toast('PR이 생성되었습니다.');
            void render();
          } catch (err) {
            out.innerHTML = `<span class="err">${esc(err.message || 'PR 생성 실패')}</span>`;
            btn.disabled = false;
          }
        };
      } catch (err) {
        if (d.isConnected) st.textContent = err.message || 'PR 초안을 불러올 수 없습니다.';
      }
    };

    const openCrossReviewDrawer = async () => {
      const sesAg = currentSessionAgent();
      const defRev = sesAg === 'codex' ? 'claude' : sesAg === 'claude' ? 'codex' : 'claude';
      const d = openDrawer({
        title: '이종 모델 자동 교차 리뷰',
        focus: true,
        bodyHTML: `<div style="display:flex;flex-direction:column;gap:8px">
          <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
            <label class="row" style="gap:4px"><span class="ums">리뷰어:</span>
              <select class="btn-sm" data-xr-agent>
                <option value="claude" ${defRev === 'claude' ? 'selected' : ''}>Claude</option>
                <option value="codex" ${defRev === 'codex' ? 'selected' : ''}>Codex</option>
                <option value="agy" ${defRev === 'agy' ? 'selected' : ''}>Antigravity</option>
              </select>
            </label>
            <label class="row" style="gap:4px"><input type="checkbox" data-xr-staged> Staged만</label>
            <button type="button" class="primary btn-sm" data-xr-run>리뷰 실행</button>
          </div>
          <div class="ums">현재 Diff에서 시크릿을 자동 마스킹한 뒤 읽기 전용으로 1차 검토를 받습니다.${sesAg ? ` (현재 세션: ${esc(sesAg)})` : ''}</div>
          <div data-xr-status role="status"></div>
          <pre data-xr-out class="pg-diff-pre wrap" style="min-height:140px;max-height:55vh;overflow:auto;white-space:pre-wrap" hidden></pre>
          <div class="row" style="justify-content:flex-end;gap:6px" data-xr-acts hidden>
            <button type="button" class="btn-sm" data-xr-copy>결과 복사</button>
          </div>
        </div>`,
      });
      const runBtn = $('[data-xr-run]', d);
      const st = $('[data-xr-status]', d);
      const outPre = $('[data-xr-out]', d);
      const acts = $('[data-xr-acts]', d);
      let lastText = '';
      runBtn.onclick = async () => {
        runBtn.disabled = true;
        outPre.hidden = true;
        acts.hidden = true;
        st.textContent = '교차 리뷰를 실행하는 중… (최대 2분)';
        try {
          const res = await api('/api/git/cross-review', {
            method: 'POST', requireOk: true,
            body: {
              ...bodyBase(),
              sessionAgent: sesAg,
              reviewerAgent: $('[data-xr-agent]', d).value,
              stagedOnly: $('[data-xr-staged]', d).checked,
            },
          });
          if (!d.isConnected) return;
          lastText = res.summary || '';
          st.textContent = `${res.reviewer} 리뷰 완료 (${res.diffBytes || 0} bytes${res.truncated ? ', 일부 생략' : ''})`;
          outPre.textContent = lastText;
          outPre.hidden = false;
          acts.hidden = false;
        } catch (err) {
          if (d.isConnected) st.textContent = err.message || '교차 리뷰 실패';
        } finally {
          if (runBtn.isConnected) runBtn.disabled = false;
        }
      };
      $('[data-xr-copy]', d).onclick = () => {
        window.writeHubClipboard(lastText, $('[data-xr-copy]', d)).then(() => toast('리뷰 결과를 복사했습니다.')).catch(() => toast('복사에 실패했습니다.'));
      };
    };

    const openSplitRestoreDrawer = (ckpt) => {
      const hasConv = !!(ckpt.sessionId && Number.isInteger(ckpt.msgIndex));
      const d = openDrawer({
        title: '체크포인트 분리 복원',
        focus: true,
        bodyHTML: `<div style="display:flex;flex-direction:column;gap:10px">
          <div><strong>${esc(ckpt.label || '체크포인트')}</strong></div>
          <div class="ums">${esc(fmtCkTime(ckpt.createdAt))} · ${esc(ckpt.branch || 'HEAD')} · 변경 ${Number(ckpt.dirtyCount || 0)}건${hasConv ? ` · 대화 #${ckpt.msgIndex + 1}` : ' · 연결된 대화 시점 없음'}</div>
          <p class="ums" style="margin:0">코드 복원 전에는 현재 상태를 자동 백업합니다. 대화 복원은 해당 시점의 새 분기 대화를 생성하므로 원본 대화 기록은 보존됩니다.</p>
          <div style="display:flex;flex-direction:column;gap:6px">
            <button type="button" class="btn-sm primary" data-sr-mode="code">코드만 복원</button>
            <button type="button" class="btn-sm" data-sr-mode="conv" ${hasConv ? '' : 'disabled title="이 체크포인트에 저장된 대화 시점이 없습니다"'}>대화만 복원 (새 분기)</button>
            <button type="button" class="btn-sm" data-sr-mode="both" ${hasConv ? '' : 'disabled title="이 체크포인트에 저장된 대화 시점이 없습니다"'}>둘 다 복원 (코드 + 대화 분기)</button>
          </div>
          <div data-sr-status role="status"></div>
        </div>`,
      });
      const st = $('[data-sr-status]', d);
      d.onclick = async (ev) => {
        const btn = ev.target.closest('[data-sr-mode]');
        if (!btn || btn.disabled) return;
        const mode = btn.dataset.srMode;
        d.querySelectorAll('[data-sr-mode]').forEach((b) => { b.disabled = true; });
        st.textContent = '복원 중…';
        try {
          if (mode === 'code' || mode === 'both') {
            const res = await api('/api/git/checkpoint/restore', { method: 'POST', body: { ...bodyBase(), checkpointId: ckpt.id }, requireOk: true });
            toast(`코드 복원 완료 (자동 백업 저장됨 · 제거 ${res.removedCount || 0}건)`);
          }
          if (mode === 'conv' || mode === 'both') {
            const forkRes = await api('/api/transcript/fork', {
              method: 'POST',
              requireOk: true,
              body: { id: ckpt.sessionId, atIndex: ckpt.msgIndex, cwd: activeCwd || cwd, prompt: '' },
            });
            toast('대화 시점으로 새 분기 대화를 열었습니다.');
            if (forkRes?.term?.id && typeof select === 'function') {
              d.close();
              await refreshOverview?.();
              select({ kind: 'term', id: forkRes.term.id }, typeof getSavedTermTab === 'function' ? (getSavedTermTab(null) || 'split') : 'split');
              return;
            }
          }
          d.close();
          await render();
        } catch (err) {
          st.textContent = err.message || '복원 실패';
          d.querySelectorAll('[data-sr-mode]').forEach((b) => {
            if (b.dataset.srMode === 'code' || hasConv) b.disabled = false;
          });
        }
      };
    };

    const querySuffix = () => {
      const qs = new URLSearchParams();
      if (projectId) qs.set('id', projectId);
      if (activeCwd) qs.set('cwd', activeCwd);
      return qs.toString();
    };
    const bodyBase = () => ({ ...(projectId ? { id: projectId } : {}), ...(activeCwd ? { cwd: activeCwd } : {}) });

    const render = async () => {
      if (!host.isConnected) return;
      const generation = ++reading;
      if (!host.dataset.gitPainted) host.innerHTML = '<div class="empty">Git 상태를 불러오는 중…</div>';
      let r;
      try {
        r = await api(`/api/git/review?${querySuffix()}`);
      } catch (e) {
        if (host.isConnected && reading === generation) host.innerHTML = `<div class="err">${esc(e.message || 'Git 정보를 불러오지 못했습니다.')}</div>`;
        return;
      }
      if (!host.isConnected || reading !== generation) return;
      if (!r?.ok) {
        host.innerHTML = `<div class="pj-empty"><p>${esc(r?.error || 'Git 정보를 불러올 수 없습니다.')}</p>${(cwd && window.HUB_CODE) ? '<button type="button" class="btn-sm primary" data-gr-open-cw>코드 워크스페이스 열기</button>' : ''}</div>`;
        host.querySelector('[data-gr-open-cw]')?.addEventListener('click', () => window.HUB_CODE?.open({ cwd, mode: 'files' }));
        return;
      }
      host.dataset.gitPainted = '1';

      let staged = r.staged || [];
      let unstaged = r.unstaged || [];
      let untracked = r.untracked || [];
      const totalAllChanges = new Set([...staged, ...unstaged, ...untracked].map((f) => f.path)).size;
      if (lastTurnOnly) {
        try {
          const ltQs = new URLSearchParams(bodyBase());
          const tid = currentTermId();
          if (tid) ltQs.set('termId', tid);
          lastTurnInfo = await api(`/api/git/last-turn?${ltQs}`);
        } catch { lastTurnInfo = { hasTurnCheckpoint: false, files: [] }; }
        const allowSet = new Set(lastTurnInfo?.files || []);
        staged = staged.filter((f) => allowSet.has(f.path));
        unstaged = unstaged.filter((f) => allowSet.has(f.path));
        untracked = untracked.filter((f) => allowSet.has(f.path));
      }
      const totalChanges = new Set([...staged,...unstaged,...untracked].map(f=>f.path)).size;
      const target = r.pushTarget || (r.upstream ? 'Git 기본 원격 · 추적 ' + r.upstream : 'origin/' + (r.branch || 'HEAD'));
      checkpointDraft ??= (memo || r.branch || '').slice(0, 120);
      const recovery = '현재 작업 폴더의 파일을 저장합니다. Git에서 제외한 새 파일과 프로젝트의 카드·버전 기록은 복원 대상에서 빠집니다.';
      const checkpoints = r.checkpoints || [];
      const wtDetails = r.worktreeDetails || [];
      const wtCounts = r.worktreeCounts || { total: wtDetails.length, safe: 0, referenced: 0, protected: 0 };

      const fileRow = (f, opts) => {
        const key = `${opts.staged ? 's' : opts.untracked ? 'u' : 'w'}:${f.path}`;
        const isSel = selectedFile?.key === key;
        const editBtn = window.HUB_CODE ? `<button type="button" class="ghost btn-sm" data-gr-edit="${esc(f.path)}">편집</button>` : '';
        const stageBtn = opts.staged
          ? `<button type="button" class="ghost btn-sm" data-gr-unstage="${esc(f.path)}">언스테이지</button>`
          : `<button type="button" class="ghost btn-sm" data-gr-stage="${esc(f.path)}">스테이지</button>`;
        return `<div class="pg-file-row${isSel ? ' on' : ''}">
          <button type="button" class="pg-file-btn${isSel ? ' on' : ''}" data-gr-file="${esc(f.path)}" data-gr-staged="${opts.staged ? '1' : '0'}" data-gr-untracked="${opts.untracked ? '1' : '0'}" data-gr-key="${esc(key)}">
            <span class="pg-st st-${esc(f.status === '?' ? 'u' : f.status.toLowerCase())}">${esc(f.status)}</span>
            <code class="pg-fpath" title="${esc(f.path)}">${esc(f.path)}</code>
          </button>
          <div class="pg-file-acts">${editBtn}${stageBtn}</div>
        </div>`;
      };

      const fileGroup = (title, items, opts) => {
        if (!items.length) return '';
        return `<div class="pg-group">
          <div class="pg-group-hd"><span>${esc(title)}</span><span class="badge">${items.length}</span></div>
          <div class="pg-files">${items.map((f) => fileRow(f, opts)).join('')}</div>
        </div>`;
      };

      const commitBarHtml = `<div class="pg-commit-bar">
        <input type="text" class="btn-sm" data-gr-commit-msg placeholder="커밋 메시지 입력…" aria-label="커밋 메시지" value="${esc(messageDraft)}">
        <button type="button" class="ghost btn-sm" data-gr-draft-msg ${totalChanges ? '' : 'disabled'}>자동 초안</button>
        <button type="button" class="primary btn-sm" data-gr-commit ${totalChanges ? '' : 'disabled'}>${staged.length ? `커밋 (${staged.length})` : '전체 커밋'}</button>

      </div>`;

      const changesHtml = `<div class="pg-card pg-review">
        <div class="pg-review-state">
          <b>로컬 · ${esc(r.branch || 'HEAD')}</b>
          <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
            <div class="seg" role="group" aria-label="변경 범위 필터">
              <button type="button" class="btn-sm${!lastTurnOnly ? ' on' : ''}" data-gr-lt-filter="all">전체 (${totalAllChanges})</button>
              <button type="button" class="btn-sm${lastTurnOnly ? ' on' : ''}" data-gr-lt-filter="turn">마지막 턴</button>
            </div>
            <span>스테이지 ${staged.length} / ${totalChanges}</span>
          </div>
        </div>
        ${lastTurnOnly ? (lastTurnInfo?.hasTurnCheckpoint
          ? `<div class="ums" style="margin:2px 0 6px"><span class="badge c">턴 기준</span> ${esc(lastTurnInfo.checkpoint?.label || '턴 시작 스냅샷')} (${esc(fmtCkTime(lastTurnInfo.checkpoint?.createdAt))}) · 파일 ${lastTurnInfo.files?.length || 0}건</div>`
          : '<div class="ums" style="margin:2px 0 6px">최근 턴 체크포인트가 없어 필터링할 수 없습니다.</div>') : ''}
        <div class="pg-changes">
          ${totalChanges
            ? fileGroup('Staged', staged, { staged: true })
              + fileGroup('Unstaged', unstaged, { staged: false })
              + fileGroup('Untracked', untracked, { untracked: true })
            : `<div class="ums">${lastTurnOnly ? '마지막 턴 이후 변경된 파일이 없습니다.' : '워킹 트리가 깨끗합니다 (변경 사항 없음).'}</div>`}
        </div>
        <div class="pg-diff-box" data-gr-diff-box hidden>
          <div class="pg-diff-hd"><code data-gr-diff-file></code><button type="button" class="ghost btn-sm" data-gr-diff-close aria-label="닫기">${ICO.close}</button></div>
          <div class="pg-diff-nav">
            <button class="btn-sm" data-gr-step="-1">이전</button>
            <span data-gr-position></span>
            <button class="btn-sm" data-gr-step="1">다음</button>
            <label><input type="checkbox" data-gr-wrap ${wrapDiff?'checked':''}> 줄바꿈</label>
          </div>
          <pre class="pg-diff-pre${wrapDiff?' wrap':''}" tabindex="0" data-gr-diff-pre></pre><div data-gr-comment hidden></div>
          <div class="pg-revert"><button type="button" class="ghost btn-sm danger" data-gr-revert disabled>파일 되돌리기</button></div>
        </div>
        <div class="pg-top pg-actions">
          ${(unstaged.length + untracked.length) > 0 ? '<button type="button" class="btn-sm" data-gr-stage-all>전체 스테이지</button>' : ''}
          <button type="button" class="btn-sm" data-gr-cross-review ${totalAllChanges ? '' : 'disabled'}>교차 리뷰</button>
          <button type="button" class="btn-sm" data-gr-quick-ckpt>체크포인트 저장</button>
        </div>
        <div class="ums pg-recovery">${esc(recovery)}</div>
        ${commitBarHtml}
        ${postPushCleanup ? `<div class="pg-push-cleanup" role="status">
          <span><span class="badge ok">푸시 완료</span> <code>${esc(postPushCleanup.branch)}</code> 격리 워크트리를 정리할까요?</span>
          <span class="row" style="gap:6px">
            <button type="button" class="btn-sm primary" data-gr-post-push-rm ${postPushCleanup.hasActiveTerm ? 'disabled title="실행 중인 터미널을 먼저 닫으세요"' : ''}>워크트리 정리</button>
            <button type="button" class="ghost btn-sm" data-gr-post-push-dismiss>닫기</button>
          </span>
        </div>` : ''}
        <div class="pg-push">
          <code>→ ${esc(target)}</code>
          <div class="row" style="gap:6px">
            <button type="button" class="btn-sm" data-gr-pr-create ${!r.branch || r.branch === 'HEAD' ? 'disabled' : ''}>PR 만들기</button>
            <button type="button" class="btn-sm" data-gr-push ${!r.branch || r.branch === 'HEAD' ? 'disabled':''}>푸시${r.ahead ? ` ↑${r.ahead}` : ''}</button>
          </div>
        </div>
      </div>`;

      const checkpointsHtml = `<div class="pg-card">
        <div class="pg-top">
          <h3>턴 단위 체크포인트 (${checkpoints.length}개)</h3>
          <div class="row" style="gap:6px;flex:1;justify-content:flex-end">
            <input type="text" class="btn-sm" data-gr-ckpt-label maxlength="120" aria-label="체크포인트 메모" value="${esc(checkpointDraft)}" placeholder="체크포인트 메모 (선택)">
            <button type="button" class="primary btn-sm" data-gr-save-ckpt>지금 저장</button>
          </div>
        </div>
        <div class="ums" style="margin:0">${esc(recovery)} 복원 전에 현재 상태를 자동 백업합니다.</div>
        <div class="pg-ckpt-list">
          ${checkpoints.length ? checkpoints.map((c) => `<div class="pg-ckpt-row">
            <div class="pg-ckpt-main">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                ${sourceBadge(c.source)}
                <strong class="pg-ckpt-lbl">${esc(c.label)}</strong>
              </div>
              <div class="ums">${esc(fmtCkTime(c.createdAt))} · ${esc(c.branch || 'HEAD')} · 변경 ${Number(c.dirtyCount || 0)}건${c.termId ? ` · t:${esc(c.termId)}` : ''}${c.sessionId && Number.isInteger(c.msgIndex) ? ` · 대화 #${c.msgIndex + 1}` : ''}</div>
            </div>
            <button type="button" class="btn-sm" data-gr-restore="${esc(c.id)}">복원…</button>
          </div>`).join('') : '<div class="ums">저장된 체크포인트가 아직 없습니다. 채팅 전송 시 자동 생성되거나 위 버튼으로 직접 저장할 수 있습니다.</div>'}
        </div>
      </div>`;

      const nonMainWts = wtDetails.filter((w) => !w.isMain);
      const safePaths = nonMainWts.filter(wt => wt.safety === 'safe').map(wt => wt.path);
      const worktreesHtml = `<div class="pg-card">
        <div class="pg-top">
          <h3>정리 가능 ${safePaths.length}개 · 전체 ${nonMainWts.length}개</h3>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            ${wtCounts.referenced ? `<span class="badge warn">참조 ${wtCounts.referenced}</span>` : ''}
            ${wtCounts.protected ? `<span class="badge lim">보호 ${wtCounts.protected}</span>` : ''}
            <button type="button" class="primary btn-sm" data-gr-prune-safe ${safePaths.length ? '' : 'disabled'}>정리 가능한 폴더만 삭제</button>
          </div>
        </div>
        ${nonMainWts.length ? `<div class="ums">${esc([...new Set(nonMainWts.filter(w => w.safety !== 'safe').flatMap(w => w.reasons || []))].join(' · '))}</div>` : '<div class="ums">별도 작업 폴더가 없습니다.</div>'}
        <div class="pg-wt-list">
          ${nonMainWts.map((wt) => `<div class="pg-wt-row">
            <div class="pg-wt-main">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                ${wtSafetyBadge(wt)}
                <code class="pg-hash">${esc(wt.branch)}</code>
                <strong>${esc(wt.name)}</strong>
              </div>
              <div class="ums" title="${esc(wt.path)}">${esc(wt.path)}${wt.reasons?.length ? ` · ${esc(wt.reasons.join(', '))}` : ''}</div>
            </div>
            ${wt.locked || wt.unknown ? '<span class="badge">정리 불가</span>' : (wt.hasActiveTerm
              ? '<span class="badge">사용 중</span>'
              : `<button type="button" class="btn-sm${wt.safety === 'protected' ? ' danger ghost' : ' ghost'}" data-gr-wt-rm="${esc(wt.path)}" data-gr-wt-force="${wt.safety === 'protected' ? '1' : '0'}">${wt.safety === 'protected' ? '강제 삭제' : '정리'}</button>`)}
          </div>`).join('')}
        </div>
      </div>`;

      const commitsHtml = !compact && r.commits?.length ? `<section class="pg-card">
        <h3>브랜치 이력</h3>
        ${r.mermaid ? '<div class="pg-graph" data-gr-graph><div class="ums">렌더링 중…</div></div>' : ''}
        <div class="pg-commits">${(r.commits || []).map((c) => `<div class="pg-commit">
          <code class="pg-hash">${esc(c.short)}</code>
          <span class="pg-subj">${esc(c.subject)}</span>
          ${(c.refs || []).map((ref) => `<span class="badge">${esc(ref)}</span>`).join('')}
          <span class="ums">${esc(c.author)}</span>
        </div>`).join('') || '<div class="ums">커밋 이력이 없습니다.</div>'}</div>
      </section>` : '<div class="ums pg-no-history">커밋 이력이 없습니다.</div>';

      host.innerHTML = `<div class="pg-wrap"><h2 class="sr-only">Git 보기</h2>
        <div class="pg-top">
          <div class="row" style="gap:8px;flex-wrap:wrap">
            ${repoChoices.length > 1 ? `<select class="btn-sm" data-gr-repo-pick aria-label="Git 저장소 선택" title="주 폴더 및 참조 폴더 전환">${repoChoices.map((dir, i) => `<option value="${esc(dir)}" ${normPath(dir) === normPath(activeCwd || r.root) ? 'selected' : ''}>${i === 0 ? '주 폴더' : `참조 ${i}`} · ${esc(typeof base === 'function' ? base(dir) : dir)}</option>`).join('')}</select>` : ''}
            <b>${esc(r.branch || 'HEAD')}</b><span class="ums">→ ${esc(target)}${r.upstream ? ` (↑${r.ahead || 0} ↓${r.behind || 0})` : ''}</span>
            <code class="ums">${esc(r.root || activeCwd)}</code>
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <div class="seg" role="tablist" data-keyboard-tabs aria-label="Git 보기">
              <button type="button" role="tab" class="${activeTab === 'changes' ? 'on' : ''}" data-gr-tab="changes" aria-selected="${activeTab === 'changes'}">변경 검토 <span class="seg-cnt">${totalChanges}</span></button>
              <button type="button" role="tab" class="${activeTab === 'checkpoints' ? 'on' : ''}" data-gr-tab="checkpoints" aria-selected="${activeTab === 'checkpoints'}">체크포인트 <span class="seg-cnt">${checkpoints.length}</span></button>
              <button type="button" role="tab" class="${activeTab === 'worktrees' ? 'on' : ''}" data-gr-tab="worktrees" aria-selected="${activeTab === 'worktrees'}">Worktree <span class="seg-cnt">${nonMainWts.length}</span></button>
            </div>
            <button type="button" class="btn-sm" data-gr-ci>PR · CI 확인</button>
            <button type="button" class="btn-sm" data-gr-refresh>새로고침</button>
          </div>
        </div>
        <div data-gr-overlaps role="status" hidden></div>
        ${activeTab === 'changes'
          ? (compact ? changesHtml : `<div class="pg-grid">${changesHtml}${commitsHtml}</div>`)
          : activeTab === 'checkpoints' ? checkpointsHtml : worktreesHtml}
      </div>`;

      showEditOverlaps(host.querySelector('[data-gr-overlaps]'), cwd || r.root, r.root);
      if (activeTab === 'changes' && !compact) {
        const graphEl = host.querySelector('[data-gr-graph]');
        if (graphEl && r.mermaid && typeof ensureMermaid === 'function') {
          ensureMermaid().then((mm) => {
            if (!graphEl.isConnected) return;
            mm.render(`pg-mm-${Date.now()}`, r.mermaid).then((res) => {
              if (graphEl.isConnected) graphEl.innerHTML = res.svg;
            }).catch(() => { graphEl.innerHTML = '<div class="ums">그래프 미리보기를 표시할 수 없습니다.</div>'; });
          }).catch(() => { if (graphEl.isConnected) graphEl.replaceChildren(); });
        } else if (graphEl) {
          graphEl.replaceChildren();
        }
      }

      const repoPick = host.querySelector('[data-gr-repo-pick]');
      if (repoPick) repoPick.onchange = () => {
        activeCwd = repoPick.value;
        selectedFile = null;
        postPushCleanup = null;
        void render();
      };
      const memoField = host.querySelector('[data-gr-ckpt-label]');
      if (memoField) memoField.oninput = () => { checkpointDraft = memoField.value; };
      const message = host.querySelector('[data-gr-commit-msg]');
      if (message) message.oninput = () => { messageDraft = message.value; };
      const buttons = () => [...host.querySelectorAll('[data-gr-file]')];
      const wrap = host.querySelector('[data-gr-wrap]');
      if (wrap) wrap.onchange = () => {
        wrapDiff = wrap.checked;
        host.querySelector('[data-gr-diff-pre]').classList.toggle('wrap', wrapDiff);
      };
      const loadDiff = async (file, stagedFlag, untrackedFlag, reveal = false) => {
        const diffBox = host.querySelector('[data-gr-diff-box]');
        const diffFile = host.querySelector('[data-gr-diff-file]');
        const diffPre = host.querySelector('[data-gr-diff-pre]');
        if (!diffBox || !diffFile || !diffPre) return;
        const files = buttons(), index = files.findIndex(b=>b.dataset.grKey === selectedFile?.key);
        if (index < 0) { selectedFile = null; diffBox.hidden = true; return; }
        for (const btn of files) btn.setAttribute('aria-expanded',String(btn === files[index]));
        const row = files[index].closest('.pg-file-row');
        row.after(diffBox);
        diffBox.hidden = false;
        const revert = diffBox.querySelector('[data-gr-revert]');
        revert.disabled = true;
        revert.dataset.grRevert = file;
        revert.dataset.grUntracked = untrackedFlag ? '1' : '0';
        revert.textContent = untrackedFlag ? '추적하지 않는 파일 삭제' : '파일 되돌리기';
        diffBox.querySelector('[data-gr-position]').textContent = (index+1) + ' / ' + files.length;
        diffBox.querySelectorAll('[data-gr-step]').forEach(b => {
          const next = index + Number(b.dataset.grStep);
          b.disabled = !files[next];
          b.onclick = () => files[next]?.click();
        });
        if (reveal) {
          row.style.scrollMarginTop = '64px';
          row.scrollIntoView({block:'start'});
          diffFile.tabIndex = -1;
          diffFile.focus({preventScroll:true});
        }
        diffFile.textContent = `${file}${stagedFlag ? ' (staged)' : untrackedFlag ? ' (untracked)' : ''}`;
        const request = Symbol();
        diffPre._loading = request;
        diffPre.nextElementSibling.hidden = true;
        diffPre.textContent = 'Diff 불러오는 중…';
        diffPre.scrollTop = diffPre.scrollLeft = 0;
        try {
          const qs = new URLSearchParams(bodyBase());
          qs.set('file', file);
          if (stagedFlag) qs.set('staged', '1');
          if (untrackedFlag) qs.set('untracked', '1');
          const dr = await api(`/api/git/diff?${qs}`);
          if (!diffPre.isConnected || diffPre._loading !== request) return;
          if (dr.error) throw new Error(dr.error);
          revert.disabled = false;
          const lines = String(dr.diff || '(변경 내용 없음)').split('\n');
          diffFile.insertAdjacentHTML('beforeend', ' ' + diffCounts(lines));
          const hunkRanges = [];
          if (!untrackedFlag && dr.version) {
            for (let i = 0; i < lines.length; i++) {
              if (lines[i].startsWith('@@ ')) {
                let end = i + 1;
                while (end < lines.length && lines[end] && !lines[end].startsWith('@@ ')) end++;
                hunkRanges[i] = { start: i + 1, end: end - 1 };
              }
            }
          }
          diffPre.innerHTML = lines.map((line, i) => {
            const hr = hunkRanges[i];
            if (hr && hr.end >= hr.start) {
              const label = stagedFlag ? 'Hunk 언스테이지' : 'Hunk 스테이지';
              const action = stagedFlag ? 'unstage' : 'stage';
              return `<div class="${diffLineClass(line)}" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span>${esc(line)}</span><button type="button" class="btn-sm ghost" data-gr-hunk-act="${action}" data-gr-hunk-start="${hr.start}" data-gr-hunk-end="${hr.end}" data-gr-hunk-file="${esc(file)}" data-gr-hunk-ver="${esc(dr.version)}" style="padding:1px 6px;font-size:11px;flex-shrink:0">${label}</button></div>`;
            }
            return `<div class="${diffLineClass(line)}">${esc(line)}</div>`;
          }).join('');
          if (typeof mountDiffComments === 'function') mountDiffComments(diffPre, { lines, file, staged:stagedFlag, version:dr.version, untracked:untrackedFlag, scope:bodyBase(), render });
        } catch (err) {
          if (diffPre._loading === request) diffPre.textContent = err.message;
        }
      };

      if (selectedFile && activeTab === 'changes') {
        loadDiff(selectedFile.file, selectedFile.staged, selectedFile.untracked);
      }

      const handleAction = async (e) => {
        const tabBtn = e.target.closest('[data-gr-tab]');
        if (tabBtn) {
          const next = tabBtn.dataset.grTab;
          if (activeTab !== next) {
            activeTab = next;
            await render();
            if (activeTab === next) host.querySelector(`[data-gr-tab="${next}"]`)?.focus();
          } else if (next === 'changes') {
            (host.querySelector('[data-gr-file].on') || host.querySelector('[data-gr-file]'))?.focus();
          }
          return;
        }
        if (e.target.closest('[data-gr-ci]')) return projectId ? openProjectCi(projectId) : openGenericCiDrawer();
        if (e.target.closest('[data-gr-pr-create]')) return openPrCreateDrawer(r.branch, totalAllChanges);
        if (e.target.closest('[data-gr-cross-review]')) return openCrossReviewDrawer();
        const ltBtn = e.target.closest('[data-gr-lt-filter]');
        if (ltBtn) {
          lastTurnOnly = ltBtn.dataset.grLtFilter === 'turn';
          selectedFile = null;
          return render();
        }
        const hunkBtn = e.target.closest('[data-gr-hunk-act]');
        if (hunkBtn) {
          const action = hunkBtn.dataset.grHunkAct;
          await api('/api/git/range', {
            method: 'POST', requireOk: true,
            body: {
              ...bodyBase(),
              file: hunkBtn.dataset.grHunkFile,
              version: hunkBtn.dataset.grHunkVer,
              action,
              start: Number(hunkBtn.dataset.grHunkStart),
              end: Number(hunkBtn.dataset.grHunkEnd),
            },
          });
          toast(action === 'unstage' ? 'Hunk를 언스테이징했습니다.' : 'Hunk를 스테이징했습니다.');
          return render();
        }
        if (e.target.closest('[data-gr-refresh]')) return render();
        if (e.target.closest('[data-gr-diff-close]')) {
          selectedFile = null;
          const b = host.querySelector('[data-gr-diff-box]');
          if (b) { b.hidden = true; b.querySelector('[data-gr-diff-pre]')._loading = null; }
          const current = host.querySelector('.pg-file-btn.on');
          current?.setAttribute('aria-expanded','false');
          current?.focus();
          host.querySelectorAll('.pg-file-btn.on, .pg-file-row.on').forEach(el=>el.classList.remove('on'));
          return;
        }
        const fileBtn = e.target.closest('[data-gr-file]');
        if (fileBtn) {
          selectedFile = {
            key: fileBtn.dataset.grKey,
            file: fileBtn.dataset.grFile,
            staged: fileBtn.dataset.grStaged === '1',
            untracked: fileBtn.dataset.grUntracked === '1',
          };
          host.querySelectorAll('.pg-file-btn.on, .pg-file-row.on').forEach((el) => el.classList.remove('on'));
          fileBtn.classList.add('on');
          fileBtn.closest('.pg-file-row')?.classList.add('on');
          return loadDiff(selectedFile.file, selectedFile.staged, selectedFile.untracked, true);
        }
        const editBtn = e.target.closest('[data-gr-edit]');
        if (editBtn) {
          window.HUB_CODE?.open({ cwd: r.root || cwd, file: editBtn.dataset.grEdit, line: 1 });
          return;
        }
        if (e.target.closest('[data-gr-draft-msg]')) {
          const res = await api('/api/git/commit-message', { method: 'POST', body: bodyBase(), requireOk: true });
          const inp = host.querySelector('[data-gr-commit-msg]');
          if (inp && res?.message && (!inp.value || await confirmHubAction({ title: '커밋 메시지 덮어쓰기', target: '자동 초안', detail: '작성 중인 커밋 메시지를 자동 생성된 초안으로 바꿉니다.', action: '바꾸기' }))) { messageDraft = inp.value = res.message; inp.focus(); }
          return;
        }
        if (e.target.closest('[data-gr-commit]')) {
          const inp = host.querySelector('[data-gr-commit-msg]');
          const message = inp?.value?.trim() || '';
          if (!message) { toast('커밋 메시지를 입력하세요.'); inp?.focus(); return; }
          const stageAll = staged.length === 0;
          if (stageAll && !await confirmHubAction({ title: '전체 파일 스테이지 후 커밋', target: `변경 ${totalChanges}개`, detail: '스테이징된 파일이 없어 모든 변경 파일을 포함해 커밋합니다.', action: '전체 커밋' })) return;
          const res = await api('/api/git/commit', { method: 'POST', body: { ...bodyBase(), message, stageAll }, requireOk: true });
          messageDraft = '';
          toast(`커밋 완료: ${res.hash || ''}`);
          return render();
        }
        if (e.target.closest('[data-gr-push]')) {
          if (!await confirmHubAction({title:'원격 저장소로 푸시',target:`${r.branch} → ${target}`,detail:'이 브랜치에서 커밋된 변경을 전송합니다. 작업 폴더의 미커밋 변경은 포함되지 않습니다.',action:'푸시'})) return;
          const res = await api('/api/git/push', { method: 'POST', body: bodyBase(), requireOk: true });
          const curWt = wtDetails.find((w) => !w.isMain && !w.locked && !w.unknown && normPath(w.path) === normPath(r.root || activeCwd));
          postPushCleanup = curWt ? { path: curWt.path, branch: curWt.branch || r.branch, hasActiveTerm: !!curWt.hasActiveTerm, force: curWt.safety === 'protected' } : null;
          toast(`푸시 완료: ${res.branch || ''}`);
          return render();
        }
        if (e.target.closest('[data-gr-post-push-dismiss]')) {
          postPushCleanup = null;
          return render();
        }
        if (e.target.closest('[data-gr-post-push-rm]') && postPushCleanup) {
          const item = postPushCleanup;
          if (!await confirmHubAction({ title: '푸시한 격리 워크트리 정리', target: item.path, detail: '푸시된 격리 워크트리 폴더를 정리합니다.', action: '정리' })) return;
          await api('/api/git/worktree/remove', { method: 'POST', body: { ...bodyBase(), path: item.path, force: !!item.force }, requireOk: true });
          postPushCleanup = null;
          const mainWt = wtDetails.find((w) => w.isMain);
          if (mainWt?.path) activeCwd = mainWt.path;
          toast(`워크트리 정리 완료: ${typeof base === 'function' ? base(item.path) : item.path}`);
          return render();
        }
        if (e.target.closest('[data-gr-stage-all]')) {
          await api('/api/git/stage', { method: 'POST', body: { ...bodyBase(), all: true }, requireOk: true });
          toast('모든 변경 파일을 스테이징했습니다');
          return render();
        }
        const stageBtn = e.target.closest('[data-gr-stage]');
        if (stageBtn) {
          await api('/api/git/stage', { method: 'POST', body: { ...bodyBase(), file: stageBtn.dataset.grStage }, requireOk: true });
          toast(`스테이징됨: ${stageBtn.dataset.grStage}`);
          return render();
        }
        const unstageBtn = e.target.closest('[data-gr-unstage]');
        if (unstageBtn) {
          await api('/api/git/unstage', { method: 'POST', body: { ...bodyBase(), file: unstageBtn.dataset.grUnstage }, requireOk: true });
          toast(`언스테이징됨: ${unstageBtn.dataset.grUnstage}`);
          return render();
        }
        const revBtn = e.target.closest('[data-gr-revert]');
        if (revBtn) {
          const f = revBtn.dataset.grRevert;
          const isUntracked = revBtn.dataset.grUntracked === '1';
          if (!await confirmHubAction({title:isUntracked ? '추적하지 않는 파일 삭제' : '파일 되돌리기',target:f,
            detail:isUntracked ? '체크포인트를 만든 뒤 이 파일이나 폴더를 삭제합니다.' : '체크포인트를 만든 뒤 스테이지된 변경과 작업 폴더의 변경을 모두 HEAD 상태로 되돌립니다.',action:isUntracked ? '삭제' : '되돌리기'})) return;
          await api('/api/git/revert-file', { method: 'POST', body: { ...bodyBase(), file: f, untracked: isUntracked }, requireOk: true });
          selectedFile = null;
          toast(`되돌리기 완료 (자동 백업 저장됨): ${f}`);
          return render();
        }
        if (e.target.closest('[data-gr-quick-ckpt]') || e.target.closest('[data-gr-save-ckpt]')) {
          const label = checkpointDraft.trim();
          const res = await api('/api/git/checkpoint', { method: 'POST', body: { ...bodyBase(), label: label || '수동 체크포인트', source: 'manual' }, requireOk: true });
          toast(`체크포인트 저장됨: ${res.checkpoint?.label || '완료'}`);
          activeTab = 'checkpoints';
          return render();
        }
        const restoreBtn = e.target.closest('[data-gr-restore]');
        if (restoreBtn) {
          const ckpt = checkpoints.find((c) => c.id === restoreBtn.dataset.grRestore);
          if (ckpt) return openSplitRestoreDrawer(ckpt);
          return;
        }
        if (e.target.closest('[data-gr-prune-safe]')) {
          if (!safePaths.length || !await confirmHubAction({ title: '정리 가능한 워크트리 일괄 삭제', target: `${safePaths.length}개 폴더`, detail: safePaths.slice(0, 5).join(', '), action: '일괄 삭제' })) return;
          const res = await api('/api/git/worktree/prune-safe', { method: 'POST', body: { ...bodyBase(), paths: safePaths }, requireOk: true });
          if (res.failed?.length) toast(res.failed.map(item => item.path + ' · ' + item.error).join('\n'), 7500, 'danger');
          else toast(`정리 완료 ${res.removedCount || 0}개 · 유지 ${safePaths.length - (res.removedCount || 0)}개`);
          return render();
        }
        const wtRmBtn = e.target.closest('[data-gr-wt-rm]');
        if (wtRmBtn) {
          const wtPath = wtRmBtn.dataset.grWtRm;
          const force = wtRmBtn.dataset.grWtForce === '1';
          if (!await confirmHubAction({
            title: force ? '보호된 워크트리 강제 삭제' : '워크트리 정리',
            target: wtPath,
            detail: force ? '미커밋 또는 미병합 커밋이 손실될 수 있습니다.' : '선택한 워크트리 폴더를 정리합니다.',
            action: force ? '강제 삭제' : '정리',
          })) return;
          await api('/api/git/worktree/remove', { method: 'POST', body: { ...bodyBase(), path: wtPath, force }, requireOk: true });
          toast(`워크트리 정리 완료: ${base(wtPath)}`);
          return render();
        }
      };
      host.onclick = e => { handleAction(e).catch(error => toast(error.message, 5000, 'danger')); };
    };

    const effectiveSessionKey = sessionKey || (typeof state !== 'undefined' && state?.sel && ['term', 'recent', 'console'].includes(state.sel.kind) ? `${state.sel.kind}:${state.sel.id}` : '');
    if (!repoChoices.length && effectiveSessionKey && !projectId) {
      api(`/api/sessions/${encodeURIComponent(effectiveSessionKey)}/folders`).then((info) => {
        const refs = Array.isArray(info?.referenceDirs) ? info.referenceDirs : [];
        if (!refs.length || !host.isConnected) return;
        const merged = [...new Set([info.primaryCwd || activeCwd, ...refs].filter(Boolean))];
        if (merged.length > 1) {
          repoChoices = merged;
          if (!activeCwd) activeCwd = merged[0];
          void render();
        }
      }).catch(() => {});
    }
    await render();
  }

  window.mountGitReviewPanel = mountGitReviewPanel;
})();
