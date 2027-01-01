'use strict';

// Another viewer owns the current PTY size. Scale the grid without resizing it back.
function fitTerminalViewer(screen, wrapEl) {
  const grid = screen.element?.querySelector('.xterm-screen');
  if (!grid?.offsetWidth || !grid.offsetHeight) return;
  screen.element.style.zoom = String(Math.min(1, wrapEl.clientWidth / (grid.offsetWidth + 12),
    wrapEl.clientHeight / (grid.offsetHeight + 12)));
}

function replayTerminal(screen, current, data, done, sizes, cols = screen.cols, rows = screen.rows) {
  let start = 0, index = 0;
  const next = () => {
    if (!current()) { done(); return; }
    const part = sizes?.[index++];
    if (part) {
      const [end, width, height] = part;
      screen.resize(width, height);
      const chunk = data.slice(start, end);
      start = end;
      screen.write(chunk, next);
      return;
    }
    if (cols && rows && (screen.cols !== cols || screen.rows !== rows)) screen.resize(cols, rows);
    screen.write(data.slice(start), done);
  };
  next();
}

function terminalResumeFromText(t, raw) {
  const clean = String(raw || '').replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '');
  if (t?.agent === 'codex') {
    const mCodex = /To continue this session,\s*run:\s*(?:\r?\n)+\s*codex\s+resume\s+([0-9a-f]{8}-[0-9a-f-]{27})\b/i.exec(clean);
    if (mCodex) return { kind: 'codex', sessionId: mCodex[1] };
  }
  if (t?.agent === 'claude') {
    const mClaude = /\bclaude\s+--resume\s+([0-9a-f]{8}-[0-9a-f-]{27})\b/i.exec(clean);
    if (mClaude) return { kind: 'claude', sessionId: mClaude[1] };
  }
  if (t?.agent === 'agy') {
    const mAgy = /\bagy\s+--conversation\s+([0-9a-f]{8}-[0-9a-f-]{27})\b/i.exec(clean);
    if (mAgy) return { kind: 'agy', sessionId: mAgy[1] };
  }
  return null;
}

// Only in memory. A matching server cursor must confirm the generation before any text is reused.
const recentTerminalViews = new Map();
function forgetTerminalView(key) {
  clearTimeout(recentTerminalViews.get(key)?.expiry);
  recentTerminalViews.delete(key);
}
function terminalViewHistory(t,screen) {
  const key=t?.startedAt && JSON.stringify([t.id,t.startedAt,t.sessionId || '']);
  let tape=recentTerminalViews.get(key);
  forgetTerminalView(key);
  if (tape && tape.until<=Date.now()) tape=null;
  function append(frame,reset,connected) {
    if (reset || !frame.cursor || !key) tape=null;
    if (!key || !frame.cursor) return frame;
    const restore=!connected && tape;
    const from=tape?.data.length || 0;
    let data=(tape?.data || '')+(frame.data || '');
    const sizes=tape?.sizes || [];
    const cols=frame.cols || screen.cols, rows=frame.rows || screen.rows;
    if (from && (cols!==tape.cols || rows!==tape.rows) && sizes.at(-1)?.[0]!==from)
      sizes.push([from,tape.cols,tape.rows]);
    for (const [end,c,r] of frame.sizes || []) sizes.push([end+from,c,r]);
    // Discard old lines in chunks to keep memory and repeated slicing bounded.
    if (data.length>400000) {
      let drop=data.indexOf('\n',data.length-320000)+1;
      if (!drop || drop===data.length) drop=data.length-320000;
      if (/[\uDC00-\uDFFF]/.test(data[drop])) drop++;
      data=data.slice(drop);
      for (const part of sizes) part[0]-=drop;
      while (sizes[0]?.[0]<=0) sizes.shift();
    }
    if (sizes.length>256) sizes.splice(0,sizes.length-256);
    tape={key,cursor:frame.cursor,cols,rows,sizes,data};
    return restore ? {...frame,data,sizes:sizes.slice(),anchor:restore.anchor} : frame;
  }
  function remember() {
    if (!tape) return;
    const {baseY,viewportY}=screen.buffer.active;
    forgetTerminalView(key);
    if (recentTerminalViews.size>=4) forgetTerminalView(recentTerminalViews.keys().next().value);
    recentTerminalViews.set(key,{...tape,until:Date.now()+120000,expiry:setTimeout(forgetTerminalView,120000,key),
      anchor:viewportY<baseY ? viewportY : null});
  }
  return {get cursor(){return tape?.cursor || ''},append,remember};
}

function sameTermRequest(a,b) {
  return !!a && a.startedAt===b.startedAt && a.sessionId===b.sessionId &&
    a.lastInputAt===b.lastInputAt && a.smartSubmission?.id===b.smartSubmission?.id &&
    a.smartSubmission?.at===b.smartSubmission?.at;
}

function termTurnStart(t) {
  return Math.max(1,t?.startedAt||0,t?.lastInputAt||0,t?.smartSubmission?.at||0);
}
function currentTurnStopped(t) {
  const since=termTurnStart(t);
  return t?.turnStoppedAt>=since || (!!t?.turnAborted && t.turnEndedAt>=since);
}
function completedTurn(t) {
  return t.status==='idle'||t.observedTurn==='done';
}
function freshTurnEnd(previous,t) {
  return !!previous && previous.startedAt===t.startedAt && previous.sessionId===t.sessionId &&
    t.turnEndedAt>Math.max(previous.turnEndedAt||0,t.lastInputAt||0,t.smartSubmission?.at||0,t.startedAt||0);
}
function viewingTerm(t) {
  return !document.hidden && document.hasFocus() &&
    ((state.sel.kind==='term' && String(state.sel.id)===String(t.id)) ||
     (state.sel.kind==='recent' && t.sessionId && state.sel.id===t.sessionId));
}
// Match a progress report to the exact PTY generation and submission.
const terminalProgress = (() => {
  const cache = new Map();
  const key = t => [t.agent,t.startedAt,t.sessionId,t.smartSubmission?.id,t.smartSubmission?.at].join(':');
  function current(t) {
    if (!t?.smartSubmission?.id || t.exited !== null || t.needsInput || t.startupBlock) return '';
    const value = cache.get(t.id);
    const at = t.smartSubmission.at;
    if (value?.key !== key(t) || (!value.final && Date.now()-value.read > 15000) ||
        t.turnStoppedAt >= at || t.turnEndedAt >= at || t.lastInputAt > at) return '';
    return value;
  }
  const observed=t=>t?.exited===null && !t.needsInput && !t.startupBlock && !t.restoring &&
    t.status==='unknown' && !currentTurnStopped(t) && t.observedTurn;
  const status=t=>observed(t) ? (observed(t)==='busy'?'busy':'') : current(t)?.status||'';
  const outcome=t=>observed(t) ? (observed(t)==='busy'?'':observed(t)) : current(t)?.outcome||'';
  function update(terms) {
    for (const id of cache.keys()) if (!terms.some(t=>t.id===id)) cache.delete(id);
    for (const t of terms) {
      if (observed(t)) { cache.delete(t.id); continue; }
      if (t.exited !== null || !t.sessionId || !t.smartSubmission?.id || t.needsInput ||
          t.turnActive || t.status==='busy' || t.turnStoppedAt >= t.smartSubmission.at ||
          t.lastInputAt > t.smartSubmission.at || t.turnEndedAt >= t.smartSubmission.at) continue;
      let item = cache.get(t.id);
      if (item?.key !== key(t)) {
        item = {key:key(t),read:0,status:''};
        cache.set(t.id,item);
      }
      if (item.pending || Date.now()-item.attempt < 3000 || item.final) continue;
      item.pending = true;
      item.attempt = Date.now();
      const query = new URLSearchParams({termId:t.id,sessionId:t.sessionId,startedAt:t.startedAt,expectedStartedAt:t.startedAt});
      api('/api/chat-progress?'+query,{requireOk:true,signal:AbortSignal.timeout(4000)}).then(data=>{
        if (cache.get(t.id)!==item) return;
        const row = data.enabled && data.currentId===t.smartSubmission.id &&
          data.recent?.find(r=>r.requestId===data.currentId && r.agent===t.agent && r.channel==='terminal');
        const next = row && row.startedAt>=t.startedAt && !row.endedAt && ['running','working'].includes(row.status) ? 'busy' : '';
        const result=row?.endedAt>=t.smartSubmission.at && row.startedAt>=t.startedAt ? progressDisplayStatus(row) : '';
        const end=['done','answered'].includes(result)?'done':['failed','stopped'].includes(result)?result:'';
        item.final=!!end;
        const changed = (next && Date.now()-item.read>15000) || next!==item.status || end!==item.outcome;
        item.outcome=end;
        item.status=next;
        item.read=Date.now();
        if (changed && !document.hidden) {
          renderSide(false);
          paintActiveTermStatus?.();
        }
      }).catch(()=>{}).finally(()=>{item.pending=false;});
    }
  }
  return {status,update,outcome};
})();

// An accepted Esc only confirms input delivery. Wait for the terminal's turn status.
function chatStopControl(active, refresh, report) {
  let request;
  function reset() {
    clearTimeout(request?.timer);
    request = null;
  }
  function paint(btn, text) {
    btn.disabled = !!text;
    btn.textContent = text || '중단';
    btn.setAttribute('aria-busy', String(!!text));
  }
  function observe(key, stopped, finished) {
    if (!request) return;
    if (key !== request.key || stopped || finished) { reset(); return; }
    return request.text;
  }
  async function send(key, btn, submit) {
    if (request || !active() || btn.disabled) return;
    const row = request = { key, text:'중단 요청 중…' };
    paint(btn, row.text);
    try {
      await submit();
      if (request !== row || !active()) return;
      row.text = '중단 확인 중…';
      paint(btn, row.text);
      const delays = [0, 250, 500, 1000, 2000, 3000, 4000];
      const check = async () => {
        if (request !== row || !active()) return;
        await refresh().catch(()=>{});
        if (request !== row || !active()) return;
        if (delays.length) row.timer = setTimeout(check, delays.shift());
        else {
          reset();
          paint(btn, '');
          report('중단을 확인하지 못했습니다. 터미널 상태를 확인하세요.');
          void refresh().catch(()=>{});
        }
      };
      row.timer = setTimeout(check, delays.shift());
    } catch (err) {
      if (request !== row) return;
      reset();
      paint(btn, '');
      if (active()) report(err.message || '중단 요청 실패');
    }
  }
  return { send, observe, reset, paint };
}

// xterm emits automatic reports on the same onData channel as typing and paste.
const TERMINAL_REPORT = /^(?:\x1b(?:\[(?:[IO]|0n|\??\d+;\d+R|[?>][\d;]+c|\??\d+;\d+\$y|[468];\d+;\d+t|<3[2-9];\d+;\d+M)|\](?:1[012]|4;\d+);rgb:(?:[\da-fA-F]{1,4}\/){2}[\da-fA-F]{1,4}(?:\x07|\x1b\\)|P(?:0\$r|1\$r\d+(?:;\d+)*(?:[mqr]|[ "][qp]))\x1b\\))+$/;
function isTerminalReport(data) {
  return !/[\r\n]/.test(data) && TERMINAL_REPORT.test(data);
}
if (typeof module !== 'undefined' && module.exports) module.exports = isTerminalReport;

function terminalDeliverySummary(rows, id, startedAt, sessionId) {
  const labels = { received:'Hub 접수', 'terminal-found':'터미널 확인', 'workspace-ok':'작업 폴더 확인',
    'pty-write':'터미널 입력 전달', accepted:'요청 처리', queued:'전송 대기열 등록', blocked:'전달 확인 필요' };
  const time = row => new Date(row.at).toLocaleTimeString(uiLocale());
  const server = rows.map(row => {
    const steps = row.steps.map(step => (labels[step.step] || step.step) + (step.code ? ' ('+step.code+')' : ''));
    return [time(row), row.ticket && '#'+row.ticket, steps.join(' → ')].filter(Boolean).join(' · ');
  });
  const local = clientIncidents.filter(row => row.id===String(id) && row.startedAt===startedAt &&
    row.sessionId===sessionId && Date.now()-row.at<900000).slice(0,10)
    .map(row => [time(row),row.kind,row.detail].join(' · '));
  return server.concat(local);
}

function openChatTerminalControls(term, id, addTrace, diagnose = false) {
  if (!id) { toast('이 대화에 연결된 터미널이 없습니다.'); return; }
  const controls = [['up', '↑'], ['down', '↓'], ['left', '←'], ['right', '→'],
    ['tab', 'Tab'], ['enter', 'Enter'], ['esc', 'Esc'], ['ctrl+c', 'Ctrl+C']];
  const gen = viewGen;
  const drawer = openDrawer({ title: diagnose ? '전송 기록' : '터미널 조작', focus: true,
    bodyHTML: `<strong data-control-target>${esc(term ? termLabel(term) : "터미널")} · t:${esc(id)}</strong><p role="status" data-terminal-control-status></p>
      ${diagnose ? '<ol data-delivery-steps></ol><button type="button" class="btn-sm" data-trace-quote disabled>입력창에 기록 추가</button>' : `<div class="review-controls" data-key-controls>${controls.map(([key, label]) =>
          `<button type="button" class="btn-sm" disabled data-terminal-key="${key}">${label}</button>`).join('')}</div>
          <pre class="mdpre" data-terminal-tail aria-label="최근 터미널 화면"></pre>`}
      <button type="button" class="ghost btn-sm" data-terminal-control-refresh>${diagnose ? '기록 새로고침' : '연결 다시 확인'}</button>
      ${addTrace && !diagnose ? '<button type="button" class="ghost btn-sm" data-terminal-trace>전송 기록 확인</button>' : ''}` });
  const status = $('[data-terminal-control-status]', drawer);
  let ticket = 0, sending = false, startedAt = term.startedAt, sessionId = term.sessionId || undefined;
  const output = $(diagnose ? '[data-delivery-steps]' : '[data-terminal-tail]', drawer);
  const quote = $('[data-trace-quote]', drawer);
  let lines = [];
  const changed = '연결된 터미널이 바뀌었습니다. 대화에서 다시 열어 주세요.';
  function reset(message) {
    lines = [];
    if (quote) quote.disabled = true;
    if (output.firstChild) output.replaceChildren();
    lock(true);
    if (status.textContent!==message) status.textContent = message;
    return false;
  }
  function currentView() {
    if (!drawer.isConnected) return false;
    const live = state.terms.find(t=>String(t.id)===String(id));
    if (gen!==viewGen || (term && (!live || String(term.id)!==String(id))) ||
        (startedAt && live?.startedAt && live.startedAt!==startedAt) ||
        (sessionId && live?.sessionId && live.sessionId!==sessionId)) return reset(changed);
    return true;
  }
  openChatTerminalControls.revalidate = currentView;
  drawer.addEventListener('close', () => {
    if (openChatTerminalControls.revalidate===currentView) delete openChatTerminalControls.revalidate;
  }, {once:true});
  const keys = drawer.querySelectorAll('[data-terminal-key]');
  function lock(value) { keys.forEach(button => { button.disabled = value; }); }
  async function load(beforeSend = false) {
    const seq = ++ticket;
    if (!currentView()) return false;
    lock(true);
    status.textContent = '연결 확인 중…';
    if (quote) quote.disabled = true;
    const endpoint = diagnose ? 'send-trace' : 'read';
    const query = new URLSearchParams({ id, lines:'15', bind:'1' }) + termScopeQuery(startedAt,sessionId);
    const fresh = () => seq===ticket && currentView();
    let current;
    const localOnly = diagnose && (IS_REMOTE || window.HUB_RELAY);
    try { current = localOnly ? {rows:[]} : await api('/api/term/'+endpoint+'?'+query, { requireOk:true }); }
    catch (error) { return fresh() && reset(error.message); }
    if (!fresh()) return false;
    if (diagnose) {
      lines = terminalDeliverySummary(current.rows || [],id,startedAt,sessionId);
      output.innerHTML = lines.map(line => '<li>'+esc(line)+'</li>').join('');
      quote.disabled = !lines.length;
      status.textContent = !lines.length ? '전송 기록이 없습니다.' : localOnly ? '이 기기의 기록만 표시합니다.' : '최근 전송 기록';
      return;
    }
    if ((startedAt && current.startedAt!==startedAt) || (sessionId && current.sessionId!==sessionId) ||
        (current.id!=null && String(current.id)!==String(id))) return reset(changed);
    startedAt ||= current.startedAt;
    sessionId ||= current.sessionId || undefined;
    if (!currentView()) return false;
    output.textContent = (current.lines || []).join('\n');
    const ready = current.exited === null;
    lock(beforeSend || !ready);
    status.textContent = ready ? '터미널 연결됨' : '이 터미널이 종료되었습니다.';
    return ready;
  }
  const refresh = () => { if (!sending) void load(); };
  $('[data-terminal-control-refresh]', drawer).onclick = refresh;
  $('[data-terminal-trace]', drawer)?.addEventListener('click', () => {
    if (sending || !currentView()) return;
    drawer.close();
    openChatTerminalControls({...term,startedAt,sessionId}, id, addTrace, true);
  });
  quote?.addEventListener('click', () => {
    if (!lines.length || !currentView()) return;
    drawer.close();
    addTrace('[터미널 전송 기록]\n'+lines.join('\n'));
  });
  drawer.onclick = async event => {
    const key = event.target.closest('[data-terminal-key]');
    if (!key || key.disabled || sending) return;
    if (key.dataset.terminalKey === 'ctrl+c' && !await confirmHubMessage('현재 터미널 작업을 중단할까요?')) return;
    sending = true;
    try {
      if (!await load(true) || !currentView()) return;
      status.textContent = '키 입력 전달 중…';
      await api('/api/term/send', { method: 'POST', requireOk: true,
        body: { id, keys: [key.dataset.terminalKey], expectedStartedAt: startedAt, expectedSessionId:sessionId } });
      if (await load()) status.textContent = '터미널에 키를 전달했습니다.';
    } catch (error) { if (currentView()) reset(error.message); }
    finally { sending = false; }
  };
  void refresh();
}
