function mountProjectFormDialog(d) {
  d.classList.add('pj-form-motion');
  document.body.append(d);
  d.onclose = async () => {
    if (d.open) return;
    d.inert = true;
    d.setAttribute('aria-hidden', 'true');
    const exit = d.getAnimations().find(a => a.transitionProperty === 'opacity');
    if (exit) await exit.finished.catch(() => {});
    if (!d.open) d.remove();
  };
}

function projectDialog(title, html, save, leftFooter = '', primary = '저장') {
  const ico = window.UI_ICO || {};
  const d = document.createElement('dialog');
  d.className = 'pj-dialog';
  d.setAttribute('aria-label', title);
  d.innerHTML = `<form>
    <div class="dlg-head"><h3>${esc(title)}</h3><button type="button" class="ghost icon-btn btn-sm" data-cancel aria-label="닫기">${ico.close || '✕'}</button></div>
    ${html}
    <p role="alert" class="pj-error"></p>
    <div class="dlg-foot">${leftFooter}<span class="sp"></span><button type="button" data-cancel>취소</button><button class="primary">${esc(primary)}</button></div>
  </form>`;
  mountProjectFormDialog(d);
  d.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => d.close()));
  let saving = false;
  const form = d.querySelector('form');
  const submit = async button => {
    if (saving) return;
    saving = true;
    const buttons = [...d.querySelectorAll('button:enabled')];
    buttons.forEach(b => b.disabled = true);
    d.oncancel = e => e.preventDefault();
    try { if (await save(new FormData(form), button) !== false) d.close(); }
    catch (err) { d.querySelector('[role=alert]').textContent = err.message; }
    finally { saving = false; buttons.forEach(b => b.disabled = false); d.oncancel = null; }
  };
  form.onsubmit = e => { e.preventDefault(); return submit(e.submitter); };
  for (const b of d.querySelectorAll('[data-dialog-action]')) b.onclick = () => submit(b);
  d.showModal();
  return d;
}

function projectSlugFolder(baseDir, name) {
  const base = String(baseDir || '').replace(/[\\/]+$/, '');
  if (!base) return '';
  const sep = base.includes('\\') ? '\\' : '/';
  const slug = String(name || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\-]+|[.\-]+$/g, '')
    .slice(0, 60);
  return slug ? `${base}${sep}${slug}` : base;
}

function isLocalHostSession() {
  const h = location.hostname;
  return (h === '127.0.0.1' || h === 'localhost' || h === '[::1]') && !/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
}

// Host PC Folder Browser Modal (works on Remote, Mobile, and Local PC; also triggers native Windows Folder Dialog on Local PC)
async function openFolderPickerDialog(initialPath, onPick, context = '') {
  if (desktopBridge) {
    if (context && !await confirmHubMessage(context)) return;
    return desktopBridge.pickFolder(initialPath).then((path) => {
      if (path) return onPick(path);
    }).catch((error) => {
      console.error('Native folder picker failed', error);
      toast(String(error), 4000, 'danger');
    });
  }
  const ico = window.UI_ICO || {};
  const isLocal = isLocalHostSession();
  const d = document.createElement('dialog');
  d.className = 'pj-dialog';
  d.style.width = 'min(620px, 94vw)';
  d.classList.add('fp-browser');
  d.setAttribute('aria-label', '작업 폴더 선택');
  d.innerHTML = `<div style="display:flex;flex-direction:column;gap:11px">
    <div class="dlg-head">
      <div>
        <h3 style="margin:0">작업 폴더 선택</h3>
        <small class="ums" id="fpHostSub" style="margin:0">호스트 컴퓨터의 경로를 탐색합니다</small>
      </div>
      <div class="row" style="gap:6px">
        ${isLocal ? `<button type="button" class="btn-sm" id="fpWinBtn" title="이 PC의 Windows 파일 탐색기 폴더 선택 창 열기">${ico.monitor || ''} Windows 탐색기</button>` : ''}
        <button type="button" class="ghost icon-btn btn-sm" data-fp-close aria-label="닫기">${ico.close || '✕'}</button>
      </div>
    </div>
    <div>
      ${context ? `<p class="settings-summary">${esc(context)}</p>` : ''}
        <div class="drw-lbl" style="margin-bottom:4px">빠른 선택 (기존 프로젝트 · 최근 작업 폴더)</div>
      <div class="fp-quick-list" id="fpQuick"><span class="ums">불러오는 중…</span></div>
    </div>
    <div class="row" style="gap:6px;flex-wrap:wrap" id="fpNavBar">
      <div class="row" style="gap:4px" id="fpDrives"></div>
      <button type="button" class="btn-sm" id="fpUpBtn">${ico.arrowUp || ''} 상위 폴더</button>
      <button type="button" class="btn-sm" id="fpMkdirBtn">${ico.plus || ''} 새 폴더</button>
    </div>
    <div class="fp-input-row">
      <input id="fpPathIn" aria-label="폴더 경로" class="mono" style="font-size:12.5px" placeholder="호스트 컴퓨터 절대 경로 입력 (Enter로 이동)">
      <button type="button" class="btn-sm" id="fpGoBtn">이동</button>
    </div>
    <div class="fp-dir-list" id="fpDirList"><div class="empty" style="padding:18px;text-align:center">폴더 목록을 불러오는 중…</div></div>
    <div class="fp-status" id="fpInfoBar">현재 폴더 정보를 확인하는 중…</div>
    <div class="dlg-foot">
      <button type="button" data-fp-close>취소</button>
      <output id="fpChosen" class="mono"></output>
      <button type="button" class="primary" id="fpSelectBtn">현재 폴더 사용</button>
    </div>
  </div>`;
  mountProjectFormDialog(d);
  d.querySelectorAll('[data-fp-close]').forEach((b) => (b.onclick = () => d.close()));

  let curPath = initialPath || '';
  const pathIn = $('#fpPathIn', d);
  const dirList = $('#fpDirList', d);
  const quickEl = $('#fpQuick', d);
  const drivesEl = $('#fpDrives', d);
  const upBtn = $('#fpUpBtn', d);
  const infoBar = $('#fpInfoBar', d);
  const hostSub = $('#fpHostSub', d);

  const chosen = $('#fpChosen',d), use = $('#fpSelectBtn',d);
  let request = 0;
  const syncPath = () => {
    const typed=pathIn.value.trim();
    chosen.textContent = typed || curPath;
    use.disabled = !chosen.textContent;
    use.textContent = typed && typed!==curPath ? '입력 경로 사용' : '현재 폴더 사용';
  };
  pathIn.addEventListener('input',()=>{ request++; syncPath(); });
  pathIn.value = curPath;
  syncPath();
  const loadDir = async (targetPath = '') => {
    const seq = ++request;
    use.disabled = true;
    try {
      const r = await api('/api/fs/dirs' + (targetPath ? `?path=${encodeURIComponent(targetPath)}` : ''));
      if (seq!==request || !d.isConnected) return;
      if (r.error) return toast(r.error, 4000, 'danger');
      curPath = r.current || targetPath;
      pathIn.value = curPath;
      if (r.host && hostSub) hostSub.textContent = `호스트 컴퓨터 (${r.host}) 경로 탐색기`;
      upBtn.disabled = !r.parent;
      upBtn.dataset.parent = r.parent || '';

      drivesEl.innerHTML = (r.drives || []).map((drv) =>
        `<button type="button" class="btn-sm${curPath.toUpperCase().startsWith(drv.toUpperCase()) ? ' primary' : ''}" data-fp-go="${esc(drv)}">${esc(drv)}</button>`
      ).join('');

      quickEl.innerHTML = (r.quick || []).map((q) =>
        `<button type="button" class="fp-quick-chip${q.path.toLowerCase() === curPath.toLowerCase() ? ' on' : ''}" data-fp-go="${esc(q.path)}" title="${esc(q.path)}">${ico.folder || '📁'} ${esc(q.label)}</button>`
      ).join('') || '<span class="ums">최근 폴더 없음</span>';

      const subRows = (r.dirs || []).map((sub) => {
        const badges = (sub.markers || []).map((m) => `<span class="badge">${esc(m)}</span>`).join('');
        return `<div class="fp-dir-row">
          <button type="button" class="fp-dir-name ghost" data-fp-go="${esc(sub.path)}" title="${esc(sub.name)} 들어가기">${ico.folder || '📁'} <span>${esc(sub.name)}</span> ${badges}</button>
          <button type="button" class="btn-sm" data-fp-pick="${esc(sub.path)}">선택</button>
        </div>`;
      }).join('');
      const filesHint = (r.files || []).length
        ? `<div style="padding:7px 10px;font-size:11.5px;color:var(--muted);border-top:1px dashed var(--line);background:var(--panel)">📄 현재 폴더 파일 (${r.files.length}개): ${esc(r.files.slice(0, 12).join(', '))}${r.files.length > 12 ? ' …' : ''}</div>`
        : '';
      dirList.innerHTML = (subRows || '<div class="empty" style="padding:18px;text-align:center">하위 폴더가 없습니다.</div>') + filesHint;

      const inf = r.info || {};
      if (inf.isExistingProject) {
        const mTxt = (inf.markers || []).length ? ` · ${inf.markers.join(' · ')}` : '';
        infoBar.className = 'fp-status existing';
        infoBar.innerHTML = `<b>✓ 기존 프로젝트 폴더</b> <span>(항목 ${inf.fileCount}개${esc(mTxt)}) — 기존 파일·구조를 바탕으로 추가 개발/작업을 진행합니다.</span>`;
      } else {
        infoBar.className = 'fp-status';
        infoBar.innerHTML = `<span>새 폴더 또는 빈 폴더입니다 — 처음부터 새 프로젝트를 시작합니다.</span>`;
      }
    } catch (e) {
      if (seq===request) toast(e.message, 4000, 'danger');
    } finally { if (seq===request) syncPath(); }
  };

  d.addEventListener('click', async (e) => {
    const pickBtn = e.target.closest('[data-fp-pick]');
    if (pickBtn) {
      e.stopPropagation();
      const chosen = pickBtn.dataset.fpPick;
      d.close();
      onPick(chosen);
      return;
    }
    const goEl = e.target.closest('[data-fp-go]');
    if (goEl) {
      loadDir(goEl.dataset.fpGo);
    }
  });
  upBtn.onclick = () => { if (upBtn.dataset.parent) loadDir(upBtn.dataset.parent); };
  $('#fpGoBtn', d).onclick = () => { if (pathIn.value.trim()) loadDir(pathIn.value.trim()); };
  pathIn.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') { e.preventDefault(); if (pathIn.value.trim()) loadDir(pathIn.value.trim()); }
  });
  $('#fpMkdirBtn', d).onclick = async () => {
    const name = await promptHubInput({ title: '새 폴더 만들기', label: curPath || '현재 폴더', placeholder: '새 폴더 이름', action: '만들기' });
    if (!name) return;
    const r = await api('/api/fs/mkdir', { method: 'POST', body: { parent: curPath, name } });
    if (r.error) return toast(r.error, 4000, 'danger');
    loadDir(r.path);
  };
  $('#fpSelectBtn', d).onclick = () => {
    const chosen = pathIn.value.trim() || curPath;
    if (!chosen) return;
    d.close();
    onPick(chosen);
  };
  const winBtn = $('#fpWinBtn', d);
  if (winBtn) {
    winBtn.onclick = async () => {
      if (winBtn.disabled) return;
      winBtn.disabled = true;
      const prevHTML = winBtn.innerHTML;
      winBtn.textContent = '탐색기 열림…';
      try {
        const r = await api('/api/fs/pick-dir', { method: 'POST', body: { path: pathIn.value.trim() || curPath } });
        if (r.ok && r.path) {
          d.close();
          onPick(r.path);
        } else if (r?.error) {
          toast(r.error, 4000, 'danger');
        }
      } catch (e) {
        toast(e.message, 4000, 'danger');
      } finally {
        if (winBtn.isConnected) { winBtn.disabled = false; winBtn.innerHTML = prevHTML; }
      }
    };
  }

  d.showModal();
  loadDir(initialPath);
}
window.openFolderPickerDialog = openFolderPickerDialog;

function projectForm(p) {
  const field = (label, name, max, value) => `<label>${label}<input name="${name}" maxlength="${max}" value="${esc(value || '')}" required></label>`;
  const defaultBase = !p ? (state.defaultProjectCwd || '') : '';
  const initCwd = p?.cwd || defaultBase;
  const knownCwds = [...new Set([
    ...(state.projects || []).map((x) => x.cwd),
    ...(state.live || []).map((x) => x.cwd),
    ...(state.recent || []).map((x) => x.cwd),
  ].filter(Boolean))].slice(0, 20);
  let generated, planKey;
  let createPlanChanged = false;
  const genRow = p
    ? `<div class="row" style="justify-content:space-between"><small class="ums" style="margin:0">작업 흐름을 생성하면 기존 카드는 유지되고 새 카드가 추가됩니다.</small><button type="submit" value="generate" class="btn-sm">작업 흐름 생성</button></div>`
    : '<div class="row"><button type="submit" value="generate" class="btn-sm">작업 초안 만들기</button></div>';
  const isLocal = isLocalHostSession();
  const folderFieldHTML = `<div class="pj-folder-field">
    <span class="fp-mode-bar">
      <label for="projectCwd">작업 폴더</label>
      <span class="seg" role="group" aria-label="폴더 방식" style="padding:1px">
        <button type="button" data-cwd-mode="existing" aria-pressed="${!!p}" class="${p ? 'on' : ''}">기존 프로젝트 폴더</button>
        <button type="button" data-cwd-mode="internal" aria-pressed="${!p}" class="${!p ? 'on' : ''}">새 내부 폴더 (projects/)</button>
      </span>
    </span>
    <div class="fp-input-row">
      <input id="projectCwd" name="cwd" list="pjCwdList" maxlength="1000" value="${esc(initCwd)}" placeholder="작업할 프로젝트 폴더 경로" required>
      <datalist id="pjCwdList">${knownCwds.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <button type="button" class="btn-sm" id="btnPickProjDir" title="호스트 컴퓨터 경로 탐색기에서 폴더 선택">${(window.UI_ICO || {}).folder || ''} 폴더 선택</button>
      ${isLocal ? `<button type="button" class="btn-sm" id="btnWinProjDir" title="Windows 파일 탐색기 창으로 폴더 선택">${(window.UI_ICO || {}).monitor || ''} 탐색기</button>` : ''}
    </div>
  </div>
  <div class="fp-status" data-cwd-status style="margin-top:-4px">폴더 상태를 확인하는 중…</div>`;

  const execution = typeof bindProjectExecution === 'function' && (state.features?.projectExecutionV3 || p?.execution);
  const dialog = projectDialog(p ? '작업 설계 수정' : '프로젝트 만들기',
    (p ? '' : '<p class="ums" data-create-help>바로 만들면 카드 없이 시작합니다. 작업 초안을 만들면 생성 전에 카드를 검토할 수 있습니다.</p>') +
    field('프로젝트 이름', 'name', 120, p?.name) + folderFieldHTML +
    `<label>목표·완료 기준<textarea name="goal" maxlength="6000" rows="3" placeholder="새 프로젝트 목표 또는 기존 프로젝트에 추가·수정할 기능과 완료 기준을 적어주세요" ${p ? 'autofocus' : 'required'}>${esc(p?.goal || '')}</textarea></label>` +
    `<details class="pj-review-target"><summary>공유 결정 · 연결 프로젝트</summary>
      <label>설계와 작업에 전달할 결정 사항<textarea name="decisions" rows="3" maxlength="3000" placeholder="공통 규약, 제외 범위, 검증 기준 등">${esc(p?.decisions||'')}</textarea></label>
      ${state.features?.projectWikiV2 ? `<label class="row"><input type="checkbox" name="useWiki"${p?.useWiki?' checked':''}><span>프로젝트 위키 자동 참고</span></label>
      <small class="ums">설계와 작업을 실행할 때 관련 문서 최대 3개의 발췌문을 선택한 CLI 또는 API에 전달합니다.</small>` : ''}
      <small class="ums">연결한 저장소의 진행 상황을 함께 봅니다. 각 프로젝트에서 따로 승인하고 실행합니다.</small>
      ${(state.projects||[]).filter(x=>x.id!==p?.id).map(x=>`<label class="row"><input type="checkbox" name="linkedProjects" value="${esc(x.id)}"${p?.linkedProjects?.includes(x.id)?' checked':''}><span>${esc(x.name)}</span></label>`).join('')}
    </details>` +
    `<label class="row"><input type="checkbox" name="planFirst"${p?.planFirst ? ' checked' : ''}><span>CLI 계획 기능 사용 · 실행 전 계획 승인 요청</span></label>` +
    `<details class="pj-review-target pj-project-options"><summary>CLI · 계정 · 실행 설정 <span class="ums" data-pj-summary></span></summary><div class="pj-review-target-fields">` +
    projectAgentField('Project 기본 CLI', p?.agent || 'codex') + projectAccountField + projectModelMode(p?.autoModel) +
    (execution ? `<details class="pj-review-target" data-project-execution>
      <summary>설계·새 카드·충돌 해결 실행기 지정</summary>
      <p class="ums">기존 카드는 유지합니다. 충돌 해결에 API를 쓰면 충돌 구간을 전송합니다. 해결하지 못하면 확인을 요청합니다.</p>
      <label class="row"><input type="checkbox" name="leaderCards"><span>메인이 만든 새 카드에는 메인 실행기 사용</span></label>
    </details>` : '') +
    `<label>필수 MCP 대체 CLI<select name="mcpFallbackAgent">
      <option value="">대체 CLI 없음</option>
      ${['claude', 'codex', 'agy'].map((id) => `<option value="${id}" ${p?.mcpFallbackAgent === id ? 'selected' : ''}>${esc(providerName(id))}</option>`).join('')}
    </select></label>
    ${state.projectCapabilities?.autoCloseDoneTerms===false
      ? '<small class="ums" role="note">프로젝트 전용 터미널은 작업 보호를 위해 자동으로 닫지 않습니다.'+(p?.autoCloseDoneTerms?' 이전 설정은 유지됩니다.':'')+'</small>'
      : `<label class="row" style="gap:6px;cursor:pointer;margin-top:4px"><input type="checkbox" name="autoCloseDoneTerms"${p?.autoCloseDoneTerms ? ' checked' : ''}><span>병합·완료된 태스크 터미널 자동 닫기 (메모리 절약)</span></label>`}` +
    (execution ? `<label class="row"><input type="checkbox" name="earlyChecks"${!p || p.earlyChecks ? ' checked' : ''}><span>구현 중 준비된 파일부터 검증</span></label>
    <small class="ums">격리된 Git 작업의 [파일명] 항목을 선택한 검토자로 미리 확인합니다. 파일 변경 시 다시 검토해 사용량이 늘 수 있습니다.</small>` : '') +
    `<label class="row"><input type="checkbox" name="nativeChecks"${p?.nativeChecks ? ' checked' : ''}><span>선택한 CLI에 읽기 전용 하위 에이전트 활용 요청</span></label>
    <small class="ums">지원하는 CLI에서만 조사·검증을 분담합니다. 내부 실행 수는 허브의 동시 작성 수에 포함되지 않습니다.</small>` +
    projectTaskSizeField(p?.taskSize) + '</div></details>' + genRow +
    (p ? '<small class="ums" data-scope-changes role="status"></small><small class="ums" data-path-change></small>' : '') +
    '<div data-plan-preview role="status"></div>',
    async (f, button) => {
      const draft = {
        name: f.get('name').trim(),
        cwd: f.get('cwd').trim(),
        goal: f.get('goal'),
        taskSize: f.get('taskSize'),
        agent: f.get('agent'),
        mcpFallbackAgent: f.get('mcpFallbackAgent') || '',
        account: f.get('account'),
        model: String(f.get('model') || '').trim(),
        effort: String(f.get('effort') || ''), serviceTier: projectServiceTier(dialog),
        ...(state.projectCapabilities?.autoCloseDoneTerms!==false && {autoCloseDoneTerms:f.has('autoCloseDoneTerms')}),
        ...(state.features?.projectWikiV2 && {useWiki:f.has('useWiki')}),
        planFirst: f.has('planFirst'),
        ...(state.features?.projectAutoModel && {autoModel:f.has('autoModel')}),
        decisions:f.get('decisions')||'', linkedProjects:f.getAll('linkedProjects'),
        nativeChecks: f.get('nativeChecks') === 'on',
        ...(execution && { execution: readProjectExecution(dialog), earlyChecks: f.get('earlyChecks') === 'on' }),
      };
      if ((draft.planFirst || draft.decisions || draft.linkedProjects.length) && state.features?.projectExecutionV3 && !state.features?.projectPlanApproval)
        throw new Error('계획 승인과 공유 결정을 저장하려면 업데이트한 허브 서버가 필요합니다.');
      if (p) keepProjectSettings(draft);
      const key = JSON.stringify(draft);
      if (!p) {
        if (button?.value === 'generate' || (draft.planFirst && (!generated || key!==planKey))) {
          createPlanChanged = false;
          const tasks = await previewProjectPlan(dialog, draft, true, p?.maxConcurrent);
          if (createPlanChanged) {
            dialog.querySelector('[data-plan-preview]').replaceChildren();
            throw new Error('설계 입력이 변경되었습니다. 작업 초안을 다시 만들어주세요.');
          }
          generated = tasks;
          planKey = key;
          updateCreation();
          dialog.querySelector('[data-plan-preview] strong').focus();
          return false;
        }
        const tasks = key === planKey ? generated || [] : [];
        return saveProject({ ...draft, tasks, termIds: [] }, tasks.length ? 'flow' : 'board', '', project => {
          if (!tasks.length && typeof projectLeaderOpen !== 'undefined') projectLeaderOpen.add(project.id);
        });
      }
      if (button?.value === 'generate' || (generated && key !== planKey)) {
        generated = await previewProjectPlan(dialog, draft, true, p?.maxConcurrent);
        planKey = key;
        return false;
      }
      const tasks = [...p.tasks, ...(generated || [])];
      return saveProject({ ...p, ...draft, tasks }, generated ? 'flow' : undefined);
    }, '', p ? '저장' : '프로젝트 만들기');

  function updateCreation() {
    const review=dialog.querySelector('[name=planFirst]').checked;
    const primary=dialog.querySelector('.dlg-foot .primary');
    const generate=dialog.querySelector('button[value=generate]');
    primary.textContent=generated?'계획으로 만들기':review?'계획 미리보기':'프로젝트 만들기';
    generate.hidden=review&&!generated;
    generate.textContent=generated?'초안 다시 만들기':'작업 초안 만들기';
    dialog.querySelector('[data-create-help]').textContent=generated
      ? '작업 '+generated.length+'개를 확인하세요. 만들면 계획이 저장됩니다.'
      : review?'계획을 먼저 검토합니다. 작업은 승인 후에만 실행됩니다.'
        :'바로 만들면 카드 없이 시작합니다. 작업 초안을 만들면 생성 전에 카드를 검토할 수 있습니다.';
  }
  if (!p) {
    updateCreation();
    const clearCreatePlan = event => {
      createPlanChanged = true;
      if (!generated && event.target.name!=='planFirst') return;
      if(generated) dialog.querySelector('[data-plan-preview]').replaceChildren();
      generated = null;
      updateCreation();
    };
    dialog.addEventListener('input', clearCreatePlan);
    dialog.addEventListener('change', clearCreatePlan);
  }

  const nameIn = dialog.querySelector('input[name="name"]');
  const cwdIn = dialog.querySelector('input[name="cwd"]');
  const statusEl = dialog.querySelector('[data-cwd-status]');
  const modeBtns = [...dialog.querySelectorAll('[data-cwd-mode]')];
  const markFolderMode = mode => modeBtns.forEach(b => {
    const selected = b.dataset.cwdMode === mode;
    b.classList.toggle('on', selected);
    b.setAttribute('aria-pressed', String(selected));
  });
  let folderMode = p ? 'existing' : 'internal';
  let cwdEdited = !!p;
  let inspectTimer = null;

  const setFolderMode = (mode) => {
    folderMode = mode;
    markFolderMode(mode);
    if (mode === 'internal' && defaultBase) {
      cwdEdited = false;
      cwdIn.value = projectSlugFolder(defaultBase, nameIn?.value || '');
      cwdIn.dispatchEvent(new Event('change', { bubbles:true }));
      scheduleInspect();
    } else if (mode === 'existing') {
      cwdEdited = true;
    }
  };

  const scheduleInspect = () => {
    clearTimeout(inspectTimer);
    inspectTimer = setTimeout(async () => {
      if (!dialog.isConnected || !statusEl) return;
      const val = cwdIn.value.trim();
      if (!val) {
        statusEl.className = 'fp-status';
        statusEl.textContent = '작업할 폴더 경로를 입력하거나 폴더 선택을 눌러 지정하세요.';
        return;
      }
      try {
        const r = await api(`/api/fs/dirs?path=${encodeURIComponent(val)}`);
        if (!dialog.isConnected) return;
        const inf = r.targetInfo || r.info || {};
        if (inf.isExistingProject) {
          const mTxt = (inf.markers || []).length ? ` · ${inf.markers.join(' · ')}` : '';
          statusEl.className = 'fp-status existing';
          statusEl.innerHTML = `<b>✓ 기존 프로젝트 폴더 감지됨</b> <span>(항목 ${inf.fileCount}개${esc(mTxt)}) — 기존 코드·구조를 분석해 기능 추가/수정 작업을 설계합니다.</span>`;
        } else if (inf.isInternal) {
          statusEl.className = 'fp-status';
          statusEl.innerHTML = `<span>✦ Agent CLI Hub 내부 projects 폴더 — 저장 시 자동 생성됩니다.</span>`;
        } else if (inf.exists) {
          statusEl.className = 'fp-status';
          statusEl.innerHTML = `<span>빈 폴더입니다 — 이 폴더에서 새 프로젝트를 시작합니다.</span>`;
        } else {
          statusEl.className = 'fp-status';
          statusEl.innerHTML = `<span>아직 존재하지 않는 경로입니다. 폴더 선택으로 기존 폴더를 고르거나 내부 projects 경로를 사용하세요.</span>`;
        }
      } catch {}
    }, 220);
  };

  modeBtns.forEach((b) => {
    b.onclick = () => {
      setFolderMode(b.dataset.cwdMode);
      if (b.dataset.cwdMode === 'existing') {
        openFolderPickerDialog(cwdIn.value.trim(), (chosen) => {
          cwdEdited = true;
          setFolderMode('existing');
          cwdIn.value = chosen;
          cwdIn.dispatchEvent(new Event('change', { bubbles:true }));
          if (nameIn && !nameIn.value.trim()) nameIn.value = base(chosen) || '';
          scheduleInspect();
        });
      }
    };
  });

  if (cwdIn) {
    cwdIn.addEventListener('input', () => {
      cwdEdited = true;
      const isInternal = defaultBase && cwdIn.value.toLowerCase().startsWith(defaultBase.toLowerCase());
      markFolderMode(isInternal ? 'internal' : 'existing');
      scheduleInspect();
    });
  }
  if (nameIn && cwdIn && !p && defaultBase) {
    nameIn.addEventListener('input', () => {
      if (!cwdEdited && folderMode === 'internal') {
        cwdIn.value = projectSlugFolder(defaultBase, nameIn.value);
        scheduleInspect();
      }
    });
  }
  const pickBtn = $('#btnPickProjDir', dialog);
  if (pickBtn) {
    pickBtn.onclick = () => {
      openFolderPickerDialog(cwdIn.value.trim(), (chosen) => {
        cwdEdited = true;
        setFolderMode('existing');
        cwdIn.value = chosen;
        cwdIn.dispatchEvent(new Event('change', { bubbles:true }));
        if (nameIn && !nameIn.value.trim()) nameIn.value = base(chosen) || '';
        scheduleInspect();
      });
    };
  }
  const winBtn = $('#btnWinProjDir', dialog);
  if (winBtn) {
    winBtn.onclick = async () => {
      if (winBtn.disabled) return;
      winBtn.disabled = true;
      const prevHTML = winBtn.innerHTML;
      winBtn.textContent = '열림…';
      try {
        const initialPath = cwdIn.value.trim();
        const r = desktopBridge
          ? { ok: true, path: await desktopBridge.pickFolder(initialPath) }
          : await api('/api/fs/pick-dir', { method: 'POST', body: { path: initialPath } });
        if (r.ok && r.path) {
          cwdEdited = true;
          setFolderMode('existing');
          cwdIn.value = r.path;
          cwdIn.dispatchEvent(new Event('change', { bubbles:true }));
          if (nameIn && !nameIn.value.trim()) nameIn.value = base(r.path) || '';
          scheduleInspect();
        } else if (r?.error) {
          toast(r.error, 4000, 'danger');
        }
      } catch (e) {
        if (desktopBridge) console.error('Native folder picker failed', e);
        toast(e.message || String(e), 4000, 'danger');
      } finally {
        if (winBtn.isConnected) { winBtn.disabled = false; winBtn.innerHTML = prevHTML; }
      }
    };
  }

  scheduleInspect();
  bindProjectAccounts(dialog, p?.account, null, p?.model || '', p?.effort || '', { readDefaults: !p, initServiceTier: p?.serviceTier });
  if (execution) bindProjectExecution(dialog, p);
  bindProjectModelMode(dialog);
  const advanced = dialog.querySelector('.pj-project-options');
  advanced.addEventListener('invalid', () => { advanced.open = true; }, true);
  bindProjectSummary(dialog, null, advanced.querySelector('[data-pj-summary]'));
  const keepProjectSettings = p && projectChangeSummary(dialog, p);
}

function projectFollowupForm(p, versionMode = false, existingVersion = '', improvement) {
  const initialVersion = p.versions?.find(item => item.number === existingVersion);
  const canAddToVersion = initialVersion && (!initialVersion.snapshotId || initialVersion.workspace);
  const quick = !!improvement?.quick;
  const draftLabel = quick ? '요청 보내기' : improvement ? '카드 초안 만들기' : '작업 흐름 생성';
  const applyLabel = quick ? '선택한 작업 등록' : '선택한 변경 적용';
  const sourceStamp = version => JSON.stringify([version?.snapshotId, version?.workspace, version?.completedCommit]);
  const cacheKey = `ach.project-plan:${p.id}:${existingVersion}`;
  const cacheScope = JSON.stringify([p.cwd, initialVersion?.snapshotId, initialVersion?.workspace, improvement?.prompt]);
  let savedReview;
  if (improvement) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(cacheKey));
      const chosen = p.versions?.find(item => item.number === saved?.draft?.sourceVersion);
      if (saved?.scope === cacheScope && (saved.mode !== 'existing' || canAddToVersion)
        && (!saved.draft?.sourceVersion || chosen && saved.sourceStamp === sourceStamp(chosen))
        && typeof saved.draft?.goal === 'string' && Array.isArray(saved.tasks) &&
        saved.tasks.length && Array.isArray(saved.selected)) savedReview = saved;
      else sessionStorage.removeItem(cacheKey);
    } catch {}
  }
  const withApi = !!(state.features?.projectExecutionV3 || p.execution);
  const planner = savedReview ? savedReview.draft.execution?.plan : p.execution?.plan;
  const agent = planner?.agent || savedReview?.draft.agent || p.agent || 'codex';
  let generated, planKey;
  let reviewDraft = savedReview?.draft;
  let changedDuringPlanning = false;
  const modeOptions = initialVersion
    ? `<option value="version"${versionMode ? ' selected' : ''}>새 버전으로 시작</option>${canAddToVersion ? `<option value="existing"${versionMode ? '' : ' selected'}>현재 버전 (v${esc(existingVersion)})에 작업 추가</option>` : ''}<option value="followup">기본 작업에 추가</option>`
    : `<option value="followup">기본 작업에 추가</option><option value="version"${versionMode ? ' selected' : ''}>새 버전으로 시작</option>`;
  const showVersionInput = savedReview ? savedReview.mode === 'version' : versionMode;
  const goalHTML = `<label>${quick ? '무엇을 바꾸고 싶나요?' : '개선·버전업 목표'}<textarea name="goal" required maxlength="6000" rows="4"${quick ? ' aria-describedby="pj-improve-keys"' : ''} placeholder="${quick ? '예. 검색이 느려요. 결과가 나올 때까지 진행 상태도 보여주세요.' : '추가할 기능과 완료 기준을 적어주세요'}"></textarea></label>`;
  const settingsHTML = `
    <label>작업 구분<select name="mode">${modeOptions}</select></label>
    <label data-version-field${showVersionInput ? '' : ' hidden'}>버전 번호<input name="version" maxlength="29" placeholder="1.4.0" spellcheck="false" value="${esc(savedReview?.number || '')}"${showVersionInput ? ' required' : ' disabled'}></label>
    ${improvement ? `<label data-new-version-source hidden>기준 버전<select name="sourceVersion">
      <option value="">기본 작업 폴더</option>${(p.versions || []).map(item =>
        `<option value="${esc(item.number)}">${esc(item.number)}</option>`).join('')}</select>
      <span class="ums">기준 버전을 선택하면 파일을 복사해 새 작업 폴더를 엽니다.</span></label>` : ''}
    ${quick ? '' : goalHTML}
    ${projectTaskSizeField(reviewDraft?.taskSize)}
    ${projectAgentField(withApi ? '설계에 사용할 실행기' : '설계에 사용할 CLI', agent, undefined, withApi)}
    <div data-plan-cli>${projectAccountField}${projectModelMode(reviewDraft?.autoModel ?? (!planner && p.autoModel))}</div>${withApi ? projectApiFields : ''}`;
  const dialog = projectDialog(quick ? '프로젝트 개선 시작' : improvement ? '개선 요청 나누기' : '후속 작업 · 버전업 설계', `
    <p class="ums">${esc(p.name)}${quick ? '' : ` · ${esc(initialVersion?.workspace || p.cwd)}`}</p>
    ${quick ? `${goalHTML}<p id="pj-improve-keys" class="ums">필요한 작업과 순서를 제안합니다. Enter 전송 · Shift+Enter 줄바꿈</p>
      <details class="pj-improvement" data-improvement-settings><summary>설정 변경 <span class="ums" data-improve-scope></span></summary>${settingsHTML}</details>` : settingsHTML}
    ${quick ? '' : `<p class="ums">${improvement ? '선택한 범위의 새 카드와 대기 카드 수정안을 만듭니다. 기존 카드의 자동 진행 설정은 유지합니다.' : '기존 목표와 작업 기록을 보존합니다. 자동 진행이 켜져 있으면 추가 후 실행 가능한 작업이 시작됩니다.'}</p>`}
    <div data-plan-preview role="status"></div>
    ${quick ? `<div data-improve-refinement hidden>
      <label>초안에 추가할 요청<textarea name="refine" rows="2" maxlength="6000" placeholder="예. 모바일 화면도 확인해 주세요."></textarea></label>
      <button type="button" class="btn-sm" data-send-refinement>추가 요청 보내기</button>
    </div>` : ''}`, async (f, submitter) => {
    const mode = f.get('mode') || (existingVersion ? 'existing' : 'followup');
    const number = mode === 'existing' ? existingVersion : mode === 'version' ? String(f.get('version') || '').trim().replace(/^v/i, '') : '';
    const sourceVersion = mode === 'version' ? String(f.get('sourceVersion') || '') : '';
    if (mode === 'version' && !/^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/.test(number)) {
      throw new Error('버전 번호를 1.2.0 형식으로 입력하세요.');
    }
    if (mode === 'version' && p.versions?.some((version) => version.number === number)) throw new Error('이미 등록된 버전 번호입니다.');
    dialog.querySelector('[role=alert]').textContent = '';
    const refining = submitter?.hasAttribute('data-refine-submit');
    const extraRequest = refining ? String(f.get('refine') || '').trim() : '';
    if (refining && (!generated || !extraRequest)) { refineInput.focus(); return false; }
    const goal = [f.get('goal').trim(), extraRequest].filter(Boolean).join('\n\n');
    if (goal.length > 6000) throw new Error('전체 요청은 6,000자까지 보낼 수 있습니다. 요청을 줄여주세요.');
    const selectedAgent = f.get('agent');
    const draft = { projectId: p.id, name: p.name, cwd: p.cwd, goal, agent: selectedAgent,
      autoModel: f.has('autoModel'),
      taskSize: f.get('taskSize'),
      account: f.get('account') === 'inherit' ? p.account || '' : f.get('account'),
      model: String(f.get('model') || ''), effort: String(f.get('effort') || ''), serviceTier: projectServiceTier(dialog), ...(mode === 'existing' ? { projectVersion: existingVersion } : {}),
      ...(improvement ? { reviewChanges: true, ...(mode === 'version' ? { newVersionPlan: true, sourceVersion } : {}) } : {}) };
    if (withApi && projectApiMode(selectedAgent)) {
      draft.execution = { plan: projectApiFormValue(f, selectedAgent) };
      Object.assign(draft, { agent: p.agent, account: '', model: '', effort: '' });
    }
    const key = JSON.stringify([draft, mode, number]);
    if (!generated || refining || (!improvement && planKey !== key)) {
      changedDuringPlanning = false;
      let tasks;
      try { tasks = await previewProjectPlan(dialog, draft, true, p.maxConcurrent); }
      catch (error) {
        if (refining && !changedDuringPlanning) renderProjectPlanChanges(preview, generated, f.getAll('planTask'), p.maxConcurrent);
        throw error;
      }
      generated = tasks;
      if (improvement && changedDuringPlanning) {
        resetDraftBtn();
        throw new Error('설계 설정이 변경되었습니다. 카드 초안을 다시 만드세요.');
      }
      planKey = key;
      const btn = $('.dlg-foot .primary', dialog);
      btn.textContent = improvement ? applyLabel : number ? '버전 작업 등록' : '후속 작업 추가';
      if (improvement) {
        if (refining) {
          goalInput.value = goal;
          if (refineInput.value.trim() === extraRequest) refineInput.value = '';
        }
        if (refineSection) refineSection.hidden = false;
        reviewDraft = draft;
        reviewMode = mode;
        reviewVersion = number;
        storeReview();
        return false;
      }
      const pv = dialog.querySelector('[data-plan-preview]');
      if (pv) pv.insertAdjacentHTML('afterbegin', '<p class="ums" style="margin:0 0 8px;color:var(--accent);font-weight:600">초안 생성 완료 — 아래 버튼을 한 번 더 눌러 저장하세요.</p>');
      btn.focus();
      return false;
    }
    const selectedIds = f.getAll('planTask');
    if (improvement) {
      const { selected, missing } = projectPlanSelection(generated, selectedIds);
      if (!selected.length || missing.length) {
        dialog.querySelector('[data-plan-selection]').focus();
        return false;
      }
    }
    const r = await api(projectBoardUrl(p.id));
    if (r.error) throw new Error(r.error);
    const latest = r.projects?.find((x) => x.id === p.id);
    if (!latest || latest.cwd !== draft.cwd || JSON.stringify(p.execution) !== JSON.stringify(latest.execution)) {
      throw new Error('프로젝트 또는 실행 설정이 변경되었습니다. 후속 작업 설계를 다시 열어주세요.');
    }
    if (mode === 'version' && latest.versions?.some((version) => version.number === number)) throw new Error('이미 등록된 버전 번호입니다.');
    const versions = latest.versions || [];
    if (improvement) {
      const current = versions.find(item => item.number === number);
      if (mode === 'existing' && (!current || current.snapshotId !== initialVersion?.snapshotId || current.workspace !== initialVersion?.workspace)) {
        throw new Error('버전 작업 폴더가 변경되었습니다. 개선 요청을 다시 열어주세요.');
      }
      const tasks = applyProjectPlanChanges(latest, generated, selectedIds, number);
      if (!tasks) {
        resetDraftBtn();
        throw new Error('수정할 카드가 변경되었습니다. 최신 카드로 초안을 다시 만드세요.');
      }
      const marks = new Map(generated.filter(task => selectedIds.includes(task.id))
        .map(task => [task.planTarget?.id || task.id, task.planTarget ? '수정' : '추가']));
      const baseline = p.versions?.find(item => item.number === sourceVersion);
      const source = versions.find(item => item.number === sourceVersion);
      if (sourceVersion && (!source || sourceStamp(source) !== sourceStamp(baseline))) {
        resetDraftBtn();
        throw new Error('기준 버전이 변경되었습니다. 초안을 다시 만드세요.');
      }
      const update = sourceVersion ? { id: p.id, revision: latest.revision, snapshotVersion: number, sourceVersion,
        versionGoal: draft.goal, plannedTasks: tasks.filter(task => selectedIds.includes(task.id)) }
        : { ...latest, versions: mode === 'version' ? [...versions, { number, goal: draft.goal }] : versions, tasks };
      await saveProject(update, 'board', number, () => {
        projectRecentPlan.set(JSON.stringify([p.id, number]), marks);
        clearReview();
        improvement.onApplied?.();
      });
      return;
    }
    const tasks = number ? generated.map((task) => ({ ...task, version: number })) : generated;
    await saveProject({ ...latest, versions: mode === 'version' ? [...versions, { number, goal: draft.goal }] : versions, tasks: [...latest.tasks, ...tasks] }, 'flow', number);
  }, '', draftLabel);
  const preview = dialog.querySelector('[data-plan-preview]');
  const form = dialog.querySelector('form');
  const goalInput = form.elements.goal;
  const refineInput = form.elements.refine;
  const refineSection = dialog.querySelector('[data-improve-refinement]');
  let reviewMode = savedReview?.mode, reviewVersion = savedReview?.number;
  const clearReview = () => { try { sessionStorage.removeItem(cacheKey); } catch {} };
  const storeReview = () => {
    if (!generated || !reviewDraft) return;
    const selected = new FormData(dialog.querySelector('form')).getAll('planTask');
    const chosen = p.versions?.find(item => item.number === reviewDraft.sourceVersion);
    try { sessionStorage.setItem(cacheKey, JSON.stringify({ scope: cacheScope, tasks: generated, selected, draft: reviewDraft,
      mode: reviewMode, number: reviewVersion, sourceStamp: sourceStamp(chosen) })); } catch {}
  };
  const resetDraftBtn = event => {
    if (event?.target.closest('[data-plan-preview], [data-improve-refinement]')) return;
    if (event?.type === 'change' && event.target === goalInput) return;
    changedDuringPlanning = true;
    if (!generated) return;
    if (improvement) {
      generated = null;
      preview.textContent = '';
      clearReview();
      if (refineSection) refineSection.hidden = true;
    }
    $('.dlg-foot .primary', dialog).textContent = draftLabel;
  };
  dialog.querySelector('form')?.addEventListener('input', resetDraftBtn);
  dialog.querySelector('form')?.addEventListener('change', resetDraftBtn);
  const modeSelect = dialog.querySelector('[name=mode]');
  const sourceSelect = dialog.querySelector('[name=sourceVersion]');
  if (sourceSelect) sourceSelect.value = reviewDraft?.sourceVersion ?? existingVersion;
  if (savedReview?.mode) modeSelect.value = savedReview.mode;
  const showVersionFields = () => {
    const version = modeSelect.value === 'version';
    const field = dialog.querySelector('[data-version-field]');
    field.hidden = !version;
    const input = field.querySelector('input');
    input.required = version;
    input.disabled = !version;
    if (improvement && version && !input.value) {
      const latest = (p.versions || []).map(item => item.number.split('.').map(Number))
        .sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0];
      input.value = latest && latest[2] < 999999999 ? [latest[0], latest[1], latest[2] + 1].join('.') : latest ? '' : '1.0.0';
    }
    const sourceField = dialog.querySelector('[data-new-version-source]');
    if (sourceField) {
      sourceField.hidden = !version;
      sourceSelect.disabled = !version;
    }
    if (!generated) $('.dlg-foot .primary', dialog).textContent = draftLabel;
  };
  modeSelect.addEventListener('change', showVersionFields);
  showVersionFields();
  if (quick) {
    const settings = dialog.querySelector('[data-improvement-settings]');
    const scopeLabel = settings.querySelector('[data-improve-scope]');
    const syncScope = () => {
      const source = sourceSelect.value;
      const target = form.elements.version.value.trim().replace(/^v/i, '');
      scopeLabel.textContent = modeSelect.value === 'version'
        ? `· ${source ? `v${source}` : '기본 작업'} → ${target ? `v${target}` : '새 버전'}`
        : modeSelect.value === 'existing' ? `· v${existingVersion}` : '· 기본 작업';
    };
    settings.addEventListener('input', syncScope);
    settings.addEventListener('change', syncScope);
    settings.addEventListener('invalid', () => { settings.open = true; }, true);
    syncScope();
    const refineSubmit = document.createElement('button');
    refineSubmit.type = 'submit';
    refineSubmit.hidden = true;
    refineSubmit.setAttribute('data-refine-submit', '');
    form.append(refineSubmit);
    const sendRefinement = dialog.querySelector('[data-send-refinement]');
    sendRefinement.onclick = () => form.requestSubmit(refineSubmit);
    const submitOnEnter = (event, button) => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229 || button.disabled) return;
      event.preventDefault();
      form.requestSubmit(button);
    };
    const primary = $('.dlg-foot .primary', dialog);
    goalInput.onkeydown = event => { if (!generated) submitOnEnter(event, primary); };
    refineInput.onkeydown = event => submitOnEnter(event, refineSubmit);
  }
  dialog.addEventListener('close', () => {
    if (dialog.querySelector('.pj-plan-prog:not(.done)')) {
      api('/api/projects/plan/cancel', { method: 'POST', body: { projectId: p.id, name: p.name } }).catch(() => {});
    }
  });
  const initial = planner || reviewDraft || (agent === p.agent && p);
  bindProjectAccounts(dialog, initial?.account || '', p, initial?.model || '', initial?.effort || '',
    { ignoreAgent: withApi ? projectApiMode : undefined, initServiceTier: initial?.serviceTier });
  bindProjectModelMode(dialog);
  if (withApi) bindProjectApiFields(dialog, dialog.querySelector('[name=agent]'), dialog.querySelector('[data-plan-cli]'), planner);
  if (improvement) {
    const goal = dialog.querySelector('[name=goal]');
    goal.value = reviewDraft?.goal ?? improvement.prompt;
    preview.addEventListener('project-plan-selection-change', storeReview);
    if (savedReview) {
      generated = savedReview.tasks;
      renderProjectPlanChanges(preview, generated, savedReview.selected, p.maxConcurrent);
      $('.dlg-foot .primary', dialog).textContent = applyLabel;
      if (refineSection) refineSection.hidden = false;
    } else goal.focus();
  }
}

function projectSnapshotForm(p, selected, sourceFileRun, openWorkspace = false) {
  const versions = p.versions || [];
  const last = (selected || versions.at(-1))?.number.split('.').map(Number);
  let number = '1.0.0';
  if (last) {
    do { last[2]++; number = last.join('.'); }
    while (versions.some((item) => item.number === number));
    if (last[2] > 999999999) number = '';
  }
  const tasks = sourceFileRun ? p.tasks.filter(task => task.id === p.fileRuns?.find(run => run.id === sourceFileRun.id)?.taskId)
    : p.tasks.filter(task => (task.version || '') === (selected?.number || ''));
  const creating = openWorkspace || sourceFileRun;
  const action = creating ? '버전 생성' : '보관본 저장';
  const basis = sourceFileRun ? '실행 스냅샷' : selected ? 'v' + selected.number : '기본 작업';
  const done = tasks.filter(task=>task.stage==='done');
  const pending = tasks.filter(task=>task.stage!=='done');
  const dialog = projectDialog(openWorkspace ? '새 버전' : sourceFileRun ? '스냅샷에서 이어 작업' : '버전 저장', `
    <b>${esc(basis)} → ${creating ? '새 버전 작업 폴더' : '현재 파일 보관'}</b>
    <p class="ums">${creating ? '파일만 복사하고 카드는 기준 버전에 남깁니다. 새 폴더에서 메인 채팅으로 다음 작업을 시작하세요.'
      : '현재 파일을 보관하고 원본 폴더에서 계속 작업할 수 있습니다. 보관본으로 작업하려면 별도 폴더를 여세요.'}</p>
    <p class="ums">완료 ${done.length} · 미완료 ${pending.length}</p>
    <label>버전 번호<input name="version" value="${esc(number)}" placeholder="1.2.0" maxlength="29" required autofocus></label>
    <label>버전 메모<textarea name="goal" maxlength="6000" rows="3"></textarea></label>
    ${openWorkspace ? '' : projectVersionResultsHTML(pending, '미완료 작업') +
      (done.length ? `<details><summary>완료된 작업 ${done.length}개</summary>${projectVersionResultsHTML(done)}</details>` : '')}`, async (form, button) => {
    const version = form.get('version').trim().replace(/^v/i, '');
    if (!/^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/.test(version)) throw new Error('버전 번호를 1.2.0 형식으로 입력하세요.');
    if (versions.some(item=>item.number===version)) {
      dialog.querySelector('[name=version]').select();
      throw new Error('이미 사용 중인 버전 번호입니다.');
    }
    button.textContent = '저장 중…';
    try {
      await saveProject({ id: p.id, revision: p.revision, snapshotVersion: version,
        sourceVersion: selected?.number, sourceFileRun, openWorkspace, versionGoal: form.get('goal') }, openWorkspace ? 'board' : 'versions', version,
      openWorkspace ? () => projectLeaderOpen.add(p.id) : undefined);
      toast(sourceFileRun || openWorkspace ? '이 버전의 작업 폴더를 열었습니다.' : '버전 파일을 저장했습니다.');
      if (openWorkspace) requestAnimationFrame(() => {
        if (state.sel.id===p.id && state.sel.version===version) $('#projectLeaderInput')?.focus();
      });
    } finally { button.textContent = action; }
  }, '', action);
  mountVersionTaskResults(dialog, p.id);
  return dialog;
}

function projectVersionResultsHTML(tasks, heading = '카드별 작업 결과') {
  const checks = { pass: '검증 통과', fail: '검증 실패', running: '검증 중', unknown: '검증 확인 불가' };
  return tasks.length ? `<section class="pj-version-results"><h4>${esc(heading)}</h4>
    ${tasks.map(task => {
      const info = [task.title, projectStages.find(([id]) => id === task.stage)?.[1] || task.stage, checks[task.verification]].filter(Boolean).map(esc).join(' · ');
      return task.id ? `<details data-version-result="${esc(task.id)}"><summary>${info}</summary>
        <div data-version-result-body class="ums"></div></details>` : `<p>${info}</p>`;
    }).join('')}</section>` : '';
}

function mountVersionTaskResults(dialog, projectId, captured) {
  for (const detail of dialog.querySelectorAll('[data-version-result]')) {
    const host = detail.querySelector('[data-version-result-body]');
    let loaded = false;
    detail.addEventListener('toggle', async () => {
      if (!detail.open || loaded) return;
      loaded = true;
      host.textContent = '카드 결과를 불러오는 중…';
      try {
        const taskId = detail.dataset.versionResult;
        const result = captured ? captured.tasks.find(item => item.id === taskId)
          : await api('/api/projects/task-result?' + new URLSearchParams({ projectId, taskId, changes: 1 }), { requireOk: true });
        if (!result) { host.textContent = '저장 당시 작업 결과 기록이 없습니다.'; return; }
        const verification = result.verification;
        const check = { pass: '통과', fail: '실패', running: '실행 중', unknown: '확인 불가' }[verification?.status];
        const files = Array.isArray(result.files) ? result.files : [];
        const label = { snapshot: '카드 실행의 변경 파일', 'working-tree': '현재 작업 폴더의 변경 파일' }[result.source];
        if (result.source === 'start') {
          host.textContent = '실행 시작 시점으로 저장했습니다. 완료 결과와 변경 파일은 포함되지 않습니다.';
          return;
        }
        host.innerHTML = `<p>${check ? `${verification.older ? '이전 실행 검증' : '검증'} · ${check}` : '검증 기록 없음'}</p>
          ${result.output ? `<details><summary>${captured ? '저장 당시 실행 결과' : '최근 실행 결과'}</summary><pre class="mdpre">${esc(result.output)}</pre></details>` : '<p>기록된 응답 없음</p>'}
          <p>${label ? `${label} ${result.total}개` : esc(result.fileError || '변경 파일 기록 없음')}</p>
          ${files.length ? `<ul>${files.map(file => `<li>${esc(file.status)} · <code>${esc(file.path)}</code></li>`).join('')}</ul>` : ''}
          ${result.total > files.length ? '<p>앞의 100개 파일을 표시합니다.</p>' : ''}`;
      } catch (error) { loaded = false; host.textContent = error.message; }
    });
  }
}

function projectFileRunHistoryHTML(p) {
  const runs = (p.fileRuns || []).filter((run) => run.startedAt).reverse();
  if (!runs.length) return '';
  return `<h3>작업 실행 스냅샷</h3>${runs.map((run) => {
    const task = p.tasks.find((item) => item.id === run.taskId);
    const current = task?.lastRun?.fileRunId === run.id ? task : null;
    const state = run.finishedAt ? { stage: 'done', reviewStatus: run.reviewStatus, reviewNote: run.reviewNote } : current;
    const rows = [['start', '시작', '시작 파일 보기', run.startedAt], ['finish', '완료', '완료 파일 보기', run.finishedAt]];
    return `<section class="pj-version" data-file-run="${esc(run.id)}" tabindex="-1">
      <div class="row">${task ? `<button type="button" class="ghost btn-sm" data-file-run-task="${esc(task.id)}">${esc(run.title)}</button>` : `<b>${esc(run.title)}</b>`}
        ${state ? stageBadgeHTML(state.stage) + ' ' + projectReviewBadgeHTML(state, false) : ''}</div>
      ${run.error ? `<p class="ums">${esc(run.error)}</p>` : ''}
      ${rows.filter(([, , , at]) => at).map(([phase, label, action, at]) => `<div class="row" data-file-run-phase="${phase}">
        <span>${label} · <time datetime="${new Date(at).toISOString()}">${new Date(at).toLocaleString()}</time></span>
        <button type="button" class="btn-sm" data-file-run-view>${action}</button>
        <button type="button" class="btn-sm" data-file-run-restore>이 스냅샷에서 이어 작업</button>
      </div>`).join('')}
    </section>`;
  }).join('')}`;
}

async function viewFileRunSnapshot(p, { id, phase }) {
  try {
    const params = new URLSearchParams({ id: p.id, run: id, phase });
    const { files, error } = await api('/api/projects/file-snapshots?' + params);
    if (error) throw new Error(error);
    openDrawer({ title: phase === 'start' ? '시작 스냅샷 파일' : '완료 스냅샷 파일',
      bodyHTML: files.length ? `<ul>${files.map((name) => `<li><code>${esc(name)}</code></li>`).join('')}</ul>` : '<p>저장된 파일이 없습니다.</p>',
      footerHTML: '<button data-drw-close>닫기</button>', width: 540 });
  } catch (error) { toast(error.message, 6000, 'danger'); }
}

function editProjectScope(p) {
  const version = p.scope?.version;
  if (!version) return projectForm(p);
  return projectDialog('버전 목표 수정',
    `<label>목표 · 완료 기준<textarea name="goal" required autofocus maxlength="6000" rows="5">${esc(version.goal)}</textarea></label>`,
    (form) => saveProject({ id: p.id, revision: p.revision, editVersionGoal: version.number, versionGoal: form.get('goal').trim() }));
}

async function restoreProjectVersion(p, version, button, tab = 'versions') {
  button.disabled = true;
  button.textContent = '작업 폴더 준비 중…';
  try {
    await saveProject({ id: p.id, revision: p.revision, restoreVersion: version.number }, tab, version.number);
    toast('이 버전의 작업 폴더를 열었습니다.');
  } catch (error) { toast(error.message, 6000, 'danger'); }
  finally { button.disabled = false; button.textContent = '이 버전에서 이어 작업'; }
}

function projectVersions(p) {
  const view = $('#projectContent');
  const versions = p.versions || [];
  const selected = versions.find((version) => version.number === state.sel.version);
  const needsWorkspace = selected?.snapshotId && !selected.workspace;
  const canSave = !needsWorkspace;
  const list = [...versions].reverse();
  if (selected) list.sort((a,b) => Number(b === selected) - Number(a === selected));
  view.innerHTML = `<h2 class="sr-only">프로젝트 버전</h2><div class="row pj-version-actions">
      ${typeof mountProjectLeader === 'function' ? '' : '<button type="button" class="btn-sm" id="projectNewVersion">새 버전업 설계</button>'}
      ${canSave ? `<button type="button" class="${selected ? 'btn-sm' : 'primary'}" id="projectSaveSnapshot" title="현재 작업 폴더의 파일 상태를 스냅샷으로 저장해 나중에 복원하거나 이어 작업할 수 있습니다">작업 파일 스냅샷 저장</button>` : ''}
      ${selected && canSave ? `
      <button type="button" class="primary" id="projectVersionTask">이 버전에 작업 추가</button>` : ''}
      ${needsWorkspace ? '<button type="button" class="primary" id="projectRestoreVersion">이 버전에서 이어 작업</button>' : ''}
    </div>
    <p class="ums">${selected ? `선택한 작업 · v${esc(selected.number)}` : '선택한 작업 · 기본 작업'} · 파일 보관과 새 버전 작업을 구분해 선택하세요.</p>
    ${list.length ? list.map((version) => {
      const tasks = p.tasks.filter((task) => task.version === version.number);
      const done = tasks.filter((task) => task.stage === 'done').length;
      const stateLabel = version.snapshotId ? (version.workspace ? '작업 폴더 열림' : '파일 저장됨')
        : version.completedCommit ? (done < tasks.length ? '확정 후 작업 중' : '확정') : tasks.length && done === tasks.length && version.baseCommit ? '확정 가능' : '작업 중';
      const isCur = selected && selected.number === version.number;
      return `<section class="pj-version${isCur ? ' is-current' : ''}">
        <div class="row" style="justify-content:space-between;flex-wrap:wrap">
          <h3><button type="button" class="ghost" data-open-version="${esc(version.number)}">v${esc(version.number)}</button> <span class="badge">${stateLabel}</span>${isCur ? ' <span class="badge ok">선택됨</span>' : ''}</h3>
          ${tasks.length ? `<span class="ums">완료 ${done}/${tasks.length}</span>` : ''}
        </div>
        <div class="pj-version-brief">
          <span class="ums" data-version-summary="${esc(version.number)}">검증 조회 중…</span>
          ${isCur && needsWorkspace ? '' : `<button type="button" class="btn-sm" data-work-version="${esc(version.number)}">${version.snapshotId && !version.workspace ? '보관본과 작업 폴더 확인' : '이 버전에서 작업'}</button>`}
        </div>
        <p class="pj-version-goal">${esc(version.goal)}</p>
        ${version.baseCommit ? `<div class="ums">시작 커밋 <code title="${esc(version.baseCommit)}">${esc(version.baseCommit.slice(0, 12))}</code></div>` : ''}
        ${version.completedCommit ? `<div class="ums">확정 커밋 <code title="${esc(version.completedCommit)}">${esc(version.completedCommit.slice(0, 12))}</code></div>` : ''}
        ${isCur && tasks.length ? `<ul class="pj-version-task-list">${tasks.map((task) => `<li><div class="pj-version-task">
          <button type="button" class="ghost btn-sm" data-version-task="${esc(task.id)}">${esc(task.title)}</button>
          <div class="row">${stageBadgeHTML(task.stage)} ${needsWorkspace ? '' : projectStartBtnHTML(p, task)}</div>
        </div></li>`).join('')}</ul>` : ''}
        ${isCur && !version.snapshotId && version.baseCommit ? `<button type="button" class="btn-sm" data-finalize-version="${esc(version.number)}">버전 변경 확인</button>` : ''}
        ${isCur && version.snapshotId ? `<button type="button" class="btn-sm" data-saved-version-results="${esc(version.number)}">저장 당시 작업 결과</button>` : ''}
      </section>`;
    }).join('') : !p.fileRuns?.some((run) => run.startedAt) ? '<div class="pj-empty">등록된 버전이 없습니다.</div>' : ''}
    ${selected ? '' : projectFileRunHistoryHTML(p)}`;
  if (versions.length) void projectVersionSummaries(view, p);
  view.onclick = async (event) => {
    const pick = event.target.closest('[data-work-version]');
    if (pick) {
      const target = versions.find(row=>row.number===pick.dataset.workVersion);
      return openProject(p.id, target.snapshotId && !target.workspace ? 'versions' : 'board', target.number);
    }
    const fileRunTask = p.tasks.find((task) => task.id === event.target.closest('[data-file-run-task]')?.dataset.fileRunTask);
    if (fileRunTask) return openProjectTaskDrawer(scopedProject(p, fileRunTask.version), fileRunTask);
    const phase = event.target.closest('[data-file-run-phase]')?.dataset.fileRunPhase;
    if (phase) {
      const source = { id: event.target.closest('[data-file-run]').dataset.fileRun, phase };
      if (event.target.closest('[data-file-run-restore]')) return projectSnapshotForm(p, null, source);
      if (event.target.closest('[data-file-run-view]')) return viewFileRunSnapshot(p, source);
    }
    const version = event.target.closest('[data-open-version]')?.dataset.openVersion;
    if (version) return openProject(p.id, 'design', version);
    if (event.target.closest('#projectVersionBack')) return openProject(p.id, 'versions', '');
    if (event.target.closest('#projectVersionDesign')) return openProject(p.id, 'design', selected.number);
    if (event.target.closest('#projectSaveSnapshot')) return projectSnapshotForm(p, selected);
    const restore = event.target.closest('#projectRestoreVersion');
    if (restore && selected) return restoreProjectVersion(p, selected, restore);
    if (event.target.closest('#projectNewVersion')) return projectFollowupForm(p, true);
    if (event.target.closest('#projectVersionPlan') && selected) return projectFollowupForm(p, false, selected.number);
    if (event.target.closest('#projectVersionTask') && selected) return taskForm(p, null, false, '', selected.number);
    const action = event.target.closest('[data-start-task]');
    if (action) return runProjectCardAction(scopedProject(p, selected.number), p.tasks.find((task) => task.id === action.dataset.startTask), action);
    const id = event.target.closest('[data-version-task]')?.dataset.versionTask;
    if (id) return openProjectTaskDrawer(scopedProject(p, selected.number), p.tasks.find((task) => task.id === id));
    const snapshot = event.target.closest('[data-saved-version-results]');
    if (snapshot) {
      snapshot.disabled = true;
      try {
        const { results } = await api('/api/projects/version-results?' + new URLSearchParams({ projectId: p.id, version: snapshot.dataset.savedVersionResults }), { requireOk: true });
        if (snapshot.isConnected) {
          const drawer = openDrawer({ title: '저장 당시 작업 결과',
            bodyHTML: results?.tasks?.length ? projectVersionResultsHTML(results.tasks) : '<p>저장 당시 작업 결과 기록이 없습니다.</p>',
            footerHTML: '<button data-drw-close>닫기</button>' });
          if (results) mountVersionTaskResults(drawer, p.id, results);
        }
      } catch (error) { toast(error.message, 6000, 'danger'); }
      finally { snapshot.disabled = false; }
      return;
    }
    const button = event.target.closest('[data-finalize-version]');
    if (!button) return;
    button.disabled = true;
    try {
      const number = button.dataset.finalizeVersion;
      const version = p.versions.find(item => item.number === number);
      const result = await api('/api/projects/version-summary?' + new URLSearchParams({ projectId: p.id, version: number }), { requireOk: true });
      if (!button.isConnected) return;
      const pending = result.tasks.filter(task => task.stage !== 'done').length;
      const canConfirm = !version.completedCommit && result.baseIncluded && !result.dirty && result.tasks.length > 0 && !pending;
      const scopedTasks = p.tasks.filter(task => task.version === number);
      const tasks = result.tasks.map((task, index) => task.id || task.title !== scopedTasks[index]?.title
        ? task : { ...task, id: scopedTasks[index].id });
      const unchecked = tasks.filter(task => task.verification !== 'pass');
      const contents = `${unchecked.length && !version.completedCommit ? `<p class="pj-check-warning">검증 확인 필요 ${unchecked.length}개 · ${unchecked.map(t=>esc(t.title)).join(', ')}</p>` : ''}
        <p class="ums"><code>${esc(result.base.slice(0, 12))}</code> → <code>${esc(result.head.slice(0, 12))}</code></p>
        ${result.baseIncluded ? '' : '<p>현재 커밋에 버전 시작 커밋이 포함되지 않습니다. 작업 브랜치를 확인하세요.</p>'}
        ${result.dirty ? '<p>아직 커밋하지 않은 변경이 있습니다. 작업 폴더를 정리한 뒤 확정할 수 있습니다.</p>' : ''}
        <details><summary>커밋에 포함된 변경 파일 ${result.total}개</summary><ul>${result.files.map(file => `<li><code>${esc(file.path)}</code> · ${esc(file.status)}</li>`).join('')}</ul>${result.total > result.files.length ? '<p class="ums">앞의 100개 파일을 표시합니다.</p>' : ''}</details>
        ${version.completedCommit ? (result.savedResults?.tasks?.length ? projectVersionResultsHTML(result.savedResults.tasks)
          : '<p>저장 당시 작업 결과 기록이 없습니다.</p>')
          : projectVersionResultsHTML(tasks, `포함 작업 ${tasks.length}개 · 미완료 ${pending}개`)}`;
      if (canConfirm) {
        const dialog = projectDialog(`v${number} 변경 확인`, contents, () => saveProject({ id: p.id, revision: p.revision,
          finalizeVersion: number, expectedHead: result.head }, 'versions', undefined, () => {
            const notice = toast(`v${number} 확정 완료`);
            window.hubMotion?.burst(notice);
          }), '', '이 커밋으로 확정');
        mountVersionTaskResults(dialog, p.id);
      } else {
        const drawer = openDrawer({ title: `v${number} 변경 확인`, bodyHTML: contents, footerHTML: '<button data-drw-close>닫기</button>' });
        mountVersionTaskResults(drawer, p.id, result.savedResults);
      }
    }
    catch (error) { toast(error.message, 6000, 'danger'); }
    finally { button.disabled = false; }
  };
}

function cleanTaskPreview(raw) {
  return String(raw || '')
    .replace(/\[(?:Primary Sources\s*&\s*Assumptions|Methods\s*&\s*Boundaries|Independent Validation|Verification|Assumptions|Context)\]\s*/gi, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}
window.cleanTaskPreview = cleanTaskPreview;

// Scannable Task List: Task Kind Color Badge + Stage Badge + 1-Click Embedded Sub-Dev Chat (`💬 서브 개발`)
function showProjectGoal(goal) {
  const d = document.createElement('dialog');
  d.className = 'pj-dialog pj-goal-dialog';
  d.setAttribute('aria-labelledby', 'projectGoalTitle');
  d.innerHTML = `<div class="dlg-head">
    <h3 id="projectGoalTitle">목표 · 완료 기준</h3>
    <button type="button" class="ghost icon-btn btn-sm" aria-label="닫기" autofocus>${window.UI_ICO?.close || '✕'}</button>
  </div><div class="pj-goal-body">${esc(goal)}</div>`;
  document.body.append(d);
  d.querySelector('button').onclick = () => d.close();
  d.addEventListener('close', () => d.remove(), { once: true });
  d.showModal();
}

function projectDesign(p) {
  const ico = window.UI_ICO || {};
  const host = $('#projectContent');
  const byParent = new Map();
  const topTasks = [];
  const taskIds = new Set(p.tasks.map((t) => t.id));
  for (const t of p.tasks) {
    if (t.parentId && taskIds.has(t.parentId)) {
      (byParent.get(t.parentId) || byParent.set(t.parentId, []).get(t.parentId)).push(t);
    } else {
      topTasks.push(t);
    }
  }

  const rowHTML = (t, numMark) => {
    const subs = byParent.get(t.id) || [];
    const subDone = subs.filter((s) => s.stage === 'done').length;
    const deps = t.after.map((id) => p.tasks.find((x) => x.id === id)?.title).filter(Boolean);
    const summary = [t.detail ? cleanTaskPreview(t.detail) : '', deps.length ? `← ${deps.join(', ')}` : ''].filter(Boolean).join(' · ');
    const k = typeof taskKindOf === 'function' ? taskKindOf(t) : 'dev';
    const chatCnt = (p.subChats?.[t.id] || []).length;
    const tokBadge = typeof taskTokenBadgeHTML === 'function' ? taskTokenBadgeHTML(p, t, true) : '';
    const subTip = `클릭해 우측 상세 패널에서 하위 서브태스크 ${subs.length}개 확인`;
    const menuAria = `${t.title} 메뉴`;
    const showSummary = t.stage !== 'done' && summary;
    const collapsed = typeof isTaskCollapsed === 'function' && isTaskCollapsed(p.id, t.id);
    return `<div class="pj-row${t.stage === 'done' ? ' is-done' : ''}${t.autoExclude ? ' is-auto-off' : ''}${collapsed ? ' is-collapsed' : ''}" data-task-row="${esc(t.id)}">
      <span class="pj-step-num ${esc(t.stage)} kind-${esc(k)}" title="${esc(projectStages.find((s) => s[0] === t.stage)?.[1] || t.stage)}">${numMark}</span>
      <div class="pj-row-main">
        <div class="pj-row-head">
          ${typeof collapseBtnHTML === 'function' ? collapseBtnHTML(collapsed, t.id) : ''}
          ${typeof kindBadgeHTML === 'function' ? kindBadgeHTML(t) : ''}
          <button data-plan-task="${esc(t.id)}" class="pj-title">${esc(t.title)}</button>
        </div>
        <div class="pj-row-badges">
          ${t.stage !== 'planned' ? stageBadgeHTML(t.stage) : ''}
          ${typeof projectReviewBadgeHTML === 'function' ? projectReviewBadgeHTML(t) : ''}
          ${subs.length ? `<span class="badge" title="${esc(subTip)}">서브 ${subDone}/${subs.length}</span>` : ''}
          ${tokBadge}
        </div>
        ${showSummary ? `<div class="pj-row-desc">${esc(summary)}</div>` : ''}
        ${typeof projectReviewNoteHTML === 'function' ? projectReviewNoteHTML(t, true) : ''}
        ${t.lastRun || t.launchBlock ? `<div class="row">${projectLastRunHTML(t)}</div>` : ''}
      </div>
      <div class="pj-row-acts">
        <button type="button" class="pj-auto-sw${t.autoExclude ? ' off' : ' on'}" data-toggle-auto="${esc(t.id)}" aria-pressed="${!t.autoExclude}" title="${t.autoExclude ? '자동 진행에서 제외됨 (클릭해 포함)' : '자동 진행에 포함됨 (클릭해 제외)'}">${t.autoExclude ? '자동 제외' : '자동 대상'}</button>
        <button class="ghost btn-sm" data-subchat-task="${esc(t.id)}" title="이 태스크 안에서 채팅 기반으로 서브 개발 진행">${ico.chat || ''} 서브 개발${chatCnt ? ` <b>${chatCnt}</b>` : ''}</button>
        ${projectCliBadgeHTML(p, t)}
        <span class="pj-act-status">${projectStartBtnHTML(p, t)}</span>
        <button class="ghost icon-btn btn-sm" data-task-more="${esc(t.id)}" aria-label="${esc(menuAria)}" aria-haspopup="menu" aria-expanded="false">${ico.more || '⋯'}</button>
      </div>
    </div>`;
  };

  const assigned = p.execution?.card || p;
  const defCfg = [projectApiName(assigned.agent || 'codex'), assigned.autoModel ? '모델·추론 자동' : assigned.model || '', !assigned.autoModel && assigned.effort ? `추론 ${assigned.effort}` : ''].filter(Boolean).join(' · ');
  const goal = (p.scope?.version?.goal ?? p.goal) || '작업 설계에서 목표와 완료 기준을 입력하세요.';
  const goalPreviewTxt = cleanTaskPreview(goal) || goal;
  host.innerHTML = `<div class="pj-design-wrap">
    <button type="button" class="ghost btn-sm" id="projectBackBoard">← 칸반 보드</button>
    ${state.features?.projectWiki ? '<button type="button" class="ghost btn-sm" id="projectDesignWiki">프로젝트 위키</button>' : ''}
    <section class="pj-objective">
      <div class="pj-objective-body">
        <span class="pj-objective-lbl">목표 · 완료 기준 <span class="badge tag" style="margin-left:6px;text-transform:none;letter-spacing:0">${esc(defCfg)}</span></span>
        <button id="projectGoalPreview" type="button" class="pj-goal" aria-haspopup="dialog"><span>${esc(goalPreviewTxt)}</span><small>전문 보기 →</small></button>
      </div>
      <button id="projectEdit" class="ghost btn-sm">${ico.edit || ''} 수정</button>
    </section>
    <section class="pj-list">
      ${topTasks.length ? topTasks.map((t, idx) => rowHTML(t, t.stage === 'done' ? '✓' : String(idx + 1), false)).join('') : '<div class="empty" style="padding:28px 16px;text-align:center">상단 ＋ 작업 버튼으로 첫 작업을 추가하세요.</div>'}
    </section>
  </div>`;
  if ($('#projectDesignWiki')) $('#projectDesignWiki').onclick = () => openProjectWiki(p);
  $('#projectBackBoard').onclick = () => openProject(p.id,'board',p.scope.number);
  $('#projectEdit').onclick = () => editProjectScope(p);
  $('#projectGoalPreview').onclick = () => showProjectGoal(goal);
  host.onclick = (e) => {
    const colBtn = e.target.closest('[data-toggle-collapse]');
    if (colBtn) {
      e.stopPropagation();
      const tid = colBtn.dataset.toggleCollapse;
      const next = toggleTaskCollapsed(p.id, tid);
      const rowEl = colBtn.closest('[data-task-row]');
      if (rowEl) rowEl.classList.toggle('is-collapsed', next);
      colBtn.textContent = next ? '▸' : '▾';
      colBtn.title = next ? '펼치기' : '접기';
      colBtn.setAttribute('aria-expanded', String(!next));
      return;
    }
    const autoSw = e.target.closest('[data-toggle-auto]');
    if (autoSw) {
      e.stopPropagation();
      const tid = autoSw.dataset.toggleAuto;
      saveProject({ ...p, tasks: p.tasks.map((t) => (t.id === tid ? { ...t, autoExclude: !t.autoExclude } : t)) }).catch((er) => toast(er.message, 5000, 'danger'));
      return;
    }
    const scBtn = e.target.closest('[data-subchat-task]');
    if (scBtn) {
      e.stopPropagation();
      return openProjectTaskDrawer(p, p.tasks.find((x) => x.id === scBtn.dataset.subchatTask), true);
    }
    const addSub = e.target.closest('[data-add-sub]');
    if (addSub) { e.stopPropagation(); return taskForm(p, null, false, addSub.dataset.addSub); }
    const more = e.target.closest('[data-task-more]');
    if (more) { e.stopPropagation(); return openProjectTaskMenu(p, p.tasks.find((x) => x.id === more.dataset.taskMore), more); }
    const assign = e.target.closest('[data-assign-task]');
    if (assign) { e.stopPropagation(); return taskForm(p, p.tasks.find((x) => x.id === assign.dataset.assignTask), true); }
    const start = e.target.closest('[data-start-task]');
    if (start) { e.stopPropagation(); return runProjectCardAction(p, p.tasks.find((x) => x.id === start.dataset.startTask), start); }
    const row = e.target.closest('[data-task-row], [data-plan-task]');
    if (row) {
      const id = row.dataset.planTask || row.dataset.taskRow;
      openProjectTaskDrawer(p, p.tasks.find((x) => x.id === id));
    }
  };
}

function projectChangeSummary(dialog, project) {
  const changed = new Set();
  const settings = ['agent','account','model','effort','serviceTier','autoModel','useWiki','execution','taskSize','mcpFallbackAgent',
    'earlyChecks','nativeChecks','autoCloseDoneTerms'];
  const labels = {name:'이름',cwd:'작업 폴더',goal:'목표·완료 기준',agent:'기본 CLI',account:'계정',model:'모델',
    effort:'추론',serviceTier:'Fast',autoModel:'모델 자동 조절',useWiki:'프로젝트 위키 참고',execution:'단계별 실행 설정',taskSize:'작업 크기',mcpFallbackAgent:'MCP 대체',
    earlyChecks:'조기 검증',nativeChecks:'하위 에이전트',autoCloseDoneTerms:'터미널 자동 닫기'};
  const track = e => {
    const field = e.target;
    let key = field.name;
    if (!key) return;
    if (field.closest('[data-project-execution]')) key = 'execution';
    else if (key === 'modelPick') key = 'model';
    else if (key === 'fastMode') key = 'serviceTier';
    if (!Object.hasOwn(labels,key)) return;
    if (key === 'agent') for (const dest of ['account','model','effort','serviceTier']) changed.delete(dest);
    const to = key === 'execution' ? readProjectExecution(dialog)
      : key === 'serviceTier' ? projectServiceTier(dialog)
      : field.type === 'checkbox' ? field.checked : dialog.querySelector(`[name="${key}"]`)?.value;
    const before = project[key] ?? (field.type === 'checkbox' ? false : key==='execution' ? {} : key==='taskSize' ? 'detailed':'');
    if (JSON.stringify(before)===JSON.stringify(to)) changed.delete(key);
    else changed.add(key);
    dialog.querySelector('[data-scope-changes]').textContent=changed.size?'변경 내용 · '+[...changed].map(id=>labels[id]).join(', '):'';
    dialog.querySelector('[data-path-change]').textContent=changed.has('cwd')
      ? `${project.cwd} → ${to && key==='cwd' ? to : dialog.querySelector('[name=cwd]').value} · 이후 작업 위치가 바뀝니다. 기존 파일은 이동하지 않습니다.`:'';
  };
  dialog.addEventListener('input', track);
  dialog.addEventListener('change', track);
  return draft => {
    for (const key of settings) {
      if (key==='serviceTier' && (changed.has('model') || changed.has('autoModel'))) continue;
      if (changed.has(key) || (changed.has('agent') && ['account','model','effort','autoModel','serviceTier'].includes(key))) continue;
      if (key in project) draft[key]=project[key];
      else delete draft[key];
    }
  };
}

async function projectVersionSummaries(view,p) {
  const hosts = [...view.querySelectorAll('[data-version-summary]')];
  let rows = [];
  try {
    const result = await api('/api/projects/version-release?' + new URLSearchParams({projectId:p.id,summary:'1'}),{requireOk:true});
    if (p.revision === result.revision && Array.isArray(result.versions)) rows = result.versions;
  } catch {}
  const last = rows.reduce((t,row)=>Math.max(t,row.confirmedAt||0),0);
  for (const host of hosts) {
    if (!host.isConnected) continue;
    const score = rows.find(row=>row.number===host.dataset.versionSummary);
    if (!score) { host.textContent = '검증 내역은 출시 상태에서 확인하세요.'; continue; }
    const total = score.pass+score.fail+score.unknown+score.running;
    const role = score.confirmedAt == null ? '배포 기록 조회 실패' :
      score.confirmedAt ? score.confirmedAt === last ? '최근 배포 확인' : '배포 확인됨' : '';
    host.textContent = [role, total ? `검증 통과 ${score.pass}/${total}` : '검증할 카드 없음',
      score.fail && `실패 ${score.fail}`,score.running && `실행 중 ${score.running}`,score.unknown && `미확인 ${score.unknown}`].filter(Boolean).join(' · ');
    host.classList.toggle('pj-review-needed', !!score.fail);
  }
}
