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
        events.push({
          cat: 'error',
          severity: 'danger',
          title: key,
          reason: rec.uncertain ? '전달 여부 확인 필요' : '메시지 전송 실패',
          dismissible: false,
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

  function syncInboxBadge() {
    const btn = document.getElementById('btnEventInbox');
    if (!btn) return;
    const count = collectInboxEvents().length;
    let badge = btn.querySelector('.ops-inbox-dot');
    if (count > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'ops-inbox-dot';
        btn.appendChild(badge);
      }
      badge.textContent = count > 9 ? '9+' : String(count);
    } else if (badge) {
      badge.remove();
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
          <button type="button" class="btn-sm" data-ib-ack-all ${dismissible.length ? '' : 'disabled'}>모두 확인 처리</button>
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
        const fBtn = e.target.closest('[data-ib-f]');
        if (fBtn) { filter = fBtn.dataset.ibF; return render(); }
        if (e.target.closest('[data-ib-ack-all]')) {
          for (const ev of dismissible) window.acknowledgeAttention?.(ev.rawAttention);
          if (typeof renderSide === 'function') renderSide();
          syncInboxBadge();
          toast(`${dismissible.length}개 항목을 확인 처리했습니다`);
          return render();
        }
        const ackBtn = e.target.closest('[data-ib-ack]');
        if (ackBtn) {
          const ev = shown[Number(ackBtn.dataset.ibAck)];
          if (ev?.rawAttention) {
            window.acknowledgeAttention?.(ev.rawAttention);
            if (typeof renderSide === 'function') renderSide();
            syncInboxBadge();
          }
          return render();
        }
        const openBtn = e.target.closest('[data-ib-open]');
        if (openBtn) {
          const ev = shown[Number(openBtn.dataset.ibOpen)];
          if (ev?.onOpen) {
            if (typeof closeDrawer === 'function') closeDrawer();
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
    let tab = 'grid';
    let pollTimer = null;

    const drw = openDrawer({
      title: '멀티 세션 관제 & 병렬 비교',
      width: 980,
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
          const r = await api(`/api/term/read?id=${encodeURIComponent(tid)}&n=14`);
          if (!pre.isConnected) return;
          const lines = Array.isArray(r?.lines) ? r.lines.join('\n').trim() : '';
          pre.textContent = lines || '(출력 대기 중)';
          pre.scrollTop = pre.scrollHeight;
        } catch {}
      }));
    };

    const render = () => {
      if (!host.isConnected) { if (pollTimer) clearInterval(pollTimer); return; }
      const terms = runningTerms();
      selectedIds = selectedIds.filter((id) => terms.some((t) => String(t.id) === id));
      if (!selectedIds.length && terms.length) selectedIds = terms.slice(0, 4).map((t) => String(t.id));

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
        <textarea id="mmComparePrompt" rows="4" placeholder="선택한 모든 세션에 동시에 보낼 프롬프트를 입력하세요…"></textarea>
        <div class="row" style="justify-content:flex-end;gap:8px">
          <button type="button" class="primary" data-mm-broadcast ${selectedTerms.length ? '' : 'disabled'}>선택 세션 ${selectedTerms.length}곳에 동시 전송</button>
        </div>
        <div id="mmBroadcastStatus" class="ums"></div>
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

      host.onclick = async (e) => {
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
          if (typeof closeDrawer === 'function') closeDrawer();
          return select({ kind: 'term', id: openBtn.dataset.mmOpen }, 'split');
        }
        const escBtn = e.target.closest('[data-mm-esc]');
        if (escBtn) {
          await api('/api/term/send', { method: 'POST', body: { id: escBtn.dataset.mmEsc, keys: ['esc'] } }).catch(() => {});
          toast(`t:${escBtn.dataset.mmEsc}에 Esc를 전송했습니다`);
          return;
        }
        if (e.target.closest('[data-mm-broadcast]')) {
          const prompt = host.querySelector('#mmComparePrompt')?.value?.trim() || '';
          if (!prompt) return toast('전송할 프롬프트를 입력하세요.');
          const statusEl = host.querySelector('#mmBroadcastStatus');
          if (statusEl) statusEl.textContent = `${selectedTerms.length}개 세션에 병렬 전송 중…`;
          const results = await Promise.allSettled(selectedTerms.map((t) =>
            api('/api/term/send', { method: 'POST', body: { id: t.id, text: prompt, submit: true, clearDraft: true } })
          ));
          const okCount = results.filter((r) => r.status === 'fulfilled' && r.value?.ok).length;
          if (statusEl) statusEl.textContent = `전송 완료: 성공 ${okCount}/${selectedTerms.length}개 세션`;
          toast(`병렬 전송 완료 (${okCount}/${selectedTerms.length} 성공)`);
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
      ['Alt + J', 'TUI 터미널 ⇄ GUI 채팅 창 즉시 전환'],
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
      if (typeof closeDrawer === 'function') closeDrawer();
      applyLayoutPreset(btn.dataset.opsPreset);
    });
  }

  function triggerContextHandoff({ term, sid, cwd } = {}) {
    if (typeof openSwitchModal === 'function') {
      openSwitchModal({
        sessionId: sid || '',
        termId: term?.id || '',
        cwd: cwd || term?.cwd || '',
        workHandoff: true,
      });
      return;
    }
    toast('세션 헤더의 계정 · CLI 전환 메뉴에서 이어가기를 시작할 수 있습니다.');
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

  // Wire sidebar footer buttons once DOM is ready
  function wireOpsButtons() {
    document.getElementById('btnEventInbox')?.addEventListener('click', openEventInbox);
    document.getElementById('btnMultiMonitor')?.addEventListener('click', openMultiMonitor);
    document.getElementById('btnShortcuts')?.addEventListener('click', openShortcutsModal);
    syncInboxBadge();
    setInterval(syncInboxBadge, 3000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireOpsButtons);
  else wireOpsButtons();

  window.HUB_OPS = {
    PRESETS,
    applyLayoutPreset,
    openEventInbox,
    openMultiMonitor,
    openShortcutsModal,
    triggerContextHandoff,
    syncInboxBadge,
  };
})();
