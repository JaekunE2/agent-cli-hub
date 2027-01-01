// Canvas / IDE-style Auto-Split Preview Pane & Local Mermaid Flowchart Renderer
'use strict';
(function () {
  let mermaidPromise = null;
  let lastAppearance = '';
  let appearanceRevision = 0;
  let renderSeq = 0;
  let activeCtl = null;

  const SPLIT_PCT_KEY = 'ach.chatPvPct.v1';
  const DISMISS_PREFIX = 'ach.pvDismiss:';

  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)');
  const isDarkTheme = () => {
    const dt = document.documentElement.dataset.theme;
    if (['dark', 'matrix', 'black', 'neural'].includes(dt)) return true;
    if (dt === 'light') return false;
    return systemDark?.matches;
  };
  function refreshDiagrams() {
    // Invalidate both pending SVGs and delayed errors, even after switching back.
    appearanceRevision++;
    void hydrateMermaid(document);
  }
  new MutationObserver(refreshDiagrams).observe(document.documentElement, {
    attributeFilter: ['data-theme', 'data-font'],
  });
  systemDark?.addEventListener?.('change', () => {
    if (!document.documentElement.dataset.theme) refreshDiagrams();
  });

  function mountZoomableImage(bodyEl, src, extraClass = '', alt = '미리보기') {
    bodyEl.innerHTML = `<div class="pv-img-stage">
      <div class="pv-center"><img class="pv-img${extraClass ? ` ${extraClass}` : ''}" src="${src}" alt="${esc(alt)}"></div>
      <div class="pv-zoom-bar" role="group" aria-label="이미지 확대/축소">
        <button type="button" data-pv-zoom="out" aria-label="축소" title="축소">-</button>
        <button type="button" data-pv-zoom="reset" aria-label="실제 크기" title="실제 크기 (100%)">100%</button>
        <button type="button" data-pv-zoom="in" aria-label="확대" title="확대">+</button>
        <button type="button" data-pv-zoom="fit" class="on" aria-label="화면에 맞추기" title="화면에 맞추기">맞춤</button>
      </div>
    </div>`;
    const stage = bodyEl.querySelector('.pv-img-stage');
    const scroller = stage.querySelector('.pv-center');
    const img = stage.querySelector('.pv-img');
    const pctBtn = stage.querySelector('[data-pv-zoom="reset"]');
    const fitBtn = stage.querySelector('[data-pv-zoom="fit"]');
    let scale = null; // null = fit to viewport
    let dragged = false;

    const baseWidth = () => img.naturalWidth || img.clientWidth || 800;
    const applyZoom = (nextScale) => {
      if (nextScale == null) {
        scale = null;
        stage.classList.remove('is-zoomed');
        img.style.width = '';
        pctBtn.textContent = '100%';
        fitBtn.classList.add('on');
        return;
      }
      scale = Math.min(10, Math.max(0.1, Math.round(nextScale * 100) / 100));
      stage.classList.add('is-zoomed');
      img.style.width = `${Math.max(40, Math.round(baseWidth() * scale))}px`;
      pctBtn.textContent = `${Math.round(scale * 100)}%`;
      fitBtn.classList.remove('on');
    };
    const currentRatio = () => {
      if (scale != null) return scale;
      const nw = img.naturalWidth || img.clientWidth || 1;
      return Math.max(0.1, (img.clientWidth || nw) / nw);
    };

    stage.querySelector('.pv-zoom-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pv-zoom]');
      if (!btn) return;
      const act = btn.dataset.pvZoom;
      if (act === 'fit') applyZoom(null);
      else if (act === 'reset') applyZoom(1);
      else if (act === 'in') applyZoom(currentRatio() * 1.25);
      else if (act === 'out') applyZoom(currentRatio() / 1.25);
    });

    img.addEventListener('click', (event) => {
      if (dragged) { dragged = false; return; }
      if (stage.closest('.pv-body')?.querySelector('.review-stage')) return;
      if (scale == null) {
        applyZoom(Math.max(1.5, currentRatio() * 1.5));
        window.hubStyleFx?.imageZoom?.(img,event);
      }
      else applyZoom(null);
    });

    scroller.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const prevRect = img.getBoundingClientRect();
      const relX = prevRect.width ? (e.clientX - prevRect.left) / prevRect.width : 0.5;
      const relY = prevRect.height ? (e.clientY - prevRect.top) / prevRect.height : 0.5;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      applyZoom(currentRatio() * factor);
      const nextRect = img.getBoundingClientRect();
      const scRect = scroller.getBoundingClientRect();
      if (prevRect.width && nextRect.width) {
        scroller.scrollLeft += (nextRect.left + relX * nextRect.width - e.clientX);
        scroller.scrollTop += (nextRect.top + relY * nextRect.height - e.clientY);
      } else if (scRect.width) {
        scroller.scrollLeft = Math.max(0, scroller.scrollLeft);
      }
    }, { passive: false });

    let pan = null;
    img.addEventListener('pointerdown', (e) => {
      if (scale == null || e.button !== 0 || stage.closest('.pv-body')?.querySelector('.review-stage')) return;
      pan = { x: e.clientX, y: e.clientY, sl: scroller.scrollLeft, st: scroller.scrollTop, moved: false };
      img.setPointerCapture?.(e.pointerId);
    });
    img.addEventListener('pointermove', (e) => {
      if (!pan) return;
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (!pan.moved && Math.hypot(dx, dy) > 4) {
        pan.moved = true;
        dragged = true;
        stage.classList.add('is-panning');
      }
      if (pan.moved) {
        scroller.scrollLeft = pan.sl - dx;
        scroller.scrollTop = pan.st - dy;
      }
    });
    const endPan = () => {
      if (!pan) return;
      pan = null;
      stage.classList.remove('is-panning');
    };
    img.addEventListener('pointerup', endPan);
    img.addEventListener('pointercancel', endPan);
  }

  function ensureMermaid() {
    if (window.mermaid) return Promise.resolve(window.mermaid);
    if (mermaidPromise) return mermaidPromise;
    mermaidPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/mermaid.js';
      s.async = true;
      s.onload = () => (window.mermaid ? resolve(window.mermaid) : reject(new Error('Mermaid unavailable')));
      s.onerror = () => reject(new Error('Failed to load mermaid.js'));
      document.head.appendChild(s);
    });
    return mermaidPromise;
  }

  /** Render any unrendered `.mermaid-host[data-mermaid-src]` inside `rootEl` into sanitized SVG. */
  async function hydrateMermaid(rootEl) {
    if (!rootEl || !rootEl.isConnected) return;
    const hosts = [...rootEl.querySelectorAll('.mermaid-host[data-mermaid-src]')];
    if (!hosts.length) return;
    const revision = appearanceRevision;
    const dark = isDarkTheme();
    const theme = dark ? 'dark' : 'light';
    const appearance = theme + ':' + (document.documentElement.dataset.font || 'jetbrains');
    try {
      const mmd = await ensureMermaid();
      if (revision !== appearanceRevision) return;
      if (lastAppearance !== appearance) {
        const fontFamily = getComputedStyle(document.documentElement).getPropertyValue('--ui-font').trim();
        mmd.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          themeVariables: dark
            ? {
              background: '#12161f',
              primaryColor: '#181d28',
              primaryTextColor: '#f1f3f7',
              primaryBorderColor: '#6d778a',
              lineColor: '#b6bfce',
              secondaryColor: '#1a1f2b',
              tertiaryColor: '#161922',
              clusterBkg: '#161b25',
              clusterBorder: '#475163',
              edgeLabelBackground: '#12161f',
              fontFamily,
              fontSize: '13px',
            }
            : {
              background: '#f5f5f3',
              primaryColor: '#ffffff',
              primaryTextColor: '#1e2430',
              primaryBorderColor: '#9aa3b2',
              lineColor: '#4b5669',
              secondaryColor: '#ececea',
              tertiaryColor: '#f6f7f9',
              clusterBkg: '#ececea',
              clusterBorder: '#c3c8d2',
              edgeLabelBackground: '#f5f5f3',
              fontFamily,
              fontSize: '13px',
            },
          flowchart: { useMaxWidth: true, htmlLabels: true, curve: 'stepAfter' },
        });
        lastAppearance = appearance;
      }
      for (const h of hosts) {
        if (!h.isConnected) continue;
        if (h.dataset.mmdAppearance === appearance && h.dataset.mmdDone === '1') continue;
        const src = h.dataset.mermaidSrc || '';
        if (!src.trim()) continue;
        window.offerDiagramEditor?.(h,src);
        try {
          const { svg, bindFunctions } = await mmd.render(`ach_mmd_${++renderSeq}`, src);
          if (revision !== appearanceRevision) return;
          if (!h.isConnected || h.dataset.mermaidSrc !== src) continue;
          h.innerHTML = svg;
          bindFunctions?.(h);
          h.dataset.mmdAppearance = appearance;
          h.dataset.mmdDone = '1';
          h.classList.add('ready');
        } catch {
          if (revision !== appearanceRevision) return;
          h.dataset.mmdDone = 'err';
        }
      }
    } catch {}
  }

  function normCodeKind(lang) {
    const l = String(lang || '').trim().toLowerCase();
    if (l === 'htm' || l === 'html') return 'html';
    if (l === 'svg') return 'svg';
    if (l === 'md' || l === 'markdown') return 'markdown';
    if (l === 'mermaid' || l === 'mmd') return 'mermaid';
    if (l === 'json') return 'json';
    return 'text';
  }

  function supportsPreviewMode(kind) {
    return ['html', 'svg', 'markdown', 'mermaid'].includes(kind);
  }

  function itemBadgeLabel(item) {
    const k = item?.kind || 'text';
    if (k === 'html') return 'HTML';
    if (k === 'svg') return 'SVG';
    if (k === 'markdown') return 'MD';
    if (k === 'mermaid') return 'FLOW';
    if (item?.ext) return String(item.ext).toUpperCase();
    return 'CODE';
  }

  async function renderItemBody(bodyEl, item, mode = 'preview', sid = '', preserveScroll = false) {
    if (!bodyEl || !item) return;
    const version = bodyEl.paintVersion = (bodyEl.paintVersion || 0) + 1;
    const current = () => bodyEl.isConnected && version === bodyEl.paintVersion;
    const prevScroll = preserveScroll ? bodyEl.scrollTop : 0;
    const restoreScroll = () => {
      if (preserveScroll && prevScroll > 0) requestAnimationFrame(() => { if (current()) bodyEl.scrollTop = prevScroll; });
    };

    if (item.source === 'code') {
      const text = String(item.code || '');
      if (mode === 'source' || !supportsPreviewMode(item.kind)) {
        let shown = text;
        if (item.kind === 'json') { try { shown = JSON.stringify(JSON.parse(text), null, 2); } catch {} }
        bodyEl.innerHTML = `<pre class="mdpre pv-code">${esc(shown)}</pre>`;
        restoreScroll();
        return;
      }
      if (item.kind === 'html') {
        const f = document.createElement('iframe');
        f.className = 'pv-frame';
        f.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms');
        f.srcdoc = text;
        bodyEl.replaceChildren(f);
        return;
      }
      if (item.kind === 'svg') {
        mountZoomableImage(bodyEl, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`, 'pv-svg-img', 'SVG 미리보기');
        return;
      }
      if (item.kind === 'markdown') {
        bodyEl.innerHTML = `<div class="pv-doc">${typeof window.md === 'function' ? window.md(text) : `<pre class="mdpre">${esc(text)}</pre>`}</div>`;
        hydrateMermaid(bodyEl);
        restoreScroll();
        return;
      }
      if (item.kind === 'mermaid') {
        bodyEl.innerHTML = `<div class="pv-mermaid"><div class="mermaid-host" data-mermaid-src="${esc(text)}"><pre class="mdpre">${esc(text)}</pre></div></div>`;
        hydrateMermaid(bodyEl);
        restoreScroll();
        return;
      }
    }

    const it = item.artifact;
    const artSid = item.sid || sid;
    if (!it || !artSid) return;
    const authTok = typeof TOKEN !== 'undefined' ? TOKEN : (window.TOKEN || '');
    const url = typeof window.artUrl === 'function'
      ? window.artUrl(artSid, it.path)
      : hubAuthUrl(`/api/artifact-file?session=${encodeURIComponent(artSid)}&path=${encodeURIComponent(it.path)}`);

    if (/^(csv|tsv|xlsx|docx|pptx|hwpx?|mmd|mermaid|jsonl?|ya?ml|xml|ipynb|sqlite3?|db|zip|epub|ods)$/i.test(it.ext) && mode !== 'source' && window.openOfficeSheet)
      return window.openOfficeSheet(bodyEl,url,it);
    if (it.kind === 'video') {
      bodyEl.innerHTML = `<div class="pv-center"><video controls playsinline src="${url}" style="max-width:100%;max-height:100%;background:#000"></video></div>`;
    } else if (it.kind === 'audio') {
      bodyEl.innerHTML = `<div class="pv-center" style="padding:20px"><audio controls src="${url}" style="width:100%;max-width:480px"></audio></div>`;
    } else if (it.kind === 'image') {
      mountZoomableImage(bodyEl, url, '', it.name || '이미지 미리보기');
    } else if (it.kind === 'html' && mode !== 'source') {
      const frameUrl = window.artifactPreviewUrl(url);
      bodyEl.innerHTML = `<div class="artifact-html-surface"><iframe class="pv-frame" title="${esc(it.name || base(it.path))}" src="${frameUrl}" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms"></iframe></div>`;
    } else if (it.kind === 'pdf') {
      bodyEl.innerHTML = `<div class="pv-pdf-surface"><iframe class="pv-frame" title="${esc(it.name || base(it.path))}" src="${url}"></iframe><button type="button" class="btn-sm pv-pdf-menu-btn" data-pv-pdf-menu aria-haspopup="menu" title="미리보기 옵션 (우클릭 메뉴)">미리보기 옵션 ▾</button></div>`;
      window.offerPdfTools?.(bodyEl,url,it);
    } else if (/^(pptx?|ppsx?|odp|docx?|odt|rtf)$/i.test(it.ext || '')) {
      if (!bodyEl.children.length) bodyEl.innerHTML = '<div class="empty" style="padding:18px">문서를 PDF로 변환하는 중…</div>';
      const pv = `${url}&preview=pdf`;
      const r = await fetch(pv, { method: 'HEAD' }).catch(() => null);
      if (!current()) return;
      if (!r || !r.ok) { bodyEl.innerHTML = '<div class="empty" style="padding:18px">미리보기를 만들지 못했습니다. 파일 메뉴에서 원본을 확인하세요.</div>'; return; }
      bodyEl.innerHTML = `<div class="pv-pdf-surface"><iframe class="pv-frame" title="${esc(it.name || base(it.path))}" src="${pv}"></iframe><button type="button" class="btn-sm pv-pdf-menu-btn" data-pv-pdf-menu aria-haspopup="menu" title="미리보기 옵션 (우클릭 메뉴)">미리보기 옵션 ▾</button></div>`;
    } else if (it.kind === 'markdown' || it.kind === 'text' || (it.kind === 'html' && mode === 'source')) {
      if (it.size > 3e6) { bodyEl.innerHTML = '<div class="empty" style="padding:18px">파일이 커서 미리보기를 생략합니다 — 새 탭으로 여세요.</div>'; return; }
      const hadContent = !!bodyEl.querySelector('.pv-doc, .pv-code');
      if (!hadContent) bodyEl.innerHTML = '<div class="empty" style="padding:18px">불러오는 중…</div>';
      const r = await actionFetch(url);
      if (!current()) return;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const txt = await r.text();
      if (!current()) return;
      if (hadContent && bodyEl.cachedItem === item.id && item._cachedText === txt && bodyEl.dataset.pvMode === mode) return;
      bodyEl.cachedItem = item.id;
      item._cachedText = txt;
      bodyEl.dataset.pvMode = mode;
      if (it.kind === 'markdown' && mode !== 'source') {
        bodyEl.innerHTML = `<div class="pv-doc">${typeof window.md === 'function' ? window.md(txt) : `<pre class="mdpre">${esc(txt)}</pre>`}</div>`;
        hydrateMermaid(bodyEl);
      } else {
        let t = txt;
        if (it.ext === 'json') { try { t = JSON.stringify(JSON.parse(txt), null, 2); } catch {} }
        bodyEl.innerHTML = `<pre class="mdpre pv-code">${esc(t)}</pre>`;
      }
      restoreScroll();
    } else {
      bodyEl.innerHTML = `<div class="empty" style="padding:18px">이 형식(${esc(it.ext || it.kind)})은 인라인 미리보기를 지원하지 않습니다.</div>`;
    }
  }

  function openCodeModal({ title = '코드 미리보기', lang = 'html', code = '' }) {
    const kind = normCodeKind(lang);
    let mode = supportsPreviewMode(kind) ? 'preview' : 'source';
    const d = document.createElement('dialog');
    d.className = 'dlg artifact-dialog';
    d.setAttribute('aria-labelledby', 'pvmTitle');
    d.innerHTML = `<div class="box wide aview">
      <div class="artifact-preview-head"><h2 id="pvmTitle" title="${esc(title)}">${esc(title)}</h2>
        <button type="button" class="ghost icon-btn btn-sm" id="pvmClose" aria-label="닫기">${UI_ICO.close}</button>
      </div>
      <div class="row a-view-actions">
        ${supportsPreviewMode(kind) ? `<div class="seg"><button type="button" data-pvm="preview" class="on">미리보기</button><button type="button" data-pvm="source">소스</button></div>` : ''}
        <button type="button" class="btn-sm" id="pvmCopy">${UI_ICO.copy} 복사</button>
      </div>
      <div id="pvmBody" class="avbody" style="height:62dvh;flex-direction:column;align-items:stretch;justify-content:flex-start"></div>
    </div>`;
    const previousFocus = document.activeElement;
    document.body.appendChild(d);
    d.onclose = () => { d.remove(); previousFocus?.focus({ preventScroll: true }); };
    d.onkeydown = (e) => { if (e.key === 'Escape') e.stopPropagation(); };
    d.showModal();
    $('#pvmClose', d).focus({ preventScroll: true });
    const bodyEl = $('#pvmBody', d);
    const item = { id: 'modal', source: 'code', kind, title, code };
    const paint = () => {
      d.querySelectorAll('[data-pvm]').forEach((b) => {
        b.classList.toggle('on', b.dataset.pvm === mode);
        b.setAttribute('aria-pressed', String(b.dataset.pvm === mode));
      });
      renderItemBody(bodyEl, item, mode);
    };
    d.onclick = (e) => {
      if (e.target === d || e.target.closest('#pvmClose')) return d.close();
      const mb = e.target.closest('[data-pvm]');
      if (mb) { mode = mb.dataset.pvm; paint(); return; }
      if (e.target.closest('#pvmCopy')) window.copyText?.(code);
    };
    paint();
  }

  function isDismissed(sid) {
    if (!sid) return false;
    try { return sessionStorage.getItem(`${DISMISS_PREFIX}${sid}`) === '1'; } catch { return false; }
  }
  function setDismissed(sid, val) {
    if (!sid) return;
    try {
      if (val) sessionStorage.setItem(`${DISMISS_PREFIX}${sid}`, '1');
      else sessionStorage.removeItem(`${DISMISS_PREFIX}${sid}`);
    } catch {}
  }

  /**
   * Mount an auto-splitting Canvas preview pane directly inside a conversation `.chat-split` container.
   * Automatically shows side-by-side when previewable HTML/MD/SVG/Mermaid blocks or artifacts exist.
   */
  function mountPreviewPane({ rootEl, splitEl = null, resizerEl = null, getSessionId, getContext, movable = false }) {
    if (!rootEl) return null;
    let chatItems = [];
    let artItems = [];
    let manualItems = [];
    let selectedId = '';
    let paneKind = 'preview';
    let sideProjectId = '';
    let viewMode = 'preview';
    let lastLoadedSid = '', listVersion = 0, listState = 'empty';
    let isPaneVisible = false;
    let lastPickSig = '';
    let lastRenderedSig = '';
    const previewKey = () => getSessionId?.() && 'preview:' + getSessionId();
    const lastFileKey = () => previewKey() && 'last-file:' + previewKey();
    const lastFile = window.ChatFeed?.position(lastFileKey());
    if (lastFile) {
      selectedId = 'art:' + lastFile.path;
      viewMode = lastFile.mode;
    }

    const applySplitRatio = () => {
      if (!splitEl || !rootEl) return;
      try {
        const pct = Number(localStorage.getItem(SPLIT_PCT_KEY));
        if (pct >= 28 && pct <= 68) rootEl.style.flex = `0 0 ${pct}%`;
      } catch {}
    };

    if (resizerEl && splitEl) {
      applySplitRatio();
      resizerEl.addEventListener('pointerdown', (e) => {
        if (window.innerWidth <= 900) return;
        e.preventDefault();
        resizerEl.setPointerCapture?.(e.pointerId);
        resizerEl.classList.add('dragging');
        const rect = splitEl.getBoundingClientRect();
        const move = (ev) => {
          if (rect.width <= 120) return;
          const width = splitEl.classList.contains('pv-on-left') ? ev.clientX - rect.left : rect.right - ev.clientX;
          const pct = Math.max(28, Math.min(68, (width / rect.width) * 100));
          rootEl.style.flex = `0 0 ${pct.toFixed(1)}%`;
          try { localStorage.setItem(SPLIT_PCT_KEY, pct.toFixed(1)); } catch {}
        };
        const up = () => {
          resizerEl.classList.remove('dragging');
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.dispatchEvent(new Event('resize'));
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });
    }

    rootEl.innerHTML = `<div class="pv-shell">
      <div class="pv-bar">
        <select class="btn-sm" data-pv-pick aria-label="미리보기 대상 선택"></select>
        <div class="seg" data-pv-panels data-keyboard-tabs role="tablist" aria-label="사이드 패널 선택">
          <button type="button" data-pv-panel="preview" class="on">결과 보기</button>
          <button type="button" data-pv-panel="refs">산출물</button>
          <button type="button" data-pv-panel="floorplan">코드 구조</button>
        </div>
        <div class="seg" data-pv-modes data-keyboard-tabs role="tablist" aria-label="보기 전환">
          <button type="button" data-pv-mode="preview" class="on">화면</button>
          <button type="button" data-pv-mode="source">소스</button>
        </div>
        <div class="row pv-actions">
          <span class="ums" data-pv-readonly hidden>읽기 전용</span>
          <button type="button" class="btn-sm" data-pv-ask hidden>이 결과에 질문</button>
          <button type="button" class="btn-sm" data-pv-area hidden>영역 코멘트</button>
          <button type="button" class="btn-sm" data-pv-review-history hidden>코멘트 이력</button>
          <button type="button" class="ghost icon-btn btn-sm" data-pv-copy title="원문 복사" aria-label="원문 복사">${UI_ICO.copy}<span data-pv-copy-label>원문 복사</span></button>
          <button type="button" class="ghost icon-btn btn-sm" data-pv-ext title="새 탭에서 열기" aria-label="새 탭">${UI_ICO.external}</button>
          <button type="button" class="ghost btn-sm" data-pv-bar-menu hidden aria-haspopup="menu" title="미리보기 옵션">옵션 ▾</button>
          <button type="button" class="ghost icon-btn btn-sm" data-pv-refresh title="목록 새로고침" aria-label="새로고침">${UI_ICO.refresh}</button>
          ${movable ? '<button type="button" class="ghost btn-sm" data-pv-position></button>' : ''}
          <button type="button" class="ghost icon-btn btn-sm" data-pv-close title="사이드 패널 닫기" aria-label="닫기">${UI_ICO.close}</button>
        </div>
      </div>
      <div class="pv-review" data-pv-review hidden></div>
      <div class="pv-body" data-pv-body></div>
    </div>`;

    const position = $('[data-pv-position]', rootEl);
    if (position && splitEl) {
      const key = 'hub-local-preview-side';
      const place = left => {
        splitEl.classList.toggle('pv-on-left', left);
        position.textContent = left ? '오른쪽으로 이동' : '왼쪽으로 이동';
      };
      try { place(localStorage.getItem(key) === 'left'); } catch { place(false); }
      position.onclick = () => {
        const left = !splitEl.classList.contains('pv-on-left');
        place(left);
        try { localStorage.setItem(key, left ? 'left' : 'right'); } catch {}
      };
    }
    const panelsEl = $('[data-pv-panels]', rootEl);
    const pickEl = $('[data-pv-pick]', rootEl);
    const modesEl = $('[data-pv-modes]', rootEl);
    const askEl = $('[data-pv-ask]', rootEl);
    const areaEl = $('[data-pv-area]', rootEl);
    const reviewHistory = $('[data-pv-review-history]', rootEl);
    let askTarget = artifactChatTarget();
    const bodyEl = $('[data-pv-body]', rootEl);
    const reviewSlot = $('[data-pv-review]', rootEl);
    const copy = $('[data-pv-copy]',rootEl);
    const raw = $('[data-pv-readonly]',rootEl);
    const external = $('[data-pv-ext]',rootEl);
    const barMenuEl = $('[data-pv-bar-menu]', rootEl);
    const tab = (b,on) => {
      b.classList.toggle('on',on);
      b.setAttribute('role','tab');
      b.setAttribute('aria-selected',String(on));
      b.tabIndex = on ? 0 : -1;
    };
    let readingKey = '';
    bodyEl.addEventListener('scroll', () => {
      if (readingKey && isPaneVisible && bodyEl.isConnected)
        window.ChatFeed?.remember(readingKey,bodyEl.scrollTop);
    },{passive:true});
    let areaReview = null;
    const openCurrentArtifactMenu = (x, y, origin) => {
      const cur = allItems().find((x) => x.id === selectedId);
      if (cur?.source !== 'artifact' || !cur.artifact || !window.ACH_ARTIFACT_MENU) return false;
      const sid = cur.sid || getSessionId?.() || '';
      const itemUrl = typeof window.artUrl === 'function' ? window.artUrl(sid, cur.artifact.path) : '';
      window.ACH_ARTIFACT_MENU.open(
        x,
        y,
        window.ACH_ARTIFACT_MENU.buildEntries(cur.artifact, { sid, itemUrl, target: askTarget }), document.body, origin,
      );
      return true;
    };
    if (barMenuEl) {
      barMenuEl.onclick = () => {
        const r = barMenuEl.getBoundingClientRect();
        openCurrentArtifactMenu(r.left, r.bottom + 4, barMenuEl);
      };
    }
    bodyEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pv-pdf-menu]');
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      openCurrentArtifactMenu(r.left, r.top - 4, btn);
    });
    $('.pv-shell', rootEl)?.addEventListener('contextmenu', (e) => {
      if (paneKind !== 'preview' || e.target.closest('input, textarea, select')) return;
      if (openCurrentArtifactMenu(e.clientX, e.clientY, e.target)) e.preventDefault();
    });

    const stopPaneAreaReview = () => {
      if (areaReview) {
        areaReview.dispose?.();
        areaReview = null;
      }
      reviewSlot.replaceChildren();
      reviewSlot.hidden = true;
      areaEl.disabled = false;
    };

    const syncBarSideButtons = () => {
      document.querySelectorAll('[data-pv-side]').forEach((btn) => {
        const on = btn.dataset.pvSide === 'toggle' ? isPaneVisible : (isPaneVisible && paneKind === btn.dataset.pvSide);
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    };

    let previewEntrance;
    const setVisible = (show) => {
      const next = !!show;
      if (isPaneVisible === next) { syncBarSideButtons(); return; }
      isPaneVisible = next;
      if (!next) {
        lastLoadedSid = '';
        stopPaneAreaReview();
      }
      rootEl.hidden = !next;
      if (resizerEl) resizerEl.hidden = !next;
      splitEl?.classList.toggle('has-pv', next);
      previewEntrance?.cancel();
      if (next) applySplitRatio();
      if (next && !window.hubMotion.reduced()) {
        previewEntrance = rootEl.animate(
          [{ opacity: 0.8, transform: 'translateX(8px)' }, { opacity: 1, transform: 'none' }],
          { duration: 180, easing: 'ease-out' });
      }
      syncBarSideButtons();
    };

    const allItems = () => [...manualItems, ...chatItems, ...artItems];
    const findItem = (id) => allItems().find((x) => x.id === id) || allItems()[0] || null;
    const itemRenderSig = (item, mode) => {
      if (!item) return 'empty';
      if (item.source === 'code') return `code|${item.id}|${mode}|${String(item.code || '').length}|${String(item.code || '')}`;
      return `art|${item.sid}|${item.id}|${mode}|${item.artifact?.mtime || 0}|${item.artifact?.size || 0}`;
    };

    let lastSideKey = '';
    const resolveSideContext = () => {
      const ctx = getContext?.() || {};
      const st = typeof state !== 'undefined' ? state : window.state;
      const projects = st?.projects || [];
      const linkedProject = ctx.project || null;
      const curKey = `${ctx.sid || getSessionId?.() || ''}|${ctx.termId || ''}`;
      if (curKey !== lastSideKey) {
        lastSideKey = curKey;
        sideProjectId = '';
      }
      const pickedProject = sideProjectId ? projects.find((x) => x.id === sideProjectId) || null : null;
      const sidVal = ctx.sid || getSessionId?.() || '';
      const termIdVal = ctx.termId || '';
      const liveTerm = termIdVal
        ? (st?.terms || []).find((t) => String(t.id) === String(termIdVal))
        : (sidVal ? (st?.terms || []).find((t) => t.exited === null && t.sessionId === sidVal) : null);
      return {
        sid: sidVal,
        termId: termIdVal,
        startedAt: ctx.startedAt ?? liveTerm?.startedAt ?? '',
        cwd: ctx.cwd || linkedProject?.cwd || '',
        linkedProject,
        project: pickedProject,
        projects,
      };
    };

    const specialSig = (ctx) => paneKind === 'floorplan'
      ? `floorplan|${ctx.linkedProject?.id || ''}|${ctx.termId || ''}|${ctx.sid || ''}|${ctx.cwd || ''}`
      : `refs|${ctx.project?.id || ''}|${ctx.sid || ''}|${ctx.termId || ''}`;

    const renderSpecialPanel = async () => {
      const ctx = resolveSideContext();
      if (paneKind === 'floorplan') {
        lastRenderedSig = specialSig(ctx);
        if (!ctx.cwd && !ctx.linkedProject && !ctx.termId) {
          bodyEl.innerHTML = '<div class="empty" style="padding:24px">이 세션의 작업 폴더(cwd)를 확인할 수 없습니다.</div>';
          return;
        }
        if (typeof window.renderFloorplanInto === 'function') {
          await window.renderFloorplanInto({
            host: bodyEl,
            p: ctx.linkedProject,
            cwd: ctx.cwd,
            gen: typeof viewGen === 'number' ? viewGen : 0,
            termCtx: { sessionId: ctx.sid, termId: ctx.termId, startedAt: ctx.startedAt, project: ctx.linkedProject },
          });
        } else {
          bodyEl.innerHTML = '<div class="empty" style="padding:24px">코드 구조 모듈을 불러오는 중입니다.</div>';
        }
        return;
      }
      if (paneKind === 'refs') {
        lastRenderedSig = specialSig(ctx);
        const scopeOpts = [
          (ctx.sid || ctx.termId) ? `<option value=""${!ctx.project ? ' selected' : ''}>현재 세션 산출물</option>` : '',
          ...ctx.projects.map((p) => `<option value="${esc(p.id)}"${p.id === ctx.project?.id ? ' selected' : ''}>프로젝트 · ${esc(p.name)}</option>`),
        ].filter(Boolean);
        const bar = scopeOpts.length > 1
          ? `<div class="row" style="gap:8px;padding:10px 12px;border-bottom:1px solid var(--line);align-items:center">
              <span class="ums" style="margin:0">대상</span>
              <select class="btn-sm" data-pv-proj style="max-width:260px">${scopeOpts.join('')}</select>
            </div>`
          : '';
        bodyEl.innerHTML = `${bar}<div data-pv-refs-host style="padding:10px 12px"></div>`;
        const sel = $('[data-pv-proj]', bodyEl);
        if (sel) {
          sel.onchange = () => {
            sideProjectId = sel.value;
            renderSpecialPanel();
          };
        }
        const host = $('[data-pv-refs-host]', bodyEl);
        const curGen = typeof viewGen === 'number' ? viewGen : 0;
        if (ctx.project && typeof window.projectRefsView === 'function') {
          await window.projectRefsView(ctx.project, curGen, host);
        } else if ((ctx.sid || ctx.termId) && typeof window.renderArtifacts === 'function') {
          await window.renderArtifacts(ctx.sid, curGen, ctx.termId, host);
        } else if (ctx.linkedProject && typeof window.projectRefsView === 'function') {
          await window.projectRefsView(ctx.linkedProject, curGen, host);
        } else {
          host.innerHTML = '<div class="empty" style="padding:24px">표시할 산출물이 없습니다.</div>';
        }
      }
    };

    const syncControlsAndPaint = (forcePaint = false) => {
      if (!rootEl.isConnected) return;
      panelsEl?.querySelectorAll('[data-pv-panel]').forEach((b) => tab(b, b.dataset.pvPanel === paneKind));
      syncBarSideButtons();
      const inPreview = paneKind === 'preview';
      pickEl.hidden = !inPreview;
      if (!inPreview) {
        stopPaneAreaReview();
        readingKey = '';
        bodyEl.paintVersion = (bodyEl.paintVersion || 0) + 1;
        raw.hidden = copy.hidden = external.hidden = reviewHistory.hidden = true;
        if (barMenuEl) barMenuEl.hidden = true;
        askEl.hidden = true;
        areaEl.hidden = true;
        modesEl.hidden = true;
        const sig = specialSig(resolveSideContext());
        if (forcePaint || lastRenderedSig !== sig) renderSpecialPanel();
        return;
      }
      if (isPaneVisible && !lastLoadedSid && getSessionId?.()) void refresh();
      const list = allItems();
      const cur = findItem(selectedId);
      askEl.hidden = !(askTarget && cur?.source === 'artifact');
      if (barMenuEl) barMenuEl.hidden = !(cur?.source === 'artifact' && window.ACH_ARTIFACT_MENU);
      if (cur && cur.id !== selectedId) selectedId = cur.id;

      const pickSig = list.map((it) => `${it.id}:${it.title}`).join('\n');
      if (pickSig !== lastPickSig) {
        lastPickSig = pickSig;
        pickEl.innerHTML = list.length
          ? list.map((it) => `<option value="${esc(it.id)}">${esc(it.title)} · ${esc(itemBadgeLabel(it))}</option>`).join('')
          : '<option value="">미리볼 항목 없음</option>';
      }
      if (cur && pickEl.value !== cur.id) pickEl.value = cur.id;
      pickEl.disabled = !list.length;

      const canSource = cur && (
        (cur.source === 'code' && supportsPreviewMode(cur.kind))
        || (cur.source === 'artifact' && (['html', 'markdown'].includes(cur.kind) || /^(csv|tsv)$/i.test(cur.ext)))
      );
      modesEl.hidden = !canSource;
      if (!canSource) viewMode = 'preview';
      areaEl.hidden = !(askTarget && viewMode === 'preview' && canReviewArtifactArea(cur?.artifact));
      reviewHistory.hidden = !(viewMode === 'preview' && canReviewArtifactArea(cur?.artifact));
      modesEl.querySelectorAll('[data-pv-mode]').forEach((b) => tab(b,b.dataset.pvMode === viewMode));

      raw.hidden = viewMode !== 'source';
      copy.hidden = !cur;
      external.hidden = !cur || (cur.source === 'artifact' && (!cur.kind || cur.kind === 'file'));
      $('[data-pv-copy-label]',copy).hidden = raw.hidden;
      copy.classList.toggle('icon-btn',raw.hidden);
      const fileText = cur?.source === 'artifact' && (['markdown','text'].includes(cur.kind) || viewMode === 'source');
      copy.title = cur?.source === 'code' || fileText ? '원문 복사' : '파일 경로 복사';
      copy.setAttribute('aria-label',copy.title);
      if (cur?.source === 'artifact' && isPaneVisible)
        window.ChatFeed?.remember(lastFileKey(),{path:cur.artifact.path,mode:viewMode});
      if (!cur) {
        readingKey = '';
        bodyEl.paintVersion = (bodyEl.paintVersion || 0) + 1;
        stopPaneAreaReview();
        if (lastRenderedSig !== listState || forcePaint) {
          lastRenderedSig = listState;
          const note = listState === 'loading' ? '산출물 목록을 불러오는 중…'
            : listState === 'error' ? '목록을 불러오지 못했습니다. 새로고침을 눌러 다시 시도하세요.'
            : '채팅에서 파일 링크나 미리보기 버튼을 누르면 여기에 표시됩니다.';
          bodyEl.innerHTML = `<div class="empty" role="status">${note}</div>`;
        }
        return;
      }
      const nextSig = itemRenderSig(cur, viewMode);
      if (nextSig === lastRenderedSig && (!forcePaint || bodyEl.querySelector('iframe[data-office]'))) return;
      stopPaneAreaReview();
      const key = previewKey() && `${previewKey()}:${cur.id}:${viewMode}`;
      const previous = readingKey === key ? bodyEl.scrollTop : window.ChatFeed?.position(key) || 0;
      readingKey = '';
      lastRenderedSig = nextSig;
      copy.disabled = fileText;
      const paint = renderItemBody(bodyEl, cur, viewMode, getSessionId?.() || '');
      const version = bodyEl.paintVersion;
      paint.then(() => {
        if (version !== bodyEl.paintVersion || !bodyEl.isConnected) return;
        copy.disabled = fileText && typeof cur._cachedText !== 'string';
        bodyEl.scrollTop = previous;
        readingKey = key;
      }).catch(error => {
        if (version !== bodyEl.paintVersion) return;
        bodyEl.textContent = `파일을 읽을 수 없습니다. ${error.message}`;
      });
    };

    const loadArtifacts = async (force = false) => {
      const sid = getSessionId?.();
      if (!sid) { artItems = []; return; }
      if (!force && sid === lastLoadedSid) return;
      const version = ++listVersion;
      lastLoadedSid = sid;
      listState = 'loading';
      try {
        const r = await window.api(`/api/artifacts?session=${encodeURIComponent(sid)}`, {requireOk:true});
        if (version !== listVersion || !rootEl.isConnected || sid !== getSessionId?.()) return;
        listState = 'empty';
        const selected = artItems.find(it => it.id === selectedId && it.sid === sid);
        artItems = (r?.items || [])
          .filter((it) => !it.referenceOnly && (it.main || ['html', 'markdown', 'image', 'pdf'].includes(it.kind)))
          .slice(0, 30)
          .map((it) => ({
            id: `art:${it.path}`,
            source: 'artifact',
            kind: it.kind,
            ext: it.ext,
            title: it.title || it.name,
            sid,
            artifact: it,
          }));
        // Keep a directly opened file and its loaded text while the picker catches up.
        if (selected && !force) {
          const index = artItems.findIndex(item => item.id === selected.id);
          if (index < 0) artItems.unshift(selected);
          else if (itemRenderSig(selected, viewMode) === itemRenderSig(artItems[index], viewMode)) artItems[index] = selected;
        }
      } catch {
        // A transient list error must not replace an already opened file.
        if (version === listVersion) listState = 'error';
      }
    };

    const scanChatBlocks = (chatRoot) => {
      if (!chatRoot) return;
      const found = [];
      let idx = 0;
      for (const blk of chatRoot.querySelectorAll('.codeblk')) {
        const pre = blk.querySelector('.mermaid-src') || blk.querySelector('.mdpre');
        const host = blk.querySelector('.mermaid-host');
        const code = host ? (host.dataset.mermaidSrc || '') : (pre?.textContent || '');
        if (!code.trim()) continue;
        const langRaw = (blk.querySelector('.codeblk-hd > span')?.textContent || 'code').split('·')[0].trim();
        const kind = host ? 'mermaid' : normCodeKind(langRaw);
        if (!supportsPreviewMode(kind)) continue;
        idx++;
        const firstLine = code.trim().split('\n')[0].replace(/^[#<!-\s]+/, '').slice(0, 36);
        found.push({
          id: `chat:${idx}:${kind}`,
          source: 'code',
          kind,
          ext: langRaw || kind,
          title: `${langRaw.toUpperCase()} #${idx}${firstLine ? ` · ${firstLine}` : ''}`,
          code,
        });
      }
      chatItems = found.reverse();
      if (!selectedId && chatItems.length) selectedId = chatItems[0].id;
      // Keep the side panel closed unless the user explicitly opens it (no intrusive auto-split).
      if (isPaneVisible) syncControlsAndPaint();
    };

    const openCode = ({ title = '코드 미리보기', lang = 'html', code = '', mode = 'preview' }) => {
      const kind = normCodeKind(lang);
      paneKind = 'preview';
      setDismissed(getSessionId?.() || '', false);
      const existing = allItems().find((x) => x.source === 'code' && x.code === code && x.kind === kind);
      if (existing) {
        selectedId = existing.id;
      } else {
        const firstLine = String(code || '').trim().split('\n')[0].replace(/^[#<!-\s]+/, '').slice(0, 36);
        const item = {
          id: `manual:${Date.now()}:${manualItems.length}`,
          source: 'code',
          kind,
          ext: lang || kind,
          title: title && title !== '코드 미리보기' ? title : `${String(lang || kind).toUpperCase()}${firstLine ? ` · ${firstLine}` : ''}`,
          code,
        };
        manualItems = [item, ...manualItems.filter((x) => x.code !== code).slice(0, 9)];
        selectedId = item.id;
      }
      viewMode = supportsPreviewMode(kind) ? mode : 'source';
      setVisible(true);
      syncControlsAndPaint();
    };

    const openArtifact = (sid, it, mode = 'preview') => {
      if (!it) return;
      paneKind = 'preview';
      setDismissed(sid || getSessionId?.() || '', false);
      const id = `art:${it.path}`;
      const existing = artItems.find((x) => x.id === id);
      if (!existing) {
        artItems = [{
          id,
          source: 'artifact',
          kind: it.kind,
          ext: it.ext,
          title: it.title || it.name,
          sid,
          artifact: it,
        }, ...artItems];
      }
      selectedId = id;
      viewMode = mode;
      setVisible(true);
      syncControlsAndPaint();
    };

    const openPanel = (kind = 'preview') => {
      paneKind = ['preview', 'refs', 'floorplan'].includes(kind) ? kind : 'preview';
      setVisible(true);
      syncControlsAndPaint(true);
    };
    const togglePanel = (kind = 'preview') => {
      if (kind === 'toggle') {
        if (isPaneVisible) {
          setDismissed(getSessionId?.() || '', true);
          setVisible(false);
          return false;
        }
        openPanel(paneKind || 'preview');
        return true;
      }
      if (isPaneVisible && paneKind === kind) {
        setDismissed(getSessionId?.() || '', true);
        setVisible(false);
        return false;
      }
      openPanel(kind);
      return true;
    };

    panelsEl.onclick = (e) => {
      const b = e.target.closest('[data-pv-panel]');
      if (!b) return;
      paneKind = b.dataset.pvPanel;
      syncControlsAndPaint(true);
    };
    pickEl.onchange = () => { selectedId = pickEl.value; syncControlsAndPaint(); };
    modesEl.onclick = (e) => {
      const b = e.target.closest('[data-pv-mode]');
      if (!b) return;
      viewMode = b.dataset.pvMode;
      syncControlsAndPaint();
    };
    askEl.onclick = () => {
      const cur = findItem(selectedId);
      if (cur?.source !== 'artifact') return;
      if (window.matchMedia('(max-width: 900px)').matches) setVisible(false);
      askArtifactQuestion([cur.artifact], askTarget);
    };
    reviewHistory.onclick = () => {
      const initial = $('img, iframe', bodyEl), item = findItem(selectedId)?.artifact;
      if (item && initial) openArtifactReviews(initial.src, item, askTarget, () => areaEl.click());
    };
    areaEl.onclick = () => {
      const item = findItem(selectedId)?.artifact;
      const initial = $('img, iframe', bodyEl);
      if (!initial || areaReview || !canReviewArtifactArea(item)) return;
      previewEntrance?.cancel();
      const source = askTarget;
      const target = artifactReviewTarget(source);
      if (!target) return toast('같은 대화에 연결된 터미널이 여러 개입니다. 보낼 터미널을 선택하세요.');
      const review = {};
      const isActive = () => areaReview === review && rootEl.isConnected;
      areaReview = review;
      areaEl.disabled = true;
      try {
        review.dispose = startArtifactRegionReview({
          initial, slot: reviewSlot, item, isActive,
          async onSubmit(message, sent, regions, comment) {
            const text = `${quotePath(item.abs || item.path)}\n${message}`;
            await sendTrackedArtifactReview(initial.src, target, text, comment,
              message => sendWithRegionCheck(initial, item, regions, source, message,
                () => target.kind === 'term' ? sendArtifactReviewToTerm(target,message) : sendAreaReviewInChat(message,target), comment));
            await sent();
          },
          onStop() { stopPaneAreaReview(); areaEl.focus(); },
        });
        reviewSlot.hidden = false;
      } catch (error) {
        if (!isActive()) return;
        stopPaneAreaReview();
        reviewSlot.hidden = false;
        reviewSlot.textContent = error.message;
      }
    };
    $('[data-pv-copy]', rootEl).onclick = () => {
      const cur = findItem(selectedId);
      if (!cur) return;
      if (cur.source === 'code') return window.copyText?.(cur.code);
      if (copy.title === '원문 복사' && typeof cur._cachedText === 'string') return window.copyText?.(cur._cachedText);
      if (cur.artifact?.path) return window.copyText?.(cur.artifact.path);
    };
    $('[data-pv-ext]', rootEl).onclick = () => {
      const cur = findItem(selectedId);
      if (!cur) return;
      if (cur.source === 'artifact' && cur.artifact) {
        const u = window.artUrl(cur.sid || getSessionId?.(), cur.artifact.path);
        return window.openExternalUrl ? window.openExternalUrl(u) : window.open(u, '_blank', 'noopener');
      }
      if (cur.source === 'code') {
        const mime = cur.kind === 'html' ? 'text/html;charset=utf-8' : cur.kind === 'svg' ? 'image/svg+xml;charset=utf-8' : 'text/plain;charset=utf-8';
        const blobUrl = URL.createObjectURL(new Blob([cur.code || ''], { type: mime }));
        window.open(blobUrl, '_blank', 'noopener');
        setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
      }
    };
    $('[data-pv-refresh]', rootEl).onclick = async () => {
      if (paneKind === 'preview') {
        const loading = loadArtifacts(true);
        const version = listVersion;
        if (!findItem(selectedId)) syncControlsAndPaint();
        await loading;
        if (version !== listVersion || !isPaneVisible || paneKind !== 'preview') return;
      }
      syncControlsAndPaint(true);
    };
    $('[data-pv-close]', rootEl).onclick = () => {
      setDismissed(getSessionId?.() || '', true);
      setVisible(false);
    };

    const refresh = async (force = false) => {
      if (!isPaneVisible || paneKind !== 'preview') {
        lastLoadedSid = '';
        return;
      }
      await loadArtifacts(force);
      if (isPaneVisible && paneKind === 'preview') syncControlsAndPaint();
    };

    return {
      openCode,
      openArtifact,
      openPanel,
      togglePanel,
      scanChatBlocks,
      refresh,
      resetSession() {
        stopPaneAreaReview();
        askTarget = artifactChatTarget();
        listVersion++;
        listState = 'empty';
        lastLoadedSid = lastRenderedSig = readingKey = sideProjectId = '';
        lastPickSig = null;
        chatItems = [];
        manualItems = [];
        artItems = [];
        selectedId = '';
        viewMode = 'preview';
        bodyEl.paintVersion = (bodyEl.paintVersion || 0) + 1;
        bodyEl.replaceChildren();
        pickEl.replaceChildren();
        if (isPaneVisible) syncControlsAndPaint(true);
      },
      isOpen: () => isPaneVisible,
      currentPanel: () => paneKind,
      activeArtifact: (sid) => {
        if (!sid || !isPaneVisible || paneKind !== 'preview' || !rootEl.isConnected) return null;
        const item = findItem(selectedId);
        return item?.source === 'artifact' && item.sid === sid ? item.artifact : null;
      },
    };
  }

  window.ACH_PREVIEW = {
    hydrateMermaid,
    normCodeKind,
    openCodeModal,
    mountPreviewPane,
    setActiveController: (ctl) => { activeCtl = ctl || null; },
    getActiveController: () => activeCtl,
    hasActive: () => !!activeCtl,
    openCode: (opts) => (activeCtl ? activeCtl.openCode(opts) : openCodeModal(opts)),
    openArtifact: (sid, it) => activeCtl?.openArtifact(sid, it),
    openPanel: (kind) => activeCtl?.openPanel(kind),
    togglePanel: (kind) => activeCtl?.togglePanel(kind),
    scanChatBlocks: (chatEl) => activeCtl?.scanChatBlocks(chatEl),
  };
})();
