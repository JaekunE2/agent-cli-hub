'use strict';

window.HUB_SHORTCUTS = (() => {
  const STORAGE_KEY = 'ach-shortcuts';

  const DEFAULTS = [
    { id: 'cmdPalette', label: '커맨드 팔레트', desc: '빠른 이동 · 전체 대화 검색', chord: 'Ctrl+K', category: '탐색' },
    { id: 'fileSearch', label: '파일 빠른 열기', desc: '워크스페이스 파일 검색', chord: 'Ctrl+P', category: '탐색' },
    { id: 'toggleSide', label: '사이드바 접기/펼치기', desc: '왼쪽 세션 목록 토글', chord: 'Ctrl+B', category: '화면' },
    { id: 'toggleFace', label: '터미널 ⇄ 채팅 전환', desc: 'TUI와 GUI 보기 전환', chord: 'Alt+J', category: '화면' },
    { id: 'attention', label: '확인 필요 세션 이동', desc: '승인 대기·완료 세션 순회', chord: 'Alt+A', category: '세션' },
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
    const key = normalizeKey(e.key, e.code);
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

  function syncLocal() {
    const raw = readLocal();
    const clean = {};
    for (const [id, ch] of Object.entries(raw)) {
      if (typeof ch === 'string') clean[id] = ch === '' ? '' : normalizeChord(ch);
    }
    overrides = clean;
    return { ...overrides };
  }

  function applyRemote(map) {
    if (!map || typeof map !== 'object' || Array.isArray(map)) return;
    const clean = {};
    for (const [id, ch] of Object.entries(map)) {
      if (typeof ch === 'string') clean[id] = ch === '' ? '' : normalizeChord(ch);
    }
    overrides = clean;
    writeLocal(overrides);
    if (activeDrawer?.isConnected) paintDrawer(activeDrawer);
  }

  function getChord(id) {
    if (Object.prototype.hasOwnProperty.call(overrides, id)) return overrides[id];
    return customMeta.get(id)?.chord ?? defaultMap.get(id)?.chord ?? '';
  }

  function setChord(id, chord, { persist = true } = {}) {
    const norm = chord === '' ? '' : normalizeChord(chord);
    if (!norm && chord !== '') return '';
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
    if (activeDrawer?.isConnected) paintDrawer(activeDrawer);
    return norm;
  }

  function resetAll({ persist = true } = {}) {
    overrides = {};
    if (persist) {
      writeLocal(overrides);
      pushRemote(overrides);
    }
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

  function isVisible(el) {
    if (!el || el.hidden) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return true;
  }

  function zScore(el) {
    const z = Number.parseInt(window.getComputedStyle(el).zIndex, 10);
    return Number.isFinite(z) ? z : 0;
  }

  function hasOpenOverlay() {
    return !!document.querySelector('dialog[open], .drw-backdrop, .cmdk-backdrop, .modal-bg, .more-menu, .srv-pop, .art-ctx-menu');
  }

  function closeTopOverlay() {
    const selector = [
      '.more-menu',
      '.srv-pop',
      '.art-ctx-menu',
      '.cmdk-backdrop',
      '.modal-bg',
      'dialog[open]',
      '.drw-backdrop',
      '#topAppFloat .taf-panel:not([hidden])',
      '#dotsFloat .df-panel:not([hidden])',
    ].join(',');
    const candidates = [...document.querySelectorAll(selector)].filter(isVisible);
    if (!candidates.length) return false;

    candidates.sort((a, b) => {
      const diff = zScore(a) - zScore(b);
      if (diff !== 0) return diff;
      const pos = a.compareDocumentPosition(b);
      return (pos & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1;
    });
    const top = candidates.at(-1);

    if (top.matches('.more-menu')) {
      if (typeof window.closeMoreMenu === 'function') window.closeMoreMenu();
      else top.remove();
      return true;
    }
    if (top.matches('.srv-pop, .art-ctx-menu')) {
      top.remove();
      return true;
    }
    if (top.matches('#topAppFloat .taf-panel, #dotsFloat .df-panel')) {
      const closeBtn = top.querySelector('[data-close], .close, button[aria-label*="닫기"]');
      if (closeBtn) closeBtn.click();
      else top.hidden = true;
      return true;
    }
    if (top.matches('dialog[open]')) {
      if (typeof top.close === 'function') top.close();
      else top.removeAttribute('open');
      return true;
    }
    const closeBtn = top.querySelector('[data-close], .drw-close, .modal-close, .cmdk-close');
    if (closeBtn) {
      closeBtn.click();
      return true;
    }
    if (top.matches('.cmdk-backdrop, .modal-bg, .drw-backdrop')) {
      top.remove();
      return true;
    }
    return false;
  }

  function dispatch(e) {
    if (!e || e.defaultPrevented || e.isComposing || e.repeat) return false;
    if (e.key === 'Escape') {
      if (closeTopOverlay()) {
        e.preventDefault();
        return true;
      }
      return false;
    }
    if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return false;
    if (hasOpenOverlay()) return false;

    const chord = chordFromEvent(e);
    if (!chord) return false;
    for (const item of list()) {
      if (item.chord !== chord) continue;
      const fn = handlers.get(item.id);
      if (typeof fn === 'function') {
        e.preventDefault();
        fn(e);
        return true;
      }
      if (item.id === 'shortcutsModal') {
        e.preventDefault();
        openModal();
        return true;
      }
    }
    return false;
  }

  function bind() {
    if (bound) return;
    bound = true;
    syncLocal();
    document.addEventListener('keydown', dispatch);
  }

  function paintDrawer(drw) {
    const body = drw.querySelector('[data-sc-list]');
    const banner = drw.querySelector('[data-sc-conflicts]');
    if (!body) return;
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

    document.addEventListener('keydown', onCapture, true);
    const cleanup = () => {
      document.removeEventListener('keydown', onCapture, true);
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
    closeTopOverlay,
    openModal,
    list,
    applyRemote,
    syncLocal,
  };
})();
