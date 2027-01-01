// ---------- In-Hub Code Workspace: File Tree, Line-Numbered Editor (Ctrl+S), and Ctrl+Shift+F Search ----------
'use strict';

(function () {
  function workspacePath(root, relative) {
    const sep = root.includes('\\') ? '\\' : '/';
    return root.replace(/[\\/]$/, '') + sep + relative.replaceAll('/', sep);
  }

  function chooseCodePath(root, action, source) {
    const d = document.createElement('dialog');
    d.className = 'pj-dialog cw-path-dialog';
    const title = action === 'rename' ? '이름 변경' : action === 'folder' ? '새 폴더' : '새 파일';
    d.setAttribute('aria-label', title);
    d.innerHTML = `<form><h3>${title}</h3>
      <label>기준 폴더 아래 경로<input name="name" required autocomplete="off" aria-describedby="cwDestination cwPathResult"></label>
      <code id="cwDestination"></code><span class="ums" id="cwPathResult" role="status"></span>
      <div class="row"><button type="button">취소</button><button class="primary" type="submit" disabled>${action === 'rename' ? '변경' : '만들기'}</button></div>
    </form>`;
    document.body.append(d);
    const field = $('input',d), submit = $('[type=submit]',d), status = $('#cwPathResult',d);
    const windows = /^[a-z]:|^\\\\/i.test(root);
    let timer, request, checked = '';
    const path = () => field.value.trim().replace(/\\/g,'/');
    field.value = source;
    field.oninput = () => {
      clearTimeout(timer);
      request?.abort();
      checked = '';
      submit.disabled = true;
      const name = path(), parts = name.split('/'), file = parts.at(-1);
      $('#cwDestination',d).textContent = workspacePath(root,name);
      if (!file || parts.some(p=>!p || p==='.' || p==='..' || /[:\0]/.test(p))) {
        status.textContent = '기준 폴더 안의 상대 경로와 이름을 입력하세요.';
        return;
      }
      if (windows && parts.some(p=>/[<>|"?*]|[ .]$/.test(p) || /^(con|aux|prn|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(p))) {
        status.textContent = 'Windows에서 사용할 수 없는 이름입니다.';
        return;
      }
      status.textContent = '같은 이름 확인 중…';
      const controller = request = new AbortController();
      timer = setTimeout(async () => {
        try {
          const qs = new URLSearchParams({ cwd:root, dir:parts.slice(0,-1).join('/') });
          const data = await api('/api/code/tree?' + qs, {requireOk:true,signal:controller.signal});
          if (controller.signal.aborted || !d.open) return;
          if (!Array.isArray(data.items)) throw new Error('폴더를 확인할 수 없습니다.');
          if (data.items.some(x=>windows ? x.name.toLowerCase() === file.toLowerCase() : x.name === file)) {
            status.textContent = '같은 이름이 있습니다. 다른 이름을 입력하세요.';
            return;
          }
          status.textContent = '목록에 같은 이름이 없습니다.';
          checked = name;
          submit.disabled = false;
        } catch (err) { if (!controller.signal.aborted) status.textContent = err.message; }
      },180);
    };
    let result;
    $('form',d).onsubmit = e => {
      e.preventDefault();
      if (checked && path() === checked) { result = checked; d.close(); }
    };
    $('[type=button]',d).onclick = () => d.close();
    d.showModal();
    field.focus();
    field.oninput();
    return new Promise(resolve => {
      d.onclose = () => { clearTimeout(timer); request?.abort(); d.remove(); resolve(result); };
    });
  }

  const gitFolders=new Map();
  function activeWorkspaceCwd() {
    const sel = state?.sel || {};
    if (sel.kind === 'term') {
      const t = (state.terms || []).find((x) => String(x.id) === String(sel.id));
      if (t?.cwd || t?.codeRoot) return t.cwd || t.codeRoot;
      if (window.HUB_RELAY_NATIVE) return '';
    }
    if (sel.kind === 'projects' && sel.id) {
      const p = (state.projects || []).find((x) => String(x.id) === String(sel.id));
      if (p?.cwd || p?.codeRoot) return p.cwd || p.codeRoot;
      if (window.HUB_RELAY_NATIVE) return '';
    }
    if (sel.kind === 'recent' && sel.id) {
      const r = recentSession(sel.id) || sel.archivedRecord;
      if (r?.cwd) return r.cwd;
      return '';
    }
    const running = (state.terms || []).find((t) => t.exited === null && t.cwd);
    if (running?.cwd) return running.cwd;
    return (state.projects || [])[0]?.cwd || '';
  }

  function buildCodeWorkspaceHTML(leftTab, query, docked = false) {
    return `<div class="cw-shell${docked ? ' cw-dock' : ''}" id="${docked ? '' : 'hubCodeWsHost'}" data-cw-host>
        <aside class="cw-side">
          <div class="cw-side-hd">
            <div class="seg" role="tablist">
              <button type="button" role="tab" class="${leftTab === 'files' ? 'on' : ''}" data-cw-tab="files" aria-selected="${leftTab === 'files'}">파일</button>
              <button type="button" role="tab" class="${leftTab === 'search' ? 'on' : ''}" data-cw-tab="search" aria-selected="${leftTab === 'search'}">폴더 검색</button>
            </div>
            <button type="button" data-cw-return class="ghost btn-sm" title="편집기로 돌아가기">편집기</button>
            <button type="button" class="ghost icon-btn btn-sm" data-cw-tree-refresh title="새로고침" aria-label="새로고침">${ICO.refresh || '↻'}</button>
            <button type="button" class="ghost icon-btn btn-sm" data-cw-quick-open title="파일 빠른 열기" aria-label="파일 빠른 열기">${ICO.search || ''}</button>
          </div>
          <div class="cw-root">
            <div class="row cw-root-actions">
              <span>파일 목록 기준 폴더</span>
              <button type="button" class="ghost btn-sm" data-cw-change-root>폴더 변경</button>
            </div>
            <code data-cw-root-path aria-live="polite"></code>
            <div data-cw-overlaps role="status" hidden></div>
          </div>
          <div class="cw-pane" data-cw-files-pane ${leftTab === 'files' ? '' : 'hidden'}>
            <div class="cw-actions row">
              <button type="button" class="btn-sm" data-cw-op="file">새 파일</button>
              <button type="button" class="btn-sm" data-cw-op="folder">새 폴더</button>
            </div>
            <div class="cw-tree" data-cw-tree><div class="ums">불러오는 중…</div></div>
            <div class="cw-actions cw-drop" data-cw-chat-drop hidden>여기에 놓아 채팅에 경로 넣기</div>
          </div>
          <div class="cw-pane" data-cw-search-pane ${leftTab === 'search' ? '' : 'hidden'}>
            <div class="cw-search-box">
              <input type="search" class="btn-sm" data-cw-q aria-label="폴더에서 찾기" placeholder="폴더에서 찾기" value="${esc(query)}">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                <label class="cw-chk"><input type="checkbox" data-cw-regex><span>정규식</span></label>
                <label class="cw-chk"><input type="checkbox" data-cw-cs><span>대소문자</span></label>
                <button type="button" class="primary btn-sm" data-cw-go style="margin-left:auto">검색</button>
              </div>
            </div>
            <div class="cw-results" data-cw-results><div class="ums">검색어를 입력하고 Enter를 누르세요.</div></div>
          </div>
        </aside>
        <section class="cw-main">
          <div class="cw-open-files"><button type="button" class="ghost btn-sm" data-cw-files>파일</button><div class="cw-tabs" data-cw-tabs role="group" aria-label="열린 파일"></div></div>
          <div class="cw-ed-hd">
            <div class="row" style="gap:6px;min-width:0;flex:1">
              <button type="button" class="ghost btn-sm" data-cw-back hidden aria-label="이전 코드 위치" title="이전 코드 위치 (Alt+←)" aria-keyshortcuts="Alt+ArrowLeft">←</button>
              <button type="button" class="ghost btn-sm" data-cw-forward hidden aria-label="다음 코드 위치" title="다음 코드 위치 (Alt+→)" aria-keyshortcuts="Alt+ArrowRight">→</button>
              <code class="cw-path" data-cw-path>파일을 선택하세요</code>
              <button type="button" class="badge warn btn-sm" data-cw-dirty title="저장 전 변경 검토" hidden>수정됨</button>
              <span class="badge c" data-cw-line-badge hidden></span>
            </div>
            <div class="row cw-commands" style="gap:4px">
              <button type="button" class="ghost btn-sm" data-cw-nav-btn aria-expanded="false" title="코드 탐색 (Ctrl+G)">탐색</button>
              <button type="button" class="ghost btn-sm" data-cw-reload disabled title="다시 불러오기">새로고침</button>
              <button type="button" class="ghost btn-sm" data-cw-find-btn title="이 파일에서 찾기">찾기</button>
              <button type="button" class="ghost btn-sm" data-cw-history>버전</button>
              <button type="button" class="primary btn-sm" data-cw-save disabled title="저장 (Ctrl+S)">저장</button>
            </div>
          </div>
          <div data-cw-nav hidden>
            <div class="cw-actions row">
              <input type="text" class="btn-sm cw-goto-in" data-cw-goto maxlength="19" placeholder="줄:열" title="줄 또는 줄:열로 이동" aria-label="줄 또는 줄:열로 이동">
              <button type="button" class="btn-sm" data-cw-symbol="definition" title="정의 후보 찾기 (F12)">정의</button>
              <button type="button" class="btn-sm" data-cw-symbol="references" title="사용처 찾기 (Shift+F12)">사용처</button>
              <button type="button" class="btn-sm" data-cw-debug aria-expanded="false">오류 위치</button>
            </div>
            <div data-cw-trace hidden>
              <button type="button" class="btn-sm" data-cw-pdb hidden>Python · pdb</button>
              <template><textarea rows="2" maxlength="64000" aria-label="오류 기록" placeholder="파일명:줄:열 또는 오류 기록을 붙여넣으세요" spellcheck="false"></textarea></template>
              <div class="ums" role="status" data-cw-frames></div>
            </div>
          </div>
          <div class="cw-actions row" data-cw-steps hidden>
            <span role="status">오류 위치 <span data-cw-position></span></span>
            <button type="button" class="btn-sm" data-cw-step="-1" title="이전 오류 위치 (Shift+F8)" aria-keyshortcuts="Shift+F8">이전</button>
            <button type="button" class="btn-sm" data-cw-step="1" title="다음 오류 위치 (F8)" aria-keyshortcuts="F8">다음</button>
            <button type="button" class="ghost btn-sm" data-cw-end-trace aria-label="오류 탐색 닫기">${window.UI_ICO.close}</button>
          </div>
          <div class="cw-actions row" data-cw-find hidden>
            <input type="search" data-cw-find-query aria-label="이 파일에서 찾기" placeholder="이 파일에서 찾기">
            <button type="button" class="btn-sm" data-cw-find-dir="prev">이전</button>
            <button type="button" class="btn-sm" data-cw-find-dir="next">다음</button>
            <input data-cw-replace aria-label="바꿀 내용" placeholder="바꿀 내용" hidden>
            <button type="button" class="btn-sm" data-cw-replace-btn>바꾸기</button>
            <button type="button" class="ghost btn-sm" data-cw-close-find aria-label="찾기 닫기">${window.UI_ICO.close}</button>
          </div>
          <div class="cw-actions row" data-cw-selection hidden>
            <button type="button" class="btn-sm icon-btn" data-cw-indent="out" title="내어쓰기 (Ctrl+[)" aria-label="내어쓰기">${window.UI_ICO.outdent}</button>
            <button type="button" class="btn-sm icon-btn" data-cw-indent="in" title="들여쓰기 (Ctrl+])" aria-label="들여쓰기">${window.UI_ICO.indent}</button>
            <button type="button" class="btn-sm" data-cw-ask="question">이 코드 질문</button>
            <button type="button" class="btn-sm" data-cw-ask="refactor">리팩터링 요청</button>
          </div>
          <div class="cw-ed-wrap" data-cw-ed-wrap>
            <pre class="cw-gutter" data-cw-gutter aria-hidden="true">1</pre>
            <div class="cw-text-layer">
              <pre class="cw-highlight" data-cw-highlight aria-hidden="true"></pre>
              <textarea class="cw-ta" data-cw-ta aria-label="코드 편집기" spellcheck="false" wrap="off" placeholder="좌측 파일 트리 또는 검색 결과에서 파일을 선택하세요." disabled></textarea>
            </div>
          </div>
        </section>
      </div>`;
  }

  // Park only unsaved files, in this page's memory. A different session never borrows them.
  const drafts = new Map();
  const unsaved = tab => !!(tab.saving || tab.failed || tab.value!==tab.savedContent);
  function warnOnLeave(event) {
    event.preventDefault();
    event.returnValue='';
  }
  function trackDrafts(editor) {
    if (!editor.paint) {
      for (const [key,tab] of editor.tabs) if (!unsaved(tab)) editor.tabs.delete(key);
    }
    if ([...editor.tabs.values()].some(unsaved)) drafts.set(editor.key,editor);
    else if (drafts.get(editor.key)===editor) drafts.delete(editor.key);
    if (drafts.size) window.addEventListener('beforeunload',warnOnLeave);
    else window.removeEventListener('beforeunload',warnOnLeave);
  }

  function mountCodeWorkspace(containerEl, { cwd = '', file = '', path: absOrRel = '', line = 0, column = 0, trace: initialTrace, mode = 'files', query = '', drw = null, linkCurrent } = {}) {
    const ownerTerm=state.sel?.kind==='term' && state.terms.find(t=>String(t.id)===String(state.sel.id));
    const gitKey=ownerTerm && ownerTerm.id+':'+ownerTerm.startedAt;
    const sessionRoot = cwd || activeWorkspaceCwd();
    const initialPath = file || absOrRel || '';
    const isAbsInitial = /^(?:[A-Za-z]:[\\/]|\/)/.test(initialPath);
    const docked = !drw && containerEl?.closest('#view') && state.sel?.id!=null;
    const generation=ownerTerm?.startedAt || ownerTerm?.sessionId || state.sel?.session || '';
    const key=docked ? JSON.stringify([state.sel.kind,String(state.sel.id),generation,sessionRoot]) : Symbol();
    const editor=drafts.get(key) || {key,tabs:new Map()};
    const {tabs}=editor;
    let curCwd = editor.cwd || cwd || (isAbsInitial ? '' : activeWorkspaceCwd());
    let changedRoot = !!editor.changedRoot;
    let leftTab = mode === 'search' ? 'search' : 'files';
    let curFile = null; // { root, path, content, savedContent, mtimeMs, lineCount }
    let dirty = false;
    let opening = 0;
    const hasUnsaved = () => [...tabs.values()].some(unsaved);
    const isSaving = () => [...tabs.values()].some(tab=>tab.saving || tab.restoring);
    let host = null;
    let targetLine = Number(line) || 0;
    const expandedDirs = new Set(['']);
    let dirCache = new Map(), treeReads = new AbortController();
    const loading = new Map(), failed = new Set();
    let fileRead, searchRead;
    const cancelFile = () => {
      opening++;
      fileRead?.abort();
      fileRead = null;
    };
    function resetTree(entries) {
      treeReads.abort();
      treeReads = new AbortController();
      loading.clear();
      failed.clear();
      dirCache = new Map(entries);
    }
    let folderChange = 0;
    let searchRun = 0;

    if (containerEl) {
      containerEl.innerHTML = buildCodeWorkspaceHTML(leftTab, query, !drw);
      host = containerEl.querySelector('[data-cw-host]');
    }
    if (!host) return null;
    let disposed=false;

    const treeEl = host.querySelector('[data-cw-tree]');
    const rootPathEl = host.querySelector('[data-cw-root-path]');
    const displayPath = path => path.replace(/^hub-git\/[a-f0-9]{32}(?=\/|$)/, '작업 폴더');
    const showLabel = root => {
      rootPathEl.dataset.root = root;
      rootPathEl.textContent = displayPath(root);
      host.querySelector('[data-cw-change-root]').hidden = !!window.HUB_RELAY_NATIVE;
    };
    const showRoot = root => {
      showLabel(root);
      window.showEditOverlaps?.(host.querySelector('[data-cw-overlaps]'), curCwd, root);
    };
    const filesPane = host.querySelector('[data-cw-files-pane]');
    const searchPane = host.querySelector('[data-cw-search-pane]');
    const qIn = host.querySelector('[data-cw-q]');
    const regexChk = host.querySelector('[data-cw-regex]');
    const csChk = host.querySelector('[data-cw-cs]');
    const resultsEl = host.querySelector('[data-cw-results]');
    const pathEl = host.querySelector('[data-cw-path]');
    const dirtyBadge = host.querySelector('[data-cw-dirty]');
    const lineBadge = host.querySelector('[data-cw-line-badge]');
    const gotoIn = host.querySelector('[data-cw-goto]');
    const nav=$('[data-cw-nav]',host), trace=$('[data-cw-trace]',host);
    const traceInput=$('template',trace).content.firstElementChild, frames=$('[data-cw-frames]',trace);
    const back=$('[data-cw-back]',host), trail=[];
    const forward=$('[data-cw-forward]',host), future=[];
    const steps=$('[data-cw-steps]',host);
    let activeTrace, traceMark;
    function setTrace(target) {
      activeTrace=target?.rows.length>1 ? target : null;
      steps.hidden=!activeTrace;
      if(activeTrace) $('[data-cw-position]',steps).textContent=(target.index+1)+' / '+target.rows.length;
    }
    function closeTrace() {
      if(fileRead?.trace) cancelFile();
      setTrace(null);
      ta.focus({preventScroll:true});
    }
    function openFrame(rows,index) {
      return openFile(rows[index].file,{...rows[index],trace:{rows,index}});
    }
    function stepTrace(direction) {
      if (!activeTrace) return;
      const {rows,index}=fileRead?.trace || activeTrace;
      return openFrame(rows,(index+direction+rows.length)%rows.length);
    }
    function showTrace(on) {
      trace.hidden=!on;
      $('[data-cw-debug]',host).setAttribute('aria-expanded',String(on));
      if (on) {
        if (fileRead?.trace) cancelFile();
        setTrace(null);
        trace.prepend(traceInput);
        traceInput.focus();
      }
      else { traceInput.remove(); traceInput.value=''; frames.replaceChildren(); }
    }
    function showNav(on) {
      nav.hidden=!on;
      $('[data-cw-nav-btn]',host).setAttribute('aria-expanded',String(on));
      if (on) findBar.hidden=selectionEl.hidden=true;
      else showTrace(false);
    }
    const reloadBtn = host.querySelector('[data-cw-reload]');
    const saveBtn = host.querySelector('[data-cw-save]');
    const gutterEl = host.querySelector('[data-cw-gutter]');
    const ta = host.querySelector('[data-cw-ta]');
    const highlightEl = host.querySelector('[data-cw-highlight]');
    const tabsEl = host.querySelector('[data-cw-tabs]');
    const selectionEl = host.querySelector('[data-cw-selection]');
    const findBar = host.querySelector('[data-cw-find]');
    const findQuery = host.querySelector('[data-cw-find-query]');
    const replaceIn = host.querySelector('[data-cw-replace]');
    const closeLabel = '닫기';
    const actionsLabel = '작업';

    const renderTabs = () => {
      tabsEl.innerHTML = [...tabs.values()].map(tab => `<span class="cw-file-tab">
        <button type="button" class="btn-sm${tab === curFile ? ' primary' : ''}" aria-pressed="${tab === curFile}" data-cw-switch="${esc(tab.abs)}" title="${esc(displayPath(tab.abs))}">${esc(base(tab.path))}${tab.saving ? ' …' : tab.failed ? ' !' : unsaved(tab) ? ' ●' : ''}</button>
        <button type="button" class="ghost btn-sm" data-cw-close-tab="${esc(tab.abs)}" ${tab.saving || tab.restoring ? 'disabled' : ''} aria-label="${esc(base(tab.path))} · ${closeLabel}">${window.UI_ICO.close}</button>
      </span>`).join('');
    };
    const syncScroll = () => {
      gutterEl.scrollTop = ta.scrollTop;
      highlightEl.scrollTop = ta.scrollTop;
      highlightEl.scrollLeft = ta.scrollLeft;
    };
    let highlightFrame = 0;
    const syncHighlight = () => {
      cancelAnimationFrame(highlightFrame);
      highlightFrame = requestAnimationFrame(() => {
        const html = HUB_EDITOR_TOOLS.highlight(ta.value, curFile?.path || '');
        ta.classList.toggle('cw-colored', html !== null);
        highlightEl.innerHTML = html || '';
        syncScroll();
      });
    };

    let lastLines=0;
    const updateGutter = () => {
      syncHighlight();
      const text=ta.value;
      let count=1;
      for(let i=text.indexOf('\n');i>=0;i=text.indexOf('\n',i+1))count++;
      if(count===lastLines)return;
      lastLines=count;
      let nums = '';
      for (let i = 1; i <= count; i++) nums += (i === count ? `${i}` : `${i}\n`);
      gutterEl.textContent = nums;
    };

    const syncDirtyUI = (typing=false) => {
      if (disposed) return;
      const before=dirty;
      if (curFile) curFile.value=ta.value;
      dirty=!!curFile && unsaved(curFile);
      const saving=curFile?.saving;
      const pending=saving && (saving.next ?? saving.sent);
      saveBtn.disabled=!dirty || !!curFile?.restoring || pending===curFile?.value;
      reloadBtn.disabled=!curFile || !!saving || !!curFile.restoring;
      if (typing && before===dirty) return;
      dirtyBadge.hidden=!dirty;
      dirtyBadge.textContent=saving ? (saving.next!=null ? '저장 대기 중' : '저장 중…') :
        curFile?.failed ? '저장 실패' : '수정됨';
      renderTabs();
      trackDrafts(editor);
    };
    editor.paint=syncDirtyUI;

    const revealColumn = () => {
      if (ta.scrollWidth <= ta.clientWidth) return;
      const pos=ta.selectionStart;
      const start=pos ? ta.value.lastIndexOf('\n',pos-1)+1 : 0;
      // Use the editor's tab stops and actual glyph widths, including Korean text.
      const probe=document.createElement('span');
      probe.style.cssText='position:absolute;visibility:hidden;width:max-content';
      probe.textContent=ta.value.slice(start,pos);
      highlightEl.append(probe);
      const x=probe.offsetWidth;
      probe.remove();
      const style=getComputedStyle(ta);
      const visible=ta.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
      if (x<ta.scrollLeft || x+parseFloat(style.fontSize)>ta.scrollLeft+visible)
        ta.scrollLeft=Math.max(0,x-visible/2);
    };
    const jumpToLine = (ln, column=0) => {
      const n = Math.max(1, Number(ln) || 1);
      if (!curFile) return;
      const lines = ta.value.split('\n');
      const clamped = Math.min(n, lines.length);
      let pos = 0;
      for (let i = 0; i < clamped - 1; i++) pos += lines[i].length + 1;
      const lineLen = lines[clamped - 1]?.length || 0;
      ta.focus();
      if(column>0) {
        const start=pos+Math.min(lineLen,column-1);
        ta.setSelectionRange(start, Math.min(start+1,pos+lineLen));
      } else ta.setSelectionRange(pos, pos + lineLen);
      const lineHeight = parseFloat(getComputedStyle(ta).lineHeight);
      ta.scrollTop = Math.max(0, (clamped - 5) * lineHeight);
      revealColumn();
      syncScroll();
      lineBadge.textContent = `L${clamped}`;
      lineBadge.hidden = false;
      gotoIn.value = column>0 ? clamped+':'+(ta.selectionStart-pos+1) : String(clamped);
    };

    const loadDir = (relDir = '') => {
      if (!curCwd || dirCache.has(relDir)) return;
      if (loading.has(relDir)) return loading.get(relDir);
      const cache = dirCache;
      failed.delete(relDir);
      const qs = new URLSearchParams({cwd:curCwd, dir:relDir});
      const signal = AbortSignal.any([treeReads.signal,AbortSignal.timeout(15000)]);
      const task = api('/api/code/tree?'+qs, {requireOk:true,signal}).then(r=>{
        if (cache!==dirCache || !host.isConnected) return;
        if (!r?.ok || !Array.isArray(r.items)) throw Error(r?.error || '폴더를 읽지 못했습니다.');
        if (!relDir && r.root) showRoot(r.root);
        cache.set(relDir,r.items);
      }).catch(()=>{
        if (cache===dirCache && host.isConnected) failed.add(relDir);
      }).finally(()=>{
        if (cache===dirCache) loading.delete(relDir);
      });
      loading.set(relDir,task);
      return task;
    };

    const renderTreeHTML = (relDir, depth = 0) => {
      if (failed.has(relDir)) return `<button type="button" class="ghost btn-sm" data-cw-retry="${esc(relDir)}">폴더 조회 실패 · 다시 시도</button>`;
      if (loading.has(relDir)) return '<div class="ums" role="status">폴더 불러오는 중…</div>';
      const items = dirCache.get(relDir) || [];
      return items.map((it) => {
        const pad = 8 + depth * 14;
        if (it.kind === 'dir') {
          const open = expandedDirs.has(it.path);
          return `<div class="cw-node">
            <div class="cw-tree-item"><button type="button" class="cw-row cw-dir" draggable="true" aria-expanded="${open}" style="padding-left:${pad}px" data-cw-dir="${esc(it.path)}">
              <span class="cw-caret">${open ? '▾' : '▸'}</span><span>${esc(it.name)}</span>
            </button><button type="button" class="ghost btn-sm" data-cw-menu aria-haspopup="menu" aria-label="${esc(it.name)} · ${actionsLabel}">${window.UI_ICO.more}</button></div>
            ${open ? renderTreeHTML(it.path, depth + 1) : ''}
          </div>`;
        }
        const isSel = curFile?.root === rootPathEl.dataset.root && curFile.path === it.path;
        return `<div class="cw-tree-item"><button type="button" class="cw-row cw-file${isSel ? ' on' : ''}" draggable="true" style="padding-left:${pad + 12}px" data-cw-open="${esc(it.path)}" title="${esc(it.path)}">
          <span class="cw-fname">${esc(it.name)}</span>
        </button><button type="button" class="ghost btn-sm" data-cw-menu aria-haspopup="menu" aria-label="${esc(it.name)} · ${actionsLabel}">${window.UI_ICO.more}</button></div>`;
      }).join('');
    };

    const paintTree = async () => {
      if (!curCwd) { treeEl.innerHTML = '<div class="ums">작업 폴더가 지정되지 않았습니다.</div>'; return; }
      if (!dirCache.has('')) showLabel(curCwd);
      const cache = dirCache;
      if (!dirCache.has('') && !failed.has('')) await loadDir('');
      if (!treeEl.isConnected || cache!==dirCache) return;
      treeEl.innerHTML = renderTreeHTML('') || '<div class="ums">표시할 파일이 없습니다.</div>';
    };

    const showEditor = (open) => {
      host.classList.toggle('has-file',!!curFile);
      host.classList.toggle('editing',!!curFile && open);
      if (!open && !host.querySelector('.cw-main').getClientRects().length) {
        const selected = leftTab === 'search' ? qIn : $('.cw-file.on',treeEl);
        (selected || host.querySelector('[data-cw-tab=files]')).focus();
      }
    };
    const syncTrail = () => {
      back.hidden=!trail.length;
      forward.hidden=!future.length;
    };
    const position = () => ({top:ta.scrollTop,left:ta.scrollLeft,start:ta.selectionStart,end:ta.selectionEnd});
    const rememberCode = stack => {
      stack.push({key:curFile.abs,scroll:position(),trace:activeTrace,mark:traceMark});
      if (stack.length>20) stack.shift();
    };
    const navigateCode = ahead => {
      const entry=(ahead?future:trail).pop();
      const tab=tabs.get(entry?.key);
      if (!tab) return syncTrail();
      if (curFile) rememberCode(ahead?trail:future);
      syncTrail();
      cancelFile();
      selectFile(tab,0,entry.scroll);
      setTrace(entry.trace);
      traceMark=entry.mark;
      ta.focus({preventScroll:true});
    };
    const selectFile = (tab, goLine, restore) => {
      if (curFile) curFile.scroll = position();
      if (curFile && (goLine>0 || goLine?.line) && tabs.has(curFile.abs)) {
        rememberCode(trail);
        future.length=0;
        syncTrail();
      }
      if (restore) tab.scroll=restore;
      showNav(false);
      setTrace(goLine?.trace);
      curFile = tab;
      $('[data-cw-pdb]',trace).hidden=!/\.py$/i.test(tab?.path||'');
      showEditor(!!tab);
      if (!tab) findBar.hidden = true;
      pathEl.textContent = tab?.path || '파일을 선택하세요';
      pathEl.title = displayPath(tab?.abs || '');
      ta.disabled = !tab;
      if (ta.value !== (tab?.value || '')) ta.value = tab?.value || '';
      selectionEl.hidden = true;
      updateGutter();
      syncDirtyUI();
      if (tab && tabs.size>1) requestAnimationFrame(()=>{
        if(!host.isConnected || tab!==curFile)return;
        const active=$('[aria-pressed=true]',tabsEl)?.parentElement;
        if(!active)return;
        const x=active.offsetLeft;
        const right=x+active.offsetWidth-tabsEl.clientWidth;
        tabsEl.scrollLeft=Math.min(x,Math.max(tabsEl.scrollLeft,right));
      });
      treeEl.querySelectorAll('.cw-file.on').forEach(el => el.classList.remove('on'));
      if (tab?.root === rootPathEl.dataset.root) treeEl.querySelector(`.cw-file[data-cw-open="${CSS.escape(tab.path)}"]`)?.classList.add('on');
      lineBadge.hidden = true;
      traceMark=null;
      if (goLine?.line) {
        jumpToLine(goLine.line,goLine.column);
        if (goLine.trace) traceMark={start:ta.selectionStart,end:ta.selectionEnd};
      }
      else if (goLine > 0) jumpToLine(goLine);
      else {
        if (tab?.scroll) ta.setSelectionRange(tab.scroll.start,tab.scroll.end);
        ta.scrollTop = tab?.scroll?.top || 0;
        ta.scrollLeft = tab?.scroll?.left || 0;
        syncScroll();
      }
    };
    const openFile = async (relOrAbsPath, goLine = 0, reload = false, cwd = curCwd, stillCurrent) => {
      const ticket = ++opening;
      const current=curFile, original=current?.value;
      const cached = tabs.get(relOrAbsPath) || tabs.get(workspacePath(cwd,relOrAbsPath));
      if (!reload && cached) {
        cancelFile();
        return selectFile(cached, goLine);
      }
      const qs = new URLSearchParams({ path: relOrAbsPath });
      if (cwd) qs.set('cwd', cwd);
      try {
        if (reload || fileRead?.key !== String(qs)) {
          fileRead?.abort();
          const controller = new AbortController();
          const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]);
          const task = api(`/api/code/file?${qs}`, {requireOk:true,signal});
          fileRead = {key:String(qs), task, reload:reload && current, abort:()=>controller.abort()};
        }
        fileRead.trace = goLine?.trace;
        const r = await fileRead.task;
        if (!ta.isConnected || ticket !== opening) return;
        if (stillCurrent && !stillCurrent()) return drw?.close();
        if (reload && (curFile!==current || current?.value!==original || current?.saving ||
            (current && r.abs!==current.abs))) return;
        // The server resolves the requested folder before returning a tab's root.
        if (r.root && (!curCwd || (cwd === curCwd && curCwd !== r.root))) {
          curCwd = r.root;
          paintTree();
        }
        if (!reload && tabs.has(r.abs)) return selectFile(tabs.get(r.abs), goLine);
        const value = r.content.replace(/\r\n?/g, '\n');
        const tab = { root: r.root, path: r.path, abs: r.abs, savedContent: value, value, hash: r.hash || '', mtimeMs: r.mtimeMs, crlf: /\r\n/.test(r.content) };
        tabs.set(r.abs, tab);
        selectFile(tab, goLine);
      } catch (err) {
        if (!ta.isConnected || ticket !== opening) return;
        if (stillCurrent && !stillCurrent()) return drw?.close();
        if (/^(?:[a-z]:[\\/]|[\\/]{2}).*\.md$/i.test(relOrAbsPath) &&
            ['작업 폴더 밖의 파일에는 접근할 수 없습니다.', 'Files outside the workspace cannot be accessed.'].includes(err.message)) {
          return openLinkedFile(relOrAbsPath, goLine, { cwd: curCwd });
        }
        toast(err.message || '파일을 열지 못했습니다.', 5000, 'danger');
      } finally { if (ticket===opening) fileRead=null; }
    };

    const repaint = () => editor.paint ? editor.paint() : trackDrafts(editor);
    async function writeFile(file, sent, version) {
      const content=file.crlf ? sent.replace(/\n/g,'\r\n') : sent;
      const body={cwd:file.root,path:file.path,content,...version};
      let res,data;
      try {
        res=await actionFetch('/api/code/file',{
          method:'POST',headers:{'x-token':TOKEN,'content-type':'application/json'},
          body:JSON.stringify(body),signal:AbortSignal.timeout(45000)
        });
        data=await res.json();
      } catch {}
      if (res?.ok && data?.ok && data.hash && (!data.path || data.path===file.path) &&
          (!data.root || data.root===file.root)) return data;
      const conflict=res?.status===409 && data?.conflict;
      if (conflict && (data.currentHash || data.missing)) return data;
      // Verify a lost acknowledgement or recover the revision from an older Hub.
      if ((conflict || !data || res.ok || res.status>=500) && navigator.onLine!==false) {
        const qs=new URLSearchParams({cwd:file.root,path:file.path});
        const disk=await api('/api/code/file?'+qs,{requireOk:true,cache:'no-store',
          signal:AbortSignal.timeout(8000)}).catch(()=>null);
        if (disk?.abs===file.abs && disk.hash) {
          if (disk.content===content) return disk;
          if (conflict) return {...data,currentHash:disk.hash};
        }
      }
      throw Error(data?.error || '저장에 실패했습니다.');
    }

    async function saveCurrentFile() {
      const file=curFile;
      if (!file || file.restoring || !unsaved(file)) return;
      if (file.saving) {
        // Keep the last explicitly requested snapshot. Typing alone never queues a write.
        file.saving.next=file.value===file.saving.sent ? null : file.value;
        return repaint();
      }
      if (fileRead?.reload===file) cancelFile();
      const job=file.saving={sent:file.value};
      repaint();
      try {
        for (;;) {
          const sent=job.sent;
          let data=await writeFile(file,sent,{expectedHash:file.hash,expectedMtimeMs:file.mtimeMs});
          if (data.conflict) {
            const current=()=>!disposed && host.isConnected && curFile===file && file.value===sent;
            if (!current()) throw Error(data.error);
            const overwrite=await confirmHubMessage(file.path+'\n'+data.error+'\n그래도 덮어쓸까요?');
            if (!overwrite || !current()) return;
            data=await writeFile(file,sent,data.currentHash ? {expectedHash:data.currentHash} : {expectedMissing:true});
            if (data.conflict) throw Error(data.error);
          }
          file.savedContent=sent;
          file.hash=data.hash || '';
          file.mtimeMs=data.mtimeMs;
          file.failed=false;
          if (job.next==null || job.next===sent) break;
          job.sent=job.next;
          job.next=null;
          repaint();
        }
        if (file.value===file.savedContent && !disposed) toast(`저장됨: ${file.path}`);
      } catch (err) {
        file.failed=true;
        toast(file.path+' · '+(err.message || '저장에 실패했습니다.'),5000,'danger');
      } finally {
        delete file.saving;
        repaint();
      }
    }

    let searchSymbol=null;
    const lookupSymbol = kind => {
      if (!curFile) return toast('먼저 파일을 여세요.');
      const word=HUB_EDITOR_TOOLS.symbolAt(ta);
      if (!word) return toast('함수나 변수 이름에 커서를 두세요.');
      if (curFile.root!==curCwd) return toast('열린 파일의 폴더를 검색 기준으로 선택하세요.');
      qIn.value=word;
      regexChk.checked=false;
      csChk.checked=true;
      showNav(false);
      $('[data-cw-tab="search"]',host).click();
      showEditor(false);
      return runCodeSearch({kind,word});
    };
    const runCodeSearch = async (symbol=null) => {
      searchSymbol=symbol;
      const q = (qIn?.value || '').trim();
      if (!q || !curCwd) return;
      const ticket = ++searchRun;
      searchRead?.abort();
      searchRead = new AbortController();
      resultsEl.innerHTML = '<div class="ums">검색 중…</div>';
      try {
        const qs = new URLSearchParams({ cwd: curCwd, q });
        if (regexChk?.checked) qs.set('regex', '1');
        if (csChk?.checked) qs.set('cs', '1');
        const r = await api(`/api/code/search?${qs}`, { requireOk:true,signal:searchRead.signal });
        if (!resultsEl.isConnected || ticket !== searchRun) return;
        let list = r.matches || [];
        if (symbol) {
          // An unsaved tab supersedes its on-disk hits. Keep its contents in this browser.
          const local=[];
          for(const tab of tabs.values()) {
            if(tab.root!==curCwd || tab.savedContent===tab.value)continue;
            list=list.filter(hit=>hit.file!==tab.path);
            let line=0;
            for(const text of tab.value.split('\n')) {
              line++;
              if(!text.includes(q))continue;
              if(local.length>=80){r.truncated=true;break;}
              local.push({file:tab.path,line,text});
            }
          }
          list=HUB_EDITOR_TOOLS.symbolHits(local.concat(list),q,symbol.kind==='definition');
        }
        if (!list.length) {
          resultsEl.innerHTML = r.truncated
            ? '<div class="ums">검색을 일부만 마쳤습니다. 더 작은 폴더에서 다시 검색하세요.</div>'
            : '<div class="ums">일치하는 코드가 없습니다.</div>';
          return;
        }
        const title=symbol?.kind==='definition'?'정의 후보':'사용처 후보';
        const heading=symbol?'<div class="ums" role="status">'+title+' · '+list.length+'건</div>':'';
        resultsEl.innerHTML = heading+`${list.map((m) => `<button type="button" class="cw-hit" data-cw-hit-file="${esc(m.file)}" data-cw-hit-line="${m.line}">
          <div class="cw-hit-hd"><code>${esc(m.file)}</code><span class="badge">:${m.line}</span></div>
          <div class="cw-hit-txt">${esc(m.text.trim())}</div>
        </button>`).join('')}${r.truncated ? '<div class="ums" style="padding:6px">상위 결과만 표시됩니다.</div>' : ''}`;
      } catch (err) {
        if (!resultsEl.isConnected || ticket !== searchRun) return;
        resultsEl.innerHTML = `<div class="err">${esc(err.message || '검색 실패')}</div>`;
      }
    };

    const showFind = (replace = false) => {
      if (!curFile) return;
      showEditor(true);
      showNav(false);
      findBar.hidden = false;
      replaceIn.hidden = !replace;
      findQuery.focus();
      findQuery.select();
    };
    const findText = (options) => {
      if (!curFile) return;
      if (HUB_EDITOR_TOOLS.find(ta,findQuery.value,options)) { revealColumn(); syncScroll(); }
      else toast('일치하는 내용이 없습니다.');
    };
    const closeTab = async (name) => {
      const tab = tabs.get(name);
      if (!tab || tab.saving || tab.restoring) return;
      if (unsaved(tab) && !await confirmHubMessage('이 파일의 저장하지 않은 변경사항을 버릴까요?')) return;
      if (tab.saving || tab.restoring || tabs.get(name)!==tab || disposed) return;
      tabs.delete(name);
      for (const stack of [trail,future]) {
        for(let i=stack.length-1;i>=0;i--)if(stack[i].key===name)stack.splice(i,1);
      }
      syncTrail();
      if (curFile === tab) {
        cancelFile();
        selectFile([...tabs.values()].at(-1));
        if (curFile) ta.focus();
      } else { renderTabs(); trackDrafts(editor); }
    };
    const refreshTree = async () => {
      resetTree();
      const cache = dirCache;
      // A deep tree must leave room for the active chat and file reads on a relay.
      const queue=[...expandedDirs].values();
      const worker=async()=>{
        for (const dir of queue) {
          if (cache!==dirCache || !host.isConnected) return;
          if (expandedDirs.has(dir)) await loadDir(dir);
        }
      };
      await Promise.all(Array.from({length:Math.min(3,expandedDirs.size)},worker));
      if (cache===dirCache) return paintTree();
    };
    const changeFolder = async (chosen) => {
      const ticket = ++folderChange;
      try {
        const r = await api(`/api/code/tree?${new URLSearchParams({ cwd: chosen })}`, { requireOk: true });
        if (!host.isConnected || ticket !== folderChange) return;
        if (!r?.ok || !r.root || !Array.isArray(r.items)) throw Error(r?.error || '폴더를 읽지 못했습니다.');
        showNav(false);
        setTrace(null);
        if(searchSymbol)qIn.value='';
        searchSymbol=null;
        curCwd = r.root;
        if (gitKey) gitFolders.set(gitKey,curCwd);
        changedRoot = true;
        cancelFile();
        ++searchRun;
        expandedDirs.clear();
        expandedDirs.add('');
        resetTree([['', r.items]]);
        searchRead?.abort();
        showRoot(r.root);
        treeEl.innerHTML = renderTreeHTML('') || '<div class="ums">표시할 파일이 없습니다.</div>';
        resultsEl.textContent = '';
        if (leftTab === 'search' && qIn.value.trim()) runCodeSearch();
      } catch (err) {
        if (host.isConnected && ticket === folderChange) toast(err.message, 5000, 'danger');
      }
    };
    const fileOperation = async (action, source = '') => {
      if (!curCwd) return;
      const cwd = curCwd;
      const root = rootPathEl.dataset.root;
      const affected = [...tabs.values()].filter(tab => tab.root === root && (tab.path === source || tab.path.startsWith(source + '/')));
      if (affected.some(tab => unsaved(tab) || tab.restoring)) return toast('먼저 수정 중인 파일을 저장하세요.');
      const name = action === 'trash'
        ? (await confirmHubAction({title:'백업 폴더로 이동',target:displayPath(workspacePath(root,source)),detail:'Hub 백업으로 옮깁니다. 이동 직후 알림에서 되돌릴 수 있습니다.',action:'이동'}) ? source : null)
        : await chooseCodePath(root, action, source);
      if (!host.isConnected || curCwd !== cwd) return;
      if (!name?.trim()) return;
      if (affected.some(tab=>unsaved(tab) || tab.restoring)) return toast('먼저 수정 중인 파일을 저장하세요.');
      try {
        const result = await api('/api/code/operation', {
          method: 'POST', requireOk: true,
          body: { cwd, action, path: action === 'rename' ? source : name, destination: name },
        });
        if (cwd === curCwd) cancelFile();
        if (action === 'rename') {
          for (const tab of affected) {
            tabs.delete(tab.abs);
            tab.path = result.path + tab.path.slice(source.length);
            tab.abs = workspacePath(tab.root, tab.path);
            tabs.set(tab.abs, tab);
          }
          if (affected.includes(curFile)) selectFile(curFile);
          else renderTabs();
        } else if (action === 'trash') {
          for (const tab of affected) await closeTab(tab.abs);
          toast('백업 폴더로 옮겼습니다.', 12000, 'default', { label: '되돌리기', onClick: async () => {
            try {
              await api('/api/code/operation', { method: 'POST', requireOk: true,
                body: { cwd, action: 'untrash', path: result.path, id: result.id } });
              if (host.isConnected && cwd === curCwd) await refreshTree();
              toast('원래 위치로 복구했습니다.');
            } catch (err) { toast(err.message, 5000, 'danger'); }
          } });
        }
        if (cwd !== curCwd) return;
        const parent = result.path.split('/').slice(0, -1);
        for (let i = 1; i <= parent.length; i++) expandedDirs.add(parent.slice(0, i).join('/'));
        if (source) for (const dir of expandedDirs) {
          if (dir === source || dir.startsWith(source + '/')) expandedDirs.delete(dir);
        }
        await refreshTree();
        if (action === 'file') await openFile(result.path);
      } catch (e) { toast(e.message, 5000, 'danger'); }
    };
    const showHistory = async (draft=false) => {
      if (!curFile) return;
      const tab=curFile, path=tab.path, hash=tab.hash;
      const current=()=>!disposed && curFile===tab && tab.path===path && tab.hash===hash;
      const qs = new URLSearchParams({cwd:tab.root,path});
      const r = draft ? null : await api(`/api/code/history?${qs}`, { requireOk: true });
      if (!current()) return;
      const title = draft ? '저장 전 변경 검토' : '저장 전 버전';
      const d = openDrawer({ title: title + ' · ' + tab.path, width: 720, focus: true, bodyHTML: draft || r.ids.length ?
        (draft ? '' : `<label>버전 <select data-history-version>${r.ids.map(id => `<option value="${esc(id)}">${esc(new Date(Number(id.slice(0, 13))).toLocaleString())}</option>`).join('')}</select></label>
         <button type="button" data-history-restore>이 버전 복구</button>`) +
         `<div class="cw-history-nav" hidden><small>${draft?'저장된 파일 → 현재 편집본':'선택한 버전 → 현재 파일'}</small><span data-history-counts></span>
           <button type="button" class="ghost btn-sm" data-history-prev>이전 변경</button>
           <output></output><button type="button" class="ghost btn-sm" data-history-next>다음 변경</button>
           ${draft?'<button type="button" class="btn-sm" data-change-open>변경 줄로 이동</button>':''}
         </div><pre class="cw-history-diff" aria-live="polite"></pre>`
        : '<p>아직 저장 전 버전이 없습니다.</p>', beforeClose:()=>!tab.restoring });
      if (!draft && !r.ids.length) return;
      const select = d.querySelector('[data-history-version]');
      const output = d.querySelector('pre');
      const restore = d.querySelector('[data-history-restore]');
      const nav = d.querySelector('.cw-history-nav');
      const prev = nav.querySelector('[data-history-prev]'), next = nav.querySelector('[data-history-next]');
      let request;
      const preview = async () => {
        request?.abort();
        request = new AbortController();
        const {signal} = request;
        nav.hidden = true;
        const id = select?.value;
        if (restore) restore.disabled=true;
        output.textContent='불러오는 중…';
        try {
          const data = draft ? {content:tab.savedContent} : await api(`/api/code/history?${qs}&version=${encodeURIComponent(id)}`, { requireOk: true, signal });
          if (signal.aborted || !d.isConnected || select?.value!==id || !current()) return;
          const value = tab.value;
          const location = {};
          const diff = diffMarkup(HUB_EDITOR_TOOLS.diff(data.content,value,location),location.line);
          output.innerHTML = diff.html;
          output.scrollTop = output.scrollLeft = 0;
          nav.hidden = !diff.counts;
          nav.querySelector('[data-history-counts]').innerHTML = diff.counts;
          const groups = output.querySelectorAll('[data-change-line]');
          let index = 0;
          const position = nav.querySelector('output');
          position.hidden = prev.hidden = next.hidden = groups.length < 2;
          const move = delta => {
            groups[index]?.removeAttribute('data-current');
            index = (index + delta + groups.length) % groups.length;
            groups[index].setAttribute('data-current','');
            position.textContent = (index + 1) + ' / ' + groups.length;
            if (delta) groups[index].scrollIntoView({block:'nearest'});
          };
          if (groups.length > 1) move(0);
          prev.onclick = () => move(-1);
          next.onclick = () => move(1);
          if (restore) restore.disabled=false;
          else nav.querySelector('[data-change-open]').onclick = async () => {
            const line = Number(groups[index]?.dataset.changeLine);
            if (line && await d.close() && current() && tab.value===value) selectFile(tab,line);
          };
        } catch (e) { if (!signal.aborted && select?.value===id) output.textContent = e.message; }
      };
      if (draft) return preview();
      select.onchange = preview;
      restore.onclick = async () => {
        if (!current() || unsaved(tab)) return toast('현재 파일을 저장하거나 변경사항을 버린 후 복구하세요.');
        const id=select.value;
        if (!await confirmHubMessage('이 버전으로 복구할까요? 현재 디스크 버전은 백업에 남습니다.')) return;
        if (!d.isConnected || id!==select.value || restore.disabled || !current() || unsaved(tab)) return;
        select.disabled=restore.disabled=tab.restoring=true;
        repaint();
        try {
          const result=await api('/api/code/operation',{method:'POST',requireOk:true,signal:AbortSignal.timeout(30000),
            body:{cwd:tab.root,path,action:'restore',id,expectedHash:hash,expectedMtimeMs:tab.mtimeMs}});
          if (!result?.ok) throw Error(result?.error || '저장에 실패했습니다.');
          d.close(true);
          if (current() && !unsaved(tab)) await openFile(path,0,true,tab.root);
        } catch (e) { toast(e.message,5000,'danger'); }
        finally {
          select.disabled=restore.disabled=tab.restoring=false;
          repaint();
        }
      };
      void preview();
    };
    const appendToChat = async (text) => {
      const input = document.querySelector('.chat-comp-host [data-chat-prompt]');
      if (!input || input.disabled) return toast('입력할 수 있는 채팅을 먼저 여세요.');
      if (drw && !await drw.close()) return;
      if (!input.isConnected || input.disabled) return;
      input.value = [input.value, text].filter(Boolean).join('\n\n');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    };
    const syncSelection = () => {
      if (traceMark && (ta.selectionStart!==traceMark.start || ta.selectionEnd!==traceMark.end)) traceMark=null;
      selectionEl.hidden = !!traceMark || !curFile || !findBar.hidden || !nav.hidden || ta.selectionStart===ta.selectionEnd;
    };
    ta.addEventListener('pointerdown', () => { traceMark=null; });
    ta.addEventListener('select', syncSelection);
    ta.addEventListener('keyup', syncSelection);
    ta.addEventListener('pointerup', syncSelection);
    ta.addEventListener('scroll', syncScroll);
    ta.addEventListener('input', () => {
      traceMark=null;
      if (curFile && fileRead?.reload===curFile) cancelFile();
      updateGutter();
      syncDirtyUI(true);
    });
    host.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      const key = e.key.toLowerCase();
      if (e.target===ta && key==='f12') {
        e.preventDefault();
        return lookupSymbol(e.shiftKey?'references':'definition');
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.target===ta &&
          ((key==='arrowleft' && trail.length) || (key==='arrowright' && future.length))) {
        e.preventDefault();
        return navigateCode(key==='arrowright');
      }
      if ((e.ctrlKey||e.metaKey) && key==='g' && curFile) {
        e.preventDefault();
        showEditor(true);
        showNav(true);
        return gotoIn.select();
      }
      if (key==='escape' && !nav.hidden) {
        e.preventDefault(); e.stopPropagation();
        showNav(false);
        return ta.focus();
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && ['f', 'h', 'w'].includes(key)) {
        e.preventDefault();
        if (key === 'w' && curFile) closeTab(curFile.abs);
        else showFind(key === 'h');
        return;
      }
      if (e.key === 'Escape' && !findBar.hidden) {
        e.preventDefault(); e.stopPropagation();
        findBar.hidden = true;
        ta.focus();
        return;
      }
      if (activeTrace && (e.target===ta || steps.contains(e.target)) && !e.altKey && !e.metaKey && !e.ctrlKey) {
        if (key==='f8') { e.preventDefault(); return stepTrace(e.shiftKey?-1:1); }
        if (key==='escape') { e.preventDefault(); e.stopPropagation(); return closeTrace(); }
      }
      if (e.key === 'Enter' && (e.target === findQuery || e.target === replaceIn)) {
        e.preventDefault();
        findText({ backwards: e.shiftKey, replace: e.target === replaceIn ? replaceIn.value : undefined });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveCurrentFile();
        return;
      }
      if (e.target === ta && (e.ctrlKey || e.metaKey) && !e.altKey && (key===']' || key==='[')) {
        e.preventDefault();
        HUB_EDITOR_TOOLS.indent(ta,key==='[');
      }
    });
    treeEl.addEventListener('contextmenu', (e) => {
      const node = e.target.closest('[data-cw-dir], [data-cw-open]');
      if (!node) return;
      e.preventDefault();
      openTreeMenu(node);
    });
    const openTreeMenu = (node) => {
      const name = node.dataset.cwDir || node.dataset.cwOpen;
      openMoreMenu(node, [
        { heading:name },
        ...(node.dataset.cwDir ? [
          { label: '여기에 새 파일', onClick: () => fileOperation('file', name + '/') },
          { label: '여기에 새 폴더', onClick: () => fileOperation('folder', name + '/') },
        ] : []),
        { divider:true },
        { label: '이름 변경', onClick: () => fileOperation('rename', name) },
        { label: '백업 폴더로 이동', onClick: () => fileOperation('trash', name) },
      ]);
    };
    treeEl.addEventListener('dragstart', (e) => {
      const node = e.target.closest('[data-cw-dir], [data-cw-open]');
      if (node) {
        const path = node.dataset.cwDir || node.dataset.cwOpen;
        e.dataTransfer.setData('text/plain', changedRoot ? workspacePath(curCwd, path) : path);
        host.querySelector('[data-cw-chat-drop]').hidden = false;
      }
    });
    const drop = host.querySelector('[data-cw-chat-drop]');
    treeEl.addEventListener('dragend', () => { drop.hidden = true; });
    drop.ondragover = e => e.preventDefault();
    drop.ondrop = (e) => {
      e.preventDefault();
      const file = e.dataTransfer.getData('text/plain');
      drop.hidden = true;
      if (file) appendToChat(file);
    };
    traceInput.oninput=()=>{
      const rows=HUB_EDITOR_TOOLS.errorLocations(traceInput.value,curCwd);
      frames.replaceChildren();
      if (!rows.length && traceInput.value.trim()) frames.textContent='현재 폴더 안에서 열 수 있는 오류 위치가 없습니다.';
      for(const [index,row] of rows.entries()) {
        const btn=document.createElement('button');
        btn.type='button';
        btn.className='cw-hit';
        const code=document.createElement('code'), pos=document.createElement('span');
        code.textContent=row.file;
        pos.className='badge';
        pos.textContent=':'+row.line+(row.column?':'+row.column:'');
        btn.append(code,pos);
        btn.onclick=()=>openFrame(rows,index);
        frames.append(btn);
      }
    };
    gotoIn?.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const match=/^([1-9]\d{0,8})(?::([1-9]\d{0,8}))?$/.exec(gotoIn.value.trim());
      if (!match) { gotoIn.select(); return toast('줄 번호 또는 줄:열을 입력하세요.'); }
      showNav(false);
      setTrace(null);
      jumpToLine(Number(match[1]),Number(match[2]) || 0);
    });
    qIn?.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') { e.preventDefault(); runCodeSearch(); }
    });

    host.addEventListener('click', async (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-cw-nav-btn')) return showNav(nav.hidden);
      if (button.dataset.cwIndent && curFile) return HUB_EDITOR_TOOLS.indent(ta,button.dataset.cwIndent==='out');
      if (button.hasAttribute('data-cw-back')) return navigateCode(false);
      if (button.hasAttribute('data-cw-forward')) return navigateCode(true);
      if (button.hasAttribute('data-cw-pdb')) {
        const tab=curFile;
        if (!tab || button.disabled || tab.root!==curCwd) return;
        const file=tab.path.replace(/\\/g,'/');
        if(!/^[\p{L}\p{N}_. /-]+\.py$/iu.test(file) || file.startsWith('/') || file.split('/').includes('..'))
          return toast('파일 경로를 확인하세요.');
        const clean=()=>tab===curFile && tab.value===tab.savedContent && ta.value===tab.savedContent && button.isConnected;
        if(!clean())return toast('먼저 저장하세요.');
        button.disabled=true;
        try {
          if(!await confirmHubMessage('Python pdb · '+tab.root+' / '+file+'\n새 터미널에서 디스크에 저장된 코드를 실행할까요?') || !clean())return;
          const t=await api('/api/term/new',{method:'POST',requireOk:true,body:{kind:'cmd',cwd:tab.root,debugPython:true}});
          if(!t.id || !t.startedAt || !clean())return toast('터미널을 확인하세요.');
          const exe=t.debugPython||'python';
          if(!/^[\p{L}\p{N}_. :/\\()-]+$/u.test(exe))return toast('파일 경로를 확인하세요.');
          await sendTerminalAction('/api/term/send',{id:t.id,expectedStartedAt:t.startedAt,
            text:'"'+exe+'" -m pdb "./'+file+'"',submit:true,waitForReady:true});
          await refreshOverview();
          if(clean())select({kind:'term',id:t.id},'screen');
        }catch(err){toast(err.message,5000,'danger')}
        finally{button.disabled=false}
        return;
      }
      if (button.hasAttribute('data-cw-debug')) return showTrace(trace.hidden);
      if (button.dataset.cwStep) return stepTrace(Number(button.dataset.cwStep));
      if (button.hasAttribute('data-cw-end-trace')) return closeTrace();
      if (button.dataset.cwSymbol) return lookupSymbol(button.dataset.cwSymbol);
      if (button.hasAttribute('data-cw-files')) { showNav(false); return showEditor(false); }
      if (button.hasAttribute('data-cw-return')) { showEditor(true); return ta.focus({preventScroll:true}); }
      if (button.hasAttribute('data-cw-close-find')) { findBar.hidden=true; return ta.focus(); }
      if (button.hasAttribute('data-cw-switch')) return openFile(button.dataset.cwSwitch);
      if (button.hasAttribute('data-cw-close-tab')) return closeTab(button.dataset.cwCloseTab);
      if (button.hasAttribute('data-cw-change-root')) {
        const note = [hasUnsaved() ? '저장 전인 탭은 기존 파일에 연결된 채 유지됩니다.' : '', '파일 목록과 폴더 검색의 기준만 바뀝니다.',
          '탐색 · ' + curCwd, sessionRoot ? '명령 실행 · ' + sessionRoot : '세션 작업 폴더는 바뀌지 않습니다.'].filter(Boolean).join('\n');
        return openFolderPickerDialog(curCwd, changeFolder, note);
      }
      if (button.hasAttribute('data-cw-op')) return fileOperation(button.dataset.cwOp);
      if (button.hasAttribute('data-cw-menu')) return openTreeMenu(button.previousElementSibling);
      if (button.hasAttribute('data-cw-find-btn')) return showFind();
      if (button.hasAttribute('data-cw-find-dir')) return findText({ backwards: button.dataset.cwFindDir === 'prev' });
      if (button.hasAttribute('data-cw-replace-btn')) {
        if (replaceIn.hidden) return showFind(true);
        return findText({ replace: replaceIn.value });
      }
      if (button===dirtyBadge || button.hasAttribute('data-cw-history')) return showHistory(button===dirtyBadge).catch(err => toast(err.message, 5000, 'danger'));
      if (button.hasAttribute('data-cw-ask') && curFile) {
        const start = ta.value.slice(0, ta.selectionStart).split('\n').length;
        const end = ta.value.slice(0, Math.max(ta.selectionStart, ta.selectionEnd - 1)).split('\n').length;
        const code = ta.value.slice(ta.selectionStart, ta.selectionEnd);
        if (!code) return;
        const fence = '`'.repeat((code.match(/`+/g) || []).reduce((max, run) => Math.max(max, run.length + 1), 3));
        const action = button.dataset.cwAsk === 'refactor' ? '이 코드를 리팩터링해줘.' : '이 코드가 어떻게 동작하는지 설명해줘.';
        const path = changedRoot ? curFile.abs : curFile.path;
        return appendToChat(`${action}\n${path}:L${start}-L${end}\n${fence}\n${code}\n${fence}`);
      }
      const tabBtn = e.target.closest('[data-cw-tab]');
      if (tabBtn) {
        leftTab = tabBtn.dataset.cwTab;
        host.querySelectorAll('[data-cw-tab]').forEach((b) => { b.classList.toggle('on', b.dataset.cwTab === leftTab); b.setAttribute('aria-selected', String(b.dataset.cwTab === leftTab)); });
        filesPane.hidden = leftTab !== 'files';
        searchPane.hidden = leftTab !== 'search';
        if (leftTab === 'search') qIn?.focus();
        return;
      }
      if (e.target.closest('[data-cw-tree-refresh]')) {
        return refreshTree();
      }
      const dirBtn = e.target.closest('[data-cw-dir],[data-cw-retry]');
      if (dirBtn) {
        const dirPath = dirBtn.dataset.cwRetry ?? dirBtn.dataset.cwDir;
        if (!dirBtn.hasAttribute('data-cw-retry') && expandedDirs.delete(dirPath)) {
          for (const child of expandedDirs) if (child.startsWith(dirPath+'/')) expandedDirs.delete(child);
        } else {
          expandedDirs.add(dirPath);
          const cache = dirCache;
          const pending = loadDir(dirPath);
          if (pending) {
            treeEl.innerHTML = renderTreeHTML('');
            await pending;
            if (cache!==dirCache || !expandedDirs.has(dirPath) || !host.isConnected) return;
          }
        }
        await paintTree();
        if (!treeEl.contains(document.activeElement) && document.activeElement===document.body)
          treeEl.querySelector('[data-cw-dir="'+CSS.escape(dirPath)+'"]')?.focus({preventScroll:true});
        return;
      }
      const openBtn = e.target.closest('[data-cw-open]');
      if (openBtn) return openFile(openBtn.dataset.cwOpen, 0);
      const hitBtn = e.target.closest('[data-cw-hit-file]');
      if (hitBtn) return openFile(hitBtn.dataset.cwHitFile, Number(hitBtn.dataset.cwHitLine) || 1);
      if (e.target.closest('[data-cw-go]')) return runCodeSearch();
      if (e.target.closest('[data-cw-save]')) return saveCurrentFile();
      if (button.hasAttribute('data-cw-reload') && curFile && !reloadBtn.disabled) {
        const file=curFile, snapshot=file.value;
        if (dirty && !await confirmHubMessage('저장하지 않은 변경사항을 버릴까요?')) return;
        if (file===curFile && snapshot===file.value && !reloadBtn.disabled && !disposed)
          return openFile(file.path,targetLine,true,file.root);
      }
    });

    const quickOpen = () => {
      const cwd = curCwd;
      if (cwd) openCommandPalette('file: ', { fileCwd: cwd, openFile: (file, line) => openFile(file, line, false, cwd) });
    };
    host.querySelector('[data-cw-quick-open]').onclick = quickOpen;
    host.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'p') return;
      e.preventDefault();
      quickOpen();
    });
    paintTree();
    if (tabs.size) selectFile(tabs.get(editor.active) || [...tabs.values()].at(-1));
    if (initialPath) openFile(initialPath, targetLine ? {line:targetLine, column:Number(column), trace:initialTrace} : 0, false, curCwd, linkCurrent);
    else if (leftTab === 'search') {
      setTimeout(() => qIn?.focus(), 60);
      if (query) runCodeSearch();
    }
    function destroy() {
      if (disposed) return;
      disposed=true;
      resetTree();
      ++searchRun;
      searchRead?.abort();
      cancelFile();
      cancelAnimationFrame(highlightFrame);
      editor.paint=null;
      if (docked && hasUnsaved()) {
        if (curFile) curFile.scroll={top:ta.scrollTop,left:ta.scrollLeft,start:ta.selectionStart,end:ta.selectionEnd};
        editor.active=curFile?.abs;
        editor.cwd=curCwd;
        editor.changedRoot=changedRoot;
      } else tabs.clear();
      trackDrafts(editor);
    }
    if (docked) host._disposeEditor=destroy;
    return {openFile,refreshTree,hasUnsaved,isSaving,destroy};
  }

  function openCodeWorkspace(opts = {}) {
    const initialPath = opts.file || opts.path || '';
    const isAbsInitial = /^(?:[A-Za-z]:[\\/]|\/)/.test(initialPath);
    const curCwd = opts.cwd || (isAbsInitial ? '' : activeWorkspaceCwd());
    let ctl = null;
    const drw = openDrawer({
      title: '코드 워크스페이스',
      width: 1060,
      beforeClose: () => {
        if (ctl?.isSaving()) {
          toast('저장 중입니다. 잠시 후 다시 시도하세요.');
          return false;
        }
        return !ctl?.hasUnsaved() || confirmHubMessage('저장하지 않은 탭의 변경사항을 버릴까요?');
      },
      onClose: () => ctl?.destroy?.(),
      bodyHTML: '<div data-cw-drawer-mount></div>',
    });
    const mountEl = drw?.querySelector?.('[data-cw-drawer-mount]');
    if (!mountEl) return;
    ctl = mountCodeWorkspace(mountEl, { ...opts, cwd: curCwd, drw });
    return ctl;
  }

  window.HUB_SHORTCUTS?.register?.('codeSearch', () => openCodeWorkspace({ mode: 'search' }));

  window.HUB_CODE = { open: openCodeWorkspace, mount: mountCodeWorkspace, activeWorkspaceCwd, gitFolderFor:term=>gitFolders.get(term.id+':'+term.startedAt) };
})();
