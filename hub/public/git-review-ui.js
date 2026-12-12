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

  async function mountGitReviewPanel(host, { projectId = '', cwd = '', compact = false, initialTab = 'changes' } = {}) {
    if (!host) return;
    let activeTab = initialTab;
    let selectedFile = null;

    const querySuffix = () => {
      const qs = new URLSearchParams();
      if (projectId) qs.set('id', projectId);
      if (cwd) qs.set('cwd', cwd);
      return qs.toString();
    };
    const bodyBase = () => ({ ...(projectId ? { id: projectId } : {}), ...(cwd ? { cwd } : {}) });

    const render = async () => {
      if (!host.isConnected) return;
      if (!host.dataset.gitPainted) host.innerHTML = '<div class="empty">Git 상태를 불러오는 중…</div>';
      let r;
      try {
        r = await api(`/api/git/review?${querySuffix()}`);
      } catch (e) {
        if (host.isConnected) host.innerHTML = `<div class="err">${esc(e.message || 'Git 정보를 불러오지 못했습니다.')}</div>`;
        return;
      }
      if (!host.isConnected) return;
      if (!r?.ok) {
        host.innerHTML = `<div class="pj-empty"><p>${esc(r?.error || 'Git 정보를 불러올 수 없습니다.')}</p>${(cwd && window.HUB_CODE) ? '<button type="button" class="btn-sm primary" data-gr-open-cw>코드 워크스페이스 열기</button>' : ''}</div>`;
        host.querySelector('[data-gr-open-cw]')?.addEventListener('click', () => window.HUB_CODE?.open({ cwd, mode: 'files' }));
        return;
      }
      host.dataset.gitPainted = '1';

      const staged = r.staged || [];
      const unstaged = r.unstaged || [];
      const untracked = r.untracked || [];
      const totalChanges = staged.length + unstaged.length + untracked.length;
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
        const revertBtn = `<button type="button" class="ghost btn-sm danger" data-gr-revert="${esc(f.path)}" data-gr-untracked="${opts.untracked ? '1' : '0'}">되돌리기</button>`;
        return `<div class="pg-file-row${isSel ? ' on' : ''}">
          <button type="button" class="pg-file-btn${isSel ? ' on' : ''}" data-gr-file="${esc(f.path)}" data-gr-staged="${opts.staged ? '1' : '0'}" data-gr-untracked="${opts.untracked ? '1' : '0'}" data-gr-key="${esc(key)}">
            <span class="pg-st st-${esc(f.status === '?' ? 'u' : f.status.toLowerCase())}">${esc(f.status)}</span>
            <code class="pg-fpath" title="${esc(f.path)}">${esc(f.path)}</code>
          </button>
          <div class="pg-file-acts">${editBtn}${stageBtn}${revertBtn}</div>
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
        <input type="text" class="btn-sm" data-gr-commit-msg placeholder="커밋 메시지 입력…" style="flex:1;min-width:160px">
        <button type="button" class="ghost btn-sm" data-gr-draft-msg ${totalChanges ? '' : 'disabled'}>자동 초안</button>
        <button type="button" class="primary btn-sm" data-gr-commit ${totalChanges ? '' : 'disabled'}>${staged.length ? `커밋 (${staged.length})` : '전체 커밋'}</button>
        <button type="button" class="btn-sm" data-gr-push>푸시${r.ahead ? ` ↑${r.ahead}` : ''}</button>
      </div>`;

      const changesHtml = `<div class="pg-card">
        <div class="pg-top">
          <h4>작업 트리 변경 검토 (${totalChanges}개)</h4>
          <div class="row" style="gap:6px">
            ${(unstaged.length + untracked.length) > 0 ? '<button type="button" class="btn-sm" data-gr-stage-all>전체 스테이지</button>' : ''}
            <button type="button" class="btn-sm" data-gr-quick-ckpt>체크포인트 저장</button>
          </div>
        </div>
        ${commitBarHtml}
        <div class="pg-changes">
          ${totalChanges
            ? fileGroup('Staged', staged, { staged: true })
              + fileGroup('Unstaged', unstaged, { staged: false })
              + fileGroup('Untracked', untracked, { untracked: true })
            : '<div class="ums">워킹 트리가 깨끗합니다 (변경 사항 없음).</div>'}
        </div>
        <div class="pg-diff-box" data-gr-diff-box hidden>
          <div class="pg-diff-hd"><code data-gr-diff-file></code><button type="button" class="ghost btn-sm" data-gr-diff-close aria-label="닫기">${ICO.close}</button></div>
          <pre class="pg-diff-pre" data-gr-diff-pre></pre><div data-gr-comment hidden></div>
        </div>
      </div>`;

      const checkpointsHtml = `<div class="pg-card">
        <div class="pg-top">
          <h4>턴 단위 체크포인트 (${checkpoints.length}개)</h4>
          <div class="row" style="gap:6px;flex:1;justify-content:flex-end">
            <input type="text" class="btn-sm" data-gr-ckpt-label placeholder="체크포인트 메모 (선택)" style="max-width:220px;flex:1;min-width:120px">
            <button type="button" class="primary btn-sm" data-gr-save-ckpt>지금 저장</button>
          </div>
        </div>
        <div class="ums" style="margin:0">에이전트 턴 시작 전 자동 스냅샷이 쌓입니다. 복원 시 현재 상태는 먼저 자동 백업됩니다.</div>
        <div class="pg-ckpt-list">
          ${checkpoints.length ? checkpoints.map((c) => `<div class="pg-ckpt-row">
            <div class="pg-ckpt-main">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                ${sourceBadge(c.source)}
                <strong class="pg-ckpt-lbl">${esc(c.label)}</strong>
              </div>
              <div class="ums">${esc(fmtCkTime(c.createdAt))} · ${esc(c.branch || 'HEAD')} · 변경 ${Number(c.dirtyCount || 0)}건${c.termId ? ` · t:${esc(c.termId)}` : ''}</div>
            </div>
            <button type="button" class="btn-sm" data-gr-restore="${esc(c.id)}">이 시점으로 복원</button>
          </div>`).join('') : '<div class="ums">저장된 체크포인트가 아직 없습니다. 채팅 전송 시 자동 생성되거나 위 버튼으로 직접 저장할 수 있습니다.</div>'}
        </div>
      </div>`;

      const nonMainWts = wtDetails.filter((w) => !w.isMain);
      const worktreesHtml = `<div class="pg-card">
        <div class="pg-top">
          <h4>Worktree 정리 센터 (${nonMainWts.length}개)</h4>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <span class="badge ok">안전 ${wtCounts.safe}</span>
            <span class="badge warn">참조 ${wtCounts.referenced}</span>
            <span class="badge lim">보호 ${wtCounts.protected}</span>
            <button type="button" class="primary btn-sm" data-gr-prune-safe ${wtCounts.safe ? '' : 'disabled'}>안전한 고아만 일괄 정리 (${wtCounts.safe})</button>
          </div>
        </div>
        <div class="ums" style="margin:0">미커밋 변경 · 미병합 커밋 · 실행 중인 터미널이 있는 워크트리는 일괄 정리에서 자동 보호됩니다.</div>
        <div class="pg-wt-list">
          ${wtDetails.map((wt) => `<div class="pg-wt-row">
            <div class="pg-wt-main">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                ${wtSafetyBadge(wt)}
                <code class="pg-hash">${esc(wt.branch)}</code>
                <strong>${esc(wt.name)}</strong>
              </div>
              <div class="ums" title="${esc(wt.path)}">${esc(wt.path)}${wt.reasons?.length ? ` · ${esc(wt.reasons.join(', '))}` : ''}</div>
            </div>
            ${wt.isMain ? '' : (wt.hasActiveTerm
              ? '<span class="badge">사용 중</span>'
              : `<button type="button" class="btn-sm${wt.safety === 'protected' ? ' danger ghost' : ' ghost'}" data-gr-wt-rm="${esc(wt.path)}" data-gr-wt-force="${wt.safety === 'protected' ? '1' : '0'}">${wt.safety === 'protected' ? '강제 삭제' : '정리'}</button>`)}
          </div>`).join('') || '<div class="ums">등록된 워크트리가 없습니다.</div>'}
        </div>
      </div>`;

      const commitsHtml = !compact ? `<section class="pg-card">
        <h4>브랜치 노선도 (Metro Map)</h4>
        <div class="pg-graph" data-gr-graph><div class="ums">렌더링 중…</div></div>
        <div class="pg-commits">${(r.commits || []).map((c) => `<div class="pg-commit">
          <code class="pg-hash">${esc(c.short)}</code>
          <span class="pg-subj">${esc(c.subject)}</span>
          ${(c.refs || []).map((ref) => `<span class="badge">${esc(ref)}</span>`).join('')}
          <span class="ums">${esc(c.author)}</span>
        </div>`).join('') || '<div class="ums">커밋 이력이 없습니다.</div>'}</div>
      </section>` : '';

      host.innerHTML = `<div class="pg-wrap">
        <div class="pg-top">
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <span class="badge c">${ICO.branch || ''} ${esc(r.branch || 'HEAD')}</span>
            ${r.upstream ? `<span class="ums">← ${esc(r.upstream)} (↑${r.ahead || 0} ↓${r.behind || 0})</span>` : ''}
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <div class="seg" role="tablist">
              <button type="button" role="tab" class="${activeTab === 'changes' ? 'on' : ''}" data-gr-tab="changes">변경 검토 <span class="seg-cnt">${totalChanges}</span></button>
              <button type="button" role="tab" class="${activeTab === 'checkpoints' ? 'on' : ''}" data-gr-tab="checkpoints">체크포인트 <span class="seg-cnt">${checkpoints.length}</span></button>
              <button type="button" role="tab" class="${activeTab === 'worktrees' ? 'on' : ''}" data-gr-tab="worktrees">Worktree <span class="seg-cnt">${nonMainWts.length}</span></button>
            </div>
            ${projectId ? '<button type="button" class="btn-sm" data-gr-ci>PR · CI 확인</button>' : ''}
            <button type="button" class="btn-sm" data-gr-refresh>새로고침</button>
          </div>
        </div>
        ${activeTab === 'changes'
          ? (compact ? changesHtml : `<div class="pg-grid">${commitsHtml}${changesHtml}</div>`)
          : activeTab === 'checkpoints' ? checkpointsHtml : worktreesHtml}
      </div>`;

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

      const loadDiff = async (file, stagedFlag, untrackedFlag) => {
        const diffBox = host.querySelector('[data-gr-diff-box]');
        const diffFile = host.querySelector('[data-gr-diff-file]');
        const diffPre = host.querySelector('[data-gr-diff-pre]');
        if (!diffBox || !diffFile || !diffPre) return;
        diffBox.hidden = false;
        diffFile.textContent = `${file}${stagedFlag ? ' (staged)' : untrackedFlag ? ' (untracked)' : ''}`;
        const request = Symbol();
        diffPre._loading = request;
        diffPre.nextElementSibling.hidden = true;
        diffPre.textContent = 'Diff 불러오는 중…';
        try {
          const qs = new URLSearchParams(bodyBase());
          qs.set('file', file);
          if (stagedFlag) qs.set('staged', '1');
          if (untrackedFlag) qs.set('untracked', '1');
          const dr = await api(`/api/git/diff?${qs}`);
          if (!diffPre.isConnected || diffPre._loading !== request) return;
          const lines = String(dr.diff || '(변경 내용 없음)').split('\n');
          diffPre.innerHTML = lines.map((line) => `<div class="${diffLineClass(line)}">${esc(line)}</div>`).join('');
          if (typeof mountDiffComments === 'function') mountDiffComments(diffPre, { lines, file, staged:stagedFlag, version:dr.version, untracked:untrackedFlag, scope:bodyBase(), render });
        } catch (err) {
          if (diffPre._loading === request) diffPre.textContent = err.message;
        }
      };

      if (selectedFile && activeTab === 'changes') {
        loadDiff(selectedFile.file, selectedFile.staged, selectedFile.untracked);
      }

      host.onclick = async (e) => {
        const tabBtn = e.target.closest('[data-gr-tab]');
        if (tabBtn) { activeTab = tabBtn.dataset.grTab; return render(); }
        if (e.target.closest('[data-gr-ci]')) return openProjectCi(projectId);
        if (e.target.closest('[data-gr-refresh]')) return render();
        if (e.target.closest('[data-gr-diff-close]')) {
          selectedFile = null;
          const b = host.querySelector('[data-gr-diff-box]');
          if (b) b.hidden = true;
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
          return loadDiff(selectedFile.file, selectedFile.staged, selectedFile.untracked);
        }
        const editBtn = e.target.closest('[data-gr-edit]');
        if (editBtn) {
          window.HUB_CODE?.open({ cwd: r.root || cwd, file: editBtn.dataset.grEdit, line: 1 });
          return;
        }
        if (e.target.closest('[data-gr-draft-msg]')) {
          const res = await api('/api/git/commit-message', { method: 'POST', body: bodyBase(), requireOk: true });
          const inp = host.querySelector('[data-gr-commit-msg]');
          if (inp && res?.message) { inp.value = res.message; inp.focus(); }
          return;
        }
        if (e.target.closest('[data-gr-commit]')) {
          const inp = host.querySelector('[data-gr-commit-msg]');
          const message = inp?.value?.trim() || '';
          if (!message) { toast('커밋 메시지를 입력하세요.'); inp?.focus(); return; }
          const stageAll = staged.length === 0;
          if (stageAll && !confirm(`스테이징된 파일이 없습니다. 변경된 모든 파일(${totalChanges}개)을 스테이지하고 커밋할까요?`)) return;
          const res = await api('/api/git/commit', { method: 'POST', body: { ...bodyBase(), message, stageAll }, requireOk: true });
          toast(`커밋 완료: ${res.hash || ''}`);
          return render();
        }
        if (e.target.closest('[data-gr-push]')) {
          if (!confirm(`현재 브랜치(${r.branch || 'HEAD'})를 원격 저장소로 푸시할까요?`)) return;
          const res = await api('/api/git/push', { method: 'POST', body: bodyBase(), requireOk: true });
          toast(`푸시 완료: ${res.branch || ''}`);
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
          if (!confirm(`"${f}" 변경을 되돌릴까요?\n되돌리기 전 현재 상태가 체크포인트로 자동 백업됩니다.`)) return;
          await api('/api/git/revert-file', { method: 'POST', body: { ...bodyBase(), file: f, untracked: isUntracked }, requireOk: true });
          selectedFile = null;
          toast(`되돌리기 완료 (자동 백업 저장됨): ${f}`);
          return render();
        }
        if (e.target.closest('[data-gr-quick-ckpt]') || e.target.closest('[data-gr-save-ckpt]')) {
          const label = host.querySelector('[data-gr-ckpt-label]')?.value?.trim() || '';
          const res = await api('/api/git/checkpoint', { method: 'POST', body: { ...bodyBase(), label: label || '수동 체크포인트', source: 'manual' }, requireOk: true });
          toast(`체크포인트 저장됨: ${res.checkpoint?.label || '완료'}`);
          activeTab = 'checkpoints';
          return render();
        }
        const restoreBtn = e.target.closest('[data-gr-restore]');
        if (restoreBtn) {
          if (!confirm('선택한 체크포인트 시점으로 작업 폴더를 복원할까요?\n현재 상태는 먼저 자동 백업되므로 언제든 되돌릴 수 있습니다.')) return;
          const res = await api('/api/git/checkpoint/restore', { method: 'POST', body: { ...bodyBase(), checkpointId: restoreBtn.dataset.grRestore }, requireOk: true });
          toast(`체크포인트 복원 완료 (이전 상태 자동 백업됨 · 제거 ${res.removedCount || 0}건)`);
          return render();
        }
        if (e.target.closest('[data-gr-prune-safe]')) {
          if (!confirm(`안전하게 정리 가능한 고아 Worktree ${wtCounts.safe}개를 정리할까요?\n미커밋·미병합·참조 중인 워크트리는 건드리지 않습니다.`)) return;
          const res = await api('/api/git/worktree/prune-safe', { method: 'POST', body: bodyBase(), requireOk: true });
          toast(`안전한 워크트리 ${res.removedCount || 0}개 정리 완료 (보호됨 ${res.skippedProtected || 0}개 유지)`);
          return render();
        }
        const wtRmBtn = e.target.closest('[data-gr-wt-rm]');
        if (wtRmBtn) {
          const wtPath = wtRmBtn.dataset.grWtRm;
          const force = wtRmBtn.dataset.grWtForce === '1';
          const msg = force
            ? `주의: 보호된 워크트리입니다.\n"${wtPath}"\n미커밋 또는 미병합 커밋이 손실될 수 있습니다. 정말 강제 삭제할까요?`
            : `워크트리 "${wtPath}"을(를) 정리할까요?`;
          if (!confirm(msg)) return;
          await api('/api/git/worktree/remove', { method: 'POST', body: { ...bodyBase(), path: wtPath, force }, requireOk: true });
          toast(`워크트리 정리 완료: ${base(wtPath)}`);
          return render();
        }
      };
    };

    await render();
  }

  window.mountGitReviewPanel = mountGitReviewPanel;
})();
