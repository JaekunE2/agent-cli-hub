// ---------- Hub Operations UX: Unified Event Inbox, Multi-Session Monitor & Compare, Layout Presets & Shortcuts ----------
'use strict';

(function () {
  const PRESETS = [
    { id: 'coding', label: '코딩 (터미널 + 채팅)', desc: '터미널과 채팅 창을 나란히 배치합니다.', panes: ['term', 'chat'], preview: false },
    { id: 'review', label: '리뷰 (채팅 + 미리보기)', desc: '채팅 창과 산출물·문서 미리보기에 집중합니다.', panes: ['chat'], preview: true },
    { id: 'terminal', label: '터미널 집중', desc: '전체 화면으로 CLI 터미널만 표시합니다.', panes: ['term'], preview: false },
    { id: 'monitor', label: '멀티 세션 관제', desc: '여러 활성 세션을 그리드로 동시에 감시합니다.', action: 'monitor' },
  ];

  function applyLayoutPreset(presetId) {
    const p = PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    if (p.action === 'monitor') {
      openMultiMonitor();
      return;
    }
    if (window.ACH_DOCK?.saveDockOpen) {
      window.ACH_DOCK.saveDockOpen('term', p.panes);
    }
    if (state.sel?.kind === 'term' && typeof select === 'function') {
      const targetTab = p.panes.length > 1 ? 'split' : (p.panes[0] === 'chat' ? 'chat' : 'screen');
      select(state.sel, targetTab);
    }
    if (p.preview) {
      setTimeout(() => {
        const pvBtn = document.querySelector('[data-pv-side="preview"]');
        if (pvBtn && !pvBtn.classList.contains('on')) pvBtn.click();
      }, 220);
    }
    toast(`레이아웃 전환됨: ${p.label}`);
  }

  function collectInboxEvents() {
    const events = [];
    for (const t of (state.terms || [])) {
      if (t.exited !== null) continue;
      const reason = typeof sideAttentionReason === 'function' ? sideAttentionReason(t) : '';
      if (reason) {
        events.push({
          key: `reply:${t.id}:${reason}`,
          cat: 'reply',
          severity: 'warn',
          title: typeof termLabel === 'function' ? termLabel(t) : `t:${t.id}`,
          reason,
          dismissible: false,
          onOpen: () => select({ kind: 'term', id: t.id }, 'screen'),
        });
      }
    }
    if (typeof chatSendRecovery !== 'undefined') {
      for (const [key, rec] of chatSendRecovery) {
        if (!rec?.error || key === 'console:null') continue;
        const term = (state.terms || []).find(t => `term:${t.id}` === key);
        const recent = !key.includes(':') && typeof recentSession === 'function' ? recentSession(key) : null;
        const consoleItem = (state.consoles || []).find(c => `console:${c.id}` === key);
        if (!term && !recent && !consoleItem) continue;
        const label = term && typeof termLabel === 'function' ? termLabel(term)
          : recent && typeof sessionLabel === 'function' ? sessionLabel(recent)
          : consoleItem && typeof consoleLabel === 'function' ? consoleLabel(consoleItem)
          : key;
        events.push({
          key: `send-error:${key}`,
          cat: 'error',
          severity: 'danger',
          title: label,
          reason: rec.uncertain ? '전달 여부 확인 필요' : '메시지 전송 실패',
          dismissible: true,
          onDismiss: () => {
            chatSendRecovery.delete(key);
            if (typeof renderSide === 'function') renderSide();
          },
          onOpen: () => {
            const sp = key.indexOf(':');
            if (sp > 0) select({ kind: key.slice(0, sp), id: key.slice(sp + 1) }, 'chat');
            else select({ kind: 'recent', id: key }, 'chat');
          },
        });
      }
    }
    for (const item of (state.attention || [])) {
      if (window.isAttentionAcked?.(item)) continue;
      events.push({
        key: `attention:${item.kind}:${item.id}:${item.task || ''}:${item.at ?? ''}:${item.reason || ''}`,
        cat: 'error',
        severity: 'danger',
        title: item.title || `${item.kind}:${item.id}`,
        reason: item.reason || '확인 필요',
        rawAttention: item,
        dismissible: true,
        onOpen: () => {
          window.acknowledgeAttention?.(item);
          if (typeof renderSide === 'function') renderSide();
          select({ kind: item.kind, id: item.id, at: item.at, task: item.task, version: item.version }, item.kind === 'recent' ? 'chat' : '');
        },
      });
    }
    const accounts = state.usage?.accounts || [];
    for (const a of accounts) {
      const w5 = Number(a.fiveHour?.pct ?? a.fiveHourPct ?? -1);
      const ww = Number(a.weekly?.pct ?? a.weeklyPct ?? -1);
      const worst = Math.max(w5, ww);
      if (worst >= 90) {
        events.push({
          key: `quota:${a.id || a.email || a.label}`,
          cat: 'quota',
          severity: 'warn',
          title: a.label || a.email || a.id || 'AI 계정',
          reason: `한도 경고 (${Math.round(worst)}% 사용)`,
          dismissible: false,
          onOpen: () => select({ kind: 'usage' }),
        });
      }
    }
    return events;
  }

  let previousInboxKeys = null;
  let bellMotion;
  let badgeMotion;
  function syncInboxBadge() {
    const btn = document.getElementById('btnEventInbox');
    if (!btn) return;
    const events = collectInboxEvents();
    const keys = new Set(events.map(event => event.key));
    const hasNew = booted && previousInboxKeys && [...keys].some(key => !previousInboxKeys.has(key));
    previousInboxKeys = booted ? keys : null;
    const count = events.length;
    let badge = btn.querySelector('.ops-inbox-dot');
    if (count > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'ops-inbox-dot';
        btn.appendChild(badge);
      }
      const label = count > 9 ? '9+' : String(count);
      if (badge.textContent !== label) badge.textContent = label;
    } else if (badge) {
      badge.remove();
    }
    if (!hasNew || document.hidden || !badge?.isConnected || !btn.getClientRects().length) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const easing = getComputedStyle(btn).getPropertyValue('--ease-out').trim() || 'ease-out';
    if (!reduceMotion && bellMotion?.playState !== 'running') {
      bellMotion = btn.querySelector('svg')?.animate(
        [0, -12, 9, -5, 0].map(angle => ({ transform: `rotate(${angle}deg)` })),
        { duration: 260, easing },
      );
    }
    if (badgeMotion?.playState !== 'running') {
      badgeMotion = badge.animate(reduceMotion ? [{ opacity: 0.72 }, { opacity: 1 }]
        : [1, 1.15, 1].map(scale => ({ transform: `scale(${scale})` })), { duration: 180, easing });
    }
  }

  function openEventInbox() {
    let filter = 'all';
    const drw = openDrawer({
      title: '통합 이벤트 인박스',
      width: 560,
      bodyHTML: '<div id="hubEventInboxHost"></div>',
    });
    const host = drw?.querySelector?.('#hubEventInboxHost') || document.getElementById('hubEventInboxHost');
    if (!host) return;

    const render = () => {
      if (!host.isConnected) return;
      const all = collectInboxEvents();
      const shown = filter === 'all' ? all : all.filter((e) => e.cat === filter);
      const dismissible = all.filter((e) => e.dismissible);
      host.innerHTML = `<div class="ops-stack">
        <div class="ops-toolbar">
          <div class="seg" role="tablist">
            <button type="button" role="tab" class="${filter === 'all' ? 'on' : ''}" data-ib-f="all">전체 <span class="seg-cnt">${all.length}</span></button>
            <button type="button" role="tab" class="${filter === 'reply' ? 'on' : ''}" data-ib-f="reply">응답 필요 <span class="seg-cnt">${all.filter((e) => e.cat === 'reply').length}</span></button>
            <button type="button" role="tab" class="${filter === 'error' ? 'on' : ''}" data-ib-f="error">실패·확인 <span class="seg-cnt">${all.filter((e) => e.cat === 'error').length}</span></button>
            <button type="button" role="tab" class="${filter === 'quota' ? 'on' : ''}" data-ib-f="quota">한도 경고 <span class="seg-cnt">${all.filter((e) => e.cat === 'quota').length}</span></button>
          </div>
          <div class="row" style="gap:6px">
            <button type="button" class="ghost btn-sm" data-ib-webhooks>웹훅 설정</button>
            <button type="button" class="btn-sm" data-ib-ack-all ${dismissible.length ? '' : 'disabled'}>모두 확인 처리</button>
          </div>
        </div>
        <div class="ops-list">
          ${shown.length ? shown.map((ev, i) => `<div class="ops-row">
            <button type="button" class="ops-row-main" data-ib-open="${i}">
              <span class="badge ${ev.severity === 'danger' ? 'lim' : 'warn'}">${esc(ev.reason)}</span>
              <strong class="ops-row-title">${esc(ev.title)}</strong>
            </button>
            ${ev.dismissible ? `<button type="button" class="ghost btn-sm" data-ib-ack="${i}" title="확인 완료 처리">확인</button>` : ''}
          </div>`).join('') : '<div class="empty">표시할 이벤트가 없습니다. 모든 세션이 안정적입니다.</div>'}
        </div>
      </div>`;

      host.onclick = (e) => {
        if (e.target.closest('[data-ib-webhooks]')) { drw?.close?.(); return openWebhookSettings(); }
        const fBtn = e.target.closest('[data-ib-f]');
        if (fBtn) { filter = fBtn.dataset.ibF; return render(); }
        if (e.target.closest('[data-ib-ack-all]')) {
          for (const ev of dismissible) {
            if (ev.rawAttention) window.acknowledgeAttention?.(ev.rawAttention);
            ev.onDismiss?.();
          }
          if (typeof renderSide === 'function') renderSide();
          syncInboxBadge();
          toast(`${dismissible.length}개 항목을 확인 처리했습니다`);
          return render();
        }
        const ackBtn = e.target.closest('[data-ib-ack]');
        if (ackBtn) {
          const ev = shown[Number(ackBtn.dataset.ibAck)];
          if (ev?.dismissible) {
            if (ev.rawAttention) window.acknowledgeAttention?.(ev.rawAttention);
            ev.onDismiss?.();
            if (typeof renderSide === 'function') renderSide();
            syncInboxBadge();
          }
          return render();
        }
        const openBtn = e.target.closest('[data-ib-open]');
        if (openBtn) {
          const ev = shown[Number(openBtn.dataset.ibOpen)];
          if (ev?.onOpen) {
            drw.close();
            ev.onOpen();
            syncInboxBadge();
          }
        }
      };
    };
    render();
  }

  function openMultiMonitor() {
    const runningTerms = () => (state.terms || []).filter((t) => t.exited === null);
    let selectedIds = runningTerms().slice(0, 4).map((t) => String(t.id));
    let tab = 'grid', draft = '', sending = false;
    let pollTimer = null;

    const drw = openDrawer({
      title: '멀티 세션 관제 & 병렬 비교',
      width: 980, focus: true,
      bodyHTML: '<div id="hubMultiMonitorHost"></div>',
      onClose: () => { if (pollTimer) clearInterval(pollTimer); },
    });
    const host = drw?.querySelector?.('#hubMultiMonitorHost') || document.getElementById('hubMultiMonitorHost');
    if (!host) return;

    const refreshScreens = async () => {
      if (!host.isConnected || tab !== 'grid') return;
      const cards = [...host.querySelectorAll('[data-mm-screen]')];
      await Promise.all(cards.map(async (pre) => {
        const tid = pre.dataset.mmScreen;
        try {
          const r = await api(`/api/term/read?id=${encodeURIComponent(tid)}&lines=14`, { requireOk: true });
          if (!pre.isConnected) return;
          const lines = Array.isArray(r?.lines) ? r.lines.join('\n').trim() : '';
          pre.textContent = lines || '(출력 대기 중)';
          pre.scrollTop = pre.scrollHeight;
        } catch (error) { pre.textContent = `화면을 읽을 수 없습니다. ${error.message}`; }
      }));
    };

    const render = () => {
      if (!host.isConnected) { if (pollTimer) clearInterval(pollTimer); return; }
      const terms = runningTerms();
      selectedIds = selectedIds.filter((id) => terms.some((t) => String(t.id) === id));
      draft = host.querySelector('#mmComparePrompt')?.value ?? draft;

      const pickerHtml = `<div class="ops-chips">
        ${terms.map((t) => {
          const id = String(t.id);
          const on = selectedIds.includes(id);
          const st = typeof termStatusMeta === 'function' ? termStatusMeta(t)?.shortLabel : '';
          return `<button type="button" class="btn-sm${on ? ' primary' : ' ghost'}" data-mm-toggle="${esc(id)}">
            ${esc(typeof termLabel === 'function' ? termLabel(t) : `t:${id}`)}${st ? ` · ${esc(st)}` : ''}
          </button>`;
        }).join('') || '<div class="ums">실행 중인 터미널 세션이 없습니다.</div>'}
      </div>`;

      const selectedTerms = terms.filter((t) => selectedIds.includes(String(t.id)));
      const gridHtml = `<div class="ops-mon-grid">
        ${selectedTerms.map((t) => {
          const st = typeof termStatusMeta === 'function' ? termStatusMeta(t) : { state: 'idle', shortLabel: '대기' };
          return `<div class="ops-mon-card">
            <div class="ops-mon-hd">
              <div class="row" style="gap:6px;min-width:0;flex:1">
                <span class="dot ${esc(st.dot || 'idle')}"></span>
                <strong class="ops-row-title">${esc(typeof termLabel === 'function' ? termLabel(t) : `t:${t.id}`)}</strong>
                <span class="badge">${esc(st.shortLabel || '대기')}</span>
              </div>
              <div class="row" style="gap:4px">
                <button type="button" class="ghost btn-sm" data-mm-esc="${esc(t.id)}" title="Esc 전송">Esc</button>
                <button type="button" class="btn-sm" data-mm-open="${esc(t.id)}">열기</button>
              </div>
            </div>
            <pre class="ops-mon-pre" data-mm-screen="${esc(t.id)}">불러오는 중…</pre>
          </div>`;
        }).join('') || '<div class="empty">위에서 감시할 세션을 최대 4개 선택하세요.</div>'}
      </div>`;

      const compareHtml = `<div class="ops-stack">
        <div class="ums" style="margin:0">위에서 선택한 ${selectedTerms.length}개 세션(예: Claude · Codex · AGY)에 동일한 프롬프트를 병렬 전송해 결과를 비교합니다.</div>
        <textarea id="mmComparePrompt" aria-label="병렬 비교 프롬프트" rows="4" placeholder="선택한 모든 세션에 동시에 보낼 프롬프트를 입력하세요…"></textarea>
        <div class="row" style="justify-content:flex-end;gap:8px">
          <button type="button" class="primary" data-mm-broadcast ${selectedTerms.length ? '' : 'disabled'}>선택 세션 ${selectedTerms.length}곳에 동시 전송</button>
        </div>
        <div id="mmBroadcastStatus" class="ums" role="status"></div>
      </div>`;

      host.innerHTML = `<div class="ops-stack">
        <div class="ops-toolbar">
          <div class="seg" role="tablist">
            <button type="button" role="tab" class="${tab === 'grid' ? 'on' : ''}" data-mm-tab="grid">실시간 관제 그리드</button>
            <button type="button" role="tab" class="${tab === 'compare' ? 'on' : ''}" data-mm-tab="compare">병렬 비교 전송</button>
          </div>
          ${tab === 'grid' ? '<button type="button" class="btn-sm" data-mm-refresh>화면 새로고침</button>' : ''}
        </div>
        ${pickerHtml}
        ${tab === 'grid' ? gridHtml : compareHtml}
      </div>`;

      const input = host.querySelector('#mmComparePrompt');
      if (input) input.value = draft;
      host.onclick = async (e) => {
        if (sending) return;
        const tabBtn = e.target.closest('[data-mm-tab]');
        if (tabBtn) { tab = tabBtn.dataset.mmTab; return render(); }
        if (e.target.closest('[data-mm-refresh]')) return refreshScreens();
        const tog = e.target.closest('[data-mm-toggle]');
        if (tog) {
          const id = tog.dataset.mmToggle;
          if (selectedIds.includes(id)) selectedIds = selectedIds.filter((x) => x !== id);
          else if (selectedIds.length < 4) selectedIds = [...selectedIds, id];
          else toast('관제 그리드는 최대 4개까지 선택할 수 있습니다.');
          return render();
        }
        const openBtn = e.target.closest('[data-mm-open]');
        if (openBtn) {
          drw.close();
          return select({ kind: 'term', id: openBtn.dataset.mmOpen }, 'split');
        }
        const escBtn = e.target.closest('[data-mm-esc]');
        if (escBtn) {
          const id = escBtn.dataset.mmEsc;
          escBtn.disabled = true;
          try {
            await sendTerminalAction('/api/term/send', { id, keys: ['esc'], expectedStartedAt: terms.find(t => String(t.id) === id)?.startedAt });
            toast(`t:${id}에 Esc를 전송했습니다`);
          } catch (error) { toast(error.message, 5000, 'danger'); }
          finally { escBtn.disabled = false; }
          return;
        }
        if (e.target.closest('[data-mm-broadcast]')) {
          const prompt = host.querySelector('#mmComparePrompt')?.value?.trim() || '';
          if (!prompt) return toast('전송할 프롬프트를 입력하세요.');
          const statusEl = host.querySelector('#mmBroadcastStatus');
          sending = true;
          input.readOnly = true;
          host.querySelector('[data-mm-broadcast]').disabled = true;
          statusEl.textContent = `${selectedTerms.length}개 세션에 병렬 전송 중…`;
          const results = await Promise.allSettled(selectedTerms.map(t =>
            sendTerminalAction('/api/term/send', { id: t.id, expectedStartedAt: t.startedAt, text: prompt, submit: true, clearDraft: true })
          ));
          sending = false;
          const failed = selectedTerms.filter((_, i) => results[i].status === 'rejected');
          if (failed.length) {
            selectedIds = failed.map(t => String(t.id));
            render();
            const errors = results.flatMap((r, i) => r.status === 'rejected' ? [`t:${selectedTerms[i].id} · ${r.reason.message}`] : []);
            const status = host.querySelector('#mmBroadcastStatus');
            if (status) status.textContent = '접수를 확인하지 못한 세션만 선택했습니다. 재전송 전에 대화를 확인하세요. ' + errors.join(' / ');
            return;
          }
          toast(`병렬 전송 완료 (${selectedTerms.length}개 세션)`);
          input.value = '';
          tab = 'grid';
          render();
        }
      };

      if (tab === 'grid') refreshScreens();
    };

    render();
    pollTimer = setInterval(refreshScreens, 2200);
  }

  function openShortcutsModal() {
    const shortcuts = [
      ['Ctrl + K', '커맨드 팔레트 (빠른 이동 · 전체 대화 검색)'],
      ['Ctrl + P', '파일 빠른 열기'],
      ['Ctrl + Shift + 1 ~ 4', '홈 / 일정 / 설정 / Apps 이동'],
      ['Alt + 1 ~ 9 (앱: Ctrl + 1 ~ 9)', '★ 즐겨찾기 1~9번 바로 열기'],
      ['Ctrl/Alt + Shift + ↑ / ↓', '사이드바의 이전 / 다음 세션으로 이동'],
      ['Alt + J', 'TUI 터미널 ⇄ GUI 채팅 창 즉시 전환'],
      ['Alt + O', '오른쪽 산출물 패널 열기 / 닫기'],
      ['Ctrl + B', '사이드바 접기 / 펼치기'],
      ['Ctrl + Shift + I', '통합 이벤트 인박스 열기'],
      ['Ctrl + Shift + M', '멀티 세션 관제 & 병렬 비교 열기'],
      ['Ctrl + Shift + F', '워크스페이스 코드 전체 검색 · 편집기 열기'],
      ['Ctrl + S (편집기)', '코드 워크스페이스 파일 저장'],
      ['Ctrl + 휠 (이미지)', '미리보기 이미지 커서 중심 확대/축소 (최대 1000%)'],
      ['?', '키보드 단축키 및 레이아웃 프리셋 가이드'],
    ];
    const drw = openDrawer({
      title: '단축키 & 레이아웃 프리셋',
      width: 520,
      bodyHTML: `<div class="ops-stack">
        <div class="pg-card">
          <h4>워크스페이스 레이아웃 프리셋</h4>
          <div class="ops-preset-grid">
            ${PRESETS.map((p) => `<button type="button" class="ops-preset-btn" data-ops-preset="${esc(p.id)}">
              <strong>${esc(p.label)}</strong>
              <span class="ums">${esc(p.desc)}</span>
            </button>`).join('')}
          </div>
        </div>
        <div class="pg-card">
          <h4>키보드 단축키</h4>
          <div class="ops-kbd-list">
            ${shortcuts.map(([k, desc]) => `<div class="ops-kbd-row"><kbd class="snav-kbd">${esc(k)}</kbd><span>${esc(desc)}</span></div>`).join('')}
          </div>
        </div>
      </div>`,
    });
    drw?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ops-preset]');
      if (!btn) return;
      drw.close();
      applyLayoutPreset(btn.dataset.opsPreset);
    });
  }

  // Global keyboard bindings
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    const inEditable = tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable || document.activeElement?.closest?.('.xterm');
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      openEventInbox();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      openMultiMonitor();
      return;
    }
    if (!inEditable && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
      e.preventDefault();
      openShortcutsModal();
    }
  });

  let _chbookCfgCache = null;
  function preloadChbookConfig() {
    api('/api/chbook/config').then((cfg) => { _chbookCfgCache = cfg || null; }).catch(() => {});
  }
  setTimeout(preloadChbookConfig, 800);

  async function openCHBookWeb() {
    // Open synchronously using cached launchUrl so browser popup-blocker never blocks it
    if (_chbookCfgCache?.launchUrl && String(_chbookCfgCache?.displayName || '').trim()) {
      const win = window.open(_chbookCfgCache.launchUrl, '_blank', 'noopener,noreferrer');
      preloadChbookConfig();
      if (win) return;
    }
    try {
      const cfg = await api('/api/chbook/config');
      _chbookCfgCache = cfg || null;
      const hasName = !!String(cfg?.displayName || '').trim();
      if (cfg?.launchUrl && hasName) {
        const win = window.open(cfg.launchUrl, '_blank', 'noopener,noreferrer');
        if (!win) {
          openDrawer({
            title: 'CHBook 열기',
            width: 380,
            bodyHTML: `<div style="display:flex;flex-direction:column;gap:10px">
              <p class="ums" style="margin:0">브라우저 팝업 차단으로 자동 열기가 막혔습니다. 아래 버튼을 눌러 CHBook을 열어주세요.</p>
              <a class="btnlike primary" href="${esc(cfg.launchUrl)}" target="_blank" rel="noopener noreferrer" style="justify-content:center">CHBook 새 창으로 열기 ↗</a>
            </div>`,
          });
        }
        return;
      }
      const d = openDrawer({
        title: 'CHBook 접속 명칭 설정',
        width: 420,
        focus: true,
        bodyHTML: `<form id="chbQuickForm" style="display:flex;flex-direction:column;gap:10px">
          <p class="ums" style="margin:0">CHBook에서 사용할 접속 명칭을 한 번만 설정하면 자동 발급된 ID로 바로 접속됩니다. (봇 참여 시 자동으로 <code>(bot)</code> 표기)</p>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">접속 명칭 (필수)
            <input id="chbQuickName" type="text" required placeholder="예: 재근" value="${esc(cfg?.displayName || '')}">
          </label>
          <div class="row" style="justify-content:flex-end;gap:8px;margin-top:4px">
            <button type="button" data-drw-close>취소</button>
            <button type="submit" class="primary">저장 후 바로 열기</button>
          </div>
        </form>`,
      });
      const form = d?.querySelector?.('#chbQuickForm') || document.getElementById('chbQuickForm');
      if (form) {
        form.onsubmit = async (ev) => {
          ev.preventDefault();
          const displayName = form.querySelector('#chbQuickName')?.value.trim() || '';
          if (!displayName) return;
          const saved = await api('/api/chbook/config', { method: 'POST', requireOk: true, body: { displayName } });
          _chbookCfgCache = saved || null;
          api('/api/vault/sync', { method: 'POST', body: { clis: ['claude', 'codex', 'agy'], refreshBundled: true } }).catch(() => {});
          d.close();
          if (saved?.launchUrl) window.open(saved.launchUrl, '_blank', 'noopener,noreferrer');
          else toast('접속 명칭을 저장했습니다');
        };
      }
    } catch (err) {
      toast(err.message || 'CHBook을 열 수 없습니다', 5000, 'danger');
    }
  }

  function mountDotsFloat() {
    if (window.__dotsFloatMounted || document.getElementById('dotsFloat')) return;
    window.__dotsFloatMounted = true;
    api('/api/dots/status').then((st) => {
      const cliReady = !!st?.steps?.[1]?.done;
      const hasAuth = Array.isArray(st?.accounts) && st.accounts.some((a) => a.hasAuth);
      if (!cliReady || !hasAuth) return;
      if (localStorage.getItem('dots.float') === 'off') return;
      if (document.getElementById('dotsFloat')) return;
      const css = document.createElement('style');
      css.textContent = '#dotsFloat{position:fixed;right:18px;bottom:76px;z-index:60;font-family:inherit}'
        + '#dotsFloat .df-fab{width:48px;height:48px;border-radius:50%;border:1px solid var(--line,#444);background:var(--panel,#17181c);color:var(--accent,#6c8cff);box-shadow:0 8px 24px rgba(0,0,0,.3);cursor:grab;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;touch-action:none;user-select:none}'
        + '#dotsFloat .df-fab:hover{border-color:var(--accent,#6c8cff)}'
        + '#dotsFloat .df-panel{position:absolute;right:0;bottom:58px;width:min(440px,calc(100vw - 24px));height:min(600px,calc(100vh - 110px));display:flex;flex-direction:column;background:var(--panel,#17181c);border:1px solid var(--line-strong,#444);border-radius:16px;box-shadow:0 16px 40px rgba(0,0,0,.38);overflow:hidden;transition:width .18s ease}'
        + '#dotsFloat.df-expanded .df-panel{width:min(740px,calc(100vw - 260px))}'
        + '@media (max-width:960px){#dotsFloat.df-expanded .df-panel{width:calc(100vw - 24px)}}'
        + '@media (max-width:640px){#dotsFloat{right:12px;bottom:78px}#dotsFloat .df-fab{width:44px;height:44px;font-size:12px}#dotsFloat .df-panel,#dotsFloat.df-expanded .df-panel{position:fixed;left:8px!important;right:8px!important;top:56px!important;bottom:72px!important;width:auto!important;height:auto!important}}'
        + '@media (max-width:760px){body.dots-float-open .pkf-fab,body.dots-float-open #dotsFloat .df-fab{opacity:0!important;pointer-events:none!important}#dotsFloat .df-panel{z-index:68}}'
        + '#dotsFloat.df-left .df-panel{right:auto;left:0}#dotsFloat.df-top .df-panel{bottom:auto;top:58px}'
        + '#dotsFloat .df-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-bottom:1px solid var(--line,#333);font-size:13px}'
        + '#dotsFloat iframe{flex:1;width:100%;border:0;background:var(--bg,#0f1115)}';
      document.head.appendChild(css);
      const wrap = document.createElement('div');
      wrap.id = 'dotsFloat';
      wrap.innerHTML = `<div class="df-panel" hidden>
        <div class="df-hd"><b>● ChatGPT Dots</b><div class="row" style="gap:4px"><button type="button" class="ghost btn-sm" data-df-full="1">전체 화면 ↗</button><button type="button" class="ghost btn-sm" data-df-close="1" aria-label="닫기">✕</button></div></div>
        <iframe data-df-frame="1"></iframe>
      </div>
      <button type="button" class="df-fab" aria-label="ChatGPT Dots 열기" title="ChatGPT Dots 빠른 대화 · 작업 전달 (드래그로 위치 변경)">Dot</button>`;
      document.body.appendChild(wrap);
      const fab = wrap.querySelector('.df-fab');
      const panel = wrap.querySelector('.df-panel');
      const frame = wrap.querySelector('[data-df-frame]');
      const postSideToFrame = () => {
        try {
          const side = wrap.classList.contains('df-left') ? 'right' : 'left';
          frame.contentWindow?.postMessage({ type: 'dots:float-side', side }, location.origin);
        } catch {}
      };
      const syncPanelDir = () => {
        const r = wrap.getBoundingClientRect();
        wrap.classList.toggle('df-left', r.left + r.width / 2 < window.innerWidth / 2);
        wrap.classList.toggle('df-top', r.top + r.height / 2 < window.innerHeight / 2);
        postSideToFrame();
      };
      frame.addEventListener('load', postSideToFrame);
      window.addEventListener('message', (ev) => {
        if (ev.origin !== location.origin || ev.source !== frame.contentWindow) return;
        if (ev.data?.type === 'dots:insights-toggle') {
          wrap.classList.toggle('df-expanded', !!ev.data.open);
        }
      });
      const applyPos = (x, y) => {
        const cx = Math.max(8, Math.min(window.innerWidth - 56, x));
        const cy = Math.max(8, Math.min(window.innerHeight - 56, y));
        wrap.style.left = `${cx}px`;
        wrap.style.top = `${cy}px`;
        wrap.style.right = 'auto';
        wrap.style.bottom = 'auto';
        syncPanelDir();
      };
      try {
        const saved = JSON.parse(localStorage.getItem('dots.float.pos') || 'null');
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) applyPos(saved.x, saved.y);
      } catch {}
      syncPanelDir();
      window.addEventListener('resize', () => {
        if (wrap.style.left && wrap.style.top) applyPos(parseFloat(wrap.style.left), parseFloat(wrap.style.top));
        else syncPanelDir();
      });
      let loaded = false;
      const syncFloatOpen = () => document.body.classList.toggle('dots-float-open', !panel.hidden);
      const toggle = () => {
        syncPanelDir();
        panel.hidden = !panel.hidden;
        syncFloatOpen();
        if (!panel.hidden && !loaded) {
          loaded = true;
          frame.src = `/api/dots/app?float=1&t=${encodeURIComponent(typeof TOKEN !== 'undefined' ? TOKEN : '')}`;
        }
      };
      // Drag support with persistent position
      let sx = 0, sy = 0, moved = false;
      fab.addEventListener('pointerdown', (ev) => {
        sx = ev.clientX; sy = ev.clientY; moved = false;
        const rect = wrap.getBoundingClientRect();
        const ox = ev.clientX - rect.left, oy = ev.clientY - rect.top;
        const onMove = (m) => {
          if (Math.hypot(m.clientX - sx, m.clientY - sy) > 5) moved = true;
          if (!moved) return;
          applyPos(m.clientX - ox, m.clientY - oy);
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          if (moved) {
            try { localStorage.setItem('dots.float.pos', JSON.stringify({ x: parseFloat(wrap.style.left), y: parseFloat(wrap.style.top) })); } catch {}
          } else {
            toggle();
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
      wrap.querySelector('[data-df-close]')?.addEventListener('click', () => { panel.hidden = true; syncFloatOpen(); });
      wrap.querySelector('[data-df-full]')?.addEventListener('click', () => { panel.hidden = true; syncFloatOpen(); select(window.HubPlugins?.views?.dots ? { kind: 'dots' } : { kind: 'apps', id: 'chatgpt-dots' }); });
      document.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && !panel.hidden) { panel.hidden = true; syncFloatOpen(); }
      });
    }).catch(() => {});
  }

  // Wire sidebar footer buttons once DOM is ready
  function wireOpsButtons() {
    document.getElementById('btnEventInbox')?.addEventListener('click', openEventInbox);
    document.getElementById('btnCHBook')?.addEventListener('click', openCHBookWeb);
    document.getElementById('btnMultiMonitor')?.addEventListener('click', openMultiMonitor);
    document.getElementById('btnShortcuts')?.addEventListener('click', openShortcutsModal);
    syncInboxBadge();
    setInterval(() => { if (!document.hidden) syncInboxBadge(); }, 3000);
    setTimeout(mountDotsFloat, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireOpsButtons);
  else wireOpsButtons();

  function openWebhookSettings() {
    const drw = openDrawer({
      title: '외부 알림 (Webhook) 설정',
      width: 560,
      focus: true,
      bodyHTML: `<div class="ops-stack" id="hubWebhookHost"><div class="empty">불러오는 중…</div></div>`,
    });
    const host = drw?.querySelector?.('#hubWebhookHost') || document.getElementById('hubWebhookHost');
    if (!host) return;
    const render = (cfg) => {
      const c = cfg?.configured || {};
      const field = (key, label, placeholder) => {
        const badge = c[key] ? '<span class="badge ok">연결됨</span>' : '<span class="badge">미설정</span>';
        const clr = c[key] ? `<button type="button" class="ghost btn-sm" data-wh-clear="${key}">해제</button>` : '';
        return `<div class="card" style="padding:10px 12px;display:flex;flex-direction:column;gap:6px">
          <div class="row" style="justify-content:space-between;align-items:center">
            <strong>${esc(label)}</strong>
            <div class="row" style="gap:6px;align-items:center">${badge}${clr}</div>
          </div>
          <input type="url" data-wh-in="${key}" placeholder="${esc(placeholder)}" autocomplete="off">
        </div>`;
      };
      host.innerHTML = `<p class="srow-meta" style="margin:0">작업 완료 · 승인 대기 · 오류 · GPU 이상 발생 시 외부 메신저로 알림과 허브 링크를 보냅니다. 기존 저장된 URL은 보안상 다시 표시되지 않으며, 새 URL을 입력하면 덮어씁니다.</p>
        <div class="card" style="padding:10px 12px;display:flex;flex-direction:column;gap:6px">
          <strong>허브 링크 기준 URL</strong>
          <input type="url" data-wh-in="hubUrl" value="${esc(cfg?.hubUrl || location.origin)}" placeholder="https://your-tailscale-host:7777" autocomplete="off">
        </div>
        ${field('telegram', 'Telegram Bot API', 'https://api.telegram.org/bot<TOKEN>/sendMessage')}
        <div class="card" style="padding:10px 12px;display:flex;flex-direction:column;gap:6px">
          <strong>Telegram Chat ID</strong>
          <input type="text" data-wh-in="telegramChatId" value="${esc(cfg?.telegramChatId || '')}" placeholder="예: 123456789" autocomplete="off">
        </div>
        ${field('dooray', 'Dooray Hook', 'https://hook.dooray.com/services/...')}
        ${field('slack', 'Slack Incoming Webhook', 'https://hooks.slack.com/services/...')}
        ${field('discord', 'Discord Webhook', 'https://discord.com/api/webhooks/...')}
        ${field('generic', '일반 HTTPS Webhook', 'https://example.com/webhook')}
        <div class="row" style="gap:8px;justify-content:flex-end;margin-top:4px">
          <button type="button" class="ghost" data-wh-test ${cfg?.enabled ? '' : 'disabled'}>테스트 발송</button>
          <button type="button" class="primary" data-wh-save>저장</button>
        </div>`;
    };
    const load = async () => {
      try {
        const r = await api('/api/webhooks', { requireOk: true });
        render(r.webhooks);
      } catch (e) {
        host.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
      }
    };
    host.onclick = async (e) => {
      const clr = e.target.closest('[data-wh-clear]');
      if (clr) {
        clr.disabled = true;
        try {
          const r = await api('/api/webhooks', { method: 'POST', requireOk: true, body: { [`clear_${clr.dataset.whClear}`]: true } });
          toast('웹훅 연결을 해제했습니다.');
          render(r.webhooks);
        } catch (err) { clr.disabled = false; toast(err.message, 4000, 'danger'); }
        return;
      }
      const saveBtn = e.target.closest('[data-wh-save]');
      if (saveBtn) {
        saveBtn.disabled = true;
        const body = {};
        host.querySelectorAll('[data-wh-in]').forEach((el) => {
          const k = el.dataset.whIn;
          if (k === 'hubUrl' || k === 'telegramChatId' || el.value.trim()) body[k] = el.value.trim();
        });
        try {
          const r = await api('/api/webhooks', { method: 'POST', requireOk: true, body });
          toast('웹훅 설정을 저장했습니다.');
          render(r.webhooks);
        } catch (err) { saveBtn.disabled = false; toast(err.message, 4000, 'danger'); }
        return;
      }
      const testBtn = e.target.closest('[data-wh-test]');
      if (testBtn) {
        testBtn.disabled = true;
        try {
          const r = await api('/api/webhooks/test', { method: 'POST', requireOk: false });
          if (r?.ok) toast('테스트 알림을 발송했습니다.');
          else toast(r?.error || '테스트 알림 발송에 실패했습니다.', 4000, 'danger');
        } catch (err) { toast(err.message, 4000, 'danger'); }
        finally { testBtn.disabled = false; }
      }
    };
    void load();
  }

  const ACTIVE_PIPELINE_STATUSES = new Set(['pending', 'waiting-turn', 'waiting_session', 'running']);
  const activePipelinesMap = (window.__hubActivePipelines instanceof Map)
    ? window.__hubActivePipelines
    : (window.__hubActivePipelines = new Map());

  function upsertPipelineState(p) {
    if (!p || !p.id) return;
    if (ACTIVE_PIPELINE_STATUSES.has(p.status)) activePipelinesMap.set(String(p.id), p);
    else activePipelinesMap.delete(String(p.id));
    window.dispatchEvent(new CustomEvent('hub:pipeline-change', { detail: p }));
  }

  function replacePipelineStates(list) {
    activePipelinesMap.clear();
    if (Array.isArray(list)) {
      for (const p of list) {
        if (p?.id && ACTIVE_PIPELINE_STATUSES.has(p.status)) activePipelinesMap.set(String(p.id), p);
      }
    }
    window.dispatchEvent(new CustomEvent('hub:pipeline-change', { detail: null }));
  }

  async function syncDelegationApprovals(ev = null) {
    if (ev?.type === 'pipeline' && ev.pipeline) {
      const p = ev.pipeline;
      upsertPipelineState(p);
      if (p.status === 'done') {
        toast(`@${p.agent} 후행 검토가 완료되었습니다`);
        document.querySelector('.chat-scroll')?._triggerPoll?.();
      } else if (p.status === 'error') {
        toast(`@${p.agent} 후행 검토 실패: ${p.error || '오류'}`, 5000, 'danger');
      } else if (p.status === 'cancelled') {
        toast(`@${p.agent} 후행 검토가 중단되었습니다`);
      }
    }
    let st;
    try { st = await api('/api/delegation/state'); } catch { return; }
    if (Array.isArray(st?.pipelines)) replacePipelineStates(st.pipelines);
    if (st?.config) window.__hubDelegationConfig = st.config;
    const list = Array.isArray(st?.approvals) ? st.approvals : [];
    let host = document.getElementById('delegationApprovalHost');
    if (!list.length) {
      host?.remove();
      return;
    }
    if (!host) {
      host = document.createElement('div');
      host.id = 'delegationApprovalHost';
      host.setAttribute('role', 'region');
      host.setAttribute('aria-label', 'AI 호출 승인 요청');
      host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:65;display:flex;flex-direction:column;gap:8px;width:min(380px,calc(100vw - 24px))';
      document.body.appendChild(host);
    }
    host.innerHTML = list.map((a) => `<div style="background:var(--popover);border:1px solid var(--line-strong);border-radius:var(--radius-lg);padding:12px 14px;box-shadow:var(--shadow-high);display:flex;flex-direction:column;gap:8px">
      <div class="row" style="justify-content:space-between;gap:6px;align-items:center">
        <div class="row" style="gap:6px;align-items:center">
          <span class="badge warn">승인 필요</span>
          <b style="font-size:13px">${esc(a.fromLabel || 'AI 세션')} → @${esc(a.agent)}</b>
        </div>
      </div>
      <div class="ums" style="margin:0;max-height:72px;overflow:auto;white-space:pre-wrap;word-break:break-word">${esc(a.question || '')}</div>
      <div class="row" style="justify-content:flex-end;gap:6px">
        <button type="button" class="btn-sm danger" data-del-dec="reject" data-del-id="${esc(a.id)}">거절</button>
        <button type="button" class="btn-sm primary" data-del-dec="approve" data-del-id="${esc(a.id)}">허용</button>
      </div>
    </div>`).join('');
    host.onclick = async (e) => {
      const btn = e.target.closest('[data-del-dec]');
      if (!btn) return;
      btn.disabled = true;
      const approved = btn.dataset.delDec === 'approve';
      try {
        await api('/api/delegation/approve', { method: 'POST', body: { id: btn.dataset.delId, approved } });
        toast(approved ? 'AI 호출을 허용했습니다' : 'AI 호출을 거절했습니다');
      } catch (err) { toast(err.message || '처리 실패', 4000, 'danger'); }
      void syncDelegationApprovals();
    };
  }

  window.HUB_OPS = {
    PRESETS,
    applyLayoutPreset,
    openEventInbox,
    openCHBookWeb,
    openMultiMonitor,
    openShortcutsModal,
    openWebhookSettings,
    syncInboxBadge,
    syncDelegationApprovals,
    upsertPipelineState,
  };
})();
