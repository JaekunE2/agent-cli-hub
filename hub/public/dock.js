// Flexible multi-pane docking workspace for Terminal · Chat Transcript · Open Windows
'use strict';
(function () {
  const ORDER_KEY = 'ach.dockOrder.v1';
  const SIZES_KEY = 'ach.dockSizes.v1';
  const OPEN_TERM_KEY = 'ach.dockOpen.term.v1';
  const OPEN_RECENT_KEY = 'ach.dockOpen.recent.v1';
  const ALL_PANES = ['term', 'chat', 'code', 'windows'];
  const isCompactMobile = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 760px)').matches;

  function loadJson(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || 'null');
      return v ?? fallback;
    } catch {
      return fallback;
    }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function getDockOrder() {
    const raw = loadJson(ORDER_KEY, null);
    if (Array.isArray(raw)) {
      const valid = raw.filter((x) => ALL_PANES.includes(x));
      for (const p of ALL_PANES) if (!valid.includes(p)) valid.push(p);
      return valid;
    }
    return [...ALL_PANES];
  }
  function saveDockOrder(order) {
    saveJson(ORDER_KEY, order.filter((x) => ALL_PANES.includes(x)));
  }

  function getDockSizes() {
    const raw = loadJson(SIZES_KEY, null);
    return {
      term: Number(raw?.term) > 0.2 ? Number(raw.term) : 1,
      chat: Number(raw?.chat) > 0.2 ? Number(raw.chat) : 1.0,
      code: Number(raw?.code) > 0.2 ? Number(raw.code) : 1.15,
      windows: Number(raw?.windows) > 0.2 ? Number(raw.windows) : 0.9,
    };
  }
  function saveDockSizes(sizes) {
    saveJson(SIZES_KEY, sizes);
  }

  const sessionKey = () => state.sel?.id && 'panes:' + state.sel.kind + ':' + state.sel.id + ':' + isCompactMobile();
  const sessionPanes = () => ChatFeed.position(sessionKey());
  function getDockOpen(mode, explicitTab = null) {
    const mobile = isCompactMobile();
    if (explicitTab === 'screen') return ['term'];
    if (explicitTab === 'split') return ['term', 'chat'];
    if (explicitTab === 'chat' && mode === 'term') return ['chat'];
    const key = mode === 'recent' ? OPEN_RECENT_KEY : OPEN_TERM_KEY;
    const saved = sessionPanes() || loadJson(mobile ? key + ':compact' : key, null);
    if (Array.isArray(saved) && saved.length) {
      const valid = saved.filter((x) => ALL_PANES.includes(x));
      if (valid.length) {
        if (mobile && valid.length > 1) return [valid.includes('chat') ? 'chat' : valid[0]];
        return valid;
      }
    }
    if (mode === 'recent') return ['chat'];
    try {
      const old = localStorage.getItem('ach-term-tab');
      if (old === 'screen') return ['term'];
      if (old === 'chat') return ['chat'];
    } catch {}
    return mobile ? ['chat'] : ['term', 'chat'];
  }

  function saveDockOpen(mode, openList) {
    const key = mode === 'recent' ? OPEN_RECENT_KEY : OPEN_TERM_KEY;
    const valid = [...new Set(openList.filter((x) => ALL_PANES.includes(x)))];
    if (valid.length) {
      saveJson(isCompactMobile() ? key + ':compact' : key, valid);
      if (mode === (state.sel.kind === 'recent' ? 'recent' : 'term')) ChatFeed.remember(sessionKey(), valid);
    }
  }

  let shellDialog = null;
  let mountedWindows;

  function openWindowTerminal(term, gen) {
    if (shellDialog?.open) return;
    const title = termLabel(term);
    const dlg = document.createElement('dialog');
    dlg.className = 'pj-dialog win-term-dialog';
    dlg.setAttribute('aria-label', title);
    dlg.innerHTML = `<div class="dlg-head">
      <h3>${esc(title)}</h3>
      <button type="button" class="ghost icon-btn btn-sm" data-win-close aria-label="닫기">${UI_ICO.close}</button>
    </div><div data-win-term-screen></div>`;
    document.body.append(dlg);
    shellDialog = dlg;
    $('[data-win-close]', dlg).onclick = () => dlg.close();
    const owner = mountedWindows;
    owner?.pause(true);
    dlg.showModal();
    const screen = mountManagedTermScreen($('[data-win-term-screen]', dlg), { t: term, gen, embedded: true });
    if (!IS_MOBILE) screen.focus();
    dlg.onclose = () => {
      screen.dispose();
      dlg.remove();
      if (shellDialog === dlg) {
        shellDialog = null;
        if (mountedWindows === owner) owner?.resume();
      }
    };
  }

  function releaseWindowImage(img) {
    if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
    img.removeAttribute('src');
    img._frameTag = null;
    img.nextElementSibling.hidden = false;
    img.nextElementSibling.textContent = '불러오는 중…';
  }

  async function readWindowImage(img, signal) {
    const {hwnd,pid,width} = img.dataset;
    const note = img.nextElementSibling;
    try {
      const query = new URLSearchParams({hwnd, pid, w:width});
      const frame = await api('/api/window/shot?' + query, {responseAsBlob:'frame', requireOk:true,
        headers:img._frameTag ? {'if-none-match':img._frameTag} : {},
        cache:'no-store', signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
      if (signal.aborted || !img.isConnected) return;
      if (!frame && img.hasAttribute('src')) { note.hidden = true; return; }
      if (!frame?.blob.type.startsWith('image/')) throw new Error('창을 캡처하지 못했습니다.');
      const old = img.src;
      img.src = URL.createObjectURL(frame.blob);
      img._frameTag = frame.etag;
      if (old.startsWith('blob:')) URL.revokeObjectURL(old);
      note.hidden = true;
    } catch (error) {
      if (signal.aborted || !img.isConnected) return;
      note.textContent = error.message || '창을 캡처하지 못했습니다.';
      note.hidden = false;
    }
  }

  function watchWindowGrid(root, active) {
    const tracked = new Set(), visible = new Set(), waiting = new Set();
    const pending = new Map(), mirrors = new Map();
    const sizes = new ResizeObserver(entries => {
      for (const {target} of entries) if (mirrors.has(target)) fitMini(mirrors.get(target));
    });
    function drain() {
      if (!active()) return;
      for (const img of waiting) {
        if (pending.size >= 2) break;
        waiting.delete(img);
        if (pending.has(img) || !visible.has(img)) continue;
        const req = new AbortController();
        pending.set(img, req);
        readWindowImage(img, req.signal).finally(() => {
          if (pending.get(img) === req) pending.delete(img);
          drain();
        });
      }
    }
    const release = (el, keep = false) => {
      visible.delete(el);
      waiting.delete(el);
      pending.get(el)?.abort();
      pending.delete(el);
      if (mirrors.has(el)) {
        sizes.unobserve(el);
        unmountMini(mirrors.get(el));
        mirrors.delete(el);
      }
      if (!keep && el.tagName === 'IMG' && el.hasAttribute('src')) releaseWindowImage(el);
    };
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting, intersectionRect} of entries) {
        if (!tracked.has(target)) continue;
        if (!active() || !isIntersecting || !intersectionRect.height || !intersectionRect.width) {
          release(target);
          continue;
        }
        if (visible.has(target)) continue;
        visible.add(target);
        if (target.tagName === 'IMG') {
          if (!target.hasAttribute('src')) waiting.add(target);
        }
        else {
          mirrors.set(target, mountMini(target._windowTerm, target, false));
          sizes.observe(target);
        }
      }
      drain();
    }, {threshold:[0,0.001]});
    return {
      sync() {
        for (const el of tracked) if (!root.contains(el)) {
          release(el);
          observer.unobserve(el);
          tracked.delete(el);
        }
        for (const el of root.querySelectorAll('[data-win-term-preview],img[data-hwnd]')) {
          tracked.add(el);
          observer.observe(el);
        }
      },
      update() {
        for (const el of visible) if (el.tagName === 'IMG' && !pending.has(el)) waiting.add(el);
        drain();
      },
      pause(keep) {
        observer.disconnect();
        for (const el of tracked) release(el, keep);
        if (!keep) tracked.clear();
      }
    };
  }

  function updateWindowRows(host, rows) {
    const previous = new Map([...host.children].map(el => [el._windowKey, el]));
    const next = [];
    for (const [key, markup] of rows) {
      const old = previous.get(key);
      previous.delete(key);
      if (old?._windowMarkup === markup) { next.push(old); continue; }
      const template = document.createElement('template');
      template.innerHTML = markup.trim();
      const el = template.content.firstElementChild;
      el._windowKey = key;
      el._windowMarkup = markup;
      const shot = old?.querySelector('.win-shot');
      const replacement = el.querySelector('.win-shot');
      if (shot && replacement && shot.querySelector('img')?.dataset.width === replacement.querySelector('img')?.dataset.width
          && (shot.querySelector('img') || shot.querySelector('[data-win-term-preview]'))) {
        replacement.replaceWith(shot);
        const img = shot.querySelector('img');
        if (img) img.alt = $('.win-card-title', el).textContent;
      }
      old?.replaceWith(el);
      next.push(el);
    }
    for (const old of previous.values()) old.remove();
    let cursor = host.firstElementChild;
    for (const el of next) {
      if (el !== cursor) host.insertBefore(el,cursor);
      else cursor = cursor.nextElementSibling;
    }
  }

  function mountWindowsPane({ rootEl, termId = null, sessionId = '', consolePid = null, cwd = '', gen, isOpen = () => true, onCount = null }) {
    if (!rootEl) return;
    mountedWindows?.dispose();
    const life = new AbortController();
    let request, lightbox, lastCount;
    let winList = [];
    let managedTerms = [];
    let selectedHwnd = 'all';
    let closingWindow = false;
    let winAuto = true;
    let winPollTimer = null;
    let snapTimer = null;

    rootEl.innerHTML = `<div class="win-bar">
        <div class="win-tabs" data-w-tabs></div>
        <div class="row win-actions">
          <button type="button" class="btn-sm primary" data-w-new title="새 창 · 터미널 · PowerShell · cmd · Ubuntu 열기">${UI_ICO.plus}<span>새 창 열기</span></button>
          <label class="win-auto-lbl"><input type="checkbox" data-w-auto checked> 자동 갱신</label>
          <button type="button" class="btn-sm" data-w-refresh title="창 목록 · 스냅샷 새로고침">${UI_ICO.refresh}<span>새로고침</span></button>
        </div>
      </div>
      <div data-w-error class="win-error" role="status" hidden></div>
      <div class="win-body"><div class="win-grid">
        <div data-w-terminals></div>
        <div data-w-body><div class="empty">열린 창을 확인하는 중…</div></div>
      </div></div>`;

    const shotMarkup = (w, width) => `<img data-hwnd="${esc(w.hwnd)}" data-pid="${esc(w.pid)}" data-width="${width}" alt="${esc(w.title)}"><span class="win-shot-status">불러오는 중…</span>`;
    async function focusWindow(w) {
      try {
        const r = await api('/api/window/focus', {method:'POST', requireOk:true, body:{hwnd:w.hwnd, pid:w.pid}});
        if (!r?.ok) throw new Error(r?.error || '창을 찾을 수 없습니다.');
        return true;
      } catch (err) {
        if (current()) toast(err.message, 5000, 'danger');
        return false;
      }
    }

    const openLightbox = (w) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'pj-dialog win-lightbox';
      dlg.style.width = 'min(1040px, 95vw)';
      dlg.setAttribute('aria-label', w.title || '창 미리보기');
      dlg.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px">
        <div class="dlg-head">
          <div style="min-width:0"><h3 style="margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(w.title)}</h3><small class="ums" style="margin:0">${esc(w.exe)} · ${w.rect.width}×${w.rect.height}</small></div>
          <div class="row" style="gap:6px">
            <button type="button" class="btn-sm" id="lbFocus">${UI_ICO.external} 창 앞으로</button>
            <button type="button" class="btn-sm" id="lbRefresh">${UI_ICO.refresh} 새로고침</button>
            <button type="button" class="ghost icon-btn btn-sm" data-lb-close aria-label="닫기">${UI_ICO.close}</button>
          </div>
        </div>
        <div class="win-shot">${shotMarkup(w, 1280)}</div>
      </div>`;
      document.body.append(dlg);
      pause(true);
      lightbox = dlg;
      const img = $('img', dlg);
      let preview;
      dlg._pause = () => preview?.abort();
      dlg._refresh = () => {
        preview?.abort();
        preview = new AbortController();
        void readWindowImage(img, preview.signal);
      };
      dlg.onclose = () => {
        dlg._pause();
        releaseWindowImage(img);
        dlg.remove();
        lightbox = null;
        resume();
      };
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
      $('[data-lb-close]', dlg).onclick = () => dlg.close();
      $('#lbRefresh', dlg).onclick = dlg._refresh;
      $('#lbFocus', dlg).onclick = () => focusWindow(w);
      dlg.showModal();
      dlg._refresh();
    };

    const renderWindows = () => {
      if (!active()) return;
      const count = winList.length + managedTerms.length;
      if (lastCount !== count) {
        lastCount = count;
        onCount?.(count);
      }
      const managed = $('[data-w-terminals]', rootEl);
      const onlyTerminal = managedTerms.length === 1 && !winList.length;
      const termRows = managedTerms.map(t => [t.id + ':' + t.startedAt,
        `<article class="win-card${onlyTerminal ? ' win-single' : ''}">
          <div class="win-card-hd"><span class="badge">터미널</span><span class="win-card-title" title="${esc(t.cwd || '')}">${esc(termLabel(t))}</span>
            <button type="button" class="ghost icon-btn btn-sm" data-win-end-term="${esc(t.id)}" title="터미널 종료" aria-label="터미널 종료">${UI_ICO.close}</button>
          </div>
          <div class="win-shot" data-win-term="${esc(t.id)}">
            <div class="mini win-term-preview" data-win-term-preview="${esc(t.id)}" aria-hidden="true"><div class="mini-in"></div></div>
          </div>
          <div class="win-card-ft"><span></span><button type="button" class="btn-sm" data-win-term="${esc(t.id)}">크게 보기</button></div>
        </article>`
      ]);
      updateWindowRows(managed, termRows);
      for (const host of managed.querySelectorAll('[data-win-term-preview]')) {
        host._windowTerm = managedTerms.find(t => String(t.id) === host.dataset.winTermPreview);
      }
      const tabsEl = $('[data-w-tabs]', rootEl);
      const bodyEl = $('[data-w-body]', rootEl);
      if (!winList.some(w => String(w.hwnd) === selectedHwnd)) selectedHwnd = 'all';
      const tabs = [];
      if (winList.length > 1) {
        tabs.push(['all', `<button type="button" class="btn-sm" data-win-sel="all">전체 (${winList.length})</button>`]);
        winList.forEach((w,i) => tabs.push([String(w.hwnd),
          `<button type="button" class="btn-sm" data-win-sel="${esc(w.hwnd)}" title="${esc(w.title)}">${i+1}. ${esc(w.title)}</button>`]));
      }
      updateWindowRows(tabsEl, tabs);
      for (const tab of tabsEl.children) {
        const selected = tab.dataset.winSel === selectedHwnd;
        if (tab.getAttribute('aria-pressed') === String(selected)) continue;
        tab.classList.toggle('on', selected);
        tab.setAttribute('aria-pressed', selected);
      }
      const targets = selectedHwnd === 'all' ? winList : winList.filter((w) => String(w.hwnd) === String(selectedHwnd));
      const singleMode = targets.length === 1 && !managedTerms.length;
      const widthParam = Math.max(240, Math.min(singleMode ? 1080 : 620, Math.round(rootEl.clientWidth * devicePixelRatio)));
      const cardsHTML = targets.map((w) => {
        const originBadge = w.linked ? '<span class="badge c">세션 제어</span>'
          : w.controlled ? '<span class="badge c">자동 제어</span>'
            : w.hubChild ? '<span class="badge">Hub 실행</span>'
              : w.browser ? '<span class="badge">브라우저</span>'
                : w.cliApp ? '<span class="badge">앱 · CLI</span>'
                  : '<span class="badge">실행 창</span>';
        const sz = w.minimized ? '최소화됨' : `${w.rect.width}×${w.rect.height}`;
        const shotHtml = w.minimized
          ? '<div class="win-shot-empty">창을 복원하면 미리보기가 표시됩니다.</div>'
          : shotMarkup(w, widthParam);
        return [w.hwnd + ':' + w.pid, `<article class="win-card${singleMode ? ' win-single' : ''}">
          <div class="win-card-hd">${originBadge}<span class="win-card-title" title="${esc(w.title)}">${esc(w.title)}</span><span class="badge">${esc(w.exe)}</span>
            ${w.closable ? `<button type="button" class="ghost icon-btn btn-sm" data-win-end-hwnd="${esc(w.hwnd)}" title="창 종료" aria-label="창 종료">${UI_ICO.close}</button>` : ''}
          </div>
          <div class="win-shot" ${w.minimized ? '' : `data-win-zoom="${esc(w.hwnd)}"`}>${shotHtml}</div>
          <div class="win-card-ft">
            <span>${esc(sz)}</span>
            <div class="row" style="gap:4px">
              ${targets.length === 1 && winList.length > 1 ? `<button type="button" class="ghost btn-sm" data-win-sel="all">전체 보기</button>` : ''}
              ${w.minimized ? '' : `<button type="button" class="btn-sm" data-win-zoom="${esc(w.hwnd)}">크게 보기</button>`}
              <button type="button" class="btn-sm" data-win-focus="${esc(w.hwnd)}" title="이 창을 화면 맨 앞으로 가져오기">${UI_ICO.external} ${w.minimized ? '창 복원 · 앞으로' : '앞으로'}</button>
            </div>
          </div>
        </article>`];
      });
      if (!count && $('[data-w-error]', rootEl).hidden) {
        cardsHTML.push(['empty','<div class="h-empty-card win-empty"><b>이 세션에서 제어 중인 창이 없습니다</b></div>']);
      }
      updateWindowRows(bodyEl, cardsHTML);
      grid.sync();
    };

    const currentViewGen = () => (typeof viewGen === 'number' ? viewGen : window.viewGen);
    const ownerStart = termId && state.terms.find(t => String(t.id) === String(termId))?.startedAt;
    const windowsUrl = () => '/api/term/windows?' + new URLSearchParams({
      id:termId || '', sid:sessionId, pid:consolePid || '', ...(ownerStart && {expectedStartedAt:ownerStart})
    });
    const current = () => !life.signal.aborted && gen === currentViewGen() && rootEl.isConnected;
    const active = () => current() && !document.hidden && isOpen() && !lightbox?.open && !shellDialog?.open;
    const grid = watchWindowGrid(rootEl, active);
    function scheduleShots() {
      clearTimeout(snapTimer);
      snapTimer = null;
      if (!active() || !winAuto || !winList.some(w => !w.minimized)) return;
      snapTimer = setTimeout(() => {
        snapTimer = null;
        if (active()) grid.update();
        scheduleShots();
      }, hubReadPace.delay(3500));
    }
    function pause(keep = !winAuto) {
      clearTimeout(winPollTimer);
      clearTimeout(snapTimer);
      request?.abort();
      request = null;
      snapTimer = null;
      $('[data-w-refresh]', rootEl)?.removeAttribute('aria-busy');
      lightbox?._pause();
      grid.pause(keep);
    }
    function resume() {
      if (!active()) return;
      if (winAuto || lastCount === undefined) void refreshWindows(true);
      else grid.sync();
    }
    async function refreshWindows(refreshSnaps = true) {
      if (!active()) return;
      clearTimeout(winPollTimer);
      request?.abort();
      const read = request = new AbortController();
      const error = $('[data-w-error]', rootEl);
      const button = $('[data-w-refresh]', rootEl);
      if (refreshSnaps) button.setAttribute('aria-busy','true');
      try {
        const idleSession = sessionId && !termId && !consolePid && !state.terms.some(t =>
          t.exited === null && !t.hibernation && (t.sessionId === sessionId || t.windowParent?.sessionId === sessionId));
        const r = idleSession ? {ok:true, windows:[], terminals:[]} :
          await api(windowsUrl(), {requireOk:true, signal:AbortSignal.any([read.signal,AbortSignal.timeout(15000)])});
        if (!active() || read.signal.aborted) return;
        if (!r || (r.ok === false && !r.terminals?.length)) throw new Error(r?.error || '창 목록을 불러오지 못했습니다.');
        error.hidden = r.ok !== false;
        if (!error.hidden) error.textContent = r.error || '창 목록을 불러오지 못했습니다.';
        winList = r.windows || [];
        managedTerms = r.terminals || [];
        renderWindows();
        if (refreshSnaps) grid.update();
        if (refreshSnaps || !snapTimer || !winList.length) scheduleShots();
      } catch (err) {
        if (read.signal.aborted || !active()) return;
        error.textContent = err.message;
        error.hidden = false;
        if ([401,403,409].includes(err.status) || (!winList.length && !managedTerms.length)) {
          clearTimeout(snapTimer);
          snapTimer = null;
          winList = managedTerms = [];
          renderWindows();
          grid.pause();
        }
      } finally {
        if (request === read) {
          request = null;
          button.removeAttribute('aria-busy');
          if (active() && winAuto) winPollTimer = setTimeout(() => refreshWindows(false), hubReadPace.delay(5000));
        }
      }
    }
    function dispose() {
      life.abort();
      pause(false);
      lightbox?.close();
      if (mountedWindows?.dispose === dispose) mountedWindows = null;
    }
    mountedWindows = { refreshWindows, dispose, pause, resume };

    rootEl.addEventListener('click', async (e) => {
      if (!active()) return;
      const endButton = e.target.closest('[data-win-end-term], [data-win-end-hwnd]');
      if (endButton) {
        if (closingWindow) return;
        const term = managedTerms.find(t => String(t.id) === endButton.dataset.winEndTerm);
        const win = winList.find(w => w.closable && String(w.hwnd) === endButton.dataset.winEndHwnd);
        if (!term && !win) return;
        closingWindow = true;
        try {
          if (!await confirmHubMessage(`“${term ? termLabel(term) : win.title}”을(를) 종료할까요?`)) return;
          if (!active() || !rootEl.contains(endButton)) return;
          endButton.disabled = true;
          const result = await api(windowsUrl(), { method: 'POST', requireOk: true,
            body: term ? { termId: term.id, expectedStartedAt: term.startedAt } : { hwnd: win.hwnd, pid: win.pid } });
          if (!result.closeRequested) throw new Error('Hub 서버를 다시 시작하면 창 종료를 사용할 수 있습니다.');
          await refreshWindows(false);
        } catch (error) { toast(error.message, 5000, 'danger'); }
        finally { closingWindow = false; endButton.disabled = false; }
        return;
      }
      const termButton = e.target.closest('[data-win-term]');
      if (termButton) {
        const term = managedTerms.find(t => String(t.id) === termButton.dataset.winTerm);
        if (term) openWindowTerminal(term, gen);
        return;
      }
      const selBtn = e.target.closest('[data-win-sel]');
      if (selBtn) {
        selectedHwnd = selBtn.dataset.winSel;
        renderWindows();
        const selected = $('[data-w-tabs] .on', rootEl);
        selected?.focus({preventScroll:true});
        selected?.scrollIntoView({block:'nearest',inline:'nearest'});
        return;
      }
      const focusBtn = e.target.closest('[data-win-focus]');
      if (focusBtn) {
        const w = winList.find(x => String(x.hwnd) === focusBtn.dataset.winFocus);
        if (!w || focusBtn.disabled) return;
        focusBtn.disabled = true;
        try {
          if (await focusWindow(w)) setTimeout(() => refreshWindows(true), 350);
        } finally { focusBtn.disabled = false; }
        return;
      }
      const zoomEl = e.target.closest('[data-win-zoom]');
      if (zoomEl) {
        const w = winList.find((x) => String(x.hwnd) === String(zoomEl.dataset.winZoom));
        if (w && !w.minimized) openLightbox(w);
      }
    }, {signal:life.signal});

    $('[data-w-new]', rootEl).onclick = async () => {
      const owner = termId || sessionId ? { termId: termId ? String(termId) : '', sessionId } : null;
      try {
        const primary = !termId && sessionId && await ensureAgyWorkspace(recentSession(sessionId));
        if (gen === viewGen && rootEl.isConnected) openNewTermDrawer(primary || cwd, owner ? () => refreshWindows(false) : null, null, '', owner);
      } catch (error) { toast(error.message, 6000, 'danger'); }
    };
    $('[data-w-refresh]', rootEl).onclick = () => refreshWindows(true);
    $('[data-w-auto]', rootEl).onchange = e => {
      winAuto = e.target.checked;
      clearTimeout(winPollTimer);
      clearTimeout(snapTimer);
      if (winAuto) void refreshWindows(true);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pause();
      else if (lightbox?.open) lightbox._refresh();
      else resume();
    }, {signal:life.signal});

    if (isOpen()) void refreshWindows(false);
    return {refreshWindows, pause, resume};
  }

  // Create a composable, drag-reorderable, multi-resizer docking workspace
  function createDockWorkspace({ hostEl, mode, openPanels, panelsMeta, onOpenChange }) {
    let order = getDockOrder();
    let sizes = getDockSizes();
    const openSet = new Set(openPanels.filter((p) => panelsMeta[p]));
    if (!openSet.size) {
      const firstAvail = order.find((p) => panelsMeta[p]);
      if (firstAvail) openSet.add(firstAvail);
    }
    let compact = isCompactMobile(), wideSet = new Set(openSet);
    if (compact && openSet.size > 1) {
      const pick = openSet.has('chat') ? 'chat' : [...openSet][0];
      openSet.clear();
      openSet.add(pick);
    }

    const wsEl = document.createElement('div');
    wsEl.className = 'dock-ws';
    hostEl.replaceChildren();
    hostEl.appendChild(wsEl);

    const paneEls = new Map();
    const bodyEls = new Map();
    const gripSvg = '<span class="dock-grip" aria-hidden="true"><svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor"><circle cx="2.5" cy="2.5" r="1.15"/><circle cx="7.5" cy="2.5" r="1.15"/><circle cx="2.5" cy="7" r="1.15"/><circle cx="7.5" cy="7" r="1.15"/><circle cx="2.5" cy="11.5" r="1.15"/><circle cx="7.5" cy="11.5" r="1.15"/></svg></span>';

    for (const id of order) {
      const meta = panelsMeta[id];
      if (!meta) continue;
      const pane = document.createElement('section');
      pane.className = 'dock-pane';
      pane.dataset.dockPane = id;
      pane.hidden = !openSet.has(id);
      pane.style.flex = `${sizes[id] || 1} 1 0`;
      pane.innerHTML = `
        <header class="dock-hd" draggable="true" title="드래그하여 패널 위치 이동">
          ${gripSvg}
          <span class="dock-hd-ico">${meta.icon || ''}</span>
          <span class="dock-hd-title">${esc(meta.title)}</span>
          <span class="dock-hd-extra"></span>
          <div class="dock-hd-acts">
            <button type="button" class="ghost icon-btn btn-sm dock-mv" data-dock-mv="-1" title="패널 왼쪽으로 이동" aria-label="패널 왼쪽으로 이동">${UI_ICO.chevLeft}</button>
            <button type="button" class="ghost icon-btn btn-sm dock-mv" data-dock-mv="1" title="패널 오른쪽으로 이동" aria-label="패널 오른쪽으로 이동">${UI_ICO.chevRight}</button>
            <button type="button" class="ghost icon-btn btn-sm" data-dock-close="${esc(id)}" title="이 패널 닫기" aria-label="이 패널 닫기">${UI_ICO.close}</button>
          </div>
        </header>
        <div class="dock-body"></div>`;
      paneEls.set(id, pane);
      bodyEls.set(id, $('.dock-body', pane));
    }

    const mobileLabel = document.createElement('div');
    mobileLabel.className = 'dock-compact';
    mobileLabel.hidden = true;
    wsEl.append(mobileLabel);
    let focused = '';
    function markFocus(id) {
      focused = id;
      for (const [key, el] of paneEls) el.classList.toggle('is-focused', key === id);
      document.querySelectorAll('#bar [data-dock-toggle]').forEach(el => el.classList.toggle('is-focused', el.dataset.dockToggle === id));
    }
    const track = e => {
      const id = e.target.closest('[data-dock-pane]')?.dataset.dockPane;
      if (id) markFocus(id);
    };
    wsEl.addEventListener('pointerdown', track);
    wsEl.addEventListener('focusin', track);
    const positions = new WeakMap();
    let draggingId = null;


    const rebuildLayout = () => {
      // Snapshot scrollable descendants BEFORE any DOM move/resize so panels never jump back to top
      const scrollSnapshots = [];
      for (const pane of paneEls.values()) {
        for (const sc of pane.querySelectorAll('.chat-scroll, .win-body, .screen, .chat-live-pre')) {
          if (!pane.hidden && sc.clientHeight && sc.scrollHeight > sc.clientHeight)
            positions.set(sc, { el:sc, top:sc.scrollTop, wasBottom:ChatFeed.atEnd(sc) });
          if (positions.has(sc)) scrollSnapshots.push(positions.get(sc));
        }
      }
      // Remove existing resizers without detaching pane DOM nodes unnecessarily
      wsEl.querySelectorAll('.dock-resizer').forEach((r) => r.remove());
      const visibleIds = order.filter((id) => paneEls.has(id) && openSet.has(id));
      const curDomOrder = [...wsEl.querySelectorAll(':scope > .dock-pane')].map((n) => n.dataset.dockPane);
      const targetOrder = order.filter((id) => paneEls.has(id));
      const orderChanged = curDomOrder.length !== targetOrder.length || curDomOrder.some((id, idx) => id !== targetOrder[idx]);
      const visibleSum = visibleIds.reduce((acc, id) => acc + Math.max(0.25, Number(sizes[id]) || 1), 0);
      for (const id of order) {
        const el = paneEls.get(id);
        if (!el) continue;
        const vis = openSet.has(id);
        if (!vis && !el.hidden) panelsMeta[id]?.onHide?.();
        el.hidden = !vis;
        el.classList.toggle('single', visibleIds.length === 1 && vis);
        if (vis) {
          if (visibleIds.length === 1) el.style.flex = '1 1 0';
          else {
            const raw = Math.max(0.25, Number(sizes[id]) || 1);
            const norm = visibleSum < visibleIds.length ? (raw / visibleSum) * visibleIds.length : raw;
            el.style.flex = `${norm.toFixed(3)} 1 0`;
          }
        }
        if (orderChanged) wsEl.appendChild(el);
      }
      // Insert draggable split resizers between every two visible panes
      for (let i = 0; i < visibleIds.length - 1; i++) {
        const leftId = visibleIds[i];
        const rightId = visibleIds[i + 1];
        const leftEl = paneEls.get(leftId);
        const rightEl = paneEls.get(rightId);
        const res = document.createElement('div');
        res.className = 'dock-resizer';
        res.setAttribute('role', 'separator');
        res.setAttribute('aria-orientation', 'vertical');
        res.setAttribute('aria-label', '패널 크기 조절');
        wsEl.insertBefore(res, rightEl);

        res.tabIndex = 0;
        const resizePair = () => {
          const lw = leftEl.getBoundingClientRect().width;
          const sumW = lw + rightEl.getBoundingClientRect().width;
          const sumF = (Number(sizes[leftId]) || 1) + (Number(sizes[rightId]) || 1);
          const minWidth = id => Math.min(id === 'chat' ? 400 : 260, sumW * (id === 'chat' ? .44 : .30));
          return dx => {
            if (sumW <= 120) return;
            const ratio = Math.max(minWidth(leftId), Math.min(sumW - minWidth(rightId), lw + dx)) / sumW;
            sizes[leftId] = Math.max(.25, sumF * ratio);
            sizes[rightId] = Math.max(.25, sumF * (1 - ratio));
            leftEl.style.flex = `${sizes[leftId].toFixed(3)} 1 0`;
            rightEl.style.flex = `${sizes[rightId].toFixed(3)} 1 0`;
            res.setAttribute('aria-valuenow', Math.round(ratio * 100));
            saveDockSizes(sizes);
          };
        };
        res.setAttribute('aria-valuenow', Math.round(100 * (sizes[leftId] || 1) / ((sizes[leftId] || 1) + (sizes[rightId] || 1))));
        res.onkeydown = e => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          e.preventDefault();
          resizePair()(e.key === 'ArrowRight' ? 24 : -24);
          window.dispatchEvent(new Event('resize'));
        };
        res.onpointerdown = e => {
          if (window.innerWidth <= 1040 || e.button !== 0) return;
          e.preventDefault();
          res.setPointerCapture(e.pointerId);
          res.classList.add('dragging');
          const resize = resizePair();
          res.onpointermove = ev => resize(ev.clientX - e.clientX);
          res.onlostpointercapture = () => {
            res.classList.remove('dragging');
            res.onpointermove = null;
            window.dispatchEvent(new Event('resize'));
          };
        };
      }
      const restoreScroll = () => {
        for (const s of scrollSnapshots) {
          if (!s.el.isConnected || !s.el.clientHeight) continue;
          s.el.scrollTop = s.wasBottom ? s.el.scrollHeight : s.top;
        }
      };
      restoreScroll();
      if (!compact) wideSet = new Set(openSet);
      mobileLabel.hidden = !compact || wideSet.size < 2;
      if (!mobileLabel.hidden) mobileLabel.textContent = `열린 보기 ${new Set([...wideSet, ...openSet]).size}개 · ${panelsMeta[visibleIds[0]].title}`;
      markFocus(openSet.has(focused) ? focused : openSet.has('chat') ? 'chat' : visibleIds[0] || '');
      saveDockOpen(mode, [...openSet]);
      onOpenChange?.([...openSet], [...order]);
      requestAnimationFrame(() => {
        restoreScroll();
        window.dispatchEvent(new Event('resize'));
      });
    };

    const moveOrder = (id, targetId, after) => {
      if (!id || !targetId || id === targetId) return;
      const next = order.filter((x) => x !== id);
      const ti = next.indexOf(targetId);
      if (ti < 0) return;
      next.splice(after ? ti + 1 : ti, 0, id);
      order = next;
      saveDockOrder(order);
      rebuildLayout();
    };

    const shiftPane = (id, dir) => {
      const vis = order.filter((x) => paneEls.has(x) && openSet.has(x));
      const vi = vis.indexOf(id);
      const targetId = vis[vi + dir];
      if (!targetId) return;
      moveOrder(id, targetId, dir > 0);
    };

    for (const [id, pane] of paneEls.entries()) {
      const hd = $('.dock-hd', pane);
      hd.addEventListener('dragstart', (e) => {
        if (e.target.closest('button, input, label')) { e.preventDefault(); return; }
        draggingId = id;
        pane.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', id);
        }
      });
      hd.addEventListener('dragend', () => {
        draggingId = null;
        paneEls.forEach((p) => p.classList.remove('dragging', 'drop-left', 'drop-right'));
      });
      pane.addEventListener('dragover', (e) => {
        if (!draggingId || draggingId === id) return;
        e.preventDefault();
        const rect = pane.getBoundingClientRect();
        const after = (e.clientX - rect.left) > rect.width / 2;
        pane.classList.toggle('drop-left', !after);
        pane.classList.toggle('drop-right', after);
      });
      pane.addEventListener('dragleave', (e) => {
        if (!pane.contains(e.relatedTarget)) {
          pane.classList.remove('drop-left', 'drop-right');
        }
      });
      pane.addEventListener('drop', (e) => {
        if (!draggingId || draggingId === id) return;
        e.preventDefault();
        const rect = pane.getBoundingClientRect();
        const after = (e.clientX - rect.left) > rect.width / 2;
        paneEls.forEach((p) => p.classList.remove('dragging', 'drop-left', 'drop-right'));
        moveOrder(draggingId, id, after);
        draggingId = null;
      });
      pane.addEventListener('click', (e) => {
        const mv = e.target.closest('[data-dock-mv]');
        if (mv) { shiftPane(id, Number(mv.dataset.dockMv)); return; }
        const cls = e.target.closest('[data-dock-close]');
        if (cls) { togglePanel(cls.dataset.dockClose, false); }
      });
    }

    const togglePanel = (id, forceState = null) => {
      if (!paneEls.has(id)) return false;
      const wasOpen = openSet.has(id);
      const previous = focused || [...openSet][0];
      const show = () => {
        panelsMeta[id]?.onShow?.();
        if (!wasOpen && hostEl.id === 'view') {
          const dir = order.indexOf(id) < order.indexOf(previous) ? -1 : 1;
          window.hubMotion?.enterView?.(bodyEls.get(id), dir, true);
        }
      };
      if (isCompactMobile()) {
        if (forceState === false) return false;
        if (openSet.size === 1 && openSet.has(id)) return true;
        openSet.clear();
        openSet.add(id);
        rebuildLayout();
        show();
        return true;
      }
      const next = forceState === null ? !openSet.has(id) : !!forceState;
      if (!next && openSet.size <= 1) {
        if (typeof toast === 'function') toast('최소 하나의 패널은 열려 있어야 합니다', 2200);
        return false;
      }
      if (next) openSet.add(id);
      else openSet.delete(id);
      rebuildLayout();
      if (next) show();
      return true;
    };

    rebuildLayout();
    const observer = new ResizeObserver(() => {
      if (!wsEl.isConnected || compact === isCompactMobile()) return;
      compact = !compact;
      if (compact) {
        wideSet = new Set(openSet);
        const keep = openSet.has(focused) ? focused : openSet.has('chat') ? 'chat' : [...openSet][0];
        openSet.clear();
        openSet.add(keep);
      } else if (wideSet.size > 1) {
        openSet.clear();
        wideSet.forEach(id => openSet.add(id));
      }
      rebuildLayout();
      openSet.forEach(id => panelsMeta[id]?.onShow?.());
    });
    observer.observe(wsEl);

    return {
      wsEl,
      getBody: (id) => bodyEls.get(id) || null,
      getExtra: (id) => paneEls.get(id) ? $('.dock-hd-extra', paneEls.get(id)) : null,
      isOpen: (id) => openSet.has(id),
      getOpen: () => [...openSet],
      getOrder: () => [...order],
      togglePanel,
      moveOrder,
    };
  }

  window.ACH_DOCK = {
    sessionPanes,
    getDockOrder,
    getDockOpen,
    saveDockOpen,
    createDockWorkspace,
    mountWindowsPane,
    openWindowTerminal,
    closeWindowTerminal: () => shellDialog?.close(),
    refreshWindows: () => mountedWindows?.refreshWindows(false),
    disposeWindows: () => mountedWindows?.dispose(),
  };
})();
