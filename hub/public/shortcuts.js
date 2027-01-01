'use strict';

window.HUB_SHORTCUTS = (() => {
  const STORAGE_KEY = 'ach-shortcuts';

  const DEFAULTS = [
    { id: 'cmdPalette', label: '커맨드 팔레트', desc: '빠른 이동 · 전체 대화 검색', chord: 'Ctrl+K', category: '탐색' },
    { id: 'fileSearch', label: '파일 빠른 열기', desc: '워크스페이스 파일 검색', chord: 'Ctrl+P', category: '탐색' },
    { id: 'toggleSide', label: '사이드바 접기/펼치기', desc: '왼쪽 세션 목록 토글', chord: 'Ctrl+B', category: '화면' },
    { id: 'toggleFace', label: '터미널 ⇄ 채팅 전환', desc: 'TUI와 GUI 보기 전환', chord: 'Alt+J', category: '화면' },
    { id: 'attention', label: '확인 필요 세션 이동', desc: '승인 대기·완료 세션 순회', chord: 'Alt+A', category: '세션' },
    { id: 'prevAttention', label: '이전 확인 필요 세션', desc: '승인 대기·완료 세션 역순 이동', chord: 'Alt+Shift+A', category: '세션' },
    { id: 'refsPanel', label: '산출물 패널 토글', desc: '오른쪽 참조·산출물 패널', chord: 'Alt+O', category: '화면' },
    { id: 'codeSearch', label: '코드 전체 검색', desc: '워크스페이스 검색 및 편집기', chord: 'Ctrl+Shift+F', category: '도구' },
    { id: 'eventInbox', label: '통합 이벤트 인박스', desc: '알림·이벤트 모음 (DevTools 충돌 방지)', chord: 'Alt+Shift+I', category: '도구' },
    { id: 'shortcutsModal', label: '단축키 설정/안내', desc: '단축키 확인 및 사용자 변경', chord: '?', category: '도움말' },
    { id: 'navHome', label: '홈 이동', desc: '홈 화면으로 이동', chord: 'Ctrl+Shift+1', category: '탐색' },
    { id: 'navCalendar', label: '일정 이동', desc: '일정 화면으로 이동', chord: 'Ctrl+Shift+2', category: '탐색' },
    { id: 'navSettings', label: '설정 이동', desc: '설정 화면으로 이동', chord: 'Ctrl+Shift+3', category: '탐색' },
    { id: 'navApps', label: '앱 이동', desc: '앱 화면으로 이동', chord: 'Ctrl+Shift+4', category: '탐색' },
    { id: 'prevSession', label: '이전 세션', desc: '사이드바 위쪽 세션으로 이동', chord: 'Alt+Shift+ArrowUp', category: '세션' },
    { id: 'nextSession', label: '다음 세션', desc: '사이드바 아래쪽 세션으로 이동', chord: 'Alt+Shift+ArrowDown', category: '세션' },
  ];

  const defaultMap = new Map(DEFAULTS.map((d) => [d.id, d]));
  const handlers = new Map();
  const customMeta = new Map();
  let overrides = {};
  let bound = false;
  let activeDrawer = null;

  function safeEsc(val) {
    if (typeof window.esc === 'function') return window.esc(String(val ?? ''));
    return String(val ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function normalizeKey(rawKey, code) {
    if (code === 'Backquote') return 'Backquote';
    if (code === 'Space') return 'Space';
    const k = String(rawKey || '');
    if (!k) return '';
    if (k === ' ') return 'Space';
    if (k === '`') return 'Backquote';
    if (k === 'Esc') return 'Escape';
    if (k.length === 1) return k.toUpperCase();
    return k;
  }

  function normalizeChord(chord) {
    const raw = String(chord || '').trim();
    if (!raw) return '';
    if (raw === '?') return '?';
    const parts = raw.split('+').map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return '';
    let ctrl = false;
    let alt = false;
    let shift = false;
    let key = '';
    for (const part of parts) {
      const low = part.toLowerCase();
      if (low === 'ctrl' || low === 'control' || low === 'cmd' || low === 'meta' || low === 'mod') ctrl = true;
      else if (low === 'alt' || low === 'option') alt = true;
      else if (low === 'shift') shift = true;
      else if (low === '`' || low === 'backquote' || low === 'grave') key = 'Backquote';
      else if (low === 'space' || low === 'spacebar') key = 'Space';
      else if (low === 'esc' || low === 'escape') key = 'Escape';
      else if (low === 'up' || low === 'arrowup') key = 'ArrowUp';
      else if (low === 'down' || low === 'arrowdown') key = 'ArrowDown';
      else if (low === 'left' || low === 'arrowleft') key = 'ArrowLeft';
      else if (low === 'right' || low === 'arrowright') key = 'ArrowRight';
      else if (/^digit[0-9]$/.test(low)) key = part.slice(-1);
      else if (/^key[a-z]$/.test(low)) key = part.slice(-1).toUpperCase();
      else key = part.length === 1 ? part.toUpperCase() : part;
    }
    if (!key) return '';
    if (key === '?' && !ctrl && !alt) return '?';
    const mods = [];
    if (ctrl) mods.push('Ctrl');
    if (alt) mods.push('Alt');
    if (shift) mods.push('Shift');
    return [...mods, key].join('+');
  }

  function chordFromEvent(e) {
    if (!e || ['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return '';
    const ctrl = !!(e.ctrlKey || e.metaKey);
    const alt = !!e.altKey;
    const shift = !!e.shiftKey;
    if (e.key === '?' && !ctrl && !alt) return '?';
    const key = /^Digit\d$/.test(e.code) ? e.code.slice(5) :
      /^Key[A-Z]$/.test(e.code) && (ctrl || alt) ? e.code.slice(3) : normalizeKey(e.key, e.code);
    if (!key) return '';
    const mods = [];
    if (ctrl) mods.push('Ctrl');
    if (alt) mods.push('Alt');
    if (shift) mods.push('Shift');
    return [...mods, key].join('+');
  }

  function formatChord(chord) {
    return String(chord || '')
      .replace(/Backquote/g, '`')
      .replace(/ArrowUp/g, '↑')
      .replace(/ArrowDown/g, '↓')
      .replace(/ArrowLeft/g, '←')
      .replace(/ArrowRight/g, '→');
  }

  function readLocal() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeLocal(map) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch {}
  }

  function pushRemote(map) {
    try {
      if (typeof window.pushUiPrefs === 'function') {
        window.pushUiPrefs({ shortcuts: { ...map } });
      }
    } catch {}
  }

  function cleanMap(map) {
    const clean = {};
    if (!map || typeof map !== 'object' || Array.isArray(map)) return clean;
    for (const [id,ch] of Object.entries(map)) {
      if (typeof ch !== 'string' || !defaultMap.has(id) && !customMeta.has(id)) continue;
      const key = normalizeChord(ch);
      if (!ch || key && !reserved(key)) clean[id] = key;
    }
    return clean;
  }

  function syncLocal() {
    overrides = cleanMap(readLocal());
    return { ...overrides };
  }

  function refreshHints() {
    const button = document.getElementById('btnShortcuts');
    if (button) button.title = '단축키 설정' + hint('shortcutsModal');
    const side = document.getElementById('side');
    if (side && typeof renderSide === 'function' && typeof booted !== 'undefined' && booted) {
      side._lastSig = null;
      renderSide(false);
    }
  }

  function applyRemote(map) {
    const next = cleanMap(map);
    if (JSON.stringify(next) === JSON.stringify(overrides)) return;
    overrides = next;
    writeLocal(overrides);
    refreshHints();
    if (activeDrawer?.isConnected) paintDrawer(activeDrawer);
  }

  function hint(id) {
    const key = getChord(id);
    return key ? ' (' + formatChord(key) + ')' : '';
  }

  function reserved(key) {
    return /^(?:(?:Ctrl|Alt)\+[1-9]|Ctrl\+Shift\+Backquote|Ctrl\+(?:Shift\+)?[CVX]|Tab|Shift\+Tab|Enter|Space|Escape|Backspace|Delete|Arrow\w+|Process|Unidentified|Dead)$/.test(key);
  }

  function getChord(id) {
    if (Object.prototype.hasOwnProperty.call(overrides, id)) return overrides[id];
    return customMeta.get(id)?.chord ?? defaultMap.get(id)?.chord ?? '';
  }

  function setChord(id, chord, { persist = true } = {}) {
    const norm = chord === '' ? '' : normalizeChord(chord);
    if ((!norm && chord !== '') || (!defaultMap.has(id) && !customMeta.has(id))) return '';
    const other = norm && list().find(row => row.id !== id && row.chord === norm);
    if (other || reserved(norm)) {
      if (activeDrawer?.isConnected) {
        paintDrawer(activeDrawer);
        const banner = activeDrawer.querySelector('[data-sc-conflicts]');
        banner.hidden = false;
        banner.textContent = other ? formatChord(norm) + '은(는) ' + other.label + '에 이미 지정되어 있습니다.' :
          '이 키는 기본 조작에 사용됩니다. 다른 키를 선택하세요.';
      }
      return '';
    }
    const defChord = customMeta.get(id)?.chord ?? defaultMap.get(id)?.chord ?? '';
    if (norm === defChord) {
      delete overrides[id];
    } else {
      overrides[id] = norm;
    }
    if (persist) {
      writeLocal(overrides);
      pushRemote(overrides);
    }
    refreshHints();
    if (activeDrawer?.isConnected) paintDrawer(activeDrawer);
    return norm;
  }

  function resetAll({ persist = true } = {}) {
    overrides = {};
    if (persist) {
      writeLocal(overrides);
      pushRemote(overrides);
    }
    refreshHints();
    if (activeDrawer?.isConnected) paintDrawer(activeDrawer);
  }

  function list() {
    const seen = new Set();
    const rows = [];
    for (const d of DEFAULTS) {
      seen.add(d.id);
      rows.push({ ...d, defaultChord: d.chord, chord: getChord(d.id) });
    }
    for (const [id, meta] of customMeta) {
      if (seen.has(id)) continue;
      rows.push({ ...meta, defaultChord: meta.chord || '', chord: getChord(id) });
    }
    return rows;
  }

  function detectConflicts() {
    const byChord = new Map();
    for (const item of list()) {
      if (!item.chord) continue;
      const arr = byChord.get(item.chord) || [];
      arr.push(item.id);
      byChord.set(item.chord, arr);
    }
    const conflicts = {};
    for (const [chord, ids] of byChord) {
      if (ids.length > 1) conflicts[chord] = ids;
    }
    return conflicts;
  }

  function register(idOrSpec, fn, meta = {}) {
    let id = idOrSpec;
    let info = meta;
    if (idOrSpec && typeof idOrSpec === 'object') {
      id = idOrSpec.id;
      fn = idOrSpec.handler || idOrSpec.run || fn;
      info = idOrSpec;
    }
    if (!id) return () => {};
    if (typeof fn === 'function') handlers.set(id, fn);
    if (!defaultMap.has(id) || info.label || info.chord || info.desc || info.category) {
      const prev = customMeta.get(id) || defaultMap.get(id) || {};
      customMeta.set(id, {
        id,
        label: info.label || prev.label || id,
        desc: info.desc || prev.desc || '',
        chord: info.chord !== undefined ? normalizeChord(info.chord) : (prev.chord || ''),
        category: info.category || prev.category || '기타',
      });
    }
    return () => {
      if (handlers.get(id) === fn) handlers.delete(id);
    };
  }

  function isEditableTarget(el) {
    if (!el || !(el instanceof Element)) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    if (el.closest?.('.xterm')) return true;
    return false;
  }

  function match(e) {
    if (!e || e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.key === 'Escape') return;
    const chord = chordFromEvent(e);
    if (!chord || reserved(chord)) return;
    const item = list().find(row => row.chord === chord && handlers.has(row.id));
    if (!item) return;
    if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) {
      if (!(e.ctrlKey || e.metaKey || e.altKey) || item.id === 'toggleSide') return;
    }
    if (document.querySelector('dialog[open], .drw-backdrop, .cmdk-backdrop, .dlg, .modal-bg, .more-menu:not([hidden]), .srv-pop:not([hidden]), .art-ctx-menu')) return;
    return item;
  }

  function dispatch(e) {
    const item = match(e);
    if (!item) return false;
    if (!e.repeat && handlers.get(item.id)(e) === false) return false;
    e.preventDefault();
    return true;
  }

  function stepSidebarSession(dir) {
    const seen = new Set();
    const rows = [...document.querySelectorAll('#side .srow[data-key]')].filter(row => {
      const key = row.dataset.key;
      if (!/^(term|recent|console):/.test(key) || !row.getClientRects().length || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!rows.length) return false;
    const at = rows.findIndex(row => row.classList.contains('sel'));
    const next = rows[at < 0 ? (dir > 0 ? 0 : rows.length-1) : (at+dir+rows.length)%rows.length];
    next.scrollIntoView({block:'nearest'});
    (next.querySelector('.srow-open') || next).click();
  }

  function bind() {
    if (bound) return;
    bound = true;
    register('cmdPalette', () => openCommandPalette());
    register('fileSearch', openHubFileSearch);
    register('toggleSide', () => setSideCollapsed(hubSidebarVisible()));
    register('toggleFace', toggleTuiGuiFace);
    register('attention', () => cycleAttentionSession(1));
    register('prevAttention', () => cycleAttentionSession(-1));
    register('prevSession', () => stepSidebarSession(-1));
    register('nextSession', () => stepSidebarSession(1));
    register('refsPanel', () => {
      if (!['term','recent','console'].includes(state.sel.kind)) return false;
      if (!window.ACH_PREVIEW?.hasActive()) select(state.sel, state.sel.kind === 'recent' ? 'chat' : 'split');
      if (!window.ACH_PREVIEW?.hasActive()) return false;
      window.ACH_PREVIEW.togglePanel('refs');
    });
    for (const [id,key] of Object.entries({navHome:'home',navCalendar:'calendar',navSettings:'system',navApps:'apps'})) {
      register(id, () => {
        const btn = document.querySelector('#side .snav-item[data-key="'+key+'"]');
        if (btn) btn.click();
        else select({kind:key});
      });
    }
    syncLocal();
    refreshHints();
    document.addEventListener('keydown', dispatch);
  }

  function paintDrawer(drw) {
    const body = drw.querySelector('[data-sc-list]');
    const banner = drw.querySelector('[data-sc-conflicts]');
    if (!body) return;
    const focus = drw.contains(document.activeElement) && document.activeElement.closest('[data-sc-id]')?.dataset.scId;
    const items = list();
    const conflicts = detectConflicts();
    const conflictCount = Object.keys(conflicts).length;
    if (banner) {
      banner.hidden = conflictCount === 0;
      banner.textContent = conflictCount
        ? `⚠ 중복된 단축키가 ${conflictCount}건 있습니다. 해당 키를 다시 지정하세요.`
        : '';
    }

    body.innerHTML = items.map((item) => {
      const isConflict = !!(item.chord && conflicts[item.chord]);
      const isCustom = item.chord !== item.defaultChord;
      return `<div class="sc-row${isConflict ? ' is-conflict' : ''}" data-sc-id="${safeEsc(item.id)}">
        <div class="sc-meta">
          <div class="sc-title"><strong>${safeEsc(item.label)}</strong>${isConflict ? ' <span class="badge warn">충돌</span>' : ''}${isCustom ? ' <span class="badge">변경됨</span>' : ''}</div>
          <span class="ums">${safeEsc(item.desc)}</span>
        </div>
        <div class="sc-actions">
          <button type="button" class="ghost btn-sm sc-record" data-sc-record="${safeEsc(item.id)}" aria-label="${safeEsc(item.label)} 단축키 변경">
            <kbd class="snav-kbd">${safeEsc(formatChord(item.chord) || '미지정')}</kbd>
          </button>
          <button type="button" class="ghost btn-sm sc-reset" data-sc-reset="${safeEsc(item.id)}" ${isCustom ? '' : 'disabled'}>기본</button>
        </div>
      </div>`;
    }).join('');
    if (focus) drw.querySelector('[data-sc-record="' + CSS.escape(focus) + '"]')?.focus({preventScroll:true});
  }

  function openModal() {
    if (activeDrawer?.isConnected) {
      if (typeof activeDrawer.close === 'function') activeDrawer.close();
      else activeDrawer.remove();
      activeDrawer = null;
      return null;
    }
    if (typeof window.openDrawer !== 'function') return null;
    syncLocal();
    const drw = window.openDrawer({
      title: '키보드 단축키 설정',
      width: 540,
      focus: true,
      bodyHTML: `<div class="sc-modal">
        <div class="sc-head">
          <span class="ums">키 버튼을 누른 뒤 새 단축키를 입력하세요. (Esc: 취소 · Backspace: 해제)</span>
          <button type="button" class="ghost btn-sm" data-sc-reset-all>전체 기본값 복원</button>
        </div>
        <p class="sc-conflict-banner" data-sc-conflicts role="alert" hidden></p>
        <div class="sc-list" data-sc-list></div>
      </div>`,
    });
    if (!drw) return null;
    activeDrawer = drw;
    paintDrawer(drw);

    let recordingId = null;
    let recordingBtn = null;

    const stopRecording = () => {
      if (recordingBtn) {
        recordingBtn.classList.remove('is-recording');
        recordingBtn.removeAttribute('aria-pressed');
      }
      recordingId = null;
      recordingBtn = null;
    };

    const onCapture = (e) => {
      if (!recordingId || !drw.isConnected) return;
      if (e.isComposing || e.keyCode === 229 || e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        stopRecording();
        paintDrawer(drw);
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        const id = recordingId;
        stopRecording();
        setChord(id, '');
        return;
      }
      const chord = chordFromEvent(e);
      if (!chord) return;
      const id = recordingId;
      stopRecording();
      setChord(id, chord);
    };

    drw.addEventListener('click', (e) => {
      if (e.target.closest('[data-sc-reset-all]')) {
        stopRecording();
        resetAll();
        return;
      }
      const resetBtn = e.target.closest('[data-sc-reset]');
      if (resetBtn) {
        stopRecording();
        const id = resetBtn.dataset.scReset;
        const def = customMeta.get(id)?.chord ?? defaultMap.get(id)?.chord ?? '';
        setChord(id, def);
        return;
      }
      const recBtn = e.target.closest('[data-sc-record]');
      if (recBtn) {
        const nextId = recBtn.dataset.scRecord;
        if (recordingId === nextId) {
          stopRecording();
          paintDrawer(drw);
          return;
        }
        stopRecording();
        recordingId = nextId;
        recordingBtn = recBtn;
        recBtn.classList.add('is-recording');
        recBtn.setAttribute('aria-pressed', 'true');
        recBtn.textContent = '입력 대기…';
      }
    });

    window.addEventListener('keydown', onCapture, true);
    const cleanup = () => {
      window.removeEventListener('keydown', onCapture, true);
      if (activeDrawer === drw) activeDrawer = null;
    };
    drw.addEventListener('close', cleanup, { once: true });
    const origClose = drw.close?.bind(drw);
    if (origClose) {
      drw.close = (...args) => {
        cleanup();
        return origClose(...args);
      };
    }
    return drw;
  }

  syncLocal();

  return {
    register,
    bind,
    dispatch,
    getChord,
    setChord,
    resetAll,
    detectConflicts,
    match,
    hint,
    openModal,
    list,
    applyRemote,
    syncLocal,
  };
})();
