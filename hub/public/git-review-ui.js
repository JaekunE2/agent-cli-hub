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
    let repoChoices = Array.isArray(repoDirs) ? [...new Set(repoDirs.filter(Boolean))] : [];
    const normPath = (p) => String(p || '').replace(/[\\/]+$/, '').toLowerCase();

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

      const staged = r.staged || [];
      const unstaged = r.unstaged || [];
      const untracked = r.untracked || [];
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
        <div class="pg-review-state"><b>로컬 · ${esc(r.branch || 'HEAD')}</b><span>스테이지 ${staged.length} / ${totalChanges}</span></div>
        <div class="pg-changes">
          ${totalChanges
            ? fileGroup('Staged', staged, { staged: true })
              + fileGroup('Unstaged', unstaged, { staged: false })
              + fileGroup('Untracked', untracked, { untracked: true })
            : '<div class="ums">워킹 트리가 깨끗합니다 (변경 사항 없음).</div>'}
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
        <div class="pg-push"><code>→ ${esc(target)}</code><button type="button" class="btn-sm" data-gr-push ${!r.branch || r.branch === 'HEAD' ? 'disabled':''}>푸시${r.ahead ? ` ↑${r.ahead}` : ''}</button></div>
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
              <div class="ums">${esc(fmtCkTime(c.createdAt))} · ${esc(c.branch || 'HEAD')} · 변경 ${Number(c.dirtyCount || 0)}건${c.termId ? ` · t:${esc(c.termId)}` : ''}</div>
            </div>
            <button type="button" class="btn-sm" data-gr-restore="${esc(c.id)}">이 시점으로 복원</button>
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
            ${projectId ? '<button type="button" class="btn-sm" data-gr-ci>PR · CI 확인</button>' : ''}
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
          diffPre.innerHTML = lines.map((line) => `<div class="${diffLineClass(line)}">${esc(line)}</div>`).join('');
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
        if (e.target.closest('[data-gr-ci]')) return openProjectCi(projectId);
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
          if (!await confirmHubAction({ title: '체크포인트 시점으로 복원', target: '작업 폴더', detail: '현재 상태는 먼저 자동 백업되므로 언제든 되돌릴 수 있습니다.', action: '복원' })) return;
          const res = await api('/api/git/checkpoint/restore', { method: 'POST', body: { ...bodyBase(), checkpointId: restoreBtn.dataset.grRestore }, requireOk: true });
          toast(`체크포인트 복원 완료 (이전 상태 자동 백업됨 · 제거 ${res.removedCount || 0}건)`);
          return render();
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
