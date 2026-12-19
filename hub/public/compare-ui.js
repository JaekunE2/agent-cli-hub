// ---------- Multi-Session Simultaneous Broadcast & Side-by-Side Compare UI ----------
'use strict';

(function () {
  function liveTerms() {
    return (typeof state !== 'undefined' && Array.isArray(state?.terms) ? state.terms : [])
      .filter((t) => t && t.exited === null && ['claude', 'codex', 'agy'].includes(t.agent || ''));
  }

  function defaultCheckedIds(terms) {
    const picked = [];
    const seenAgents = new Set();
    for (const t of terms) {
      if (picked.length >= 3) break;
      if (!seenAgents.has(t.agent)) {
        seenAgents.add(t.agent);
        picked.push(String(t.id));
      }
    }
    if (picked.length < 2) {
      for (const t of terms) {
        if (picked.length >= 2) break;
        const id = String(t.id);
        if (!picked.includes(id)) picked.push(id);
      }
    }
    return new Set(picked);
  }

  async function fetchLatestReply(term) {
    if (term?.sessionId) {
      try {
        const d = await api(`/api/transcript?id=${encodeURIComponent(term.sessionId)}&limit=10`);
        const msgs = Array.isArray(d?.messages) ? d.messages : [];
        const asst = [...msgs].reverse().find((m) => m && m.role === 'assistant' && String(m.text || '').trim());
        if (asst) return String(asst.text).slice(-3500);
      } catch {}
    }
    try {
      const r = await api(`/api/term/read?id=${encodeURIComponent(term.id)}&lines=35`);
      return String(r?.screen || r?.text || '').slice(-2500);
    } catch { return ''; }
  }

  async function openCompareDrawer() {
    const terms = liveTerms();
    if (!terms.length) {
      toast('비교할 실행 중인 에이전트 세션이 없습니다.');
      return;
    }
    const defaults = defaultCheckedIds(terms);
    const d = openDrawer({
      title: '멀티 세션 동시 전송 · 나란히 비교',
      width: 920,
      focus: true,
      bodyHTML: `<div data-cmp-root style="display:flex;flex-direction:column;gap:10px">
        <div class="ums">같은 프롬프트를 여러 에이전트 세션에 동시 전송하고 결과를 나란히 비교한 뒤 마음에 드는 세션을 채택합니다.</div>
        <div class="row" style="gap:8px;flex-wrap:wrap" data-cmp-picks>
          ${terms.map((t) => {
            const id = String(t.id);
            const label = typeof termLabel === 'function' ? termLabel(t) : (t.title || t.agent);
            return `<label class="badge" style="cursor:pointer;display:inline-flex;align-items:center;gap:5px;padding:4px 8px">
              <input type="checkbox" data-cmp-term="${esc(id)}" ${defaults.has(id) ? 'checked' : ''}>
              <span>${esc((t.agent || '').toUpperCase())}</span>
              <span style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(label)}</span>
            </label>`;
          }).join('')}
        </div>
        <textarea class="btn-sm" data-cmp-prompt rows="3" placeholder="선택한 세션들에 동시에 보낼 프롬프트를 입력하세요…"></textarea>
        <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
          <span class="ums" data-cmp-status role="status"></span>
          <div class="row" style="gap:6px">
            <button type="button" class="btn-sm" data-cmp-refresh>새로고침</button>
            <button type="button" class="primary btn-sm" data-cmp-send>선택 세션에 동시 전송</button>
          </div>
        </div>
        <div data-cmp-grid style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px"></div>
      </div>`,
    });

    const root = $('[data-cmp-root]', d);
    const statusEl = $('[data-cmp-status]', root);
    const gridEl = $('[data-cmp-grid]', root);
    const promptEl = $('[data-cmp-prompt]', root);
    let startedAt = 0;
    let pollTimer = null;
    const latestReplies = new Map();

    const selectedIds = () => [...root.querySelectorAll('[data-cmp-term]:checked')].map((el) => el.dataset.cmpTerm);

    const stopPoll = () => {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    };
    const origClose = d.close?.bind(d);
    if (origClose) {
      d.close = (...args) => { stopPoll(); return origClose(...args); };
    }

    const refreshGrid = async () => {
      if (!d.isConnected) { stopPoll(); return; }
      const ids = selectedIds();
      if (!ids.length) {
        gridEl.innerHTML = '<div class="ums">비교할 세션을 1개 이상 선택하세요.</div>';
        return;
      }
      const ov = await api('/api/overview').catch(() => null);
      if (!d.isConnected) return;
      const byId = new Map(((ov?.terms) || []).map((t) => [String(t.id), t]));
      const cards = await Promise.all(ids.map(async (id) => {
        const t = byId.get(id) || terms.find((x) => String(x.id) === id);
        if (!t) return null;
        const text = await fetchLatestReply(t);
        latestReplies.set(id, text);
        const busy = t.status === 'busy';
        const elapsed = startedAt ? `${Math.round((Date.now() - startedAt) / 1000)}초` : '';
        const title = typeof termLabel === 'function' ? termLabel(t) : (t.title || id);
        return `<div class="pg-card" style="padding:10px;display:flex;flex-direction:column;gap:6px;min-height:180px">
          <div class="row" style="justify-content:space-between;gap:6px">
            <strong style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc((t.agent || '').toUpperCase())} · ${esc(title)}</strong>
            <span class="badge ${busy ? 'c' : 'ok'}">${busy ? '실행 중' : '완료/대기'}${elapsed ? ` ${elapsed}` : ''}</span>
          </div>
          ${t.tokenCost?.label ? `<div class="ums" style="margin:0">${esc(t.tokenCost.label)}</div>` : ''}
          <pre class="pg-diff-pre wrap" style="flex:1;max-height:280px;overflow:auto;white-space:pre-wrap;margin:0">${esc(text || '(응답 대기 중)')}</pre>
          <div class="row" style="justify-content:flex-end;gap:6px">
            <button type="button" class="btn-sm ghost" data-cmp-copy="${esc(id)}">응답 복사</button>
            <button type="button" class="btn-sm primary" data-cmp-open="${esc(id)}">채택 (열기)</button>
          </div>
        </div>`;
      }));
      if (d.isConnected) gridEl.innerHTML = cards.filter(Boolean).join('');
    };

    root.onclick = async (ev) => {
      const btn = ev.target.closest('button');
      if (!btn || btn.disabled) return;
      if (btn.hasAttribute('data-cmp-refresh')) {
        await refreshGrid();
        return;
      }
      if (btn.hasAttribute('data-cmp-copy')) {
        const txt = latestReplies.get(btn.dataset.cmpCopy) || '';
        navigator.clipboard?.writeText(txt).then(() => toast('응답을 복사했습니다.')).catch(() => toast('복사 실패'));
        return;
      }
      if (btn.hasAttribute('data-cmp-open')) {
        const tid = btn.dataset.cmpOpen;
        stopPoll();
        d.close();
        if (typeof select === 'function') select({ kind: 'term', id: tid }, 'split');
        return;
      }
      if (btn.hasAttribute('data-cmp-send')) {
        const ids = selectedIds();
        const text = (promptEl.value || '').trim();
        if (!ids.length) { toast('세션을 1개 이상 선택하세요.'); return; }
        if (!text) { toast('전송할 프롬프트를 입력하세요.'); promptEl.focus(); return; }
        btn.disabled = true;
        startedAt = Date.now();
        statusEl.textContent = `${ids.length}개 세션에 동시 전송 중…`;
        const results = await Promise.allSettled(ids.map((id) => api('/api/term/send', {
          method: 'POST', requireOk: true, body: { id, text, submit: true },
        })));
        const okCount = results.filter((r) => r.status === 'fulfilled').length;
        statusEl.textContent = `전송 완료 (${okCount}/${ids.length} 성공) — 2.5초마다 결과를 갱신합니다.`;
        btn.disabled = false;
        await refreshGrid();
        stopPoll();
        pollTimer = setInterval(() => { refreshGrid().catch(() => {}); }, 2500);
      }
    };

    await refreshGrid();
  }

  window.openCompareDrawer = openCompareDrawer;
})();
