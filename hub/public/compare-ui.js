// ---------- Multi-Session Simultaneous Broadcast & Side-by-Side Compare UI ----------
'use strict';

(function () {
  function liveTerms() {
    return (typeof state !== 'undefined' && Array.isArray(state?.terms) ? state.terms : [])
      .filter((t) => t && t.exited === null && !t.hibernation && ['claude', 'codex', 'agy'].includes(t.agent || ''));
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

  let sending = false;
  function matches(t, live) {
    return live && String(t.id) === String(live.id) && t.startedAt === live.startedAt &&
      (!t.sessionId || t.sessionId === live.sessionId);
  }

  async function readReply(t, row, signal) {
    if (t.sessionId) {
      const query = new URLSearchParams({id:t.sessionId, limit:30});
      if (row.tag) query.set('ifTag', row.tag);
      const data = await api('/api/transcript?' + query, {signal, requireOk:true});
      if (data?.unchanged) return;
      if (data?.hidden) throw Error();
      const msgs = data?.messages || [];
      for (let i=msgs.length-1; i>=0; i--) {
        const m = msgs[i];
        if (m.role === 'user') break;
        if (m.role !== 'assistant' || !m.text || m.text.startsWith('⚙')) continue;
        const text = visibleChatReports(m.text).trim();
        if (text) return {text:text.slice(-3500), tag:data.etag, stamp:m.ts || (data.base||0)+i};
      }
    }
    const lines = await HUB_OPS.readComparisonLines(t,35,signal);
    return {text:formatLiveTermPreview(lines,35).slice(-2500), terminal:true};
  }

  async function openCompareDrawer() {
    if (sending) return toast('이전 병렬 전송을 확인하고 있습니다.');
    const terms = liveTerms().map(t => ({...t}));
    if (!terms.length) {
      toast('비교할 실행 중인 에이전트 세션이 없습니다.');
      return;
    }
    const defaults = defaultCheckedIds(terms);
    const d = openDrawer({
      title: '세션 응답 비교',
      width: 920,
      focus: true,
      bodyHTML: `<div data-cmp-root style="display:flex;flex-direction:column;gap:10px">
        <div class="ums">같은 요청을 보낼 세션을 선택하세요.</div>
        <div class="row" data-cmp-picks style="max-height:min(23dvh,180px);overflow:auto;padding:var(--sp-1)">
          ${terms.map((t) => {
            const id = String(t.id);
            const label = typeof termLabel === 'function' ? termLabel(t) : (t.title || t.agent);
            return `<label class="badge" title="${esc(label)}" style="cursor:pointer;min-height:36px;max-width:100%;padding-inline:var(--sp-2)">
              <input type="checkbox" data-cmp-term="${esc(id)}" ${defaults.has(id) ? 'checked' : ''}>
              <span>${esc((t.agent || '').toUpperCase())}</span>
              <span style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(label)}</span>
            </label>`;
          }).join('')}
        </div>
        <textarea class="btn-sm" data-cmp-prompt aria-label="비교할 프롬프트" rows="3" placeholder="선택한 세션들에 동시에 보낼 프롬프트를 입력하세요…"></textarea>
        <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
          <span class="ums" style="overflow-wrap:anywhere" data-cmp-status role="status"></span>
          <div class="row" style="margin-inline-start:auto">
            <button type="button" class="btn-sm" data-cmp-refresh>새로고침</button>
            <button type="button" class="primary btn-sm" data-cmp-send>선택 세션에 동시 전송</button>
          </div>
        </div>
        <div data-cmp-grid style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:10px"></div>
      </div>`,
    });

    const root = $('[data-cmp-root]', d);
    const statusEl = $('[data-cmp-status]', root);
    const gridEl = $('[data-cmp-grid]', root);
    const promptEl = $('[data-cmp-prompt]', root);
    const picks = [...root.querySelectorAll('[data-cmp-term]')];
    const rows = new Map();
    const current = t => state.terms.find(x => matches(t,x) && x.exited===null && !x.hibernation && x.agent===t.agent);
    let poll, read;
    function label(el, text) {
      if (el.textContent !== text) el.textContent = text;
    }
    function selectRows() {
      for (const [i, box] of picks.entries()) {
        const id = box.dataset.cmpTerm, t = terms[i];
        if (!box.checked) {
          rows.get(id)?.card.remove();
          rows.delete(id);
          continue;
        }
        if (rows.has(id)) continue;
        gridEl.insertAdjacentHTML('beforeend', `<div class="pg-card" style="min-height:180px">
            <div class="row" style="justify-content:space-between;gap:6px">
              <span class="ums">${esc(t.agent.toUpperCase())} · ${esc(id)}</span>
              <span class="badge">조회 중</span>
            </div>
            <h3 title="${esc(termLabel(t))}" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere">${esc(termLabel(t))}</h3>
            <div class="ums" data-cmp-note style="overflow-wrap:anywhere" hidden></div>
            <pre tabindex="0" class="pg-diff-pre wrap" style="flex:1;max-height:280px;white-space:pre-wrap;overflow-wrap:anywhere">응답 대기 중</pre>
            <div class="row" style="justify-content:flex-end;gap:6px">
              <button type="button" class="btn-sm ghost" disabled data-cmp-copy="${esc(id)}">응답 복사</button>
              <button type="button" class="btn-sm primary" data-cmp-open="${esc(id)}">세션 열기</button>
            </div>
          </div>`);

        const card = gridEl.lastElementChild;
        rows.set(id, {card,t,pre:$('pre',card),status:$('.badge',card),note:$('[data-cmp-note]',card),
          copy:$('[data-cmp-copy]',card),open:$('[data-cmp-open]',card)});
      }
      statusEl.textContent = rows.size ? '' : '비교할 세션을 선택하세요.';
    }
    function invalidate(row) {
      label(row.status,'세션 변경됨');
      label(row.pre,'세션이 종료되었거나 대화가 바뀌었습니다. 비교 창을 다시 열어 주세요.');
      row.note.hidden = row.copy.disabled = row.open.disabled = true;
      row.waiting = false;
    }
    async function refreshRow(row, signal) {
      const t = current(row.t);
      if (!t) return invalidate(row);
      if (t.sessionId) row.t.sessionId = t.sessionId;
      try {
        const result = await readReply(row.t,row,signal);
        if (signal.aborted) return;
        if (!current(row.t)) return invalidate(row);
        if (result) {
          if (result.text && (result.text!==row.text || result.stamp!==row.stamp)) row.waiting = false;
          row.tag = result.tag;
          row.stamp = result.stamp;
          row.text = result.text;
          row.terminal = result.terminal;
        }
        const meta = termStatusMeta(t);
        const attention = sideAttentionReason(t);
        const badge = attention || (row.waiting && meta.state!=='busy' ? row.receipt : meta.shortLabel);
        label(row.status, badge);
        const css = 'badge ' + (row.issue || attention ? 'warn' : row.waiting ? 'wait' : meta.badgeClass);
        if (row.status.className !== css) row.status.className = css;
        const source = row.terminal ? '터미널 출력' : row.issue && row.text ? '이전 응답' : '';
        const note = [row.issue, !row.waiting && source, t.tokenCost?.label].filter(Boolean).join(' · ');
        label(row.note,note);
        if (row.note.hidden !== !note) row.note.hidden = !note;
        if (row.open.disabled) row.open.disabled = false;
        const text = row.waiting ? '' : row.text;
        const selection = window.getSelection();
        if (!selection?.isCollapsed && row.pre.contains(selection?.anchorNode)) return;
        label(row.pre, text || '응답 대기 중');
        if (row.copy.disabled !== !text) row.copy.disabled = !text;
      } catch (error) {
        if (!signal.aborted && error.status===409) return invalidate(row);
        if (!signal.aborted || signal.reason?.name==='TimeoutError') label(row.status, '조회 실패');
      }
    }

    function stopReading() {
      clearTimeout(poll);
      read?.abort();
      read = null;
    }
    async function refreshGrid() {
      if (read || document.hidden || !d.isConnected || !rows.size || sending) return;
      clearTimeout(poll);
      const active = read = new AbortController();
      const signal = AbortSignal.any([active.signal,AbortSignal.timeout(10000)]);
      try {
        await Promise.all([...rows.values()].map(row => refreshRow(row,signal)));
      } finally {
        if (active === read) {
          read = null;
          if ([...rows.values()].some(r=>r.waiting || termStateOf(current(r.t))==='busy'))
            poll = setTimeout(refreshGrid,hubReadPace.delay(2500));
        }
      }
    }
    function visibility() {
      if (document.hidden) stopReading();
      else void refreshGrid();
    }
    document.addEventListener('visibilitychange',visibility);
    d.addEventListener('close',()=>{
      stopReading();
      document.removeEventListener('visibilitychange',visibility);
    },{once:true});
    root.onchange = e => {
      if (!e.target.matches('[data-cmp-term]')) return;
      stopReading();
      selectRows();
      void refreshGrid();
    };

    root.onclick = async ev => {
      const btn = ev.target.closest('button');
      if (!btn || btn.disabled) return;
      if (btn.hasAttribute('data-cmp-refresh')) return refreshGrid();
      if (btn.dataset.cmpCopy) {
        const txt = rows.get(btn.dataset.cmpCopy).pre.textContent;
        window.writeHubClipboard(txt,btn).then(()=>toast('응답을 복사했습니다.')).catch(()=>toast('복사 실패'));
        return;
      }
      if (btn.dataset.cmpOpen) {
        const row = rows.get(btn.dataset.cmpOpen);
        const t = current(row.t);
        if (!t) return invalidate(row);
        d.close();
        return select({kind:'term', id:t.id}, 'split');
      }
      if (!btn.hasAttribute('data-cmp-send') || sending) return;
      const text = promptEl.value.trim();
      if (!rows.size) return toast('세션을 1개 이상 선택하세요.');
      if (!text) { promptEl.focus(); return toast('전송할 프롬프트를 입력하세요.'); }
      const targets = [...rows.values()].filter(row=>row.sent!==text);
      if (!targets.length) return toast('이미 요청한 내용입니다. 다시 보내려면 세션을 다시 선택하세요.');
      stopReading();
      btn.disabled = promptEl.readOnly = sending = true;
      for (const box of picks) box.disabled = true;
      statusEl.textContent = targets.length+'개 세션에 전송 중…';
      try {
        const results = await Promise.all(targets.map(async row=>{
          const term = current(row.t);
          if (!term) return '보류';
          if (term.sessionId) row.t.sessionId = term.sessionId;
          label(row.status,'전송 중');
          const result = await HUB_OPS.sendComparison(term,text);
          row.receipt = result.summary || result.message;
          row.issue = result.accepted ? '' : result.message;
          label(row.status, row.receipt);
          label(row.note, row.issue);
          row.note.hidden = !row.issue;
          if (!result.retry) row.sent = text;
          if (result.accepted) {
            row.waiting = true;
            row.copy.disabled = true;
            label(row.pre,'응답 대기 중');
          }
          return row.receipt;
        }));
        const counts = new Map();
        for (const name of results) counts.set(name, (counts.get(name)||0)+1);
        statusEl.textContent = [...counts].map(([name,n])=>name+' '+n).join(' · ');
        if (!d.isConnected) toast(statusEl.textContent);
      } finally {
        btn.disabled = promptEl.readOnly = sending = false;
        for (const box of picks) box.disabled = false;
        void refreshGrid();
      }
    };
    selectRows();
    await refreshGrid();
  }

  window.openCompareDrawer = openCompareDrawer;
})();
