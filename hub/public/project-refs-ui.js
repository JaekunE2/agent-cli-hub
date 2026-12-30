// ---------- Project Reference Data Repository Tab ----------
function formatRefBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v}B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)}KB`;
  return `${(v / (1024 * 1024)).toFixed(1)}MB`;
}

const _pjRefsCache = new Map();

async function projectRefsView(project, gen, host = $('#projectContent')) {
  if (!host || !project?.id) return;
  const ico = window.UI_ICO || {};
  const scope = { projectId: project.id, version: project.scope?.number || '' };
  const query = new URLSearchParams(scope);
  const cacheKey = query.toString();
  const cached = _pjRefsCache.get(cacheKey);
  let maxMb = 25;
  if (!cached) host.innerHTML = '<div class="empty">산출물을 불러오는 중…</div>';

  const authTok = () => (typeof TOKEN !== 'undefined' ? TOKEN : (window.TOKEN || ''));
  const fileUrl = (name) => hubAuthUrl(`/api/projects/refs/file?${query}&name=${encodeURIComponent(name)}&_t=${Date.now()}`);

  const uploadFileObj = async (file) => {
    if (file.size > maxMb * 1024 * 1024) throw new Error(`파일 크기는 ${maxMb}MB 이하여야 합니다.`);
    const b64 = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('파일을 읽지 못했습니다'));
      fr.readAsDataURL(file);
    });
    const r = await api('/api/projects/refs', {
      method: 'POST',
      body: { ...scope, name: file.name, contentBase64: b64 },
    });
    if (r?.error) throw new Error(r.error);
    return r;
  };

  const paint = (data, savedNote = false) => {
    if (gen !== viewGen || !host.isConnected) return;
    const dir = data?.dir || '';
    if (data?.maxFileMb) maxMb = data.maxFileMb === 4 ? 4 : 25;
    const previous = !savedNote && host.querySelector('[data-ref-note]');
    const tasks = (project.tasks || []).filter(task => task.stage !== 'planned' || task.termId || task.sessionId || task.attempt);
    const label = scope.version ? 'v' + scope.version : '기본 작업';
    const files = Array.isArray(data?.files) ? data.files : [];
    const sources=(project.linkedProjects||[]).map(id=>state.projects.find(p=>p.id===id)).filter(p=>p&&!p.archivedAt);
    const cardsHTML = files.length
      ? `<div class="pj-refs-grid">${files.map((f,index) => {
          const thumb = f.isImage
            ? `<img class="pj-ref-thumb" src="${fileUrl(f.name)}" alt="${esc(f.name)}">`
            : `<span class="pj-ref-ext">${esc((f.ext || '.file').replace(/^\./, ''))}</span>`;
          return `<div class="pj-ref-card">
            ${thumb}
            <div class="pj-ref-info">
              <div class="pj-ref-name" title="${esc(f.path || f.name)}">${esc(f.name)}</div>
              <div class="pj-ref-meta">${index<25?'목록 전달 대상 · 본문 미확인':'목록 제외'} · ${formatRefBytes(f.size)} · ${new Date(f.mtime).toLocaleString(uiLocale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
            </div>
            <div class="pj-ref-acts">
              <button type="button" class="ghost icon-btn btn-sm" data-ref-pin="${esc(f.name)}" aria-pressed="${!!f.pinned}" title="${f.pinned?'고정 해제':'계획 자료로 고정'}">${f.pinned?'★':'☆'}</button>
              ${f.path ? `<button type="button" class="ghost icon-btn btn-sm" data-ref-copy="${esc(f.path)}" title="절대 경로 복사">${ico.copy || ''}</button>` : ''}
              ${f.isImage || f.ext === '.pdf'
                ? `<a class="ghost icon-btn btn-sm" href="${fileUrl(f.name)}" target="_blank" rel="noopener" title="새 창에서 보기">${ico.external || ''}</a>`
                : `<button type="button" class="ghost icon-btn btn-sm" data-ref-view="${esc(f.name)}" data-ref-ext="${esc(f.ext)}" title="미리보기">${ico.eye || ico.external || ''}</button>`}
              <button type="button" class="ghost icon-btn btn-sm" data-ref-del="${esc(f.name)}" title="삭제" style="color:var(--danger)">${ico.trash || ''}</button>
            </div>
          </div>`;
        }).join('')}</div>`
      : '<div class="pj-empty"><p>업로드한 파일과 직접 쓴 메모는 이 작업 범위에서 참고합니다.</p></div>';

    host.innerHTML = `<div class="pj-refs">
      <div class="row"><b>산출물</b><span class="badge">${esc(label)}</span></div>
      <details class="pj-refs-note"${tasks.length > 0 && tasks.length < 4 ? ' open' : ''}>
        <summary>생성 결과 · 작업별 응답과 변경 파일 (${tasks.length})</summary>
        <div class="pj-refs-results">
        ${tasks.map(task => `<button type="button" data-ref-result="${esc(task.id)}">${stageBadgeHTML(task.stage)}<span>${esc(task.title)}</span>${ico.chevronRight || '›'}</button>`).join('') ||
          '<p class="ums">실행한 작업이 있으면 여기서 결과를 볼 수 있습니다.</p>'}
        </div>
      </details>
      <b>입력 자료 · ${files.length}개</b>
      <div class="pj-refs-bar"${dir ? '' : ' hidden'}>
        <code class="pj-refs-path" title="${esc(dir)}">${esc(dir)}</code>
        <div class="row" style="gap:6px">
          <button type="button" class="btn-sm" id="refCopyDir">${ico.copy || ''} 경로 복사</button>
          ${!IS_REMOTE ? `<button type="button" class="btn-sm" id="refOpenDir">${ico.folder || ''} 폴더 열기</button>` : ''}
        </div>
      </div>
      <div class="pj-refs-drop" id="refDrop">
        <input type="file" id="refFileInput" multiple style="display:none">
        <button type="button" class="primary btn-sm" id="refPickBtn">${ico.plus || ''} 파일 · 이미지 업로드</button>
        <span class="ums" style="margin:0"><span class="pj-refs-drag">또는 여기에 파일을 끌어다 놓으세요 </span>(최대 ${maxMb}MB)</span>
      </div>
      <details class="pj-refs-note" data-ref-note>
        <summary>+ 텍스트 · 마크다운 레퍼런스 직접 작성</summary>
        <div class="pj-refs-note-form">
          <input id="refNoteName" aria-label="파일명" maxlength="100" placeholder="파일명 (예: api-spec.md, rules.txt)">
          <textarea id="refNoteText" aria-label="참고 내용" rows="4" placeholder="참조할 명세, 데이터, 프롬프트 컨텍스트를 입력하세요"></textarea>
          <div class="row" style="justify-content:flex-end">
            <button type="button" class="primary btn-sm" id="refNoteSave">저장소에 추가</button>
          </div>
        </div>
      </details>
      ${sources.length?`<details class="pj-refs-note">
        <summary>연결 프로젝트의 명세 가져오기</summary>
        <form class="pj-refs-note-form" data-contract>
          <select name="from" aria-label="원본 프로젝트">${sources.map(p=>`<option value="${esc(p.id)}">${esc(p.name)} · HEAD</option>`).join('')}</select>
          <input name="file" aria-label="명세 상대 경로" placeholder="spec/openapi.yaml" maxlength="240" required>
          <button class="btn-sm">커밋 확인</button>
        </form>
      </details>`:''}
      ${cardsHTML}
    </div>`;

    if (previous) $('[data-ref-note]', host).replaceWith(previous);
    const form=$('[data-contract]',host);
    if(form)form.onsubmit=async e=>{
      e.preventDefault();
      const b={...scope,...Object.fromEntries(new FormData(form))};
      const call=body=>api('/api/projects/contract',{method:'POST',body,requireOk:true});
      e.submitter.disabled=true;
      try{
        const preview=await call(b);
        const from=`${sources.find(p=>p.id===b.from).name} · ${preview.commit.slice(0,12)}`;
        const fields={from,file:b.file,to:`${project.name} · ${label}`};
        const question='{from}의 {file} 파일을 {to}에 가져올까요? 자동 재전달은 없습니다.';
        if(!await confirmHubMessage(question.replace(/\{(from|file|to)\}/g,(_,key)=>fields[key])))return;
        const result=await call({...b,...preview,accept:preview.commit});
        paint({dir,files:result.files});
      }catch(err){toast(err.message,5000,'danger');}
      finally{e.submitter.disabled=false;}
    };
    host.querySelectorAll('[data-ref-result]').forEach(button => {
      button.onclick = () => {
        const task = tasks.find(t => t.id === button.dataset.refResult);
        const drawer = openProjectTaskDrawer(project, task);
        const result = drawer?.querySelector('[data-project-task-result]');
        if (!result) return;
        requestAnimationFrame(() => {
          result.tabIndex = -1;
          result.focus({ preventScroll: true });
          result.scrollIntoView({ block: 'nearest' });
        });
      };
    });
    if (data !== cached) _pjRefsCache.set(cacheKey, { ...data, maxFileMb: maxMb });
    $('#refCopyDir', host).onclick = () => copyText(dir);
    $('#refOpenDir', host)?.addEventListener('click', () => {
      api('/api/fs/open-dir', { method: 'POST', body: { path: dir } }).catch((e) => toast(e.message, 4000, 'danger'));
    });
    const fin = $('#refFileInput', host);
    $('#refPickBtn', host).onclick = () => fin.click();
    fin.onchange = async () => {
      if (!fin.files?.length) return;
      try {
        let last = null;
        for (const f of fin.files) last = await uploadFileObj(f);
        if (last) paint(last);
        toast(`참조 파일 ${fin.files.length}개를 저장했습니다`);
      } catch (e) { toast(e.message, 5000, 'danger'); }
    };
    const dz = $('#refDrop', host);
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
    dz.ondragleave = () => dz.classList.remove('over');
    dz.ondrop = async (e) => {
      e.preventDefault();
      dz.classList.remove('over');
      const files = [...(e.dataTransfer?.files || [])];
      if (!files.length) return;
      try {
        let last = null;
        for (const f of files) last = await uploadFileObj(f);
        if (last) paint(last);
        toast(`참조 파일 ${files.length}개를 저장했습니다`);
      } catch (er) { toast(er.message, 5000, 'danger'); }
    };
    $('#refNoteSave', host).onclick = async () => {
      const name = ($('#refNoteName', host).value || '').trim() || `note-${Date.now().toString(36)}.md`;
      const text = $('#refNoteText', host).value || '';
      if (!text.trim()) return toast('내용을 입력하세요');
      try {
        const r = await api('/api/projects/refs', { method: 'POST', body: { ...scope, name, text } });
        if (r?.error) throw new Error(r.error);
        paint(r, true);
        toast('참조 텍스트를 저장했습니다');
      } catch (er) { toast(er.message, 5000, 'danger'); }
    };
    host.querySelectorAll('[data-ref-copy]').forEach((btn) => {
      btn.onclick = () => copyText(btn.dataset.refCopy);
    });
    host.querySelectorAll('[data-ref-view]').forEach((btn) => {
      btn.onclick = async () => {
        const nm = btn.dataset.refView;
        const ext = (btn.dataset.refExt || '').replace(/^\./, '').toLowerCase() || 'text';
        try {
          const r = await actionFetch(fileUrl(nm), { headers: { 'x-token': authTok() } });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const code = await r.text();
          if (window.ACH_PREVIEW?.openCodeModal) {
            window.ACH_PREVIEW.openCodeModal({ title: nm, lang: ext, code });
          } else {
            window.open(fileUrl(nm), '_blank', 'noopener');
          }
        } catch (er) { toast(er.message, 4000, 'danger'); }
      };
    });
    for(const btn of host.querySelectorAll('[data-ref-pin]')){
      btn.onclick=async()=>{
        btn.disabled=true;
        try{
          const r=await api('/api/projects/refs',{method:'POST',requireOk:true,body:{...scope,name:btn.dataset.refPin,pin:btn.getAttribute('aria-pressed')!=='true'}});
          paint({dir,files:r.files});
        }catch(e){toast(e.message,4000,'danger');}
        finally{btn.disabled=false;}
      };
    }
    host.querySelectorAll('[data-ref-del]').forEach((btn) => {
      btn.onclick = async () => {
        const nm = btn.dataset.refDel;
        if (!await confirmHubMessage(`참조 파일 "${nm}"을(를) 삭제할까요?`)) return;
        const r = await api('/api/projects/refs', { method: 'DELETE', body: { ...scope, name: nm } });
        if (r?.error) return toast(r.error, 4000, 'danger');
        paint({ dir, files: r.files });
      };
    });
  };

  if (cached) paint(cached);
  try {
    const r = await api(`/api/projects/refs?${query}`);
    if (r?.error) throw new Error(r.error);
    const sig = (d) => JSON.stringify([d?.maxFileMb, d?.dir, (d?.files || []).map((f) => [f.name, f.size, f.mtime, f.pinned])]);
    if (_pjRefsCache.get(cacheKey) !== cached) return;
    if (!cached || sig(cached) !== sig(r)) paint(r);
  } catch (e) {
    if (gen === viewGen && !cached) host.innerHTML = `<div class="err">${esc(e.message)}</div>`;
  }
}
