// ---------- In-Hub Code Workspace: File Tree, Line-Numbered Editor (Ctrl+S), and Ctrl+Shift+F Search ----------
'use strict';

(function () {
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
      const r = (state.recent || []).find((x) => String(x.sessionId) === String(sel.id));
      if (r?.cwd) return r.cwd;
    }
    const running = (state.terms || []).find((t) => t.exited === null && t.cwd);
    if (running?.cwd) return running.cwd;
    return (state.projects || [])[0]?.cwd || '';
  }

  function openCodeWorkspace({ cwd = '', file = '', path: absOrRel = '', line = 0, mode = 'files', query = '' } = {}) {
    const initialPath = file || absOrRel || '';
    const isAbsInitial = /^(?:[A-Za-z]:[\\/]|\/)/.test(initialPath);
    let curCwd = cwd || (isAbsInitial ? '' : activeWorkspaceCwd());
    if (!curCwd && !initialPath) {
      toast('열려 있는 작업 폴더를 찾을 수 없습니다.');
      return;
    }

    let leftTab = mode === 'search' ? 'search' : 'files';
    let curFile = null; // { root, path, content, savedContent, mtimeMs, lineCount }
    let dirty = false;
    let targetLine = Number(line) || 0;
    const expandedDirs = new Set(['']);
    const dirCache = new Map();

    const drw = openDrawer({
      title: `코드 워크스페이스${curCwd ? ` · ${base(curCwd)}` : ''}`,
      width: 1060,
      bodyHTML: `<div class="cw-shell" id="hubCodeWsHost">
        <aside class="cw-side">
          <div class="cw-side-hd">
            <div class="seg" role="tablist">
              <button type="button" role="tab" class="${leftTab === 'files' ? 'on' : ''}" data-cw-tab="files">파일</button>
              <button type="button" role="tab" class="${leftTab === 'search' ? 'on' : ''}" data-cw-tab="search">검색</button>
            </div>
            <button type="button" class="ghost icon-btn btn-sm" data-cw-tree-refresh title="새로고침" aria-label="새로고침">${ICO.refresh || '↻'}</button>
          </div>
          <div class="cw-pane" data-cw-files-pane ${leftTab === 'files' ? '' : 'hidden'}>
            <div class="cw-tree" data-cw-tree><div class="ums">불러오는 중…</div></div>
          </div>
          <div class="cw-pane" data-cw-search-pane ${leftTab === 'search' ? '' : 'hidden'}>
            <div class="cw-search-box">
              <input type="search" class="btn-sm" data-cw-q placeholder="코드 검색 (Enter)…" value="${esc(query)}">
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
          <div class="cw-ed-hd">
            <div class="row" style="gap:6px;min-width:0;flex:1">
              <code class="cw-path" data-cw-path>파일을 선택하세요</code>
              <span class="badge warn" data-cw-dirty hidden>수정됨</span>
              <span class="badge c" data-cw-line-badge hidden></span>
            </div>
            <div class="row" style="gap:4px">
              <input type="number" class="btn-sm cw-goto-in" data-cw-goto min="1" placeholder="줄 #" title="줄 번호로 이동" aria-label="줄 번호로 이동">
              <button type="button" class="ghost btn-sm" data-cw-reload disabled>다시 불러오기</button>
              <button type="button" class="primary btn-sm" data-cw-save disabled>저장 (Ctrl+S)</button>
            </div>
          </div>
          <div class="cw-ed-wrap" data-cw-ed-wrap>
            <pre class="cw-gutter" data-cw-gutter aria-hidden="true">1</pre>
            <textarea class="cw-ta" data-cw-ta spellcheck="false" wrap="off" placeholder="좌측 파일 트리 또는 검색 결과에서 파일을 선택하세요." disabled></textarea>
          </div>
        </section>
      </div>`,
    });

    const host = drw?.querySelector?.('#hubCodeWsHost') || document.getElementById('hubCodeWsHost');
    if (!host) return;

    const treeEl = host.querySelector('[data-cw-tree]');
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

    const updateGutter = () => {
      const count = Math.max(1, (ta.value || '').split('\n').length);
      let nums = '';
      for (let i = 1; i <= count; i++) nums += (i === count ? `${i}` : `${i}\n`);
      gutterEl.textContent = nums;
    };

    const syncDirtyUI = () => {
      dirty = !!(curFile && ta.value !== curFile.savedContent);
      dirtyBadge.hidden = !dirty;
      saveBtn.disabled = !curFile || !dirty;
      reloadBtn.disabled = !curFile;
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
      const lineHeight = 19.5;
      ta.scrollTop = Math.max(0, (clamped - 5) * lineHeight);
      gutterEl.scrollTop = ta.scrollTop;
      lineBadge.textContent = `L${clamped}`;
      lineBadge.hidden = false;
      gotoIn.value = String(clamped);
    };

    const loadDir = async (relDir = '') => {
      if (!curCwd) return [];
      if (dirCache.has(relDir)) return dirCache.get(relDir);
      const qs = new URLSearchParams({ cwd: curCwd, dir: relDir });
      const r = await api(`/api/code/tree?${qs}`);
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
            <button type="button" class="cw-row cw-dir" style="padding-left:${pad}px" data-cw-dir="${esc(it.path)}">
              <span class="cw-caret">${open ? '▾' : '▸'}</span><span>${esc(it.name)}</span>
            </button>
            ${open ? renderTreeHTML(it.path, depth + 1) : ''}
          </div>`;
        }
        const isSel = curFile?.path === it.path;
        return `<button type="button" class="cw-row cw-file${isSel ? ' on' : ''}" style="padding-left:${pad + 12}px" data-cw-open="${esc(it.path)}" title="${esc(it.path)}">
          <span class="cw-fname">${esc(it.name)}</span>
        </button>`;
      }).join('');
    };

    const paintTree = async () => {
      if (!curCwd) { treeEl.innerHTML = '<div class="ums">작업 폴더가 지정되지 않았습니다.</div>'; return; }
      await loadDir('');
      if (!treeEl.isConnected) return;
      treeEl.innerHTML = renderTreeHTML('') || '<div class="ums">표시할 파일이 없습니다.</div>';
    };

    const openFile = async (relOrAbsPath, goLine = 0) => {
      if (dirty && !confirm('저장하지 않은 변경 사항이 있습니다. 다른 파일을 열까요?')) return;
      const qs = new URLSearchParams({ path: relOrAbsPath });
      if (curCwd) qs.set('cwd', curCwd);
      try {
        const r = await api(`/api/code/file?${qs}`, { requireOk: true });
        if (!ta.isConnected) return;
        if (!curCwd && r.root) {
          curCwd = r.root;
          paintTree();
        }
        curFile = { root: r.root, path: r.path, savedContent: r.content, hash: r.hash || '', mtimeMs: r.mtimeMs };
        pathEl.textContent = r.path;
        pathEl.title = r.abs || r.path;
        ta.disabled = false;
        ta.value = r.content;
        updateGutter();
        syncDirtyUI();
        treeEl.querySelectorAll('.cw-file.on').forEach((el) => el.classList.remove('on'));
        treeEl.querySelector(`.cw-file[data-cw-open="${CSS.escape(r.path)}"]`)?.classList.add('on');
        if (goLine > 0) jumpToLine(goLine);
        else { lineBadge.hidden = true; ta.scrollTop = 0; gutterEl.scrollTop = 0; }
      } catch (err) {
        toast(err.message || '파일을 열지 못했습니다.', 5000, 'danger');
      }
    };

    const saveCurrentFile = async (force = false) => {
      if (!curFile || (!dirty && !force)) return;
      const targetFile = curFile;
      const sentContent = ta.value;
      saveBtn.disabled = true;
      try {
        const res = await fetch('/api/code/file', {
          method: 'POST',
          headers: { 'x-token': TOKEN, 'content-type': 'application/json' },
          body: JSON.stringify({
            cwd: targetFile.root || curCwd,
            path: targetFile.path,
            content: sentContent,
            expectedHash: targetFile.hash || '',
            expectedMtimeMs: targetFile.mtimeMs,
            force,
          }),
        });
        const data = await res.json().catch(() => ({ ok: false }));
        if (res.status === 409 && data?.conflict) {
          if (confirm(`${data.error}\n그래도 덮어쓸까요?`)) return saveCurrentFile(true);
          syncDirtyUI();
          return;
        }
        if (!res.ok || !data?.ok) throw new Error(data?.error || '저장에 실패했습니다.');
        if (curFile && curFile.path === targetFile.path) {
          curFile.savedContent = sentContent;
          curFile.hash = data.hash || '';
          curFile.mtimeMs = data.mtimeMs;
        }
        syncDirtyUI();
        toast(`저장됨: ${targetFile.path}`);
      } catch (err) {
        syncDirtyUI();
        toast(err.message || '저장에 실패했습니다.', 5000, 'danger');
      }
    };

    const runCodeSearch = async () => {
      const q = (qIn?.value || '').trim();
      if (!q || !curCwd) return;
      resultsEl.innerHTML = '<div class="ums">검색 중…</div>';
      try {
        const qs = new URLSearchParams({ cwd: curCwd, q });
        if (regexChk?.checked) qs.set('regex', '1');
        if (csChk?.checked) qs.set('cs', '1');
        const r = await api(`/api/code/search?${qs}`, { requireOk: true });
        if (!resultsEl.isConnected) return;
        const list = r.matches || [];
        if (!list.length) {
          resultsEl.innerHTML = '<div class="ums">일치하는 코드가 없습니다.</div>';
          return;
        }
        resultsEl.innerHTML = `${list.map((m) => `<button type="button" class="cw-hit" data-cw-hit-file="${esc(m.file)}" data-cw-hit-line="${m.line}">
          <div class="cw-hit-hd"><code>${esc(m.file)}</code><span class="badge">:${m.line}</span></div>
          <div class="cw-hit-txt">${esc(m.text.trim())}</div>
        </button>`).join('')}${r.truncated ? '<div class="ums" style="padding:6px">상위 결과만 표시됩니다.</div>' : ''}`;
      } catch (err) {
        resultsEl.innerHTML = `<div class="err">${esc(err.message || '검색 실패')}</div>`;
      }
    };

    ta.addEventListener('scroll', () => { gutterEl.scrollTop = ta.scrollTop; });
    ta.addEventListener('input', () => { updateGutter(); syncDirtyUI(); });
    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveCurrentFile();
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = ta.selectionStart, end = ta.selectionEnd;
        ta.value = `${ta.value.slice(0, s)}  ${ta.value.slice(end)}`;
        ta.setSelectionRange(s + 2, s + 2);
        updateGutter();
        syncDirtyUI();
      }
    });
    gotoIn?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); jumpToLine(gotoIn.value); }
    });
    qIn?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); runCodeSearch(); }
    });

    host.addEventListener('click', async (e) => {
      const tabBtn = e.target.closest('[data-cw-tab]');
      if (tabBtn) {
        leftTab = tabBtn.dataset.cwTab;
        host.querySelectorAll('[data-cw-tab]').forEach((b) => b.classList.toggle('on', b.dataset.cwTab === leftTab));
        filesPane.hidden = leftTab !== 'files';
        searchPane.hidden = leftTab !== 'search';
        if (leftTab === 'search') qIn?.focus();
        return;
      }
      if (e.target.closest('[data-cw-tree-refresh]')) {
        dirCache.clear();
        return paintTree();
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
      if (e.target.closest('[data-cw-reload]') && curFile) return openFile(curFile.path, targetLine);
    });

    paintTree();
    if (initialPath) openFile(initialPath, targetLine);
    else if (leftTab === 'search') {
      setTimeout(() => qIn?.focus(), 60);
      if (query) runCodeSearch();
    }
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      openCodeWorkspace({ mode: 'search' });
    }
  });

  window.HUB_CODE = { open: openCodeWorkspace, activeWorkspaceCwd };
})();
