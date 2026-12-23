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
      if (t?.cwd) return t.cwd;
    }
    if (sel.kind === 'projects' && sel.id) {
      const p = (state.projects || []).find((x) => String(x.id) === String(sel.id));
      if (p?.cwd) return p.cwd;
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
              <code class="cw-path" data-cw-path>파일을 선택하세요</code>
              <span class="badge warn" data-cw-dirty hidden>수정됨</span>
              <span class="badge c" data-cw-line-badge hidden></span>
            </div>
            <div class="row cw-commands" style="gap:4px">
              <input type="number" class="btn-sm cw-goto-in" data-cw-goto min="1" placeholder="줄 #" title="줄 번호로 이동" aria-label="줄 번호로 이동">
              <button type="button" class="ghost btn-sm" data-cw-reload disabled title="다시 불러오기">새로고침</button>
              <button type="button" class="ghost btn-sm" data-cw-find-btn title="이 파일에서 찾기">찾기</button>
              <button type="button" class="ghost btn-sm" data-cw-history>버전</button>
              <button type="button" class="primary btn-sm" data-cw-save disabled title="저장 (Ctrl+S)">저장</button>
            </div>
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

  function mountCodeWorkspace(containerEl, { cwd = '', file = '', path: absOrRel = '', line = 0, mode = 'files', query = '', drw = null } = {}) {
    const ownerTerm=state.sel?.kind==='term' && state.terms.find(t=>String(t.id)===String(state.sel.id));
    const gitKey=ownerTerm && ownerTerm.id+':'+ownerTerm.startedAt;
    const sessionRoot = cwd || activeWorkspaceCwd();
    const initialPath = file || absOrRel || '';
    const isAbsInitial = /^(?:[A-Za-z]:[\\/]|\/)/.test(initialPath);
    let curCwd = cwd || (isAbsInitial ? '' : activeWorkspaceCwd());
    let changedRoot = false;
    let leftTab = mode === 'search' ? 'search' : 'files';
    let curFile = null; // { root, path, content, savedContent, mtimeMs, lineCount }
    let dirty = false;
    let opening = 0;
    let saving = false;
    const tabs = new Map();
    const hasUnsaved = () => dirty || [...tabs.values()].some(tab => tab.value !== tab.savedContent);
    let host = null;
    const beforeUnload = (event) => {
      if (host && !host.isConnected) {
        window.removeEventListener('beforeunload', beforeUnload);
        return;
      }
      if (!hasUnsaved()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    let targetLine = Number(line) || 0;
    const expandedDirs = new Set(['']);
    let dirCache = new Map();
    let folderChange = 0;
    let searchRun = 0;

    if (containerEl) {
      containerEl.innerHTML = buildCodeWorkspaceHTML(leftTab, query, !drw);
      host = containerEl.querySelector('[data-cw-host]');
    }
    if (!host) return null;
    window.addEventListener('beforeunload', beforeUnload);

    const treeEl = host.querySelector('[data-cw-tree]');
    const rootPathEl = host.querySelector('[data-cw-root-path]');
    const showRoot = root => {
      rootPathEl.textContent = root;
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
        <button type="button" class="btn-sm${tab === curFile ? ' primary' : ''}" aria-pressed="${tab === curFile}" data-cw-switch="${esc(tab.abs)}" title="${esc(tab.abs)}">${esc(base(tab.path))}${tab.value !== tab.savedContent ? ' ●' : ''}</button>
        <button type="button" class="ghost btn-sm" data-cw-close-tab="${esc(tab.abs)}" aria-label="${esc(base(tab.path))} · ${closeLabel}">${window.UI_ICO.close}</button>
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

    const updateGutter = () => {
      const count = Math.max(1, (ta.value || '').split('\n').length);
      let nums = '';
      for (let i = 1; i <= count; i++) nums += (i === count ? `${i}` : `${i}\n`);
      gutterEl.textContent = nums;
      syncHighlight();
    };

    const syncDirtyUI = () => {
      dirty = !!(curFile && ta.value !== curFile.savedContent);
      if (curFile) curFile.value = ta.value;
      dirtyBadge.hidden = !dirty;
      saveBtn.disabled = !curFile || !dirty;
      reloadBtn.disabled = !curFile;
      renderTabs();
    };

    const jumpToLine = (ln) => {
      const n = Math.max(1, Number(ln) || 1);
      if (!curFile) return;
      const lines = ta.value.split('\n');
      const clamped = Math.min(n, lines.length);
      let pos = 0;
      for (let i = 0; i < clamped - 1; i++) pos += lines[i].length + 1;
      const lineLen = lines[clamped - 1]?.length || 0;
      ta.focus();
      ta.setSelectionRange(pos, pos + lineLen);
      const lineHeight = parseFloat(getComputedStyle(ta).lineHeight);
      ta.scrollTop = Math.max(0, (clamped - 5) * lineHeight);
      gutterEl.scrollTop = ta.scrollTop;
      lineBadge.textContent = `L${clamped}`;
      lineBadge.hidden = false;
      gotoIn.value = String(clamped);
    };

    const loadDir = async (relDir = '') => {
      if (!curCwd) return [];
      const cache = dirCache;
      if (cache.has(relDir)) return cache.get(relDir);
      const qs = new URLSearchParams({ cwd: curCwd, dir: relDir });
      const r = await api(`/api/code/tree?${qs}`);
      if (cache !== dirCache) return [];
      if (!relDir && r?.ok && r.root) showRoot(r.root);
      const items = r?.ok && Array.isArray(r.items) ? r.items : [];
      dirCache.set(relDir, items);
      return items;
    };

    const renderTreeHTML = (relDir, depth = 0) => {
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
        const isSel = curFile?.root === rootPathEl.textContent && curFile.path === it.path;
        return `<div class="cw-tree-item"><button type="button" class="cw-row cw-file${isSel ? ' on' : ''}" draggable="true" style="padding-left:${pad + 12}px" data-cw-open="${esc(it.path)}" title="${esc(it.path)}">
          <span class="cw-fname">${esc(it.name)}</span>
        </button><button type="button" class="ghost btn-sm" data-cw-menu aria-haspopup="menu" aria-label="${esc(it.name)} · ${actionsLabel}">${window.UI_ICO.more}</button></div>`;
      }).join('');
    };

    const paintTree = async () => {
      if (!curCwd) { treeEl.innerHTML = '<div class="ums">작업 폴더가 지정되지 않았습니다.</div>'; return; }
      if (!dirCache.has('')) rootPathEl.textContent = curCwd;
      await loadDir('');
      if (!treeEl.isConnected) return;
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
    const selectFile = (tab, goLine) => {
      if (curFile) curFile.scroll = { top:ta.scrollTop, left:ta.scrollLeft, start:ta.selectionStart, end:ta.selectionEnd };
      curFile = tab;
      showEditor(!!tab);
      if (!tab) findBar.hidden = true;
      pathEl.textContent = tab?.path || '파일을 선택하세요';
      pathEl.title = tab?.abs || '';
      ta.disabled = !tab;
      ta.value = tab?.value || '';
      selectionEl.hidden = true;
      updateGutter();
      syncDirtyUI();
      treeEl.querySelectorAll('.cw-file.on').forEach(el => el.classList.remove('on'));
      if (tab?.root === rootPathEl.textContent) treeEl.querySelector(`.cw-file[data-cw-open="${CSS.escape(tab.path)}"]`)?.classList.add('on');
      lineBadge.hidden = true;
      if (goLine > 0) jumpToLine(goLine);
      else {
        if (tab?.scroll) ta.setSelectionRange(tab.scroll.start,tab.scroll.end);
        ta.scrollTop = tab?.scroll?.top || 0;
        ta.scrollLeft = tab?.scroll?.left || 0;
        syncScroll();
      }
    };
    const openFile = async (relOrAbsPath, goLine = 0, reload = false, cwd = curCwd) => {
      const ticket = ++opening;
      if (!reload && tabs.has(relOrAbsPath)) return selectFile(tabs.get(relOrAbsPath), goLine);
      const qs = new URLSearchParams({ path: relOrAbsPath });
      if (cwd) qs.set('cwd', cwd);
      try {
        const r = await api(`/api/code/file?${qs}`, { requireOk: true });
        if (!ta.isConnected || ticket !== opening) return;
        if (!curCwd && r.root) {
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
        if (/^(?:[a-z]:[\\/]|[\\/]{2}).*\.md$/i.test(relOrAbsPath) &&
            ['작업 폴더 밖의 파일에는 접근할 수 없습니다.', 'Files outside the workspace cannot be accessed.'].includes(err.message)) {
          return openLinkedFile(relOrAbsPath, goLine, { cwd: curCwd });
        }
        toast(err.message || '파일을 열지 못했습니다.', 5000, 'danger');
      }
    };

    const saveCurrentFile = async (force = false, targetFile = curFile, sentContent = targetFile?.value) => {
      if (!targetFile || saving || (!force && sentContent === targetFile.savedContent)) return;
      saving = true;
      saveBtn.disabled = true;
      try {
        const res = await actionFetch('/api/code/file', {
          method: 'POST',
          headers: { 'x-token': TOKEN, 'content-type': 'application/json' },
          body: JSON.stringify({
            cwd: targetFile.root || curCwd,
            path: targetFile.path,
            content: targetFile.crlf ? sentContent.replace(/\n/g, '\r\n') : sentContent,
            expectedHash: targetFile.hash || '',
            expectedMtimeMs: targetFile.mtimeMs,
            force,
          }),
        });
        const data = await res.json().catch(() => ({ ok: false }));
        if (res.status === 409 && data?.conflict) {
          if (await confirmHubMessage(`${data.error}\n그래도 덮어쓸까요?`)) {
            saving = false;
            return await saveCurrentFile(true, targetFile, sentContent);
          }
          syncDirtyUI();
          return;
        }
        if (!res.ok || !data?.ok) throw new Error(data?.error || '저장에 실패했습니다.');
        targetFile.savedContent = sentContent;
        targetFile.hash = data.hash || '';
        targetFile.mtimeMs = data.mtimeMs;
        syncDirtyUI();
        toast(`저장됨: ${targetFile.path}`);
      } catch (err) {
        syncDirtyUI();
        toast(err.message || '저장에 실패했습니다.', 5000, 'danger');
      } finally { saving = false; syncDirtyUI(); }
    };

    const runCodeSearch = async () => {
      const q = (qIn?.value || '').trim();
      if (!q || !curCwd) return;
      const ticket = ++searchRun;
      resultsEl.innerHTML = '<div class="ums">검색 중…</div>';
      try {
        const qs = new URLSearchParams({ cwd: curCwd, q });
        if (regexChk?.checked) qs.set('regex', '1');
        if (csChk?.checked) qs.set('cs', '1');
        const r = await api(`/api/code/search?${qs}`, { requireOk: true });
        if (!resultsEl.isConnected || ticket !== searchRun) return;
        const list = r.matches || [];
        if (!list.length) {
          resultsEl.innerHTML = r.truncated
            ? '<div class="ums">검색을 일부만 마쳤습니다. 더 작은 폴더에서 다시 검색하세요.</div>'
            : '<div class="ums">일치하는 코드가 없습니다.</div>';
          return;
        }
        resultsEl.innerHTML = `${list.map((m) => `<button type="button" class="cw-hit" data-cw-hit-file="${esc(m.file)}" data-cw-hit-line="${m.line}">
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
      findBar.hidden = false;
      replaceIn.hidden = !replace;
      findQuery.focus();
      findQuery.select();
    };
    const findText = (options) => {
      if (curFile && !HUB_EDITOR_TOOLS.find(ta, findQuery.value, options)) toast('일치하는 내용이 없습니다.');
    };
    const closeTab = async (name) => {
      const tab = tabs.get(name);
      if (!tab || saving) return;
      if (tab.value !== tab.savedContent && !await confirmHubMessage('이 파일의 저장하지 않은 변경사항을 버릴까요?')) return;
      tabs.delete(name);
      if (curFile === tab) {
        ++opening;
        selectFile([...tabs.values()].at(-1));
        if (curFile) ta.focus();
      } else renderTabs();
    };
    const refreshTree = async () => {
      dirCache = new Map();
      await Promise.all([...expandedDirs].map(dir => loadDir(dir)));
      return paintTree();
    };
    const changeFolder = async (chosen) => {
      const ticket = ++folderChange;
      try {
        const r = await api(`/api/code/tree?${new URLSearchParams({ cwd: chosen })}`, { requireOk: true });
        if (!host.isConnected || ticket !== folderChange) return;
        curCwd = r.root;
        if (gitKey) gitFolders.set(gitKey,curCwd);
        changedRoot = true;
        ++opening;
        ++searchRun;
        expandedDirs.clear();
        expandedDirs.add('');
        dirCache = new Map([['', r.items]]);
        showRoot(r.root);
        treeEl.innerHTML = renderTreeHTML('') || '<div class="ums">표시할 파일이 없습니다.</div>';
        resultsEl.textContent = '';
        if (leftTab === 'search' && qIn.value.trim()) runCodeSearch();
      } catch (err) {
        if (host.isConnected && ticket === folderChange) toast(err.message, 5000, 'danger');
      }
    };
    const fileOperation = async (action, source = '') => {
      if (!curCwd || saving) return;
      const cwd = curCwd;
      const root = rootPathEl.textContent;
      const affected = [...tabs.values()].filter(tab => tab.root === root && (tab.path === source || tab.path.startsWith(source + '/')));
      if (affected.some(tab => tab.value !== tab.savedContent)) return toast('먼저 수정 중인 파일을 저장하세요.');
      const name = action === 'trash'
        ? (await confirmHubAction({title:'백업 폴더로 이동',target:workspacePath(root,source),detail:'Hub 백업으로 옮깁니다. 이동 직후 알림에서 되돌릴 수 있습니다.',action:'이동'}) ? source : null)
        : await chooseCodePath(root, action, source);
      if (!host.isConnected || curCwd !== cwd) return;
      if (!name?.trim()) return;
      try {
        const result = await api('/api/code/operation', {
          method: 'POST', requireOk: true,
          body: { cwd, action, path: action === 'rename' ? source : name, destination: name },
        });
        if (cwd === curCwd) ++opening;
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
    const showHistory = async () => {
      if (!curFile) return;
      const tab = curFile;
      const qs = new URLSearchParams({ cwd: tab.root, path: tab.path });
      const r = await api(`/api/code/history?${qs}`, { requireOk: true });
      const d = openDrawer({ title: `저장 전 버전 · ${tab.path}`, width: 720, focus: true, bodyHTML: r.ids.length ?
        `<label>버전 <select data-history-version>${r.ids.map(id => `<option value="${esc(id)}">${esc(new Date(Number(id.slice(0, 13))).toLocaleString())}</option>`).join('')}</select></label>
         <button type="button" data-history-restore>이 버전 복구</button><pre class="cw-history-diff" aria-live="polite"></pre>`
        : '<p>아직 저장 전 버전이 없습니다.</p>' });
      if (!r.ids.length) return;
      const select = d.querySelector('[data-history-version]');
      const output = d.querySelector('pre');
      const preview = async () => {
        const id = select.value;
        try {
          const data = await api(`/api/code/history?${qs}&version=${encodeURIComponent(id)}`, { requireOk: true });
          if (select.value === id) output.innerHTML = diffMarkup(HUB_EDITOR_TOOLS.diff(data.content, tab.value)).html;
        } catch (e) { output.textContent = e.message; }
      };
      select.onchange = preview;
      const restore = d.querySelector('[data-history-restore]');
      restore.onclick = async () => {
        if (tab.value !== tab.savedContent) return toast('현재 파일을 저장하거나 변경사항을 버린 후 복구하세요.');
        if (!await confirmHubMessage('이 버전으로 복구할까요? 현재 디스크 버전은 백업에 남습니다.')) return;
        restore.disabled = true;
        try {
          await api('/api/code/operation', { method: 'POST', requireOk: true, body: {
            cwd: tab.root, path: tab.path, action: 'restore', id: select.value,
          } });
          d.close();
          await openFile(tab.path, 0, true);
        } catch (e) { toast(e.message, 5000, 'danger'); }
        finally { restore.disabled = false; }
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
    const syncSelection = () => { selectionEl.hidden = !curFile || !findBar.hidden || ta.selectionStart === ta.selectionEnd; };
    ta.addEventListener('select', syncSelection);
    ta.addEventListener('keyup', syncSelection);
    ta.addEventListener('pointerup', syncSelection);
    ta.addEventListener('scroll', syncScroll);
    ta.addEventListener('input', () => { updateGutter(); syncDirtyUI(); });
    host.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      const key = e.key.toLowerCase();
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
      if (e.target === ta && (e.ctrlKey || e.metaKey) && e.key === ']') {
        e.preventDefault();
        const s = ta.selectionStart, end = ta.selectionEnd;
        ta.setRangeText('  ', s, end, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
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
    gotoIn?.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') { e.preventDefault(); jumpToLine(gotoIn.value); }
    });
    qIn?.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') { e.preventDefault(); runCodeSearch(); }
    });

    host.addEventListener('click', async (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-cw-files')) return showEditor(false);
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
      if (button.hasAttribute('data-cw-history')) return showHistory().catch(err => toast(err.message, 5000, 'danger'));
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
      const dirBtn = e.target.closest('[data-cw-dir]');
      if (dirBtn) {
        const dirPath = dirBtn.dataset.cwDir;
        if (expandedDirs.has(dirPath)) expandedDirs.delete(dirPath);
        else { expandedDirs.add(dirPath); await loadDir(dirPath); }
        treeEl.innerHTML = renderTreeHTML('') || '<div class="ums">표시할 파일이 없습니다.</div>';
        return;
      }
      const openBtn = e.target.closest('[data-cw-open]');
      if (openBtn) return openFile(openBtn.dataset.cwOpen, 0);
      const hitBtn = e.target.closest('[data-cw-hit-file]');
      if (hitBtn) return openFile(hitBtn.dataset.cwHitFile, Number(hitBtn.dataset.cwHitLine) || 1);
      if (e.target.closest('[data-cw-go]')) return runCodeSearch();
      if (e.target.closest('[data-cw-save]')) return saveCurrentFile();
      if (e.target.closest('[data-cw-reload]') && curFile && !saving &&
          (!dirty || await confirmHubMessage('저장하지 않은 변경사항을 버릴까요?'))) return openFile(curFile.path, targetLine, true, curFile.root);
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
    if (initialPath) openFile(initialPath, targetLine);
    else if (leftTab === 'search') {
      setTimeout(() => qIn?.focus(), 60);
      if (query) runCodeSearch();
    }
    return {
      openFile,
      refreshTree,
      hasUnsaved,
      destroy: () => window.removeEventListener('beforeunload', beforeUnload),
    };
  }

  function openCodeWorkspace(opts = {}) {
    const initialPath = opts.file || opts.path || '';
    const isAbsInitial = /^(?:[A-Za-z]:[\\/]|\/)/.test(initialPath);
    const curCwd = opts.cwd || (isAbsInitial ? '' : activeWorkspaceCwd());
    let ctl = null;
    const drw = openDrawer({
      title: '코드 워크스페이스',
      width: 1060,
      beforeClose: () => !ctl?.hasUnsaved?.() || confirmHubMessage('저장하지 않은 탭의 변경사항을 버릴까요?'),
      onClose: () => ctl?.destroy?.(),
      bodyHTML: '<div data-cw-drawer-mount></div>',
    });
    const mountEl = drw?.querySelector?.('[data-cw-drawer-mount]');
    if (!mountEl) return;
    ctl = mountCodeWorkspace(mountEl, { ...opts, cwd: curCwd, drw });
    return ctl;
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      openCodeWorkspace({ mode: 'search' });
    }
  });

  window.HUB_CODE = { open: openCodeWorkspace, mount: mountCodeWorkspace, activeWorkspaceCwd, gitFolderFor:term=>gitFolders.get(term.id+':'+term.startedAt) };
})();
