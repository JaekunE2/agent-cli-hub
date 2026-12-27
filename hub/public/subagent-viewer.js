function openSubagentViewerModal(query, item) {
  const dialog = document.createElement('dialog');
  dialog.className = 'pj-dialog ts-subagent-viewer';
  const title = '서브에이전트 뷰어';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<div class="dlg-head"><h3>${esc(item.name || item.tool || title)}</h3>
    <span role="status" data-ts-status>불러오는 중…</span>
    <button type="button" class="ghost icon-btn btn-sm" aria-label="닫기">${ICO.close || '✕'}</button></div>
    <div class="ts-detail-body">
      <h4>최근 출력</h4><pre data-ts-output>—</pre>
      <details data-ts-instruction><summary>프롬프트</summary><pre data-ts-prompt>—</pre></details>
      <h4>도구 호출 내역 <small hidden>최신순</small></h4>
      <ol reversed data-ts-events></ol><p class="ums" data-ts-events-empty hidden>기록된 도구 호출이 없습니다.</p>
    </div>`;
  document.body.append(dialog);
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  const detail = new URLSearchParams(query);
  detail.set('id', item.id);
  const request = new AbortController();
  const read = subagentReader(detail, 'events', request.signal);
  let pending = false, refreshQueued = false, previous, timer, initialized = false;
  const write = (selector, value) => {
    const el = dialog.querySelector(selector);
    if (el.textContent !== (value || '—')) el.textContent = value || '—';
  };
  async function refresh(afterHook = false, draining = false) {
    if (document.hidden || !dialog.open || request.signal.aborted) return;
    if (pending) {
      refreshQueued ||= afterHook;
      return;
    }
    pending = true;
    clearTimeout(timer);
    try {
      const data = await read();
      // A hook can supersede one read. A continuous stream must still show each follow-up.
      if (!data || !dialog.open || document.hidden || (refreshQueued && !draining) || data === previous) return;
      const status = dialog.querySelector('[data-ts-status]');
      status.className = 'term-live-pill ' + ({running:'busy', done:'done'}[data.status] || '');
      write('[data-ts-status]', subagentStatus[data.status] || data.status);
      if (!initialized) {
        dialog.querySelector('[data-ts-instruction]').open = !!data.prompt && data.prompt.length <= 160;
        initialized = true;
      }
      write('[data-ts-prompt]', data.prompt);
      write('[data-ts-output]', data.lastMessage);
      const events = Array.isArray(data.events) ? data.events : [];
      dialog.querySelector('[data-ts-events-empty]').hidden = events.length > 0;
      dialog.querySelector('small').hidden = events.length < 2;
      syncSubagentTools(dialog.querySelector('ol'), events);
      previous = data;
    } catch (error) {
      if (dialog.open && !request.signal.aborted && (!refreshQueued || draining)) {
        previous = null;
        dialog.querySelector('[data-ts-status]').className = '';
        write('[data-ts-status]', error.message);
      }
    } finally {
      pending = false;
      if (refreshQueued) {
        refreshQueued = false;
        void refresh(false,true);
      } else if (dialog.open && !document.hidden) {
        const delay = ['done','stopped','failed'].includes(previous?.status) ? 10000 : 1000;
        timer = setTimeout(refresh, hubReadPace.delay(delay));
      }
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer);
    else void refresh(true);
  }, {signal:request.signal});
  dialog.addEventListener('hook-event', () => refresh(true));
  dialog.onclose = () => { clearTimeout(timer); request.abort(); dialog.remove(); };
  dialog.showModal();
  void refresh();
  return dialog;
}

// The server returns the last 100 calls and results. A full window shifts without growing.
function syncSubagentTools(ol, events) {
  const old = new Map([...ol.children].map(row => [row._eventKey, row]));
  const calls = new Map(), repeats = new Map(), rows = [];
  for (const event of events) {
    const isTool = event.type === 'tool';
    const id = JSON.stringify([event.type, event.id, event.ts]);
    const occurrence = repeats.get(id) || 0;
    repeats.set(id, occurrence + 1);
    const key = id + occurrence;
    const li = old.get(key) || document.createElement('li');
    old.delete(key);
    if (isTool) calls.set(event.id, event.tool);
    const tool = event.tool || calls.get(event.id) || li._tool || event.id || '';
    const text = event.text || '';
    rows.push(li);
    if (li._tool === tool && li._body === text) continue;
    li._eventKey = key;
    li._tool = tool;
    li._body = text;
    const label = document.createElement(text.length > 240 ? 'summary' : 'div');
    if (event.ts > 0 && Number.isFinite(event.ts)) {
      const time = document.createElement('time');
      const at = new Date(event.ts);
      time.textContent = at.toTimeString().slice(0,8);
      time.title = at.toLocaleString(uiLocale());
      label.append(time);
    }
    label.append(`${isTool ? '호출' : '결과'} · ${tool}`);
    const pre = document.createElement('pre');
    pre.textContent = text;
    if (text.length > 240) {
      const details = document.createElement('details');
      details.open = !!li.querySelector('details[open]');
      label.append(` (${text.length}자)`);
      details.append(label, pre);
      li.replaceChildren(details);
    } else li.replaceChildren(label, pre);
  }
  for (const row of old.values()) row.remove();
  let cursor = ol.firstElementChild;
  for (const li of rows.reverse()) {
    if (li !== cursor) ol.insertBefore(li, cursor);
    else cursor = cursor.nextElementSibling;
  }
}
