function projectReleaseHTML(p, { checks, confirmedAt, local, warning }) {
  const version = p.scope.version;
  const commit = !version.snapshotId && version.completedCommit;
  const total = p.tasks.length;
  const done = p.tasks.filter(task => task.stage === 'done').length;
  const labels = { pass: '통과', fail: '실패', running: '실행 중', unknown: '미확인' };
  const counts = Object.entries(labels).map(([status, label]) => {
    const n = checks.filter(check => check.status === status).length;
    return n ? `<span><span>${label}</span> ${n}</span>` : '';
  }).filter(Boolean);
  const unopened = version.snapshotId && !version.workspace;
  const cardAction = unopened ? 'workspace' : !total ? 'add' : done < total ? 'task' : '';
  const next = cardAction || (checks.some(item => item.status !== 'pass') ? 'verify' : !commit ? 'finalize' : !confirmedAt ? 'record' : '');
  const action = (name, label) => `<button type="button" class="btn-sm${name === next ? ' primary' : ''}" data-release="${name}">${label}</button>`;
  const row = (label, value, button = '') => `<div class="drw-sec"><div class="drw-lbl">${label}</div>
    <div class="row"><span>${value}</span>${button}</div></div>`;
  const cards = cardAction && action(cardAction, unopened ? '이 버전에서 이어 작업' : !total ? '작업 추가' : '미완료 카드 열기');
  const final = commit ? `<code title="${esc(commit)}">${esc(commit.slice(0, 12))}</code>`
    : version.snapshotId ? '파일 스냅샷 · Git 확정 대상 아님' : !version.baseCommit ? '시작 커밋 없음' : '미확정';
  const deploy = confirmedAt ? `<span>사용자 확인</span> · ${esc(new Date(confirmedAt).toLocaleString(uiLocale()))}` : '미확인';
  const unresolved = checks.filter(check => check.status !== 'pass').sort((a,b)=>Number(b.status==='fail')-Number(a.status==='fail'));
  const warnings = unresolved.length ? `<div class="pj-check-warning"><b>검증 확인 필요 ${unresolved.length}개</b>
    ${unresolved.map(check=>`<button type="button" class="ghost btn-sm" data-release="verify" data-release-task="${esc(check.id)}">${labels[check.status] || '미확인'} · ${esc(p.tasks.find(t=>t.id===check.id)?.title || check.id)}</button>`).join('')}</div>` : '';
  return warnings + row('카드 완료', total ? `${done}/${total}` : '카드 없음', cards)
    + row('동작 검증', counts.join(' · ') || '미확인', total ? action('verify', '검증 열기') : '')
    + `<p class="ums">${commit ? '확정 커밋과 일치하는 카드별 테스트 결과입니다.' : '카드별 최근 실행 이후의 테스트 기록입니다.'}</p>`
    + row('버전 확정', final, !version.snapshotId && version.baseCommit && total && done === total && !commit
      ? action('finalize', '변경 확인 후 확정') : '')
    + row('배포 확인', deploy + '<small class="ums"> · 수동 기록만 남깁니다. 배포를 실행하지 않습니다.</small>', commit && local && !warning ? action('record', confirmedAt ? '배포 확인 취소' : '배포 확인 기록') : '')
    + `<p class="ums">${!commit ? '확정 커밋이 있어야 기록할 수 있습니다.' : !local ? '배포 확인은 Hub가 설치된 PC에서 기록하세요.'
      : '이 커밋의 배포를 직접 확인한 경우에만 기록하세요.'}</p>`;
}

async function openProjectRelease(p) {
  const { number } = p.scope;
  const url = '/api/projects/version-release?' + new URLSearchParams({ projectId: p.id, version: number });
  const drawer = openDrawer({ title: `v${number} 출시 상태`, focus: true,
    bodyHTML: '<section class="drw-sec"></section><p role="status">출시 상태 확인 중…</p>' });
  const area = $('section', drawer);
  const status = $('[role="status"]', drawer);
  let result;
  async function load(body) {
    result = await api(url, { requireOk: true, ...(body && { method: 'POST', body }) });
    if (!drawer.isConnected) return;
    if (result.revision !== p.revision) {
      await refreshProjects();
      if (!drawer.isConnected) return;
      const latest = state.projects.find(item => item.id === p.id);
      if (latest?.revision !== result.revision) throw new Error('프로젝트가 변경되었습니다. 새로고침 후 다시 시도하세요.');
      p = scopedProject(latest, number);
    }
    area.innerHTML = projectReleaseHTML(p, result);
    status.textContent = result.warning || '';
  }
  try { await load(); }
  catch (error) {
    status.textContent = error.status === 404 && error.message === 'not found'
      ? '출시 상태를 보려면 Hub 서버 업데이트가 필요합니다.' : error.message;
    return;
  }
  area.onclick = async event => {
    const button = event.target.closest('[data-release]');
    if (!button || button.disabled) return;
    const action = button.dataset.release;
    if (action === 'record') {
      button.disabled = true;
      status.textContent = '저장 중…';
      try {
        await load({ revision: p.revision, commit: p.scope.version.completedCommit,
          expectedAt: result.confirmedAt, confirmed: !result.confirmedAt });
        $('[data-release="record"]', area)?.focus();
      } catch (error) { status.textContent = error.message; }
      finally { button.disabled = false; }
      return;
    }
    drawer.close();
    const history = action === 'finalize' || action === 'workspace';
    if (history || state.sel.version !== number) {
      await openProject(p.id, 'versions', number);
      if (state.sel.id !== p.id || state.sel.version !== number || projectTab !== 'versions') return;
    }
    if (history) {
      const target = $(action === 'workspace' ? '#projectRestoreVersion' : '#projectContent [data-finalize-version]');
      target?.focus();
      target?.click();
      return;
    }
    if (action === 'add') return taskForm(p, null, false, '', number);
    const check = result.checks.find(item => item.id === button.dataset.releaseTask) || result.checks.find(item => item.status === 'fail') || result.checks.find(item => item.status === 'unknown')
      || result.checks.find(item => item.status === 'running') || result.checks[0];
    const task = p.tasks.find(item => action === 'verify' ? item.id === check?.id : item.stage !== 'done');
    openProjectTaskDrawer(p, task);
    if (action === 'verify') {
      const host = [...document.querySelectorAll('[data-task-verification]')].at(-1);
      if (host) {
        host.tabIndex = -1;
        host.focus();
        host.scrollIntoView({ block: 'start' });
      }
    }
  };
}

// ---------- Read-only Project Git Metro Map & Diff Inspector ----------
function gitDiffLineClass(line) {
  if (line.startsWith('+') && !line.startsWith('+++')) return 'pg-dl-add';
  if (line.startsWith('-') && !line.startsWith('---')) return 'pg-dl-del';
  return line.startsWith('@@') ? 'pg-dl-hunk' : '';
}

function diffCounts(lines) {
  let plus = 0, minus = 0;
  for (const line of lines) {
    const kind = gitDiffLineClass(line);
    if (kind === 'pg-dl-add') plus++;
    if (kind === 'pg-dl-del') minus++;
  }
  return plus || minus ? `<span class="diff-counts" aria-label="${'추가'} ${plus}줄, 삭제 ${minus}줄"><b>+${plus}</b> <b>-${minus}</b></span>` : '';
}

function diffMarkup(text, lineNumber) {
  const lines = String(text || '').split('\n');
  if (!Number.isSafeInteger(lineNumber)) lineNumber = 0;
  let changed = false;
  const html = lines.map(line => {
    const kind = gitDiffLineClass(line);
    const marker = lineNumber && kind && !changed ? ' data-change-line="' + lineNumber + '"' : '';
    if (lineNumber && kind !== 'pg-dl-del') lineNumber++;
    changed = !!kind;
    return kind ? `<span class="${kind}"${marker}>${esc(line)}</span>` : esc(line);
  }).join('\n');
  return { html, counts: diffCounts(lines) };
}

function gitReviewStatus(pull, status) {
  const review={draft:'초안',changes:'수정 요청',required:'승인 대기',approved:'리뷰 승인',
    discussion:'미해결 대화',conflict:'병합 충돌',mergeable:'병합 가능'}[pull.review];
  const detail=[pull.state==='MERGED'?'병합됨':pull.state==='CLOSED'?'닫힘':review,
    pull.mergedResult && '임시 병합 커밋 검증'].filter(Boolean);
  return detail.length ? ['CI '+status,...detail].join(' · ') : status;
}

async function openProjectCi(id, task) {
  const drawer = openDrawer({ title: 'PR·MR · CI', focus: true, bodyHTML: '<p role="status">PR·MR 상태 확인 중…</p><section></section>' });
  const status = $('p[role="status"]', drawer);
  const query = new URLSearchParams({ id, ...(task && { task }) });
  try {
    if (typeof mountForgeReview === 'function') mountForgeReview(drawer,query);
    const result = await api('/api/projects/ci?' + query, { requireOk: true });
    if (!drawer.isConnected) return;
    const labels = { passed: '통과', failed: '실패', pending: '실행 대기 또는 진행 중', uncertain: '확인 필요',
      'different-commit': '현재 작업 커밋과 요청 커밋이 다릅니다.', 'no-checks': '보고된 CI 검사 없음' };
    status.textContent = result.reason || labels[result.state] || '상태 확인 필요';
    if (result.pull) {
      status.textContent = gitReviewStatus(result.pull, status.textContent);
      const area = $('section', drawer);
      area.innerHTML = `<p><a href="${esc(result.pull.url)}" target="_blank" rel="noopener noreferrer">${result.pull.url.includes('/-/merge_requests/')?'MR':'PR'} #${esc(result.pull.number)}</a> · <code title="${esc(result.pull.commit)}">${esc(result.pull.commit.slice(0, 8))}</code></p>
        <ul>${result.checks.map(check => `<li>${esc(check.name)} · ${esc(labels[check.status])}</li>`).join('')}</ul>
        <p role="status" data-ci-watch-state></p>
        ${result.canWatch ? '<button type="button" class="btn-sm" data-ci-watch hidden></button>' : ''}`;
      const watchStatus = $('[data-ci-watch-state]', area);
      const button = $('[data-ci-watch]', area);
      const states = { watching: 'CI 실패 감시 중', passed: 'CI 통과', sent: '같은 카드에 수정 요청 전달', queued: '수정 요청 대기',
        uncertain: '수정 요청 접수 확인 필요', 'needs-review': '수정 요청 상태 확인 필요', stale: '요청 또는 작업 커밋 변경', cancelled: '감시 해제' };
      let watch = result.watch;
      const paint = () => {
        const changed=watch && watch.commit!==result.pull.commit;
        watchStatus.textContent = changed ? '감시 대상 변경 · '+watch.commit.slice(0,8)+' → '+result.pull.commit.slice(0,8) : watch ? states[watch.state] || '' : '';
        if (!button) return;
        button.hidden = (changed || watch?.state !== 'watching') && (result.pull.state !== 'OPEN' ||
          !['pending', 'failed', 'no-checks', 'uncertain'].includes(result.state) ||
          (watch?.commit === result.pull.commit && watch.state !== 'cancelled'));
        button.textContent = changed ? '새 커밋으로 CI 감시 변경' : watch?.state === 'watching' ? '자동 후속 지시 끄기' : '이 커밋의 CI 실패 시 한 번 수정 요청';
      };
      paint();
      if (button) button.onclick = async () => {
        button.disabled = true;
        try {
          ({ watch } = await api('/api/projects/ci?' + query, { method: 'POST', requireOk: true,
            body: { enabled: watch?.commit!==result.pull.commit || watch?.state !== 'watching', commit: result.pull.commit } }));
          paint();
        } catch (error) { watchStatus.textContent = error.message; }
        finally { button.disabled = false; }
      };
    }
  } catch (error) { status.textContent = error.message; }
}

async function projectGitView(p, gen) {
  const host = $('#projectContent');
  if (!host) return;
  if (typeof window.mountGitReviewPanel === 'function') {
    const version = p.scope?.version;
    return window.mountGitReviewPanel(host, { projectId: p.id, cwd: version?.workspace || p.cwd, compact: false });
  }
  host.innerHTML = '<div class="empty">Git 상태를 불러오는 중…</div>';
  try {
    const r = await api(`/api/projects/git?id=${encodeURIComponent(p.id)}`);
    if (gen !== viewGen || !host.isConnected) return;
    if (!r.ok) {
      host.innerHTML = `<div class="pj-empty"><p>${esc(r.error || 'Git 정보를 불러올 수 없습니다.')}</p></div>`;
      return;
    }

    const fileGroup = (title, items, opts) => {
      if (!items?.length) return '';
      return `<div class="pg-group">
        <div class="pg-group-hd"><span>${esc(title)}</span><span class="badge">${items.length}</span></div>
        <div class="pg-files">${items.map((f) => `<button type="button" class="pg-file-btn" data-pg-file="${esc(f.path)}" data-pg-staged="${opts.staged ? '1' : '0'}" data-pg-untracked="${opts.untracked ? '1' : '0'}">
          <span class="pg-st st-${esc(f.status === '?' ? 'u' : f.status.toLowerCase())}">${esc(f.status)}</span>
          <code class="pg-fpath">${esc(f.path)}</code>
        </button>`).join('')}</div>
      </div>`;
    };

    const wtHtml = (r.worktrees || []).map((wt) => `<span class="badge${wt.branch === r.branch ? ' c' : ''}" title="${esc(wt.path)}">
      ${esc(wt.branch || wt.head || 'detached')} · ${esc(base(wt.path))}
    </span>`).join('');

    const commitsHtml = (r.commits || []).map((c) => `<div class="pg-commit">
      <code class="pg-hash">${esc(c.short)}</code>
      <span class="pg-subj">${esc(c.subject)}</span>
      ${(c.refs || []).map((ref) => `<span class="badge">${esc(ref)}</span>`).join('')}
      <span class="ums">${esc(c.author)}</span>
    </div>`).join('');

    const hasChanges = (r.staged?.length || 0) + (r.unstaged?.length || 0) + (r.untracked?.length || 0) > 0;

    host.innerHTML = `<div class="pg-wrap">
      <div class="pg-top">
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <span class="badge c">${ICO.branch || ''} ${esc(r.branch || 'HEAD')}</span>
          ${r.upstream ? `<span class="ums">← ${esc(r.upstream)} (↑${r.ahead || 0} ↓${r.behind || 0})</span>` : ''}
          ${wtHtml}
        </div>
        <button type="button" class="btn-sm" id="pgRefresh">새로고침</button>
      </div>
      <div class="pg-grid">
        <section class="pg-card">
          <h4>브랜치 노선도 (Metro Map)</h4>
          <div id="pgGraph" class="pg-graph"><div class="ums">렌더링 중…</div></div>
          <div class="pg-commits">${commitsHtml || '<div class="ums">커밋 이력이 없습니다.</div>'}</div>
        </section>
        <section class="pg-card">
          <h4>작업 트리 변경분 (읽기 전용)</h4>
          <div class="pg-changes">
            ${hasChanges
              ? fileGroup('Staged', r.staged, { staged: true })
                + fileGroup('Unstaged', r.unstaged, { staged: false })
                + fileGroup('Untracked', r.untracked, { untracked: true })
              : '<div class="ums">워킹 트리가 깨끗합니다 (변경 사항 없음).</div>'}
          </div>
          <div class="pg-diff-box" id="pgDiffBox" hidden>
            <div class="pg-diff-hd"><code id="pgDiffFile"></code><button type="button" class="ghost btn-sm" id="pgDiffClose">${ICO.close}</button></div>
            <pre class="pg-diff-pre" id="pgDiffPre"></pre>
          </div>
        </section>
      </div>
    </div>`;

    $('#pgRefresh', host)?.addEventListener('click', () => projectGitView(p, gen));

    const graphEl = $('#pgGraph', host);
    if (r.mermaid && typeof ensureMermaid === 'function') {
      ensureMermaid().then((mm) => {
        if (!graphEl.isConnected || gen !== viewGen) return;
        mm.render(`pg-mm-${Date.now()}`, r.mermaid).then((res) => {
          if (graphEl.isConnected) graphEl.innerHTML = res.svg;
        }).catch(() => { graphEl.innerHTML = '<div class="ums">그래프 미리보기를 표시할 수 없습니다.</div>'; });
      }).catch(() => { if (graphEl.isConnected) graphEl.replaceChildren(); });
    } else if (graphEl) {
      graphEl.replaceChildren();
    }

    const diffBox = $('#pgDiffBox', host);
    const diffFile = $('#pgDiffFile', host);
    const diffPre = $('#pgDiffPre', host);
    $('#pgDiffClose', host)?.addEventListener('click', () => { diffBox.hidden = true; });

    host.querySelectorAll('[data-pg-file]').forEach((btn) => {
      btn.onclick = async () => {
        host.querySelectorAll('.pg-file-btn.on').forEach((b) => b.classList.remove('on'));
        btn.classList.add('on');
        const file = btn.dataset.pgFile;
        const staged = btn.dataset.pgStaged === '1';
        const untracked = btn.dataset.pgUntracked === '1';
        diffBox.hidden = false;
        diffFile.textContent = `${file}${staged ? ' (staged)' : untracked ? ' (untracked)' : ''}`;
        diffPre.textContent = 'Diff 불러오는 중…';
        try {
          const qs = new URLSearchParams({
            id: p.id,
            file,
            ...(staged ? { staged: '1' } : {}),
            ...(untracked ? { untracked: '1' } : {}),
          });
          const dr = await api(`/api/projects/git?${qs}`);
          if (!diffPre.isConnected) return;
          const lines = String(dr.diff || '(변경 내용 없음)').split('\n');
          diffPre.innerHTML = lines.map(line => `<div class="${gitDiffLineClass(line)}">${esc(line)}</div>`).join('');
        } catch (err) {
          diffPre.textContent = err.message;
        }
      };
    });
  } catch (e) {
    if (host.isConnected) host.innerHTML = `<div class="err">${esc(e.message)}</div>`;
  }
}
