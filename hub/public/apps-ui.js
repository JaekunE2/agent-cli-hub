// Apps UI: App lifecycle (add, import, edit, delete), action runner (command/agent/pipeline),
// output viewer, data manager, run logs, and chat/session integration.
'use strict';
(function () {
  let selectedAppId = '';
  let activeTab = 'view';
  let selectedViewFile = '';
  let selectedDataFile = '';
  let reportRunId = '';
  let pollTimer = null;
  let renderId = 0;

  function stopPoll() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  async function fetchApp(id) {
    const { app } = await api('/api/apps/' + encodeURIComponent(id), { requireOk: true, signal: AbortSignal.timeout(15000) });
    if (app?.id !== id) throw new Error('등록된 앱을 찾을 수 없습니다.');
    return app;
  }

  async function fetchApps(outputs = selectedAppId) {
    const r = await api('/api/apps' + (outputs ? '?outputs=' + encodeURIComponent(outputs) : ''), { requireOk: true });
    return r.apps || [];
  }

  function statusBadge(st, run = null) {
    if (st === 'running') {
      return run?.actionId === '__setup__'
        ? '<span class="pill warn">환경 구성 중</span>'
        : '<span class="pill warn">실행 중</span>';
    }
    if (st === 'error') return '<span class="pill bad">오류</span>';
    if (st === 'ok' || st === 'done' || st === 'success') return '<span class="pill ok">완료</span>';
    if (st === 'cancelled') return '<span class="pill muted">중단됨</span>';
    return '<span class="pill muted">대기</span>';
  }

  function openModal(title, bodyHtml, onMount) {
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const wrap = document.createElement('div');
    wrap.className = 'modal-bg dlg app-modal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', title);
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(9,11,16,.48);backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;z-index:60;padding:44px 16px 16px;';
    wrap.innerHTML = `<div class="box" style="width:min(640px,100%);max-height:calc(100dvh - 64px);overflow:auto;padding:20px 22px;background:var(--popover);color:var(--text);border:1px solid var(--line-strong);border-radius:var(--radius-xl);box-shadow:var(--shadow-high);">
      <div class="dlg-head" style="margin-bottom:6px;">
        <h2>${esc(title)}</h2>
        <button type="button" class="ghost icon-btn btn-sm" data-close aria-label="닫기">${ICO.close}</button>
      </div>
      <div class="m-body">${bodyHtml}</div>
    </div>`;
    let downOnBackdrop = false;
    const onKey = (e) => {
      if ([...document.querySelectorAll('.modal-bg.dlg, .drw-backdrop, dialog[open]')].at(-1) !== wrap) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        e.stopImmediatePropagation();
      } else if (e.key === 'Tab') {
        const available = [...wrap.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')].filter(el =>
          el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
        if (!available.length) return;
        const edge = e.shiftKey ? available[0] : available.at(-1);
        if (document.activeElement === edge || !available.includes(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? available.at(-1) : available[0]).focus();
        }
      }
    };
    const close = () => {
      document.removeEventListener('keydown', onKey, true);
      wrap.remove();
      if (prevFocus && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
    };
    wrap.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === wrap; });
    wrap.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]') || (e.target === wrap && downOnBackdrop)) close();
      downOnBackdrop = false;
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(wrap);
    onMount?.(wrap, close);
    const firstInput = [...wrap.querySelectorAll('input:not([type=hidden]), select, textarea, button:not([data-close])')]
      .find(el => !el.disabled && el.getClientRects().length);
    (wrap.querySelector('[autofocus]') || firstInput || wrap.querySelector('[data-close]')).focus({ preventScroll: true });
  }

  function appRemoval(app) {
    if (!app) return '';
    return `<details class="app-removal"><summary>앱 제거</summary>
      <p>앱 등록과 실행 이력이 삭제됩니다. ${app.storeSource ? '설치된 패키지도 제거될 수 있습니다.' : '작업 폴더는 유지됩니다.'}</p>
      <button type="button" class="btn-sm danger" id="btnDelApp">제거 범위 확인</button></details>`;
  }

  function bindAppImport(wrap, form, importOnly, done) {
    const panel = wrap.querySelector('[data-app-import]');
    if (!panel) return;
    const path = wrap.querySelector('#impDir');
    const preview = wrap.querySelector('[data-import-result]');
    const submit = wrap.querySelector('#btnImportDir');
    const switches = wrap.querySelectorAll('[data-app-mode]');
    const mode = kind => {
      for (const b of switches) b.setAttribute('aria-pressed', String(kind === b.dataset.appMode));
      panel.hidden = kind !== 'import';
      form.hidden = !panel.hidden;
    };
    for (const b of switches) b.onclick = () => mode(b.dataset.appMode);
    mode(importOnly ? 'import' : 'manual');
    submit.onclick = async () => {
      const dir = path.value.trim();
      if (!/^(?:[a-z]:[\\/]|\/(?!\/))/i.test(dir)) {
        preview.textContent = 'Hub PC의 절대 폴더 경로를 입력하세요.';
        path.focus();
        return;
      }
      submit.disabled = true;
      preview.textContent = 'app.json 확인 중…';
      try {
        const {manifest:m} = await api('/api/apps-store/inspect', {method:'POST', body:{repo:dir}, requireOk:true});
        if (!wrap.isConnected || path.value.trim() !== dir) return;
        if (!m) throw Error('app.json을 읽을 수 없습니다. 폴더와 파일 형식을 확인하세요.');
        const missing = [!m.id && '앱 ID',!m.name && '이름'].filter(Boolean);
        if (missing.length) throw Error('app.json에서 확인할 항목 · ' + missing.join(', '));
        const list = await fetchApps();
        if (!wrap.isConnected || path.value.trim() !== dir) return;
        const prior = list.find(a => a.id === String(m.id).trim().toLowerCase());
        preview.innerHTML = `<strong>${esc(m.name)} · ${esc(m.id)}</strong>
          <p>${esc(m.type || 'report')} · ${esc(m.version || '버전 미지정')}</p>
          <p>${esc(m.description || '')}</p>${prior ? `<p class="warn">기존 앱 설정을 덮어씁니다 · ${esc(prior.name)}</p>` : ''}
          <button class="primary" type="button">${prior ? '기존 앱 업데이트' : '이 앱 가져오기'}</button>`;
        const accept = preview.querySelector('button');
        accept.onclick = async () => {
          if (path.value.trim() !== dir) return;
          accept.disabled = true;
          try {
            const r = await api('/api/apps/import', {method:'POST', body:{dir}, requireOk:true});
            if (wrap.isConnected) done(r.app);
          } catch(e) { toast(e.message,5000,'danger'); accept.disabled = false; }
        };
      } catch(e) {
        if (path.value.trim() === dir) preview.textContent = e.message;
      } finally { submit.disabled = false; }
    };
    path.oninput = () => preview.replaceChildren();
  }

  function showAppFormModal(existing = null, { cwd = '', importOnly = false, fromSlash = false } = {}) {
    const isEdit = Boolean(existing);
    const firstAct = existing?.actions?.[0] || { id: 'run', label: '실행', kind: 'command', cmd: '', prompt: '' };
    const html = `
      ${!isEdit ? `<div class="app-mode" role="group" aria-label="앱 추가 방식">
        <button type="button" data-app-mode="manual">직접 만들기</button>
        <button type="button" data-app-mode="import">폴더에서 가져오기</button>
      </div><div data-app-import hidden>
        <label for="impDir">app.json이 있는 폴더</label>
        <div class="app-path">
          <input id="impDir" value="${esc(cwd)}" placeholder="D:\\Apps\\my-app">
          <button type="button" class="btn-sm" id="btnPickImpDir">폴더 선택</button>
          <button type="button" class="btn-sm" id="btnImportDir">내용 확인</button>
        </div>
        <div role="status" data-import-result></div>
      </div>` : ''}
      <form id="appForm" ${importOnly ? 'hidden' : ''} class="app-editor">
        <div class="app-pair">
          <label>앱 ID <input name="id" required minlength="2" maxlength="48" pattern="[a-z0-9][a-z0-9_\\-]{1,47}" title="영문 소문자 또는 숫자로 시작하는 2~48자" ${isEdit ? 'readonly' : ''} value="${esc(existing?.id || '')}" placeholder="my-app" class="btn-sm" style="width:100%;margin-top:4px;"></label>
          <label>이름 <input name="name" required value="${esc(existing?.name || '')}" placeholder="앱 이름" class="btn-sm" style="width:100%;margin-top:4px;"></label>
        </div>
        <label>설명 <input name="description" value="${esc(existing?.description || '')}" placeholder="앱 설명" class="btn-sm" style="width:100%;margin-top:4px;"></label>
        <label>사용법 <textarea name="usage" rows="3" class="btn-sm" style="width:100%;margin-top:4px;">${esc(existing?.usage || '')}</textarea></label>
        <label>개발 의도 <textarea name="purpose" rows="2" class="btn-sm" style="width:100%;margin-top:4px;">${esc(existing?.purpose || '')}</textarea></label>
        <div class="app-pair app-kind">
          <label>유형
            <select name="type" class="btn-sm" style="width:100%;margin-top:4px;">
              <option value="report" ${existing?.type === 'report' ? 'selected' : ''}>리포트(HTML/MD)</option>
              <option value="url" ${existing?.type === 'url' ? 'selected' : ''}>웹 URL</option>
              <option value="command" ${existing?.type === 'command' ? 'selected' : ''}>커맨드/도구</option>
            </select>
          </label>
          <label>작업 폴더 (cwd)
            <div class="app-path">
              <input name="cwd" value="${esc(existing?.cwd || cwd)}" placeholder="D:\\path\\to\\app" class="btn-sm" style="flex:1;">
              <button type="button" class="btn-sm" id="btnPickAppCwd">폴더 선택</button>
            </div>
          </label>
        </div>
        <label data-app-f="url">웹 URL <input name="entryUrl" value="${esc(existing?.entryUrl || '')}" placeholder="http://127.0.0.1:8080" class="btn-sm" style="width:100%;margin-top:4px;"></label>
        <div data-app-f="dirs" class="app-pair">
          <label>뷰 폴더 (viewDir) <input name="viewDir" value="${esc(existing?.outputs?.viewDir || '산출물')}" class="btn-sm" style="width:100%;margin-top:4px;"></label>
          <label>데이터 폴더 (dataDir) <input name="dataDir" value="${esc(existing?.outputs?.dataDir || 'data')}" class="btn-sm" style="width:100%;margin-top:4px;"></label>
        </div>
        <div class="app-pair app-kind">
          <label>기본 액션 유형
            <select name="actionKind" class="btn-sm" style="width:100%;margin-top:4px;">
              <option value="command" ${firstAct.kind === 'command' ? 'selected' : ''}>command (코드)</option>
              <option value="agent" ${firstAct.kind === 'agent' ? 'selected' : ''}>agent (프롬프트)</option>
              <option value="pipeline" ${firstAct.kind === 'pipeline' ? 'selected' : ''}>pipeline (코드+LLM)</option>
              <option value="local" ${firstAct.kind === 'local' ? 'selected' : ''}>로컬 LLM API</option>
            </select>
          </label>
          <label data-app-f="cmd">실행 명령어 (cmd) <input name="actionCmd" value="${esc(firstAct.cmd || '')}" placeholder=".venv\\Scripts\\python.exe run.py" class="btn-sm" style="width:100%;margin-top:4px;"></label>
        </div>
        <div class="row" data-app-f="local" hidden><label>서버 <select name="actionServer"></select></label><label>모델 <select name="actionModel"></select></label></div>
        <label data-app-f="prompt">에이전트 프롬프트 <textarea name="actionPrompt" rows="2" class="btn-sm" style="width:100%;margin-top:4px;">${esc(firstAct.prompt || '')}</textarea></label>
        <details class="app-launch-review"><summary>실행 대상 확인 · 경로 복사</summary><div data-launch-review></div></details>
        ${appRemoval(existing)}
        <p role="alert" data-form-err style="margin:6px 0 0;color:var(--danger);font-size:.85rem;"></p>
        <div class="app-save-actions">
          <button type="button" class="btn-sm" data-close>취소</button>
          <button type="submit" class="primary btn-sm">${isEdit ? '저장' : '등록'}</button>
        </div>
      </form>`;

    openModal(isEdit ? `앱 설정: ${existing.name}` : importOnly ? '앱 가져오기' : '새 앱 추가', html, (wrap, close) => {
      const form = wrap.querySelector('#appForm');
      const server = form.elements.actionServer, model = form.elements.actionModel;
      const localFields = form.querySelector('[data-app-f="local"]');
      let servers = [];
      const models = selected => {
        const values = servers.find(item => item.id === server.value)?.models || [];
        model.replaceChildren(...values.map(id => new Option(id, id)));
        if (values.includes(selected)) model.value = selected;
      };
      server.onchange = () => models();
      void api('/api/local-llm/servers', { requireOk: true }).then(data => {
        if (!form.isConnected) return;
        servers = (data.servers || []).filter(item => item.models?.length);
        server.replaceChildren(...servers.map(item => new Option(item.label || item.id, item.id)));
        if (servers.some(item => item.id === firstAct.serverId)) server.value = firstAct.serverId;
        models(firstAct.model);
      }).catch(() => {});
      const syncAppFields = () => {
        const tp = form.querySelector('[name=type]').value;
        const ak = form.querySelector('[name=actionKind]').value;
        const urlEl = form.querySelector('[data-app-f="url"]');
        const dirsEl = form.querySelector('[data-app-f="dirs"]');
        const promptEl = form.querySelector('[data-app-f="prompt"]');
        form.elements.cwd.required = tp !== 'url';
        form.elements.entryUrl.required = tp === 'url';
        if (urlEl) urlEl.hidden = tp !== 'url';
        if (dirsEl) dirsEl.hidden = tp === 'url';
        if (promptEl) promptEl.hidden = ak === 'command';
        const command = form.querySelector('[data-app-f="cmd"]');
        command.hidden = ['agent', 'local'].includes(ak);
        localFields.hidden = ak !== 'local';
        server.disabled = model.disabled = ak !== 'local';
        server.required = model.required = ak === 'local';
      };
      form.querySelector('[name=type]')?.addEventListener('change', syncAppFields);
      form.querySelector('[name=actionKind]')?.addEventListener('change', syncAppFields);
      syncAppFields();
      wrap.querySelector('#btnPickImpDir')?.addEventListener('click', () => {
        if (typeof openFolderPickerDialog === 'function') {
          openFolderPickerDialog(wrap.querySelector('#impDir').value.trim(), (chosen) => { if (chosen) { const path = wrap.querySelector('#impDir'); path.value = chosen; path.oninput(); } });
        }
      });
      wrap.querySelector('#btnPickAppCwd')?.addEventListener('click', () => {
        const cwdIn = form.querySelector('[name=cwd]');
        if (typeof openFolderPickerDialog === 'function') {
          openFolderPickerDialog(cwdIn.value.trim(), (chosen) => { if (chosen) {cwdIn.value = chosen; refreshTarget();} });
        }
      });
      bindAppImport(wrap, form, importOnly, app => {
        close();
        toast(app.name + ' 앱을 가져왔습니다');
        if (!fromSlash || state.sel.kind === 'apps') viewApps(app.id);
      });
      wrap.querySelector('#btnDelApp')?.addEventListener('click', () => showDeleteModal(existing,close));
      const refreshTarget = () => {
        const out = form.querySelector('[data-launch-review]');
        const target = form.elements.type.value === 'url' ? form.elements.entryUrl : form.elements.cwd;
        const kind = form.elements.actionKind.value;
        out.replaceChildren();
        const field = (name, value) => {
          if (!value) return;
          const copy = document.createElement('button');
          copy.type = 'button';
          copy.className = 'ghost btn-sm';
          copy.textContent = name + ' 복사';
          copy.onclick = () => copyText(value,copy);
          const text = document.createElement('code');
          text.textContent = value;
          out.append(copy,text);
        };
        field(target.name === 'cwd' ? '작업 폴더' : 'URL',target.value);
        if (['command','pipeline'].includes(kind)) field('실행 명령어',form.elements.actionCmd.value);
        if (kind === 'local') field('서버 · 모델',[server.selectedOptions[0]?.textContent,model.value].filter(Boolean).join(' · '));
        if (!out.childNodes.length) out.textContent = '실행 대상이 지정되지 않았습니다.';
      };
      form.addEventListener('input',refreshTarget);
      form.querySelector('.app-launch-review').ontoggle = refreshTarget;
      refreshTarget();

      const errEl = wrap.querySelector('[data-form-err]');
      form.addEventListener('invalid', (ev) => {
        if (errEl) errEl.textContent = `${ev.target?.closest('label')?.textContent?.trim()?.split('\n')[0] || '입력값'}을(를) 확인하세요.`;
      }, true);
      wrap.querySelector('#appForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errEl) errEl.textContent = '';
        if (form.dataset.saving) return;
        form.dataset.saving = 'true';
        const submit = form.querySelector('[type=submit]');
        submit.disabled = true;
        const fd = new FormData(e.target);
        const cmd = String(fd.get('actionCmd') || '').trim();
        const prompt = String(fd.get('actionPrompt') || '').trim();
        const kind = String(fd.get('actionKind') || 'command');
        const actions = (cmd || prompt)
          ? [{ ...firstAct, kind, cmd, prompt, ...(kind === 'local' && { serverId: server.value, model: model.value, accountSetting: undefined, useGpuQueue: false }) }, ...(existing?.actions || []).slice(1)]
          : (existing?.actions || []);
        const payload = {
          id: fd.get('id'),
          name: fd.get('name'),
          description: fd.get('description'),
          usage: fd.get('usage'),
          purpose: fd.get('purpose'),
          type: fd.get('type'),
          cwd: fd.get('cwd'),
          entryUrl: fd.get('entryUrl'),
          outputs: {
            viewDir: fd.get('viewDir'),
            viewGlob: existing?.outputs?.viewGlob || '*.html',
            dataDir: fd.get('dataDir'),
            dataGlob: existing?.outputs?.dataGlob || '*.json',
          },
          actions,
        };
        try {
          const url = isEdit ? `/api/apps/${encodeURIComponent(existing.id)}` : '/api/apps';
          const r = await api(url, { method: isEdit ? 'PUT' : 'POST', body: payload, requireOk: true });
          close();
          toast(isEdit ? '앱 설정을 저장했습니다' : '새 앱을 등록했습니다');
          if (!fromSlash || state.sel.kind === 'apps') viewApps(r.app.id);
        } catch (er) {
          if (errEl) errEl.textContent = er.message;
          toast(er.message, 5000, 'danger');
        }
        finally { delete form.dataset.saving; submit.disabled = false; }
      });
    });
  }

  function fmtExportBytes(bytes) {
    const n = Number(bytes || 0);
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function showExportModal(app) {
    const isRemote = typeof IS_REMOTE !== 'undefined' && IS_REMOTE;
    const html = `
      <div style="display:grid;gap:12px;font-size:.9rem;">
        <p style="margin:0;color:var(--muted);line-height:1.5;">
          <strong>${esc(app.name)}</strong> 앱을 다른 사람에게 전달하거나 다른 PC의 Agent CLI Hub로 가져올 수 있는 ZIP 패키지로 만듭니다.
        </p>
        <div id="expSetup">
          ${isRemote
            ? `<div style="padding:10px 12px;border:1px solid var(--line-strong);border-radius:10px;background:var(--surface-2);font-size:.84rem;color:var(--muted);">
                원격 접속 중입니다. 패키징이 끝나면 브라우저 다운로드로 저장됩니다.
              </div>`
            : `<div style="display:grid;gap:6px;">
                <label style="font-weight:600;font-size:.85rem;">저장 폴더</label>
                <div style="display:flex;gap:6px;">
                  <input id="expDestDir" class="btn-sm" style="flex:1;font-family:var(--mono);font-size:.82rem;" placeholder="기본 다운로드 폴더 불러오는 중…">
                  <button type="button" class="btn-sm" id="btnPickExpDir">폴더 변경</button>
                </div>
                <div id="expPathPreview" style="font-size:.78rem;color:var(--muted);font-family:var(--mono);word-break:break-all;"></div>
              </div>`}
          <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:.86rem;cursor:pointer;">
            <input type="checkbox" id="chkExpOutputs">
            <span>생성된 산출물·reports·데이터도 함께 포함 (${app.counts?.views || 0}뷰, ${app.counts?.data || 0}데이터)</span>
          </label>
          <div style="margin-top:8px;padding:9px 11px;border-radius:8px;background:var(--surface-2);color:var(--muted);font-size:.78rem;line-height:1.5;">
            기본 설정에서는 산출물, <code>.env</code>, 키 파일, 의존성 폴더를 제외합니다. 공유 전 소스나 산출물에 인증 정보가 들어 있지 않은지 ZIP 내용을 확인하세요.
          </div>
        </div>

        <div id="expProgressBox" hidden style="padding:14px;border:1px solid var(--line-strong);border-radius:12px;background:var(--surface-2);display:grid;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <strong id="expStageText" style="font-size:.9rem;">내보내기 준비 중…</strong>
            <span id="expPctText" style="font-weight:700;font-variant-numeric:tabular-nums;color:var(--accent);">0%</span>
          </div>
          <div style="height:8px;border-radius:999px;background:var(--line);overflow:hidden;">
            <div id="expBarFill" style="height:100%;width:0%;background:var(--accent);border-radius:999px;transition:width .22s ease;"></div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:.79rem;color:var(--muted);">
            <span id="expFilesText">파일 확인 중…</span>
            <span id="expElapsedText">0.0초</span>
          </div>
        </div>

        <div id="expDoneBox" hidden style="padding:14px;border:1px solid color-mix(in srgb, var(--ok) 45%, transparent);border-radius:12px;background:color-mix(in srgb, var(--ok) 10%, var(--surface-2));display:grid;gap:8px;">
          <div style="display:flex;align-items:center;gap:8px;font-weight:700;color:var(--ok);">
            <span>전달용 패키지 저장 완료</span>
          </div>
          <div style="font-size:.82rem;color:var(--muted);" id="expDoneMeta"></div>
          <div style="padding:8px 10px;border-radius:8px;background:var(--bg);border:1px solid var(--line);font-family:var(--mono);font-size:.8rem;word-break:break-all;" id="expDonePath"></div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">
            ${!isRemote ? `<button type="button" class="primary btn-sm" id="btnExpOpenDir">${ICO.folder} 탐색기에서 열기</button>` : ''}
            <button type="button" class="btn-sm" id="btnExpCopyPath">${ICO.copy} 경로 복사</button>
            <a class="btnlike btn-sm" id="btnExpBrowserDl" href="#" download>${ICO.download} 파일 다운로드</a>
          </div>
        </div>

        <div id="expErrBox" hidden style="padding:12px 14px;border:1px solid color-mix(in srgb, var(--danger) 45%, transparent);border-radius:10px;background:color-mix(in srgb, var(--danger) 11%, var(--bg));color:var(--danger);font-size:.85rem;line-height:1.5;"></div>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
          <button type="button" class="btn-sm" data-close id="btnExpClose">닫기</button>
          <button type="button" class="primary btn-sm" id="btnExpStart">${ICO.upload} 내보내기 시작</button>
        </div>
      </div>`;

    openModal(`전달용 패키지 내보내기 — ${app.name}`, html, (wrap) => {
      const destIn = wrap.querySelector('#expDestDir');
      const pathPreview = wrap.querySelector('#expPathPreview');
      const chkOutputs = wrap.querySelector('#chkExpOutputs');
      const progressBox = wrap.querySelector('#expProgressBox');
      const stageText = wrap.querySelector('#expStageText');
      const pctText = wrap.querySelector('#expPctText');
      const barFill = wrap.querySelector('#expBarFill');
      const filesText = wrap.querySelector('#expFilesText');
      const elapsedText = wrap.querySelector('#expElapsedText');
      const doneBox = wrap.querySelector('#expDoneBox');
      const doneMeta = wrap.querySelector('#expDoneMeta');
      const donePath = wrap.querySelector('#expDonePath');
      const errBox = wrap.querySelector('#expErrBox');
      const btnStart = wrap.querySelector('#btnExpStart');
      const btnPick = wrap.querySelector('#btnPickExpDir');
      const btnOpenDir = wrap.querySelector('#btnExpOpenDir');
      const btnCopyPath = wrap.querySelector('#btnExpCopyPath');
      const btnBrowserDl = wrap.querySelector('#btnExpBrowserDl');

      let suggestedFileName = `${app.id}-share.zip`;
      let activeJob = null;
      let pollId = null;

      const stopJobPoll = () => {
        if (pollId) { clearTimeout(pollId); pollId = null; }
      };

      const updatePreview = () => {
        if (!destIn || !pathPreview) return;
        const dir = destIn.value.trim();
        if (!dir) { pathPreview.textContent = ''; return; }
        const sep = dir.endsWith('\\') || dir.endsWith('/') ? '' : '\\';
        pathPreview.textContent = `예상 저장 위치: ${dir}${sep}${suggestedFileName}`;
      };

      if (destIn) {
        destIn.addEventListener('input', updatePreview);
        api(`/api/apps/${encodeURIComponent(app.id)}/export-info`)
          .then((info) => {
            if (!wrap.isConnected) return;
            if (info?.fileName) suggestedFileName = info.fileName;
            if (info?.defaultDir && !destIn.value.trim()) destIn.value = info.defaultDir;
            updatePreview();
          })
          .catch(() => {});
      }

      btnPick?.addEventListener('click', () => {
        if (typeof openFolderPickerDialog === 'function') {
          openFolderPickerDialog(destIn?.value.trim() || '', (chosen) => {
            if (chosen && destIn) { destIn.value = chosen; updatePreview(); }
          });
        }
      });

      const renderJob = (job) => {
        activeJob = job;
        const pct = Math.max(0, Math.min(100, Number(job.percent || 0)));
        const sec = ((Number(job.finishedAt || Date.now()) - Number(job.startedAt || Date.now())) / 1000).toFixed(1);
        stageText.textContent = job.stageLabel || '작업 중…';
        pctText.textContent = `${pct}%`;
        barFill.style.width = `${pct}%`;
        filesText.textContent = job.filesTotal > 0 ? `${job.filesDone || 0} / ${job.filesTotal} 파일 처리` : '파일 목록 확인 중…';
        elapsedText.textContent = `${sec}초`;

        if (job.status === 'ok') {
          stopJobPoll();
          barFill.style.background = 'var(--ok)';
          pctText.style.color = 'var(--ok)';
          doneBox.hidden = false;
          errBox.hidden = true;
          btnStart.disabled = false;
          btnStart.innerHTML = `${ICO.upload} 다시 내보내기`;
          if (destIn) destIn.disabled = false;
          if (btnPick) btnPick.disabled = false;
          if (chkOutputs) chkOutputs.disabled = false;

          const skipNote = job.skippedLarge > 0 ? ` · 50MB 초과 ${job.skippedLarge}개 제외` : '';
          doneMeta.textContent = `파일 크기 ${fmtExportBytes(job.bytes)} · 총 ${job.filesTotal}개 파일 포함 (${sec}초 소요${skipNote})`;
          donePath.textContent = isRemote ? `파일명: ${job.fileName}` : job.outputPath;
          const dlUrl = hubAuthUrl(`/api/apps/${encodeURIComponent(app.id)}/export-download?jobId=${encodeURIComponent(job.jobId)}`);
          btnBrowserDl.href = dlUrl;
          btnBrowserDl.setAttribute('download', job.fileName || `${app.id}-share.zip`);
          if (isRemote) {
            toast('패키지 생성이 완료되어 다운로드를 시작합니다');
            btnBrowserDl.click();
          } else {
            toast(`전달용 패키지를 저장했습니다: ${job.fileName}`);
          }
        } else if (job.status === 'error') {
          stopJobPoll();
          barFill.style.background = 'var(--danger)';
          pctText.style.color = 'var(--danger)';
          doneBox.hidden = true;
          errBox.hidden = false;
          errBox.textContent = `내보내기 실패: ${job.error || '알 수 없는 오류'}`;
          btnStart.disabled = false;
          btnStart.innerHTML = `${ICO.upload} 다시 시도`;
          if (destIn) destIn.disabled = false;
          if (btnPick) btnPick.disabled = false;
          if (chkOutputs) chkOutputs.disabled = false;
        }
      };

      btnOpenDir?.addEventListener('click', () => {
        if (!activeJob?.outputPath) return;
        api('/api/fs/open-dir', { method: 'POST', body: { path: activeJob.outputPath } })
          .catch((e) => toast(e.message, 4000, 'danger'));
      });

      btnCopyPath?.addEventListener('click', () => {
        if (!activeJob?.outputPath) return;
        if (typeof copyText === 'function') copyText(activeJob.outputPath);
        else window.writeHubClipboard(activeJob.outputPath).then(() => toast('경로를 복사했습니다')).catch(() => {});
      });

      btnStart.addEventListener('click', async () => {
        stopJobPoll();
        doneBox.hidden = true;
        errBox.hidden = true;
        progressBox.hidden = false;
        barFill.style.background = 'var(--accent)';
        pctText.style.color = 'var(--accent)';
        barFill.style.width = '5%';
        pctText.textContent = '5%';
        stageText.textContent = '내보내기 요청 중…';
        filesText.textContent = '파일 목록 확인 중…';
        elapsedText.textContent = '0.0초';

        btnStart.disabled = true;
        btnStart.textContent = '내보내는 중…';
        if (destIn) destIn.disabled = true;
        if (btnPick) btnPick.disabled = true;
        if (chkOutputs) chkOutputs.disabled = true;

        try {
          const r = await api(`/api/apps/${encodeURIComponent(app.id)}/export`, {
            method: 'POST',
            body: {
              destDir: isRemote ? '' : (destIn?.value.trim() || ''),
              includeOutputs: chkOutputs ? chkOutputs.checked : false,
              browserOnly: isRemote,
            },
            requireOk: true,
          });
          if (!wrap.isConnected) return;
          renderJob(r.job);
          if (r.job?.status === 'running') {
            const poll = async () => {
              if (!wrap.isConnected) return stopJobPoll();
              try {
                const st = await api(`/api/apps/${encodeURIComponent(app.id)}/export-status?jobId=${encodeURIComponent(r.job.jobId)}`, { requireOk: true, signal: AbortSignal.timeout(15000) });
                if (!wrap.isConnected) return stopJobPoll();
                if (st?.job?.jobId !== r.job.jobId) throw new Error('내보내기 작업을 확인할 수 없습니다.');
                renderJob(st.job);
                if (st.job.status === 'running') pollId = setTimeout(poll, 250);
              } catch (pe) {
                stopJobPoll();
                errBox.hidden = false;
                errBox.textContent = `진행 상태 조회 실패: ${pe.message}`;
                btnStart.disabled = false;
                btnStart.innerHTML = `${ICO.upload} 다시 시도`;
                if (destIn) destIn.disabled = false;
                if (btnPick) btnPick.disabled = false;
                if (chkOutputs) chkOutputs.disabled = false;
              }
            };
            pollId = setTimeout(poll, 250);
          }
        } catch (e) {
          stopJobPoll();
          errBox.hidden = false;
          errBox.textContent = e.message || '내보내기를 시작하지 못했습니다';
          btnStart.disabled = false;
          btnStart.innerHTML = `${ICO.upload} 다시 시도`;
          if (destIn) destIn.disabled = false;
          if (btnPick) btnPick.disabled = false;
          if (chkOutputs) chkOutputs.disabled = false;
        }
      });
    });
  }

  function showDeleteModal(app, closeSettings) {
    const html = `
      <p style="margin:0 0 12px;"><strong>${esc(app.name)}</strong> (${esc(app.id)}) 앱을 허브에서 제거합니다.</p>
      <p>${app.removalMode === 'archive' ? '등록과 실행 기록을 지우고 설치 원본은 보관합니다. 제거 스크립트는 실행하지 않습니다.' : app.storeSource ? '실행 기록을 삭제하고 설치된 패키지와 플러그인을 제거합니다. 제거 스크립트가 있으면 실행합니다.' :
        '실행 기록이 삭제됩니다. 작업 폴더와 소스코드는 유지됩니다.'}</p>
      <p><code>${esc(app.cwd || app.entryUrl)}</code></p>
      <label style="display:flex;align-items:center;gap:8px;margin-bottom:16px;font-size:.9rem;">
        <input type="checkbox" id="chkPurgeOutputs"> 생성된 산출물/데이터 파일(${app.counts?.views || 0}뷰, ${app.counts?.data || 0}데이터)도 함께 삭제
      </label>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn-sm" autofocus data-close>취소</button>
        <button type="button" class="btn-sm danger" id="btnConfirmDel">제거</button>
      </div>`;
    openModal('앱 제거 확인', html, (wrap, close) => {
      wrap.querySelector('#btnConfirmDel').addEventListener('click', async () => {
        const purge = wrap.querySelector('#chkPurgeOutputs').checked;
        try {
          const result = await api(`/api/apps/${encodeURIComponent(app.id)}?purgeOutputs=${purge ? 'true' : 'false'}`, { method: 'DELETE', requireOk: true });
          close();
          closeSettings?.();
          toast(result.warning || '앱을 제거했습니다');
          viewApps();
        } catch (e) { toast(e.message, 5000, 'danger'); }
      });
    });
  }

  async function sendToChat(app, fileName, promptText) {
    try {
      const r = await api(`/api/apps/${encodeURIComponent(app.id)}/send-to-chat`, {
        method: 'POST',
        requireOk: true,
        body: { file: fileName || '', prompt: promptText || '' },
      });
      if (r.delivered) {
        toast(r.pinned === false ? '결과물은 전달했지만 산출물 목록에는 고정하지 못했습니다.' : `연결된 세션(t:${r.termId})으로 결과물을 전달했습니다`);
      } else {
        toast('연결된 세션이 없습니다. 프롬프트 복사를 시도합니다.');
        await copyText(r.message);
      }
    } catch (e) { toast(e.message, 5000, 'danger'); }
  }

  function showAppSetup(body) {
    body.insertAdjacentHTML('beforeend', `<div class="h-empty-card apps-first">
      ${window.hubAscii?.emblem?.('apps') || ''}
      <b>추가로 설치한 앱이 없습니다.</b>
      <div><button type="button" class="primary" id="btnEmptyStore">스토어에서 찾기</button>
        <span class="ums">등록된 카탈로그에서 앱을 골라 설치하세요.</span></div>
      <div><button type="button" id="btnEmptyAdd">${ICO.plus} 직접 만들기</button>
        <span class="ums">작업 폴더와 실행할 명령을 준비하세요.</span></div>
    </div>`);
    addDeviceButton(body);
    $('#btnAppStore').hidden = true;
    const add = $('#btnNewApp');
    if (add) add.hidden = true;
    $('#btnEmptyStore').onclick = () => $('#btnAppStore').click();
    $('#btnEmptyAdd').onclick = () => showAppFormModal();
  }

  async function renderAppBody(app) {
    const body = $('#appsBody');
    if (!body) return;
    if (!app) {
      body.replaceChildren();
      return showAppSetup(body);
    }

    const usesSession = a => a.kind === 'agent' || (a.kind === 'pipeline' && !!a.prompt);
    const session = app.linkedSession;
    const needsAgent = app.actions?.some(usesSession) && !session?.actionTermId;
    const actionsHtml = (app.actions || []).map((act,i) => {
      const paramsHtml = (act.params || []).map((pm) =>
        `<label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--muted)"><span>${esc(pm.label || pm.key)}</span><input class="btn-sm app-param" data-action="${esc(act.id)}" data-key="${esc(pm.key)}" placeholder="${esc(pm.label || pm.key)}" value="${esc(pm.default || '')}" style="width:130px;"></label>`
      ).join('');
      const blocked = needsAgent && usesSession(act);
      return `${paramsHtml}<button type="button" class="${i ? '' : 'primary'} btn-sm app-run-btn" data-action="${esc(act.id)}" ${app.status === 'running' || blocked ? 'disabled' : ''} ${blocked ? 'aria-describedby="appAgentHelp"' : ''}>${ICO.play} ${esc(act.label)}</button>`;
    }).join(' ');

    body.innerHTML = `
      <div class="card" style="padding:14px 16px;margin-bottom:12px;">
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:1.05rem;">${esc(app.name)}</strong>
              ${statusBadge(app.status === 'running' ? app.status : app.latestRun?.status || app.status)}
              <span class="pill">${esc(app.type)}</span>
            </div>
            <div style="color:var(--muted);font-size:.85rem;margin-top:4px;">${esc(app.description || app.cwd)}</div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
            ${actionsHtml}
            ${app.hasSchedulableActions && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
              ? '<button type="button" class="btn-sm" id="btnScheduleApp">실행 예약</button>' : ''}
            ${app.status === 'running' ? `<button type="button" class="btn-sm danger" id="btnCancelRun">중단</button>` : ''}
            <button type="button" class="btn-sm" id="btnExportApp" title="다른 사람에게 전달할 수 있는 ZIP 패키지로 내보내기">${ICO.upload} 전달용 내보내기</button>
            <button type="button" class="btn-sm" id="btnEditApp" aria-label="앱 설정" title="앱 설정">${ICO.edit}</button>
            ${!app.storeSource && app.settings?.length ? '<button type="button" class="btn-sm" id="btnAppCliSettings">환경 설정</button>' : ''}
          </div>
        </div>
        ${needsAgent ? `<p id="appAgentHelp" style="margin:10px 0 0;color:var(--muted);">
          ${session?.term ? '연결된 세션이 작업 중이거나 입력을 기다리고 있습니다.' :
            session?.status === 'unavailable' ? '연결 대상을 확인하세요. 자동으로 다른 세션에 보내지 않습니다.' : '이 작업에 사용할 세션을 열어 주세요.'}
          ${session?.status === 'unavailable' ? '' : `<button type="button" class="btn-sm" id="btnAppSession">${session?.term ? '연결된 세션 보기' : app.session?.pinnedSessionId ? '세션 이어서 열기' : '세션 시작'}</button>`}
          <button type="button" class="ghost btn-sm" id="btnAppReconnect">연결 다시 확인</button>
        </p>` : ''}
        ${app.usage || app.purpose ? `<div class="app-guide">
          ${app.usage ? `<section><h3>사용법</h3><p>${esc(app.usage)}</p></section>` : ''}
          ${app.purpose ? `<section><h3>개발 의도</h3><p>${esc(app.purpose)}</p></section>` : ''}
        </div>` : ''}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px;">
        <button type="button" class="btn-sm ${activeTab === 'view' ? 'primary' : ''}" data-apptab="view">${ICO.eye} ${app.type === 'url' && (app.viewUrl || app.entryUrl) ? '웹 화면' : '화면 (' + (app.counts?.views || 0) + ')'}</button>
        <button type="button" class="btn-sm ${activeTab === 'data' ? 'primary' : ''}" data-apptab="data">${ICO.code} 데이터${app.type === 'url' && !app.counts?.data ? '' : ' (' + (app.counts?.data || 0) + ')'}</button>
        <button type="button" class="btn-sm ${activeTab === 'runs' ? 'primary' : ''}" data-apptab="runs">${ICO.clock} 실행 로그</button>
        <button type="button" class="btn-sm" data-app-verify aria-haspopup="dialog">${ICO.check} 동작 검증</button>
      </div>
      <div id="appTabContent">불러오는 중…</div>`;

    body.querySelectorAll('[data-apptab]').forEach((b) => {
      b.onclick = () => { activeTab = b.dataset.apptab; renderAppBody(app); };
    });
    body.querySelector('[data-app-verify]').onclick = () => {
      const drawer = openDrawer({ title: '동작 검증', focus: true, bodyHTML:'<section data-app-verification></section>' });
      const host = drawer.querySelector('[data-app-verification]');
      if (!app.cwd) {
        host.innerHTML = '<p>앱에 로컬 작업 폴더가 없습니다. 외부 URL만으로는 검증할 수 없습니다.</p><button class="btn-sm">앱 설정</button>';
        host.querySelector('button').onclick = () => { if (drawer.close()) body.querySelector('#btnEditApp').click(); };
        return;
      }
      mountBehaviorVerification(host, '/api/apps/' + encodeURIComponent(app.id) + '/behavior-verification', { appId:app.id }, undefined, app.name);
    };
    body.querySelector('#btnExportApp').onclick = () => showExportModal(app);
    body.querySelector('#btnScheduleApp')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const [schedule, { projects }] = await Promise.all([
          scheduleRequest(), api('/api/projects', { requireOk: true }),
        ]);
        if (!button.isConnected) return;
        const { apps = [], cli, activateOnSave } = schedule.capabilities;
        const selected = apps.find(item => item.id === app.id);
        if (!selected) throw new Error('예약할 수 있는 실행 동작이 없습니다.');
        const last = app.latestRun;
        const action = last?.status === 'ok' && !last.scheduled && selected.actions.find(a => a.id === last.actionId);
        openScheduleForm({ projects, capabilities: cli, support:schedule.capabilities, apps, schedules:schedule.items, activateOnSave, defaults: {
          name: action ? (app.name + ' · ' + action.label).slice(0,120) : app.name,
          target: { appId: app.id, actionId: action?.id || (selected.actions.length === 1 ? selected.actions[0].id : undefined) },
          trigger: { kind: 'cron', expression: '0 9 * * *', timeZone: 'Asia/Seoul' },
        } });
      } catch (cause) { toast(cause.message, 5000, 'danger'); }
      finally { button.disabled = false; }
    });
    body.querySelector('#btnEditApp').onclick = () => (app.storeSource && app.settings?.length
      ? showAppSettings(app, () => viewApps(app.id)) : showAppFormModal(app));
    body.querySelector('#btnAppCliSettings')?.addEventListener('click', () => showAppSettings(app, () => viewApps(app.id)));
    body.querySelector('#btnAppReconnect')?.addEventListener('click', () => viewApps(app.id));
    body.querySelector('#btnAppSession')?.addEventListener('click', async ({ currentTarget: button }) => {
      button.disabled = true;
      try {
        const result = await api(`/api/apps/${encodeURIComponent(app.id)}/session/open`, { method: 'POST', requireOk: true });
        if (!button.isConnected) return;
        if (result.term?.id) {
          await refreshOverview();
          if (button.isConnected) select({ kind: 'term', id: result.term.id });
        } else if (result.sessionId) select({ kind: 'recent', id: result.sessionId });
      } catch (error) { toast(error.message, 5000, 'danger'); }
      finally { button.disabled = false; }
    });
    body.querySelector('#btnCancelRun')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const expected = app.activeRunId ? '?runId=' + encodeURIComponent(app.activeRunId) : '';
        const result = await api(`/api/apps/${encodeURIComponent(app.id)}/cancel${expected}`, { method: 'POST', requireOk: true });
        toast(result.wasRunning ? '실행 중단을 요청했습니다' : '이미 실행이 끝났습니다.');
        if (button.isConnected) viewApps(app.id);
      } catch (error) { toast(error.message, 5000, 'danger'); button.disabled = false; }
    });
    body.querySelectorAll('.app-run-btn').forEach((btn) => {
      btn.onclick = async () => {
        const aid = btn.dataset.action;
        btn.disabled = true;
        const label = btn.innerHTML;
        btn.textContent = '제출 중…';
        const params = {};
        body.querySelectorAll(`.app-param[data-action="${CSS.escape(aid)}"]`).forEach((inp) => {
          params[inp.dataset.key] = inp.value;
        });
        try {
          const { run } = await api(`/api/apps/${encodeURIComponent(app.id)}/run`, { method: 'POST', body: { actionId: aid, params }, requireOk: true });
          if (run.status === 'error') toast(run.stderr || '실행할 수 없습니다', 5000, 'danger');
          else toast(run.kind === 'agent' ? '세션에 요약 요청을 전달했습니다' : '실행을 시작했습니다');
          if (!btn.isConnected) return;
          reportRunId = app.type === 'report' && run.kind !== 'agent' ? run.runId : '';
          activeTab = app.type === 'url' && aid === 'start' ? 'view' : 'runs';
          viewApps(app.id);
        } catch (e) {
          btn.disabled = false;
          btn.innerHTML = label;
          toast(e.message, 5000, 'danger');
        }
      };
    });

    const tabBox = body.querySelector('#appTabContent');
    if (activeTab === 'view') await renderViewTab(app, tabBox);
    else if (activeTab === 'data') await renderDataTab(app, tabBox);
    else await renderRunsTab(app, tabBox);
  }

  function proxiedAppUrl(app) {
    if (window.HUB_RELAY_NATIVE) return window.hubApprovedAppUrl?.(app.id) || '';
    const rawUrl = app.viewUrl || app.entryUrl || '';
    const isLocalUrl = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(rawUrl);
    return isLocalUrl && (state.webApps || hubRelayPrefix || app.id === 'signal-hud') ? hubWebAppBase(app.id) + '/' : '';
  }

  window.hubAppFrameUrl = (app) => {
    if (window.HUB_RELAY_NATIVE) return window.hubApprovedAppUrl?.(app.id) || '';
    const raw = app.viewUrl || app.entryUrl || app.url || '';
    if (!raw) return '';
    if (window.HUB_NATIVE_WEB_APPS) {
      if (raw === '/api/dots/app') return hubAuthUrl(raw);
      let parsed;
      try { parsed = new URL(raw); } catch { return ''; }
      if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) return '';
      if (['127.0.0.1','localhost','[::1]'].includes(parsed.hostname)) {
        if (parsed.port === '7777' && ['/dots-app.html','/api/dots/app'].includes(parsed.pathname)) return hubAuthUrl('/api/dots/app');
        if (!app.id || !parsed.port || /^(?:5678|5858|777[789]|922[2-9])$/.test(parsed.port)) return '';
        return hubWebAppBase(app.id) + '/';
      }
      return parsed.origin === location.origin ? '' : parsed.href;
    }
    if (raw.startsWith('/api/')) return hubAuthUrl(raw);
    if (/^http:\/\/(127\.0\.0\.1|localhost):7777\//i.test(raw)) {
      const url = new URL(raw);
      const path = url.pathname === '/dots-app.html' ? '/api/dots/app' : url.pathname;
      if (path.startsWith('/api/')) return hubAuthUrl(path + url.search) + url.hash;
      return hubLocalProxyUrl(raw);
    }
    const base = proxiedAppUrl(app);
    if (!base) return hubLocalProxyUrl(raw);
    const url = new URL(raw);
    return base + url.pathname.slice(1) + url.search + url.hash;
  };

  async function liveAppDataUrl(app) {
    if (window.HUB_RELAY_NATIVE) return '';
    const base = app.type === 'url' && !app.counts?.data && proxiedAppUrl(app);
    if (!base) return '';
    try {
      const response = await fetch(base + 'hub-app-tabs.json', { redirect: 'error', signal: AbortSignal.timeout(1800) });
      if (!response.ok) return '';
      const { dataPage } = await response.json();
      if (typeof dataPage === 'string' && /^[a-z0-9][a-z0-9-]*\.html$/.test(dataPage)) return base + dataPage;
    } catch {}
    return '';
  }

  async function loadAppTab(app, box, path) {
    try {
      return await api(`/api/apps/${encodeURIComponent(app.id)}/${path}`, { requireOk: true, signal: AbortSignal.timeout(10000) });
    } catch (error) {
      box.innerHTML = `<div class="empty" role="alert">불러오지 못했습니다. ${esc(error.message)}
        <button type="button" class="btn-sm">다시 시도</button></div>`;
      box.querySelector('button').onclick = () => renderAppBody(app);
      return null;
    }
  }

  async function checkRelayFrame(frame, src) {
    if (frame.contentDocument || !frame.isConnected || frame.previousElementSibling) return;
    const note = document.createElement('div');
    note.className = 'empty';
    note.setAttribute('role', 'alert');
    const outer = location.ancestorOrigins?.[0];
    let message = '앱 화면을 열지 못했습니다.';
    try {
      const res = await fetch(src, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000) });
      const policy = res.headers.get('content-security-policy') || '';
      const allowed = policy.match(/(?:^|;)\s*frame-ancestors\s+([^;]+)/i)?.[1].trim().split(/\s+/);
      if (res.status === 401) message = '이 창에 CHBook 인증이 전달되지 않았습니다. 기존에 등록한 Hub 바로가기를 열어 주세요.';
      else if (!res.ok) message = 'Signal HUD가 응답하지 않습니다. HTTP ' + res.status;
      else if (outer && outer !== location.origin && allowed && !allowed.includes(outer) && /^https:\/\/[a-z0-9.-]+\.ts\.net(:\d+)?$/i.test(outer)) {
        message = 'Hub 바로가기 주소가 앱의 허용 목록과 다릅니다. 기기를 다시 등록할 필요는 없습니다. 현재 주소 ' + outer;
      }
    } catch {}
    if (!frame.isConnected || frame.contentDocument || frame.previousElementSibling) return;
    const retry = document.createElement('button');
    retry.className = 'btn-sm';
    retry.textContent = '다시 열기';
    retry.onclick = () => { note.remove(); frame.src = src; };
    note.append(message, ' ', retry);
    frame.before(note);
  }

  async function renderViewTab(app, box) {
    if (app.type === 'url' && window.HUB_RELAY_NATIVE) {
      if (!window.hubApprovedAppUrl?.(app.id)) await window.hubLoadWebApps?.();
      if (!box.isConnected) return;
      const src = hubAppFrameUrl(app);
      if (!src) {
        box.innerHTML = '<div class="empty" role="status">' + esc(window.hubWebAppUnavailable()) + '</div>';
        return;
      }
      box.innerHTML = `<iframe credentialless sandbox="allow-scripts allow-forms allow-downloads" referrerpolicy="no-referrer" title="${esc(app.name)}" src="${esc(src)}" style="width:100%;height:74vh;border:1px solid var(--line-strong);border-radius:12px;background:var(--bg);"></iframe>`;
      return;
    }
    if (app.type === 'url') {
      const src = hubAppFrameUrl(app);
      if (!src) {
        box.innerHTML = '<div class="empty" role="status">앱 주소를 확인하세요. 허브 내부 포트와 디버깅 포트는 사용할 수 없습니다.</div>';
        return;
      }
      const holder = app.id === 'signal-hud' ? document.createElement('div') : box;
      holder.innerHTML = `<iframe referrerpolicy="no-referrer" ${window.HUB_NATIVE_WEB_APPS && /^https?:/.test(src) ? 'credentialless sandbox="allow-scripts allow-forms allow-downloads"' : ''} title="${esc(app.name)}" src="${esc(src)}" style="width:100%;height:74vh;border:1px solid var(--line-strong);border-radius:12px;background:var(--bg);"></iframe>`;
      if (app.id === 'signal-hud') {
        box.replaceChildren(holder);
        mountHudControls(holder);
      }
      if (app.id === 'signal-hud' && hubRelayPrefix && src === hubWebAppBase(app.id) + '/') {
        const frame = box.querySelector('iframe');
        frame.addEventListener('load', () => checkRelayFrame(frame, src));
      }
      return;
    }
    const files = await loadAppTab(app, box, 'files');
    if (!files || !box.isConnected) return;
    const views = files.views || [];
    if (!views.length) {
      const label = app.actions?.[0]?.label;
      const message = app.status === 'running' ? '실행 중입니다. 결과가 준비되면 확인할 수 있습니다.' :
        app.status === 'error' ? '마지막 실행에 실패했습니다. 실행 로그에서 원인을 확인하세요.' :
        label ? '‘' + label + '’을 눌러 첫 결과를 만드세요.' : '생성된 화면이 없습니다. 앱 설정에서 실행 동작과 뷰 폴더를 확인하세요.';
      box.innerHTML = '<div class="empty" role="status">' + esc(message) + '</div>';
      return;
    }
    const curFile = views.some((v) => v.name === selectedViewFile) ? selectedViewFile : views[0].name;
    selectedViewFile = curFile;
    const viewUrl = hubAuthUrl(`/api/apps/${encodeURIComponent(app.id)}/view/${encodeURIComponent(curFile)}`);
    const frameUrl = window.isTauriHost?.() ? `${viewUrl}${viewUrl.includes('?') ? '&' : '?'}hub_ext=1` : viewUrl;
    box.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;">
        <select id="selViewFile" aria-label="결과 파일" class="btn-sm">${views.map((v) => `<option value="${esc(v.name)}" ${v.name === curFile ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>
        <a class="btnlike btn-sm" id="btnOpenViewExt" href="${viewUrl}" target="_blank" rel="noopener">${ICO.external} 새 창에서 열기</a>
        <button type="button" class="btn-sm" id="btnAskView">${ICO.clip} 이 결과로 채팅 질문</button>
      </div>
      <iframe title="${esc(curFile)}" src="${frameUrl}" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms" style="width:100%;height:74vh;border:1px solid var(--line-strong);border-radius:12px;background:#fff;"></iframe>`;
    box.querySelector('#selViewFile').onchange = (e) => { selectedViewFile = e.target.value; renderViewTab(app, box); };
    box.querySelector('#btnOpenViewExt').onclick = (e) => {
      if (window.isTauriHost?.() && window.openExternalUrl) {
        e.preventDefault();
        void window.openExternalUrl(viewUrl);
      }
    };
    box.querySelector('#btnAskView').onclick = () => sendToChat(app, curFile, `${curFile} 내용을 바탕으로 핵심만 요약해 주세요.`);
  }

  async function renderDataTab(app, box) {
    const liveUrl = await liveAppDataUrl(app);
    if (!box.isConnected) return;
    if (liveUrl) {
      box.innerHTML = `<iframe title="${esc(app.name)} 데이터" src="${esc(liveUrl)}" style="width:100%;height:74vh;border:1px solid var(--line-strong);border-radius:12px;background:var(--bg);"></iframe>`;
      return;
    }
    const files = await loadAppTab(app, box, 'files');
    if (!files || !box.isConnected) return;
    const data = files.data || [];
    if (!data.length) {
      box.innerHTML = '<div class="empty" style="padding:24px;">저장된 데이터(JSON) 파일이 없습니다.</div>';
      return;
    }
    const curFile = data.some((d) => d.name === selectedDataFile) ? selectedDataFile : data[0].name;
    selectedDataFile = curFile;
    const detail = await api(`/api/apps/${encodeURIComponent(app.id)}/data?file=${encodeURIComponent(curFile)}`).catch((e) => ({ error: e.message }));
    if (!box.isConnected || selectedDataFile !== curFile) return;
    const cutoff = Date.now() - 30 * 86400_000;
    const old = [...data,...(files.views || [])].filter(f => f.mtimeMs < cutoff);
    const scope = `30일 이전의 데이터·화면 ${old.length}개 · ${fmtExportBytes(old.reduce((sum,f) => sum + (f.size || 0),0))}`;
    const rows = data.map(d => `
      <div class="app-file-row">
        <button type="button" class="ghost data-pick" data-file="${esc(d.name)}" aria-pressed="${d.name === curFile}">
          ${sessionTitleHTML(d.name)} <small>${fmtExportBytes(d.size)}</small>
        </button>
        <div class="row">
          <button type="button" class="btn-sm data-chat" data-file="${esc(d.name)}" aria-label="${esc(d.name)} 채팅 전달">${ICO.clip} 채팅 전달</button>
          <button type="button" class="btn-sm ghost danger data-del" data-file="${esc(d.name)}" aria-label="${esc(`파일 삭제: ${d.name}`)}">${ICO.trash}</button>
        </div>
      </div>`).join('');
    box.innerHTML = `
      <div class="card app-file-list">
        <strong>데이터 파일 목록</strong>
        ${rows}
        <details><summary>파일 관리 · 30일 정리</summary><p>${scope}</p>
          <button type="button" class="btn-sm danger" id="btnPurge30" ${old.length ? '' : 'disabled'}>정리 범위 확인</button>
        </details>
      </div>
      <div class="card" style="padding:12px 14px;">
        <div style="font-weight:600;margin-bottom:8px;">미리보기: ${esc(curFile)}</div>
        <pre style="max-height:46vh;overflow:auto;font-size:.8rem;margin:0;white-space:pre-wrap;">${esc(detail.error ? detail.error : JSON.stringify(detail.data, null, 2).slice(0, 12000))}</pre>
      </div>`;
    box.querySelectorAll('.data-pick').forEach((b) => { b.onclick = () => { selectedDataFile = b.dataset.file; renderDataTab(app, box); }; });
    box.querySelectorAll('.data-chat').forEach((b) => { b.onclick = () => sendToChat(app, b.dataset.file, `${b.dataset.file} 데이터를 분석해 주세요.`); });
    box.querySelectorAll('.data-del, #btnPurge30').forEach(button => {
      button.onclick = async () => {
        const file = button.dataset.file;
        if (!await confirmHubAction({ title:file?'파일 삭제':'30일 이전 파일 정리',
          target:app.name + ' · ' + (file || scope),
          detail:file ? '이 파일을 삭제하면 복구할 수 없습니다.' : '이 앱의 오래된 데이터와 화면 파일을 함께 삭제합니다. 복구할 수 없습니다.' })) return;
        button.disabled = true;
        try {
          const query = file ? 'file=' + encodeURIComponent(file) : 'olderThanDays=30';
          const result = await api(`/api/apps/${encodeURIComponent(app.id)}/data?${query}`, { method: 'DELETE', requireOk: true });
          toast(`파일 ${result.deleted.length}개를 삭제했습니다.`);
          if (box.isConnected) viewApps(app.id);
        } catch (error) { toast(error.message, 5000, 'danger'); button.disabled = false; }
      };
    });
  }

  async function renderRunsTab(app, box, data) {
    const r = data || await loadAppTab(app, box, 'runs');
    if (!r || !box.isConnected) return;
    const runs = r.runs || [];
    const prev = box.lastRunRows;
    const policyKey = JSON.stringify(r.appOutputRetention);
    if (prev && box.querySelector('.app-run-log') && prev.policy === policyKey && runs.length === prev.runs.length &&
        runs.every((run, i) => Object.keys(run).length === Object.keys(prev.runs[i]).length &&
          Object.keys(run).every(k => run[k] === prev.runs[i][k]))) return;
    box.lastRunRows = { runs, policy: policyKey };
    if (!runs.length) {
      box.innerHTML = '<div class="empty" style="padding:24px;">아직 실행 이력이 없습니다.</div>';
      return;
    }
    const policy = r.appOutputRetention;
    const note = policy && runs.some(run => run.scheduled || run.appOutputStatus)
      ? `<p class="structured-tool-detail">스케줄 실행마다 대표 결과 1개를 최대 ${esc(String(policy.days))}일 보관합니다.
        파일당 ${esc(String(policy.fileMiB))} MiB, 전체 ${esc(String(policy.totalMiB))} MiB 또는 ${esc(String(policy.files))}개까지 보관하며 오래된 순으로 삭제합니다.</p>` : '';
    const logText = run => [run.errorSummary, run.stdout, run.stderr].filter(Boolean).join('\n');
    const duration = run => {
      const seconds = (Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000;
      return Number.isFinite(seconds) && seconds >= 0 ? seconds.toFixed(1) + '초' : '';
    };
    box.innerHTML = note + runs.map((run,i) => `
      <article class="card app-run-log">
        <div class="row"><strong>${esc(run.actionLabel || run.actionId || app.name)}</strong>
          ${statusBadge(run.status,run)}
          <small class="muted">${esc([run.startedAt && new Date(run.startedAt).toLocaleString(uiLocale()),duration(run)].filter(Boolean).join(' · '))}</small>
        </div>
        ${run.pinWarning ? '<small role="status">실행은 끝났지만 산출물 고정에 실패했습니다.</small>' : run.pinnedCount ? `<small class="muted">산출물 ${Number(run.pinnedCount)}개 고정</small>` : ''}
        ${run.errorSummary ? `<p class="structured-tool-detail">${esc(run.errorSummary)}</p>` : scheduleArchiveNote(run)}
        ${run.outputView ? `<button type="button" class="btn-sm" data-run-result="${i}">결과 열기</button>` : ''}
        <details ${run.status === 'running' ? 'open' : ''}>
          <summary>실행 기록 및 관리</summary>
          ${logText(run) ? `<pre class="mdpre" tabindex="0">${esc(logText(run))}</pre>
            <button type="button" class="ghost btn-sm" data-log-copy="${i}">이 로그 복사</button>` : '<p class="muted">표시할 로그가 없습니다.</p>'}
          ${run.status === 'running' ? '' : `<button type="button" class="btn-sm ghost danger" data-remove-run="${esc(run.runId)}" data-run-index="${i}">기록 삭제</button>`}
        </details>
      </article>`).join('');
    for (const b of box.querySelectorAll('[data-log-copy]')) b.onclick = () => copyText(logText(runs[b.dataset.logCopy]),b);
    for (const b of box.querySelectorAll('[data-run-result]')) b.onclick = async () => {
      const files = await loadAppTab(app,box,'files');
      if (!files || !box.isConnected) return;
      const file = runs[b.dataset.runResult].outputView;
      if (!files.views?.some(v=>v.name === file)) return toast('해당 실행의 결과 파일을 찾을 수 없습니다.');
      selectedViewFile = file;
      activeTab = 'view';
      renderAppBody(app);
    };
    box.querySelectorAll('[data-remove-run]').forEach((button) => {
      button.onclick = async () => {
        const run = runs[button.dataset.runIndex];
        if (!await confirmHubAction({title:'실행 기록 삭제',target:[app.name,run.actionLabel,run.startedAt].filter(Boolean).join(' · '),
          detail:'이 실행의 기록을 삭제합니다. 저장된 결과 파일은 유지됩니다.'})) return;
        button.disabled = true;
        try {
          await api(`/api/apps/${encodeURIComponent(app.id)}/runs/${encodeURIComponent(button.dataset.removeRun)}`, { method: 'DELETE', requireOk: true });
          if (box.isConnected) viewApps(app.id);
        } catch (e) {
          toast(e.message, 5000, 'danger');
          button.disabled = false;
        }
      };
    });
  }

  window.openAppOutputPicker = async function openAppOutputPicker(onPickPaths) {
    const apps = await fetchApps('*').catch(() => []);
    const rows = [];
    for (const a of apps) {
      if (a.latestView) rows.push({ app: a.name, kind: '화면', name: a.latestView.name, path: a.latestView.path });
      if (a.latestData) rows.push({ app: a.name, kind: '데이터', name: a.latestData.name, path: a.latestData.path });
    }
    const html = rows.length
      ? rows.map((r, i) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--line-strong);">
          <div><strong>[${esc(r.app)}]</strong> <span class="pill">${esc(r.kind)}</span> ${esc(r.name)}</div>
          <button type="button" class="primary btn-sm pick-out" data-idx="${i}">첨부</button>
        </div>`).join('')
      : '<p style="color:var(--muted);">첨부할 앱 결과물이 없습니다.</p>';
    openModal('앱 결과물 채팅에 첨부', html, (wrap, close) => {
      wrap.querySelectorAll('.pick-out').forEach((btn) => {
        btn.onclick = () => {
          const item = rows[Number(btn.dataset.idx)];
          if (item && onPickPaths) onPickPaths([item.path]);
          close();
        };
      });
    });
  };

  function showCompletedReport(app) {
    const run = app?.latestRun;
    if (!reportRunId || run?.runId !== reportRunId || run.status === 'running') return;
    reportRunId = '';
    if (run.status === 'ok' && run.outputView && activeTab === 'runs') {
      selectedViewFile = run.outputView;
      activeTab = 'view';
      toast('작업이 완료되어 리포트를 열었습니다');
    }
  }

  function addDeviceButton(body) {
    if (typeof openAndroidTestDevice === 'function') {
      body.insertAdjacentHTML('beforeend', '<button type="button" id="btnAndroidTestDevice" class="ghost" aria-haspopup="dialog">Android 테스트 기기</button>');
      body.querySelector('#btnAndroidTestDevice').onclick = () => openAndroidTestDevice();
    }
  }

  function renderAppCards(apps, body) {
    const converter = window.hubConvert?.app;
    const installed = converter ? apps.filter(a => a !== converter) : apps;
    window.HubSidebarApps?.setInstalledApps?.(installed);
    apps = converter ? [...installed, converter] : installed;
    if (!apps.length) return renderAppBody(null);
    body.innerHTML = `<div class="apps-grid">${apps.map((app, index) => {
      const pinKey = window.HubSidebarApps ? window.HubSidebarApps.keyForApp(app) : `apps:${app.id}`;
      const defPin = window.HubSidebarApps ? window.HubSidebarApps.defaultPinnedForApp(app) : !!app.sidebar;
      const pinned = window.HubSidebarApps ? window.HubSidebarApps.isPinned(pinKey, defPin) : defPin;
      const run = app.latestRun;
      const when = run?.startedAt && new Date(run.startedAt).toLocaleString(uiLocale(),{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
      const icoHtml = window.HubSidebarApps ? window.HubSidebarApps.renderIconHTML(pinKey, '▦', 'app-tile-ico') : '';
      const displayName = window.HubSidebarApps ? window.HubSidebarApps.displayLabel(pinKey, app.name) : app.name;
      return `
      <article class="card app-tile">
        <button type="button" class="ghost app-tile-main" data-app-open="${index}">
          <strong>${icoHtml}<span>${esc(displayName)}</span>${statusBadge(app.status === 'running' ? 'running' : run?.status || app.status,run)}</strong>
          ${run ? `<span class="app-tile-session">${esc([run.actionLabel || run.actionId,when].filter(Boolean).join(' · '))}</span>` : ''}
          ${app.description ? `<span class="app-tile-description" title="${esc(app.description)}">${esc(app.description)}</span>` : ''}
        </button>
        <div class="app-tile-footer">
          <div class="row" style="gap:2px">
            <button type="button" class="ghost icon-btn btn-sm" data-app-icon-edit="${esc(pinKey)}" data-app-name="${esc(app.name)}" aria-label="${esc(`${displayName} ${'명칭·아이콘 설정'}`)}" title="명칭 · 아이콘 · 사진 변경" style="width:28px;height:28px;font-size:13px">🎨</button>
            <button type="button" class="ghost icon-btn btn-sm" data-app-pin="${esc(pinKey)}" data-app-pin-def="${defPin ? '1' : '0'}" aria-pressed="${pinned}" aria-label="${pinned ? '좌측 Apps 목록에서 해제' : '좌측 Apps 목록에 고정'}" title="${pinned ? '좌측 Apps 목록에 표시 중 (클릭하여 해제)' : '좌측 Apps 목록에 추가'}" style="width:28px;height:28px;font-size:15px;${pinned ? 'color:var(--star, #f5b942)' : 'color:var(--muted)'}">${pinned ? '★' : '☆'}</button>
          </div>
        </div>
      </article>`;
    }).join('')}</div>`;
    if (apps.length > 4) {
      const bar = document.createElement('div');
      bar.className = 'hub-app-filter';
      bar.innerHTML = `${ICO.search}<input type="search" placeholder="이름 · 설명으로 앱 찾기" aria-label="앱 검색"><span class="ums" role="status"></span>`;
      body.prepend(bar);
      const field = bar.querySelector('input');
      const cards = [...body.querySelectorAll('.app-tile')];
      const labels = cards.map((card,i)=>(apps[i].name+' '+card.textContent).toLowerCase());
      const filter = () => {
        const words = field.value.trim().toLowerCase().split(/\s+/);
        let count = 0;
        cards.forEach((card,i) => {
          card.hidden = !words.every(w=>labels[i].includes(w));
          if (!card.hidden) count++;
        });
        bar.querySelector('[role=status]').textContent = count ? count+'개' : '결과 없음';
      };
      field.oninput = filter;
      field.onkeydown = e => {
        if (e.isComposing) return;
        if (e.key==='Escape' && field.value) { e.preventDefault(); e.stopPropagation(); field.value=''; filter(); }
        if (e.key==='Enter') body.querySelector('.app-tile:not([hidden]) [data-app-open]')?.focus();
      };
      filter();
    }
    if (installed.length) addDeviceButton(body);
    else showAppSetup(body);
    body.querySelectorAll('[data-app-open]').forEach((button) => {
      button.onclick = () => {
        const app = apps[Number(button.dataset.appOpen)];
        const pinKey = window.HubSidebarApps?.keyForApp?.(app) || '';
        if (pinKey && !pinKey.startsWith('apps:') && window.HubPlugins?.views?.[pinKey]) {
          select({ kind: pinKey });
        } else {
          select({ kind: 'apps', id: app.id });
        }
      };
    });
    body.querySelectorAll('[data-app-icon-edit]').forEach((button) => {
      button.onclick = (ev) => {
        ev.stopPropagation();
        window.HubSidebarApps?.openCustomize?.(button.dataset.appIconEdit, button.dataset.appName, () => renderAppCards(apps, body));
      };
    });
    body.querySelectorAll('[data-app-pin]').forEach((button) => {
      button.onclick = (ev) => {
        ev.stopPropagation();
        const key = button.dataset.appPin;
        const cur = window.HubSidebarApps?.isPinned?.(key, button.dataset.appPinDef === '1');
        window.HubSidebarApps?.setPinned?.(key, !cur);
        renderAppCards(apps, body);
        toast(!cur ? '좌측 Apps 하위 목록에 추가했습니다.' : '좌측 Apps 하위 목록에서 뺐습니다.');
      };
    });
  }

  document.addEventListener('contextmenu', event => {
    const row = event.target.closest('.snav-app-row,.app-tile,.m-row[data-open-app],.m-row[data-home-plugin],.ast-card[data-open],.ast-mine-row');
    if (!row) return;
    if (row.matches('.ast-card,.ast-mine-row')) {
      const name = row.querySelector('strong')?.textContent.trim();
      const buttons = row.matches('.ast-card') ? [row] :
        [...row.querySelectorAll('button:is([data-m="open"],[data-m="settings"],[data-m="page"])')];
      return openHubContextMenu(event, buttons[0], [
        { heading: name },
        ...buttons.map(btn => ({ label: btn === row ? '자세히 보기' : btn.textContent.trim(), onClick: () => btn.click() })),
        { label: '앱 이름 복사', icon: ICO.copy, onClick: () => copyText(name) },
      ]);
    }
    const nav = window.HubSidebarApps;
    const open = row.querySelector('[data-side-app-chip],[data-app-open],.m-row-t');
    const edit = row.querySelector('[data-app-icon-edit],[data-side-app-edit]');
    const pin = row.querySelector('[data-app-pin]');
    const key = pin?.dataset.appPin || open?.dataset.key || row.dataset.homePlugin || 'apps:' + row.dataset.openApp;
    const item = nav?.listAllItems().find(it => it.key === key);
    const label = edit?.dataset.appName || edit?.dataset.sideAppDef || item?.label;
    const name = row.querySelector('.m-row-t')?.textContent.trim() || nav?.displayLabel(key, label) || label;
    const pinned = pin ? pin.getAttribute('aria-pressed') === 'true' : true;
    openHubContextMenu(event, open, [
      { heading: name },
      { label: '앱 열기', icon: ICO.grid, onClick: () => open.click() },
      nav && !item?.fixedBottom && !open?.dataset.fixedBottom ? {
        label: pinned ? '사이드바 고정 해제' : '사이드바에 고정', icon: pinned ? ICO.starFill : ICO.star,
        onClick: () => pin ? pin.click() : nav.setPinned(key, !pinned),
      } : null,
      nav ? { label: '명칭·아이콘 변경', icon: ICO.edit, onClick: () => edit ? edit.click() : nav.openCustomize(key, item?.label || name) } : null,
      { label: '앱 이름 복사', icon: ICO.copy, onClick: () => copyText(name) },
    ]);
  });

  window.openAppSlash = async (args, cwd, isCurrent) => {
    const [sub, id, actionId] = args.split(/\s+/);
    if (!sub || /^(?:등록|add)$/i.test(sub)) return showAppFormModal(null, { cwd, fromSlash: true });
    if (/^(?:가져오기|import)$/i.test(sub)) {
      return showAppFormModal(null, { cwd: args.slice(sub.length).trim() || cwd, importOnly: true, fromSlash: true });
    }
    if (!/^(?:실행|run)$/i.test(sub)) throw new Error('/app add, /app import, /app run ID 중 하나를 사용하세요.');
    if (!id) return select({ kind: 'apps' });
    const app = await fetchApp(id);
    if (!isCurrent()) return;
    const action = actionId ? app.actions?.find(item => item.id === actionId) : app.actions?.[0];
    if (!action) throw new Error('실행할 앱 작업을 찾을 수 없습니다.');
    if (action.params?.length) return select({ kind: 'apps', id });
    const { run } = await api(`/api/apps/${encodeURIComponent(id)}/run`, {
      method: 'POST', body: { actionId: action.id, params: {} }, requireOk: true,
    });
    if (run.status === 'error') throw new Error(run.stderr || '앱을 실행할 수 없습니다.');
    toast(`${app.name} 실행을 시작했습니다`);
  };

  // install-time settings of a store app (app.json "settings"): one input per setting
  function settingsFields(list, values = {}) {
    if (!Array.isArray(list) || !list.length) return '';
    return `<fieldset class="ast-settings"><legend>설치 설정</legend>${list.map((s) => {
      const keep = s.configured && !Object.hasOwn(values,s.key);
      const v = keep ? '' : values[s.key] ?? s.default ?? '';
      const stored = keep ? 'data-keep-setting="1"' : '';
      const id = `set_${esc(s.key)}`;
      const hiddenOptions = s.type === 'select' && !Array.isArray(s.options);
      const input = s.type === 'bool'
        ? `<select id="${id}" data-setting="${esc(s.key)}" ${stored}>${keep ? '<option value="" selected>기존 값 유지</option>' : ''}<option value="0" ${keep || v === '1' || v === 'true' ? '' : 'selected'}>아니요</option><option value="1" ${v === '1' || v === 'true' ? 'selected' : ''}>예</option></select>`
        : s.type === 'select' && !hiddenOptions
        ? `<select id="${id}" data-setting="${esc(s.key)}" ${stored} ${s.required && !keep ? 'required' : ''}><option value="" ${s.required ? 'disabled' : ''} ${s.options.some(option => option.value === v) ? '' : 'selected'}>${keep ? '기존 값 유지' : '선택'}</option>${s.options.map(option =>
          `<option value="${esc(option.value)}" ${option.value === v ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}</select>`
        : s.type === 'cli-account'
        ? `<select id="${id}" data-setting="${esc(s.key)}" ${stored} data-cli-setting="${esc(s.cliSetting)}" data-saved-account="${esc(v)}"></select>`
        : `<input id="${id}" data-setting="${esc(s.key)}" ${stored} type="${s.type === 'secret' || hiddenOptions ? 'password' : s.type === 'number' ? 'number' : 'text'}" value="${esc(v)}" ${s.required && !keep ? 'required' : ''} ${keep ? 'placeholder="비워두면 기존 값 유지"' : ''} autocomplete="off" spellcheck="false">`;
      return `<label for="${id}"><span>${esc(s.label)}${s.required ? ' <b aria-hidden="true">*</b>' : ''}${keep ? ' · 저장됨' : ''}</span>${input}
        ${s.description ? `<small>${esc(s.description)}</small>` : ''}</label>`;
    }).join('')}<p class="ums">값은 이 허브의 앱 설정에만 저장되고 패키지나 저장소로 나가지 않습니다.</p></fieldset>`;
  }
  function bindCliAccountSettings(root) {
    for (const account of root.querySelectorAll('[data-cli-setting]')) {
      const cli = root.querySelector(`[data-setting="${CSS.escape(account.dataset.cliSetting)}"]`);
      if (!cli) continue;
      let request = 0;
      const load = async saved => {
        const generation = ++request;
        account.disabled = true;
        account.replaceChildren(new Option('CLI 기본 로그인', ''));
        if (account.dataset.keepSetting) {
          account.prepend(new Option('기존 계정 유지',''));
          account.options[1].value = '__default__';
        }
        try {
          const { accounts } = await api('/api/projects/accounts?' + new URLSearchParams({ agent: cli.value }), { requireOk: true });
          if (generation !== request) return;
          for (const [i,row] of (accounts || []).entries()) account.add(new Option(accountDisplayLabel(row,cli.value,i), row.id));
        } catch {
          if (generation !== request) return;
        }
        if (saved && ![...account.options].some(option => option.value === saved)) {
          account.add(new Option('저장된 계정을 다시 선택하세요', saved));
        }
        account.value = saved;
        account.disabled = false;
      };
      cli.addEventListener('change', () => { delete account.dataset.keepSetting; void load(''); });
      void load(account.dataset.savedAccount || '');
    }
  }
  function readSettingsFields(root) {
    const out = {};
    root.querySelectorAll('[data-setting]').forEach((el) => {
      if (el.matches('[data-cli-setting]:disabled')) throw new Error('CLI 계정을 불러오는 중입니다.');
      if (el.dataset.keepSetting && !el.value) return;
      out[el.dataset.setting] = el.dataset.keepSetting && el.matches('[data-cli-setting]') && el.value === '__default__' ? '' : el.value;
    });
    return out;
  }
  function showAppSettings(app, onSaved) {
    openModal(`설정: ${app.name}`, `<form>${settingsFields(app.settings, app.env || {})}${app.storeSource ? appRemoval(app) : ''}
      <p role="alert" style="color:var(--danger);font-size:.85rem;"></p>
      <div class="row" style="justify-content:flex-end;gap:8px"><button type="button" data-close>취소</button><button type="submit" class="primary">저장</button></div>
      </form>`, (wrap, close) => {
      const form = $('form', wrap);
      bindCliAccountSettings(form);
      form.querySelector('#btnDelApp')?.addEventListener('click',()=>showDeleteModal(app,close));
      form.onsubmit = async (e) => {
        e.preventDefault();
        const alertEl = $('p[role="alert"]', form);
        const btn = form.querySelector('button[type="submit"]');
        if (alertEl) alertEl.textContent = '';
        if (btn) btn.disabled = true;
        try {
          const r = await api(`/api/apps/${encodeURIComponent(app.id)}`, { method: 'PUT', body: { settingValues: readSettingsFields(form) }, requireOk: true });
          close();
          toast(r.restartRequired ? '저장했습니다. 플러그인 설정은 허브를 다시 시작하면 적용됩니다.' : '설정을 저장했습니다', 5000);
          onSaved?.(r.app);
        } catch (er) {
          if (alertEl) alertEl.textContent = er.message;
          toast(er.message, 5000, 'danger');
        } finally {
          if (btn) btn.disabled = false;
        }
      };
    });
  }
  function packageOrigin(pkg) {
    const scripts = pkg.installs?.scripts || (pkg.hasSetup ? ['setup.ps1'] : []);
    const setup = scripts.length ? '스크립트 · ' + scripts.join(', ') :
      Array.isArray(pkg.installs?.scripts) ? '등록된 설치 스크립트 없음' : '추가 스크립트 정보 없음';
    return `<div class="app-source-line"><strong>${esc(pkg.version || '버전 미지정')}</strong> · ${esc(pkg.repo || '저장소 미확인')}
      <div>${esc(setup)}${pkg.hubPlugin || pkg.installs?.plugin ? ' · Hub 플러그인 포함' : ''}</div></div>`;
  }
  window.appStoreHelpers = { proxiedAppUrl, packageOrigin, settingsFields, readSettingsFields, showAppSettings, openModal, statusBadge: (s) => statusBadge(s),
    install: (...a) => showStorePackage(...a), sources: () => showAppStore() };

  function showStorePackage(entry, onInstalled, { update = false } = {}) {
    openModal('설치 내용 확인', '<p>릴리스 ZIP 확인 중…</p>', async (dialog, close) => {
      const body = $('.m-body', dialog);
      const endpoint = '/api/apps-store/package';
      try {
        const { package: pkg } = await api(endpoint, { method: 'POST', body: { key: entry.key }, requireOk: true });
        if (!dialog.isConnected) return;
        body.innerHTML = `<p><b>${esc(pkg.name)}</b> · ${esc(pkg.version)}${pkg.author ? ` · ${esc(pkg.author)}` : ''}
          ${pkg.verified ? '<span class="badge">레지스트리 검증됨</span>' : ''}<br>
          <span class="ums">출처</span> <code>${esc(pkg.repo)}</code>
          ${pkg.commit ? `<br><span class="ums">커밋</span> <code>${esc(pkg.commit.slice(0, 12))}</code>${pkg.dirty ? ' <span class="badge">커밋되지 않은 변경 포함</span>' : ''}` : ''}
          <br><span class="ums">SHA-256</span> <code style="font-size:.75em">${esc(pkg.digest.slice(7, 23))}…</code></p>
          <p>${esc(pkg.description)}</p>
          ${pkg.url ? `<p>${esc(pkg.url)}</p>` : ''}
          ${(pkg.actions || []).map(a => `<details><summary>${esc(a.label)}</summary><pre class="mdpre">${esc([a.cmd, a.prompt].filter(Boolean).join('\n'))}</pre></details>`).join('')}
          ${pkg.hubPlugin ? `<p class="ums">허브 플러그인 <code>${esc(pkg.hubPlugin)}</code>을 함께 설치합니다 (허브를 다시 시작하면 켜집니다).</p>` : ''}
          ${settingsFields(pkg.settings, pkg.currentSettings || {})}
          <p class="ums">${pkg.hasSetup ? '설치를 누르면 초기 환경 구성(<code>setup.ps1</code>)이 앱 폴더 안에서 실행됩니다.' : '설치 후 사용자가 실행을 선택하면 앱 명령이 이 PC의 앱 폴더에서 실행됩니다.'}</p>
          <p role="alert"></p>${packageOrigin(pkg)}
          <div class="row"><button type="button" data-close>취소</button><button type="button" class="primary" data-store-install>${update ? '업데이트' : '설치'}</button></div>`;
        const install = $('[data-store-install]', body);
        bindCliAccountSettings(body);
        install.onclick = async () => {
          install.disabled = true;
          install.textContent = pkg.hasSetup ? '설치 및 환경 구성 시작 중…' : '설치 중…';
          try {
            const res = await api(endpoint, { method: 'POST', body: { key: entry.key, digest: pkg.digest, settings: readSettingsFields(body), update }, requireOk: true });
            close();
            if (typeof onInstalled === 'function' && onInstalled.length) return onInstalled(res.package);
            if (res.package?.restartRequired) toast(`${pkg.name}: 허브 플러그인을 설치했습니다. 허브를 다시 시작하면 켜집니다.`, 7000);
            if (res.package?.setupRun) {
              toast(`${pkg.name} 설치 및 초기 환경 구성이 완료됐습니다`, 5000);
              document.querySelectorAll('.modal-bg').forEach((m) => m.remove());
              viewApps(res.package.id);
              return;
            }
            onInstalled(res.package || true);   // callers read id, setupRun, restartRequired
          } catch (error) {
            const feedback = $('p[role="alert"]', body);
            feedback.textContent = error.message;
            feedback.style.whiteSpace = 'pre-wrap';
            install.disabled = false;
            install.textContent = update ? '업데이트' : '설치';
          }
        };
      } catch (error) { body.textContent = error.message; }
    });
  }

  function showAppStore() {
    openModal('앱을 가져올 저장소', `<div class="row" style="flex-wrap:wrap">
      <button type="button" data-store-add>스토어 소스 추가</button>
      <span class="ums">사용할 레지스트리의 HTTPS 주소, GitHub 저장소 또는 로컬 폴더를 등록하세요.</span>
      </div><p class="ums" data-store-status role="status"></p>
      <p class="ums" data-store-last></p>
      <details open><summary>등록한 소스</summary><div data-store-sources></div></details>
      <p class="ums">소스를 추가하면 앱 목록만 갱신됩니다. 설치할 앱을 따로 선택하세요.</p>
      <input type="search" data-store-search aria-label="스토어 검색" placeholder="앱 또는 저장소 검색">
      <div data-store-list role="region" aria-label="스토어 앱"></div>`, (dialog) => {
      const search = $('[data-store-search]', dialog);
      const list = $('[data-store-list]', dialog);
      const sources = $('[data-store-sources]', dialog);
      const status = $('[data-store-status]', dialog);
      let entries = [];
      let submitUrls = [];
      const paint = () => {
        const filter = search.value.trim().toLowerCase();
        const bySource = new Map();
        for (const entry of entries) {
          const source = entry.registry || entry.repo || '기타';
          if (![entry.name, entry.repo, entry.description, source].some(v => String(v || '').toLowerCase().includes(filter))) continue;
          if (!bySource.has(source)) bySource.set(source, []);
          bySource.get(source).push(entry);
        }
        list.innerHTML = [...bySource].map(([source, matches]) => '<h3>' + esc(source) + '</h3>' + matches.map(item => `<article class="rcard">
          <div class="row" style="justify-content:space-between;flex-wrap:wrap">
            <strong>${esc(item.name)}</strong>
            ${item.installed ? `<span class="badge">설치됨 · ${esc(item.installed)}</span>` : `<button type="button" data-store-key="${esc(item.key)}">설치 확인</button>`}
          </div><div class="ums">${esc(item.repo)}</div>${item.description ? `<p>${esc(item.description)}</p>` : ''}
        </article>`).join('')).join('') || '<p class="empty">표시할 스토어 앱이 없습니다.</p>';
      };
      const refresh = async () => {
        try {
          const result = await api('/api/apps-store', { requireOk: true });
          entries = result.entries || [];
          $('[data-store-last]',dialog).textContent = '마지막 조회 · ' + new Date().toLocaleString(uiLocale());
          status.textContent = (result.unavailable || []).length
            ? '스토어 소스 확인 실패: ' + result.unavailable.join(', ') : '';
          submitUrls = result.submitUrls || [];
          sources.innerHTML = (result.sources || []).map(item => {
            const source = esc(item.owner || item.repo || item.path || item.url);
            return `<div class="row"><span>${source}</span><button type="button" class="ghost btn-sm" data-store-remove="${source}">제거</button></div>`;
          }).join('') || '<p>등록한 소스가 없습니다.</p>';
          paint();
        } catch (error) { list.textContent = error.message; }
      };
      search.oninput = paint;
      list.onclick = (event) => {
        const key = event.target.closest('[data-store-key]')?.dataset.storeKey;
        const entry = entries.find(item => item.key === key);
        if (entry) showStorePackage(entry, () => { refresh(); if (state.sel.kind === 'apps') viewApps(); });
      };
      sources.onclick = async (event) => {
        const button = event.target.closest('[data-store-remove]');
        if (!button || !await confirmHubAction({ title:'스토어 소스 제거',target:button.dataset.storeRemove,detail:'앱 검색 대상에서 제외합니다. 설치된 앱은 유지됩니다.',action:'제거' })) return;
        button.disabled = true;
        try {
          await api('/api/apps-store/source', { method: 'DELETE', body: { source: button.dataset.storeRemove }, requireOk: true });
          await refresh();
        } catch (error) { status.textContent = error.message; button.disabled = false; }
      };
      $('[data-store-add]', dialog).onclick = () => openModal('스토어 소스 추가',`<form class="row" style="flex-wrap:wrap">
        <label>사용자·조직, 저장소 주소 또는 로컬 폴더 <input name="source" placeholder="https://github.com/owner, D:\apps, file:///D:/apps" required></label>
        <p class="ums"><code>agent-cli-hub-app</code> 토픽이 붙은 공개 저장소를 찾습니다. 로컬 폴더는 <code>catalog.json</code>(또는 <code>app.json</code>)을 읽습니다.</p>
        <button class="primary">추가</button><p role="alert"></p></form>`, (wrap, close) => {
        const form = $('form', wrap);
        form.onsubmit = async (event) => {
          event.preventDefault();
          const submit = $('button', form);
          submit.disabled = true;
          try {
            const value = form.elements.source.value.trim();
            await api('/api/apps-store/source', { method: 'POST', body: { source: value }, requireOk: true });
            close();
            refresh();
            // a single app repo: offer to submit it to the public registry (a prefilled GitHub issue)
            const repo = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/?$/i.exec(value)?.[1];
            if (repo && submitUrls.length) {
              const link = `${submitUrls[0]}${submitUrls[0].includes('?') ? '&' : '?'}repo=${encodeURIComponent('https://github.com/' + repo)}`;
              openModal('공용 레지스트리에 등록', `<p>${esc(repo)}을(를) 이 허브의 스토어 소스에 추가했습니다.</p>
                <p>다른 사람의 허브에도 보이게 하려면 공용 레지스트리에 등록 요청을 보내세요. GitHub 이슈 양식이 열리고, 검증 후 카탈로그에 추가됩니다.</p>
                <a class="btnlike primary" href="${esc(link)}" target="_blank" rel="noopener">공용 레지스트리에 제출</a>`);
            }
          } catch (error) {
            $('p[role="alert"]', form).textContent = error.message;
            submit.disabled = false;
          }
        };
      });
      refresh();
    });
  }

  window.viewApps = async function viewApps(appId = '') {
    stopPoll();
    const gen = viewGen;
    const requestId = ++renderId;
    const isCurrent = () => gen === viewGen && requestId === renderId && body.isConnected;
    const changingApp = selectedAppId !== appId;
    if (changingApp) {
      reportRunId = '';
      selectedViewFile = '';
      selectedDataFile = '';
      activeTab = 'view';
    }
    selectedAppId = appId;
    setBar(`<h2 style="flex:none">${ICO.grid} 앱</h2>
      ${appId ? '<button type="button" class="btn-sm" id="btnAppList">앱 목록</button>' : ''}
      <button type="button" class="btn-sm" id="btnAppStore">앱 스토어</button>
      ${appId ? '' : `<button type="button" class="primary btn-sm" id="btnNewApp">${ICO.plus} 앱 추가</button>`}`);
    $('#view').innerHTML = '<div id="appsBody" style="padding:12px 16px 40px;">불러오는 중…</div>';
    const body = $('#appsBody');
    $('#btnNewApp')?.addEventListener('click',() => showAppFormModal());
    $('#btnAppStore').onclick = () => (window.viewAppStore ? window.viewAppStore() : showAppStore());
    $('#btnAppList')?.addEventListener('click', () => select({ kind: 'apps' }));


    let app, list;
    try {
      if (appId) app = await fetchApp(appId);
      else list = await fetchApps();
    }
    catch (error) {
      if (isCurrent()) {
        body.innerHTML = '<div class="h-empty-card"><p role="alert"></p><button type="button">다시 불러오기</button></div>';
        $('p',body).textContent = '앱 목록을 불러오지 못했습니다. '+error.message;
        $('button',body).onclick = () => viewApps(appId);
      }
      return;
    }
    if (!isCurrent()) return;

    if (!app) {
      renderAppCards(list,body);
      return;
    }
    if (changingApp && app.status === 'running') {
      activeTab = app.type === 'url' || app.latestView ? 'view' : 'runs';
      reportRunId = app.type === 'report' ? app.activeRunId : '';
    }
    showCompletedReport(app);
    if (state.sel?.kind === 'apps' && state.sel.id === appId && state.sel.appTab === 'runs') {
      activeTab = 'runs';
      delete state.sel.appTab;
    }
    await renderAppBody(app);
    if (isCurrent() && app.status === 'running') {
      let polling = false;
      pollTimer = setInterval(async () => {
        if (state.sel?.kind !== 'apps') return stopPoll();
        if (polling || document.hidden) return;
        polling = true;
        try {
          if (!isCurrent()) return stopPoll();
          const tabBox = activeTab === 'runs' && $('#appTabContent');
          if (tabBox) {
            const data = await loadAppTab(app, tabBox, 'runs');
            if (!isCurrent() || !tabBox.isConnected) return;
            if (data?.running) return await renderRunsTab(app, tabBox, data);
          }
          let cur;
          try { cur = await fetchApp(appId); } catch { return; }
          if (!isCurrent()) return;
          const stillRunning = cur?.status === 'running';
          if (!stillRunning) stopPoll();
          showCompletedReport(cur);
          if (!stillRunning) await renderAppBody(cur);
        } finally { polling = false; }
      }, 2500);
    }
  };
})();
