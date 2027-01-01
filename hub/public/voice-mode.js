// Hands-free chat voice input mode with optional auto-send and auto-return after agent replies.
'use strict';

(() => {
  const PREFS_KEY = 'ach-voice-prefs';
  const DEFAULT_PREFS = { autoSend: true, autoReturn: true };

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw);
      return {
        autoSend: typeof parsed?.autoSend === 'boolean' ? parsed.autoSend : DEFAULT_PREFS.autoSend,
        autoReturn: typeof parsed?.autoReturn === 'boolean' ? parsed.autoReturn : DEFAULT_PREFS.autoReturn,
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({
        autoSend: !!prefs.autoSend,
        autoReturn: !!prefs.autoReturn,
      }));
    } catch {}
  }

  window.__hubVoiceAutoReturn = window.__hubVoiceAutoReturn || null;

  function cancelHubVoiceAutoReturn() {
    window.__hubVoiceAutoReturn = null;
  }
  window.cancelHubVoiceAutoReturn = cancelHubVoiceAutoReturn;

  window.mountChatVoiceMode = function mountChatVoiceMode({
    barHost,
    repIn,
    sendReply,
    getTargetKey,
    isWorkBusy,
    uiLifetime,
    onNotify,
  } = {}) {
    const noopHandle = {
      onBusyChange() {},
      cancelAutoReturn: cancelHubVoiceAutoReturn,
      startListening() { return false; },
      stopListening() {},
      isListening: () => false,
      destroy() {},
    };
    if (!barHost) return noopHandle;
    const micBtn = barHost.querySelector('[data-chat-mic]');
    const micStatus = barHost.querySelector('[data-chat-mic-status]');
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!micBtn || !micStatus || !SR) {
      if (micBtn) micBtn.hidden = true;
      return noopHandle;
    }

    micBtn.hidden = false;
    micBtn.setAttribute('aria-pressed', 'false');
    micBtn.setAttribute('aria-label', '음성 입력 시작');

    let prefs = loadPrefs();
    let rec = null;
    let listening = false;
    let manualStop = false;
    let sessionInserted = false;
    let finalTranscript = '';
    let returnTimer = null;
    let destroyed = false;
    const signal = uiLifetime?.signal;

    const currentKey = () => {
      try { return String(getTargetKey?.() ?? ''); } catch { return ''; }
    };
    const busyNow = () => {
      try { return !!isWorkBusy?.(); } catch { return false; }
    };
    const notify = (msg, ms = 3500, tone) => {
      if (!msg) return;
      if (typeof onNotify === 'function') return onNotify(msg, ms, tone);
      if (typeof toast === 'function') toast(msg, ms, tone);
    };
    const safeAbort = (instance) => {
      if (!instance) return;
      try {
        if (typeof instance.abort === 'function') instance.abort();
        else if (typeof instance.stop === 'function') instance.stop();
      } catch {}
    };
    const safeStop = (instance) => {
      if (!instance) return;
      try {
        if (typeof instance.stop === 'function') instance.stop();
      } catch {}
    };

    const setMicVisual = (active) => {
      micBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      micBtn.setAttribute('aria-label', active ? '음성 입력 중지' : '음성 입력 시작');
      micBtn.classList.toggle('primary', active);
      micBtn.classList.toggle('ghost', !active);
    };

    const makeToggle = (labelText, checked, onChange) => {
      const label = document.createElement('label');
      label.style.cssText = 'display:inline-flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap;font-size:11px;color:var(--muted);user-select:none';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !!checked;
      input.style.cssText = 'width:auto;margin:0;accent-color:var(--accent)';
      input.addEventListener('change', () => onChange(input.checked));
      const text = document.createElement('span');
      text.textContent = labelText;
      label.append(input, text);
      return label;
    };

    const makeActionBtn = (labelText, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ghost btn-sm';
      btn.style.cssText = 'min-height:22px;height:22px;padding:0 7px;font-size:11px';
      btn.textContent = labelText;
      btn.addEventListener('click', onClick);
      return btn;
    };

    const hideStatus = () => {
      micStatus.hidden = true;
      micStatus.replaceChildren();
    };

    const renderStatus = (text, { showPrefs = false, showCancel = false, showRetry = false } = {}) => {
      if (!text && !showPrefs && !showCancel && !showRetry) return hideStatus();
      micStatus.hidden = false;
      micStatus.replaceChildren();
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;max-width:100%;min-width:0';
      const msg = document.createElement('span');
      msg.style.cssText = 'min-width:0;overflow-wrap:anywhere';
      msg.textContent = text;
      wrap.append(msg);
      if (showPrefs) {
        const toggles = document.createElement('span');
        toggles.style.cssText = 'display:inline-flex;align-items:center;flex-wrap:wrap;gap:8px;margin-inline-start:auto';
        toggles.append(
          makeToggle('자동 전송', prefs.autoSend, (v) => {
            prefs = { ...prefs, autoSend: v };
            savePrefs(prefs);
          }),
          makeToggle('완료 후 복귀', prefs.autoReturn, (v) => {
            prefs = { ...prefs, autoReturn: v };
            savePrefs(prefs);
            if (!v) {
              cancelHubVoiceAutoReturn();
              if (!listening) hideStatus();
            }
          }),
        );
        wrap.append(toggles);
      }
      if (showCancel) {
        wrap.append(makeActionBtn('취소', () => {
          cancelAutoReturn();
          hideStatus();
        }));
      }
      if (showRetry) {
        wrap.append(makeActionBtn('다시 듣기', () => {
          startListening();
        }));
      }
      micStatus.append(wrap);
    };

    const syncPendingScope = () => {
      const pending = window.__hubVoiceAutoReturn;
      if (!pending) return null;
      if (pending.key !== currentKey()) {
        cancelHubVoiceAutoReturn();
        return null;
      }
      return pending;
    };

    const renderArmedStatus = () => {
      const pending = syncPendingScope();
      if (!pending || listening || destroyed) return;
      renderStatus('⏳ 응답 완료 후 음성 자동 복귀 대기', { showPrefs: true, showCancel: true });
    };

    const cancelAutoReturn = () => {
      clearTimeout(returnTimer);
      returnTimer = null;
      cancelHubVoiceAutoReturn();
    };

    const insertFinalText = (chunk) => {
      const clean = String(chunk || '').trim();
      if (!clean || !repIn) return false;
      const cur = repIn.value;
      const sep = cur && !/\s$/.test(cur) ? ' ' : '';
      const pos = typeof repIn.selectionStart === 'number' ? repIn.selectionStart : cur.length;
      const end = typeof repIn.selectionEnd === 'number' ? repIn.selectionEnd : pos;
      const before = cur.slice(0, pos);
      const after = cur.slice(end);
      const insertSep = before && !/\s$/.test(before) ? ' ' : '';
      const insert = insertSep + clean;
      repIn.value = pos === cur.length && end === cur.length ? cur + sep + clean : before + insert + after;
      const nextPos = (before + insert).length;
      try { repIn.setSelectionRange(nextPos, nextPos); } catch {}
      repIn.dispatchEvent(new Event('input', { bubbles: true }));
      try { repIn.focus(); } catch {}
      return true;
    };

    const resetUi = (keepStatus = false) => {
      listening = false;
      rec = null;
      setMicVisual(false);
      if (!keepStatus) hideStatus();
    };

    const stopIfDetached = () => {
      if (destroyed || !barHost.isConnected) {
        if (rec) safeAbort(rec);
        resetUi(true);
        return true;
      }
      return false;
    };

    const startListening = () => {
      if (stopIfDetached()) return false;
      if (rec || listening || document.hidden) return false;
      cancelAutoReturn();
      const key = currentKey();
      manualStop = false;
      sessionInserted = false;
      finalTranscript = '';
      try {
        const instance = new SR();
        rec = instance;
        instance.lang = typeof uiLocale === 'function' ? uiLocale() : 'ko-KR';
        instance.interimResults = true;
        instance.continuous = false;

        instance.onstart = () => {
          if (stopIfDetached() || rec !== instance) return;
          listening = true;
          setMicVisual(true);
          window.hubMotion?.icon?.(micBtn, 'mic');
          renderStatus('🎙 듣는 중 · 마이크를 누르면 중지, Esc로 취소', { showPrefs: true });
        };

        instance.onresult = (ev) => {
          if (stopIfDetached() || manualStop || rec !== instance || currentKey() !== key) return;
          let interim = '';
          let finalTxt = '';
          const startIdx = typeof ev?.resultIndex === 'number' ? ev.resultIndex : 0;
          const results = ev?.results || [];
          for (let i = startIdx; i < results.length; i++) {
            const chunk = results[i]?.[0]?.transcript || '';
            if (results[i]?.isFinal) finalTxt += chunk;
            else interim += chunk;
          }
          if (interim) {
            renderStatus(`인식 중: ${interim}`, { showPrefs: true });
          }
          if (finalTxt.trim()) {
            if (insertFinalText(finalTxt)) {
              sessionInserted = true;
              finalTranscript = finalTranscript ? `${finalTranscript} ${finalTxt.trim()}` : finalTxt.trim();
            }
          }
        };

        instance.onerror = (ev) => {
          if (rec !== instance) return;
          const code = ev?.error || '';
          manualStop = true;
          cancelAutoReturn();
          if (code === 'not-allowed' || code === 'service-not-allowed') notify('마이크 권한이 필요합니다.', 4000, 'danger');
          else if (code === 'audio-capture') notify('사용 가능한 마이크를 찾을 수 없습니다.', 4000, 'danger');
          resetUi(false);
        };

        instance.onend = () => {
          if (rec !== instance) return;
          const canSend = !destroyed && barHost.isConnected && key === currentKey() && !manualStop
            && prefs.autoSend
            && sessionInserted
            && !!finalTranscript.trim()
            && !!repIn?.value?.trim()
            && typeof sendReply === 'function';
          const shouldArm = canSend && prefs.autoReturn;
          resetUi(shouldArm);
          if (!canSend) {
            if (!manualStop && syncPendingScope()) renderArmedStatus();
            return;
          }
          const pending = shouldArm ? {key, sending:true, sawBusy:busyNow()} : null;
          window.__hubVoiceAutoReturn = pending;
          if (pending) renderArmedStatus();
          Promise.resolve().then(() => {
            if (destroyed || !barHost.isConnected || currentKey() !== key || manualStop) return false;
            return sendReply();
          }).catch(() => false).then((result) => {
            if (!pending || window.__hubVoiceAutoReturn !== pending) return;
            pending.sending=false;
            if (result === false) {
              cancelAutoReturn();
              if (!destroyed && barHost.isConnected && !listening) hideStatus();
              return;
            }
            renderArmedStatus();
            attemptAutoReturn();
          });
        };

        instance.start();
        return true;
      } catch (err) {
        resetUi(true);
        renderStatus('음성 모드 복귀 대기 — 마이크를 누르세요', { showPrefs: true, showRetry: true });
        if (err?.name && err.name !== 'NotAllowedError' && err.name !== 'InvalidStateError') {
          notify(err?.message || '음성 입력을 시작할 수 없습니다.', 3500, 'danger');
        }
        return false;
      }
    };

    const stopListening = () => {
      manualStop = true;
      cancelAutoReturn();
      if (rec) {
        safeStop(rec);
      } else {
        resetUi(false);
      }
    };

    const attemptAutoReturn = () => {
      if (returnTimer !== null) return;
      if (destroyed || !barHost.isConnected || listening || manualStop) return;
      const pending = syncPendingScope();
      if (!pending) return;
      if (busyNow()) {
        pending.sawBusy = true;
        return;
      }
      if (!pending.sawBusy || pending.sending) return;
      if (document.hidden) return;
      returnTimer = setTimeout(() => {
        returnTimer = null;
        if (destroyed || !barHost.isConnected || listening || manualStop || document.hidden) return;
        const active = syncPendingScope();
        if (active !== pending || busyNow() || barHost.closest('[hidden]')) return;
        // Clear before calling start() so errors never cause retry loops.
        cancelHubVoiceAutoReturn();
        const started = startListening();
        if (!started && !destroyed && barHost.isConnected) {
          renderStatus('음성 모드 복귀 대기 — 마이크를 누르세요', { showPrefs: true, showRetry: true });
        }
      }, 150);
    };

    const onBusyChange = (busy) => {
      if (destroyed) return;
      const pending = syncPendingScope();
      if (!pending) return;
      if (busy) {
        pending.sawBusy = true;
        clearTimeout(returnTimer);
        returnTimer = null;
        return;
      }
      if (pending.sawBusy) attemptAutoReturn();
    };

    const onMicClick = () => {
      if (stopIfDetached()) return;
      if (rec) return stopListening();
      startListening();
    };

    const onEsc = (e) => {
      if (e.key !== 'Escape') return;
      if (rec) {
        manualStop = true;
        cancelAutoReturn();
        const instance=rec;
        resetUi(false);
        safeAbort(instance);
        return;
      }
      if (syncPendingScope()) {
        manualStop = true;
        cancelAutoReturn();
        hideStatus();
      }
    };

    const onTurnDone = (ev) => {
      const pending = syncPendingScope();
      const detail = ev?.detail;
      if (!pending || !pending.key || (detail?.key !== pending.key && detail?.sessionId !== pending.key)) return;
      if (detail.interrupted || detail.nextState === 'exited') {
        cancelAutoReturn();
        hideStatus();
        return;
      }
      pending.sawBusy=true;
      attemptAutoReturn();
    };

    const onDraft = () => {
      if (!listening && repIn.value.trim() && syncPendingScope()) {
        cancelAutoReturn();
        hideStatus();
      }
    };

    const onVisibility = () => {
      if (!document.hidden && syncPendingScope() && !busyNow()) {
        attemptAutoReturn();
      }
    };

    const destroy = () => {
      if (destroyed) return;
      destroyed = true;
      clearTimeout(returnTimer);
      returnTimer = null;
      const instance=rec;
      listening = false;
      rec = null;
      safeAbort(instance);
      if (!signal) {
        micBtn.removeEventListener('click', onMicClick);
        repIn?.removeEventListener('input', onDraft);
        document.removeEventListener('keydown', onEsc);
        window.removeEventListener('hub:turn-done', onTurnDone);
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };

    const listenerOpts = signal ? { signal } : undefined;
    micBtn.addEventListener('click', onMicClick, listenerOpts);
    repIn?.addEventListener('input', onDraft, listenerOpts);
    document.addEventListener('keydown', onEsc, listenerOpts);
    window.addEventListener('hub:turn-done', onTurnDone, listenerOpts);
    document.addEventListener('visibilitychange', onVisibility, listenerOpts);
    signal?.addEventListener('abort', destroy, { once: true });

    // Preserve armed state when tab re-mounts on the same session; cancel if switched.
    const existingPending = syncPendingScope();
    if (existingPending) {
      if (busyNow()) existingPending.sawBusy = true;
      renderArmedStatus();
      if (!busyNow() && existingPending.sawBusy && !document.hidden) {
        attemptAutoReturn();
      }
    }

    return {
      onBusyChange,
      cancelAutoReturn,
      startListening,
      stopListening,
      isListening: () => listening,
      destroy,
    };
  };
})();
