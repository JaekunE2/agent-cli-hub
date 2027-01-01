// ---------- Embedded Xterm Mirrors, Consoles & Managed Terminals ----------
const terminalFallbackFont = getComputedStyle(document.documentElement).getPropertyValue('--system-mono').trim();

function applyTerminalFont(term, refit) {
  if (document.documentElement.dataset.font) return;
  document.fonts.load('13px "JetBrains Mono"').catch(() => []).then((faces) => {
    if (!faces.length || !term.element?.isConnected) return;
    term.options.fontFamily = getComputedStyle(document.documentElement).getPropertyValue('--mono').trim();
    refit();
  });
}

function createHubTerminal(options) {
  const term = new Terminal({ ...options, allowProposedApi: true });
  term.loadAddon(new Unicode11Addon.Unicode11Addon());
  term.unicode.activeVersion = '11';
  return term;
}

let xtermMeasureCtx = null;
// Update existing terminals in place without reconnecting to the session.
const themedTerminals = new Set();
function terminalTheme() {
  const data = document.documentElement.dataset;
  if (data.theme === 'neural') {
    return {
      background: '#070d18',
      foreground: '#e5f2ff',
      cursor: '#69eed2',
      cursorAccent: '#070d18',
      selectionBackground: 'rgba(105, 238, 210, 0.28)',
      black: '#0c1423',
      red: '#ff7b89',
      green: '#69eed2',
      yellow: '#f4cf7a',
      blue: '#699fff',
      magenta: '#c686ff',
      cyan: '#86caff',
      white: '#dbeafe',
      brightBlack: '#4d6580',
      brightRed: '#ff9ea9',
      brightGreen: '#9ff8e4',
      brightYellow: '#fae0a0',
      brightBlue: '#93baff',
      brightMagenta: '#dcafff',
      brightCyan: '#b4e0ff',
      brightWhite: '#f8fcff'
    };
  }
  if (data.theme !== 'matrix') return {background:'#0e0e11'};
  const css = getComputedStyle(document.documentElement);
  const read = key => css.getPropertyValue(key).trim();
  return {
    background: read('--screen'),
    foreground: read('--screen-text'), cursor: read('--screen-text'),
    selectionBackground: '#26514f'
  };
}
window.hubRefreshTermTheme = () => {
  if (!themedTerminals.size) return;
  const theme = terminalTheme();
  for (const term of themedTerminals) {
    if (term.options.theme?.background !== theme.background || term.options.theme?.cursor !== theme.cursor) {
      term.options.theme = theme;
    }
  }
};

// Replace xterm DomRenderer's offsetWidth-based WidthCache._measure with Canvas 2D measureText
// to prevent per-glyph full-page forced reflows in split/docked layouts.
function patchXtermWidthCache(term) {
  try {
    const wc = term?._core?._renderService?._renderer?.value?._widthCache;
    if (!wc || typeof wc._measure !== 'function' || wc._measure._canvasPatched) return;
    if (!xtermMeasureCtx) {
      const canvas = document.createElement('canvas');
      xtermMeasureCtx = canvas.getContext('2d');
    }
    const ctx = xtermMeasureCtx;
    if (!ctx) return;
    const origMeasure = wc._measure.bind(wc);
    const patched = function (ch, attr) {
      try {
        const bold = (attr & 1) ? (this._weightBold || 'bold') : (this._weight || 'normal');
        const italic = (attr & 2) ? 'italic ' : '';
        ctx.font = `${italic}${bold} ${this._fontSize || 13}px ${this._font || 'monospace'}`;
        return ctx.measureText(ch).width;
      } catch {
        return origMeasure(ch, attr);
      }
    };
    patched._canvasPatched = true;
    wc._measure = patched;
  } catch {}
}

// Desktop keeps the PTY's exact layout. Mobile prefers text from the Hub's existing
// terminal emulator and only creates a local renderer when an older Hub sends raw data.
function mountMini(t, host = $(`#mini-${t.id}`), track = true) {
  if (!host) return;
  const inner = $('.mini-in', host);
  inner.setAttribute('translate', 'no');
  inner.classList.add('notranslate');
  const output = host.parentElement?.querySelector('.mini-output');
  const compact = output && hubNarrow.matches;
  const params = new URLSearchParams({id:t.id, preview:'1'});
  if (compact) params.set('text', '1');
  if (t.startedAt) params.set('start', t.startedAt);
  if (t.pid) params.set('pid', t.pid);
  const url = hubAuthUrl(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/term?${params}`);
  const card = !hubNarrow.matches && host.matches('#termsBody .card[data-term] .mini');
  if (card) inner.inert = true;
  const m = {id:String(t.id), host, card, attempts:0};
  const refresh = compact ? () => {
    if (m.paint || m.disposed || !output.isConnected) return;
    m.paint = requestAnimationFrame(() => {
      m.paint = 0;
      if (m.disposed || !output.isConnected || !m.term?.element) return;
      const active = m.term.buffer.active, lines = [];
      for (let i = 0; i < active.length; ++i) lines.push(active.getLine(i)?.translateToString(true) || '');
      setMiniOutput(output, visibleChatReports(lines.join('\n').trimEnd(), true));
    });
  } : undefined;
  function renderer() {
    if (m.term) return m.term;
    const term = createHubTerminal({ cols: t.cols || 120, rows: t.rows || 32, fontSize: 12, disableStdin: true, cursorBlink: false,
      scrollback: 0, fontFamily: terminalFallbackFont, theme: terminalTheme() });
    m.term = term;
    m.refresh = refresh;
    term.open(inner);
    patchXtermWidthCache(term);
    themedTerminals.add(term);
    requestAnimationFrame(() => fitMini(m));
    applyTerminalFont(term, () => fitMini(m));
    return term;
  }
  function retry() {
    if (m.disposed || m.exited || !inner.isConnected) return;
    if (compact && !output._screen) {
      output._screen = null;
      output.lastElementChild.textContent = '다시 연결 중…';
    }
    m.retry = setTimeout(connectMini, Math.min(15000,1000 * 2 ** Math.min(m.attempts++,4)));
  }
  function connectMini() {
    if (m.disposed || !inner.isConnected || document.hidden) return;
    let ws;
    try { ws = m.ws = new WebSocket(url); }
    catch { retry(); return; }
    let initial = true, last = '';
    const stalled = () => {
      if (m.disposed || m.ws !== ws) return;
      clearTimeout(m.deadline);
      ws.onclose = ws.onmessage = null;
      try { ws.close(); } catch {}
      retry();
    };
    m.deadline = setTimeout(stalled, window.HUB_RELAY ? 8000 : 5000);
    ws.onclose = event => {
      if (m.disposed || ws !== m.ws) return;
      clearTimeout(m.deadline);
      if (event.code === 4009) {
        if (compact) setMiniOutput(output, '');
        else m.term?.reset();
        if (track) void refreshOverview();
        else void window.ACH_DOCK?.refreshWindows();
        return;
      }
      retry();
    };
    ws.onmessage = ev => {
      if (m.disposed || ws !== m.ws) return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch { stalled(); return; }
      if (msg?.type === 'preview' && compact) {
        if (typeof msg.text !== 'string') return stalled();
        clearTimeout(m.deadline);
        m.attempts = 0;
        if (msg.from == null) last = msg.text;
        else {
          if (initial || !(msg.from >= 0 && msg.from <= msg.to && msg.to <= last.length)) return stalled();
          last = last.slice(0, msg.from) + msg.text + last.slice(msg.to);
        }
        initial = false;
        m.exited = msg.exited != null;
        const exit = m.exited ? `\n[프로세스 종료: ${msg.exited}]` : '';
        setMiniOutput(output, visibleChatReports(last + exit, true));
        return;
      }
      if (!['data','resize','exit'].includes(msg?.type)) return;
      const term = renderer();
      if (msg.type === 'data') {
        clearTimeout(m.deadline);
        if (initial && m.attempts) term.write('\x1bc');
        initial = false;
        m.attempts = 0;
        term.write(msg.data, refresh);
      }
      if (msg.type === 'resize') { term.resize(msg.cols, msg.rows); requestAnimationFrame(() => fitMini(m)); }
      if (msg.type === 'exit') {
        clearTimeout(m.deadline);
        m.exited = true;
        term.write(`\r\n\x1b[90m[프로세스 종료: ${msg.code}]\x1b[0m`, refresh);
      }
    };
  }
  if (!compact) renderer();
  connectMini();
  if (track) minis.push(m);
  return m;
}
function unmountMini(m) {
  m.disposed = true;
  clearTimeout(m.retry);
  clearTimeout(m.deadline);
  if (m.paint) cancelAnimationFrame(m.paint);
  try { m.ws?.close(); } catch {}
  themedTerminals.delete(m.term);
  try { m.term?.dispose(); } catch {}
  const inner = $('.mini-in', m.host);
  if (inner) { if (m.card) inner.inert = false; inner.replaceChildren(); }
  const index = minis.indexOf(m);
  if (index >= 0) minis.splice(index, 1);
}
function fitMini(m) {
  if (m.disposed || !m.term || !m.host.isConnected) return;
  m.refresh?.();
  const inner = $('.mini-in', m.host);
  const el = $('.xterm-screen', inner) || inner;
  const w = el.offsetWidth || 1, h = el.offsetHeight || 1;
  // Mounting a visible preview must not move the rows below it.
  if (m.card || m.host.classList.contains('win-term-preview')) {
    const inset = m.card ? 2 * parseFloat(getComputedStyle(m.host).paddingLeft) : 0;
    const width = m.host.clientWidth - inset, height = m.host.clientHeight - inset;
    const scale = Math.min(1, width / w, height / h);
    inner.style.transform = `translate(${(width - w * scale) / 2}px, ${(height - h * scale) / 2}px) scale(${scale})`;
    return;
  }
  const s = Math.min(1, m.host.clientWidth / w);
  inner.style.transform = `scale(${s})`;
  m.host.style.height = Math.ceil(h * s) + 12 + 'px';
}

function paintScreen(el, r, maxLines) {
  if (selectionIn(el)) return; // repainting would drop the user's selection
  if (!r?.ok || !Array.isArray(r.lines)) {
    const message = '읽기 실패: ' + (r?.error || '');
    if (el.dataset.txt != null) delete el.dataset.txt;
    if (el.textContent !== message) el.textContent = message;
    return;
  }
  let lines = r.lines;
  let end = lines.length;
  while (end && !lines[end - 1]) end--;
  if (end < lines.length) lines = lines.slice(0, end);
  let txt = lines.join('\n');
  if (maxLines) {
    // Filter before trimming the card so a wrapped report cannot leave its tail behind.
    txt = visibleChatReports(txt, true);
    if (end > maxLines) txt = txt.split('\n').slice(-maxLines).join('\n');
  }
  if (el.dataset.txt === txt) return;
  const atBottom = ChatFeed.atEnd(el);
  const terms = el.id === 'scr' ? termsOf(state.sel.hl) : [];
  el.dataset.txt = txt;
  const line = el.id === 'scr' && state.sel.fromSearch && Number(state.sel.line);
  const screen = Number.isInteger(line) && state.search.result?.screens?.find(c => String(c.id) === String(state.sel.id));
  const chosen = screen?.hits?.find(h => h.line === line)?.text;
  const selected = chosen ? lines.reduce((best, value, i) => value.trim().startsWith(chosen)
    && (best < 0 || Math.abs(i - line) < Math.abs(best - line)) ? i : best, -1) : -1;
  if (selected >= 0) {
    el.innerHTML = lines.map((value,i) => i === selected ? `<span data-console-match>${hl(value, terms)}</span>` : hl(value, terms)).join('\n');
  } else if (terms.length) el.innerHTML = hl(txt, terms); else el.textContent = txt;
  const match = selected >= 0 && $('[data-console-match]', el);
  if (chosen && !match && !el.dataset.painted) toast('검색한 출력이 변경되었거나 화면을 벗어났습니다.');
  const marks = terms.length && !el.dataset.painted ? el.querySelectorAll('mark') : [];
  if (match && !el.dataset.painted) el.scrollTop = match.offsetTop - el.clientHeight / 2;
  else if (marks.length && !chosen) el.scrollTop = marks[marks.length - 1].offsetTop - el.clientHeight / 2;
  else if (atBottom || !el.dataset.painted) el.scrollTop = el.scrollHeight;
  if (!el.dataset.painted) el.dataset.painted = '1';
}


function terminalInputLabel(collapsed, input) {
  return collapsed ? `${ICO.chevUp} 입력 열기${input?.value ? ' · 초안' : ''}` : `${ICO.chevDown} 입력 접기`;
}

function terminalInputBar(managed, collapsed, keysOpen, badge = '') {
  const keys = [['esc','Esc'],['up','↑','위로'],['down','↓','아래로'],['tab','Tab'],['shift+tab','⇧Tab','Shift+Tab'],
    ['ctrl+c','중단','Ctrl+C · 작업 중단'],['left','←','왼쪽'],['right','→','오른쪽'],['enter','Enter']];
  const input = managed ? 't' : 'con';
  return `<div class="tdock-bar">
    ${managed ? `<button type="button" class="ghost btn-sm" id="tTermIdBadge" title="${badge}" aria-label="${badge}"></button>` : ''}
    <button type="button" id="${input}DockToggle" aria-expanded="${!collapsed}" aria-controls="${input}DockComp" class="ghost btn-sm">${terminalInputLabel(collapsed)}</button>
    <div class="tdock-tools">
      <button type="button" data-term-attach aria-expanded="false" aria-label="첨부" title="파일·산출물 첨부">${ICO.clip}<span>첨부</span></button>
      <button data-copy="1" aria-label="화면 복사" title="선택한 부분 또는 화면 전체 복사">${ICO.copy}<span>복사</span></button>
      <button type="button" id="btn${managed?'Term':'Con'}Bottom" title="터미널 최하단으로 이동" aria-label="최하단">${ICO.chevDown}<span>최하단</span></button>
    </div>
    <div class="tdock-keys-wrap">
      <button type="button" class="ghost btn-sm" id="btnTuiKeys" aria-expanded="${keysOpen}" aria-controls="tuiKeysBox" title="방향키와 특수키 표시">${ICO.keyboard}<span>특수키 표시</span></button>
      <div class="tdock-keys" id="tuiKeysBox" ${keysOpen ? '' : 'hidden'}>
        ${keys.filter(([key])=>managed || key!=='shift+tab').map(([key,name,title])=>`<button type="button" data-key="${key}" title="${title||name}" aria-label="${title||name}">${name}</button>`).join('')}
      </div>
    </div>
    <div data-term-files hidden>
      <button type="button" class="btn-sm" data-term-browse>파일·스크린샷 선택</button>
      <input type="file" class="fpick" multiple hidden>
      <button type="button" class="btn-sm" id="tArt">산출물 삽입</button>
    </div>
  </div>`;
}

function bindTerminalBar(root, reveal) {
  const choose = $('[data-term-files]',root), toggle = $('[data-term-attach]',root);
  const show = open => {
    choose.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
  };
  toggle.onclick = () => { show(choose.hidden); if (!choose.hidden) reveal(); };
  $('[data-term-browse]',root).onclick = () => { show(false); $('.fpick',root).click(); };
  $('#tArt',root).addEventListener('click',()=>show(false));
  choose.addEventListener('keydown',event=>{
    if (event.key==='Escape') { event.stopPropagation(); show(false); toggle.focus(); }
  });
  const btn = $('#btnTuiKeys',root);
  const label = () => {
    const open = btn.getAttribute('aria-expanded')==='true';
    $('span:last-child',btn).textContent = open ? '특수키 접기' : '특수키 표시';
  };
  const update = btn.onclick;
  btn.onclick = () => { update(); label(); };
  label();
}

// Chat and its split terminal can request the same snapshot. Share only an
// in-flight read for this view, never the search context or any sends.
const consoleFrames = new Map();
async function readConsoleFrame(pid, signal, search = false) {
  signal.throwIfAborted();
  const path = '/api/console/read?pid=' + encodeURIComponent(pid) + (search ? '&context=search' : '');
  const key = viewGen + path;
  let frame = consoleFrames.get(key);
  if (!frame) {
    const controller = new AbortController();
    const task = api(path, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
    frame = { task, controller, users: 0 };
    consoleFrames.set(key, frame);
  }
  const remove = () => { if (consoleFrames.get(key) === frame) consoleFrames.delete(key); };
  const release = () => {
    if (--frame.users) return;
    remove();
    frame.controller.abort();
  };
  frame.users++;
  signal.addEventListener('abort', release, { once: true });
  try {
    const result = await frame.task;
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener('abort', release);
    remove();
  }
}

function mountConsoleScreen(hostEl, { pid, gen, s, link = null, chatHost = null }) {
  if (!hostEl) return;
  const linked = !!link;
  const address = link?.address || consoleAddress(pid, s?.sessionId);
  link ||= { ready:false, canSend:()=>link.ready && gen === viewGen && consoleAddressCurrent(address), update:ok=>{ link.ready = !!ok; } };
  const keysOpen = getTuiKeysOpen();
  hostEl.innerHTML = `<div class="full">
    <div class="scr-wrap"><pre class="screen notranslate" id="scr" translate="no">불러오는 중…</pre><button type="button" class="scroll-bottom-btn term-bottom-float" id="btnConFloatBottom" hidden title="터미널 최하단으로 이동" aria-label="터미널 최하단으로 이동">${ICO.chevDown}<span>최하단</span></button></div>
    <div class="term-dock">
      ${terminalInputBar(false,!!chatHost,keysOpen)}
      <div class="tdock-comp" id="conDockComp" ${chatHost ? 'hidden' : ''} style="flex-direction:column;align-items:stretch;gap:6px">
        <div class="att-strip" id="cAttStrip" hidden style="margin:0;max-width:none"></div>
        <div class="row" style="gap:6px;align-items:flex-end;width:100%">
          <textarea id="inp" rows="1" placeholder="입력" aria-label="외부 창 입력" title="보낼 내용 입력 (Enter 전송 · Shift+Enter 줄바꿈 · 빈 칸에서 ↑↓/Esc는 창으로 전달)"></textarea>
          <button class="${chatHost ? '' : 'primary'}" id="btnSend">터미널 전송</button>
        </div>
      </div>
    </div>
  </div>`;
  const fullEl = $('.full', hostEl);
  const tkBtn = $('#btnTuiKeys', fullEl), tkBox = $('#tuiKeysBox', fullEl);
  if (tkBtn && tkBox) tkBtn.onclick = () => {
    const next = tkBox.hidden;
    tkBox.hidden = !next;
    tkBtn.setAttribute('aria-expanded', String(next));
    try { localStorage.setItem('ccd.tuiKeysOpen', next ? '1' : '0'); } catch {}
  };
  const inp = $('#inp', fullEl);
  const conComp = $('#conDockComp', fullEl);
  const conToggle = $('#conDockToggle', fullEl);
  const setConsoleInput = (expanded) => {
    conComp.hidden = !expanded;
    conToggle.setAttribute('aria-expanded', String(expanded));
    conToggle.innerHTML = terminalInputLabel(!expanded,inp);
  };
  conToggle.onclick = () => { setConsoleInput(conComp.hidden); if (!conComp.hidden) inp.focus(); };
  const fitInp = () => { inp.style.height = 'auto'; inp.style.height = Math.min(140, Math.max(36, inp.scrollHeight)) + 'px'; };
  inp.addEventListener('input', fitInp);
  const scrEl = $('#scr', fullEl);
  const conFloatBtn = $('#btnConFloatBottom', fullEl);
  let unread = 0;
  const syncConBottom = () => {
    if (!conFloatBtn || !scrEl) return;
    const bottom = ChatFeed.atEnd(scrEl);
    if (conFloatBtn.hidden !== bottom) conFloatBtn.hidden = bottom;
    if (bottom) unread=0;
    const label = unread ? `새 출력 ${unread}건` : '최하단';
    if (conFloatBtn.getAttribute('aria-label') !== label) {
      $('span:last-child',conFloatBtn).textContent = label;
      conFloatBtn.setAttribute('aria-label',label);
    }
  };
  const scrollConBottom = () => {
    if (!scrEl) return;
    scrEl.scrollTo({ top: scrEl.scrollHeight, behavior: window.hubMotion.reduced() ? 'instant' : 'smooth' });
    setTimeout(syncConBottom, 180);
  };
  if (scrEl) scrEl.addEventListener('scroll', syncConBottom, { passive: true });
  if ($('#btnConBottom', fullEl)) $('#btnConBottom', fullEl).onclick = scrollConBottom;
  if (conFloatBtn) conFloatBtn.onclick = scrollConBottom;
  const reads = scrEl._consoleReads = new AbortController();
  let reading, timer, mode = '', sending = false, refreshPending = false;
  const syncInput = () => {
    const locked = !link.canSend();
    const button = $('#btnSend', fullEl);
    if (button.disabled !== (sending || locked)) button.disabled = sending || locked;
    if (inp.readOnly === locked) return;
    inp.readOnly = locked;
    fullEl.querySelectorAll('[data-key]').forEach(key => { key.disabled = locked; });
  };
  syncInput();
  const current = () => gen === viewGen && fullEl.isConnected && !reads.signal.aborted;
  const schedule = delay => {
    clearTimeout(timer);
    if (mode) timer = setTimeout(tick, delay);
  };
  const refreshAfterSend = () => {
    if (!current() || mode !== 'screen') return;
    if (reading) refreshPending = true;
    else schedule(150);
  };
  const applyFrame = r => {
    link.update(r?.ok && Array.isArray(r.lines), r?.error);
    syncInput();
    if (mode === 'screen') {
      const previous = scrEl.dataset.txt;
      if (link.ready) paintScreen(scrEl,r);
      else if (previous == null) {
        const error = r?.error || '외부 창을 확인할 수 없습니다. 대화 기록은 계속 볼 수 있습니다.';
        if (scrEl.textContent !== error) scrEl.textContent = error;
      }
      if (previous && link.ready && previous !== scrEl.dataset.txt) unread++;
      syncConBottom();
    }
    // Chat supplies live frames. Keep a fallback only for a stalled transcript or a failed read.
    schedule(refreshPending ? 150 : !link.ready ? 3000 : mode === 'chat' ? 15000 : 1000);
    refreshPending = false;
  };
  const tick = async () => {
    if (reading || !mode || !current() || document.hidden) return;
    const request = reading = new AbortController();
    const r = await readConsoleFrame(pid, request.signal, mode === 'screen' && state.sel.fromSearch).catch(e => ({ error:e.message }));
    if (reading !== request) return;
    reading = null;
    if (current() && !document.hidden) applyFrame(r);
  };
  const stop = () => {
    clearTimeout(timer);
    reading?.abort();
    reading = null;
    refreshPending = false;
    mode = '';
  };
  const syncViewer = () => {
    const next = document.hidden || !current() ? '' : fullEl.offsetParent !== null ? 'screen' : linked && chatHost ? 'chat' : '';
    if (mode === next) return;
    const resume = !mode;
    stop();
    mode = next;
    if (!mode) return;
    if (resume && link.ready) { link.update(false); syncInput(); }
    if (mode === 'chat' && link.ready) schedule(15000);
    else void tick();
  };
  const sendKey = async (k) => {
    try {
      if (!link.canSend()) return;
      await sendTerminalAction('/api/console/send', { ...address, keys: [k] });
      refreshAfterSend();
    } catch (error) { toast(error.message, 5000, 'danger'); }
  };
  const cAttCtl = createAttachmentStrip($('#cAttStrip', fullEl), s?.cwd);
  const sendText = async () => {
    if (!cAttCtl.readyToSend()) return;
    const button = $('#btnSend', fullEl);
    if (button.disabled || !link.canSend()) return;
    sending = true;
    const files = cAttCtl.snapshot();
    const raw = inp.value;
    const text = [...files.map(file => quotePath(file.path)), raw].filter(Boolean).join(' ');
    button.disabled = true;
    button.textContent = '전송 중…';
    try {
      await sendTerminalAction('/api/console/send', text ? { ...address, text, submit: true } : { ...address, keys: ['enter'] });
      cAttCtl.discard(files);
      if (inp.value === raw) { inp.value = ''; fitInp(); }
      inpHist?.sent(raw, { preserveNewerDraft: true });
      refreshAfterSend();
    } catch (error) { toast(error.message, 5000, 'danger'); }
    finally { sending = false; syncInput(); button.textContent = '터미널 전송'; }
  };
  if (typeof window.bindEnterSubmit === 'function') window.bindEnterSubmit(inp, sendText);
  const inpHist = window.bindPromptHistory?.(inp, s?.sessionId || `con:${pid}`, { onChange: fitInp, draftScope: 'console:' });
  inp.onkeydown = (e) => {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) return;
    if (e.key === 'Escape') { e.preventDefault(); sendKey('esc'); return; }
    if (!inp.value && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      sendKey(e.key === 'ArrowUp' ? 'up' : 'down');
    }
  };
  $('#btnSend', fullEl).onclick = sendText;
  fullEl.onclick = async (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) return copyText(selectionIn(scrEl) || scrEl.textContent, copy);
    const k = e.target.closest('[data-key]')?.dataset.key;
    if (k && (k!=='ctrl+c' || await confirmHubMessage('현재 터미널 작업을 중단할까요?'))) sendKey(k);
  };
  reads.signal.addEventListener('abort', stop, {once:true});
  document.addEventListener('visibilitychange', syncViewer, {signal:reads.signal});
  const useChatFrame = (id, frame) => {
    if (mode === 'chat' && Number(id) === pid && !reading && current() && !document.hidden) applyFrame(frame);
  };
  if (linked && chatHost) chatHost._consoleFrame = useChatFrame;
  syncViewer();
  const addPath = (txt) => { setConsoleInput(true); inp.value += (inp.value && !inp.value.endsWith(' ') ? ' ' : '') + txt; fitInp(); inp.focus(); };
  bindTerminalBar(fullEl,()=>setConsoleInput(true));
  $('#tArt',fullEl).onclick=()=>pickArtifact(abs=>addPath(quotePath(abs)));
  const addFiles = (fl, it, ent) => { setConsoleInput(true); return cAttCtl.addFiles(fl, it, ent); };
  attachFileInput(fullEl, addPath, s?.cwd, {
    onFiles: addFiles,
    onPaths: (paths, entries) => { setConsoleInput(true); cAttCtl.addPaths(paths, entries); },
  });
  bindFilePick(fullEl, addPath, s?.cwd, { onFiles: addFiles });
  if (!chatHost && mode === 'screen') inp.focus();
  return { syncChatPane(next) {
    if (chatHost === next) return syncViewer();
    if (chatHost?._consoleFrame === useChatFrame) delete chatHost._consoleFrame;
    chatHost = next;
    if (linked && chatHost) chatHost._consoleFrame = useChatFrame;
    syncViewer();
    setConsoleInput(!chatHost || !!inp.value);
    $('#btnSend', fullEl).classList.toggle('primary', !chatHost);
  } };
}

function viewConsole() {
  const gen = viewGen;
  const pid = Number(state.sel.id);
  const c = state.consoles.find(x => Number(x.id) === pid);
  const bound = state.sel.session || (c && sessionOfConsole(c)?.sessionId);
  const address = consoleAddress(pid, bound);
  const matches = () => {
    if (gen !== viewGen || state.sel.kind !== 'console' || Number(state.sel.id) !== pid) return false;
    const current = state.consoles.find(x => Number(x.id) === pid);
    const live = current && sessionOfConsole(current)?.sessionId;
    return consoleAddressCurrent(address) && (!bound || !live || live === bound);
  };
  const s = (bound && state.live.find(item => item.sessionId === bound)) || recentSession(bound) || null;
  const sid = bound;
  if (sid) state.sel.session = sid;
  const link = { address, ready:false, canSend:() => link.ready && matches() };
  const isContentTab = (state.tab === 'files' && !!sid) || state.tab === 'floorplan';
  let initialPanels = window.ACH_DOCK ? window.ACH_DOCK.getDockOpen('term', isContentTab ? null : state.tab) : ['term'];
  if (!sid) initialPanels = initialPanels.filter((p) => p !== 'chat');
  if (!initialPanels.length) initialPanels = ['term'];

  const title = esc(c ? consoleLabel(c) : 'pid ' + state.sel.id);
  setSessionBar(`${state.sel.fromSearch ? `<button type="button" class="ghost btn-sm session-back" data-back-results aria-label="검색 결과">${ICO.chevLeft}<span>검색 결과</span></button>` : ''}<h2 title="${title}"><span data-session-title>${title}</span></h2>`,
    dockTopSegHTML({ openSet: new Set(initialPanels), isContentTab, hasTerm: true, hasChat: !!sid, showFiles: !!sid, curTab: state.tab }),
    `<button id="btnConMore" class="ghost icon-btn btn-sm desk" aria-label="콘솔 메뉴" aria-haspopup="menu" aria-expanded="false">${ICO.more}</button>`,
    sid ? { sessionId: sid } : null, folderTarget(s || c || {}, false, true));

  let dock = null;
  $('#bar').onclick = (e) => {
    if (e.target.closest('[data-back-results]')) return select({ kind:'search', restoreScroll:true });
    const dt = e.target.closest('[data-dock-toggle]');
    if (dt) {
      const p = dt.dataset.dockToggle;
      if (isContentTab || !dock) {
        const next = new Set(initialPanels);
        next.add(p);
        window.ACH_DOCK?.saveDockOpen('term', [...next]);
        return select(state.sel, 'dock', true);
      }
      dock.togglePanel(p);
      return;
    }
    const pvSide = e.target.closest('[data-pv-side]');
    if (pvSide) {
      const kind = pvSide.dataset.pvSide;
      if (isContentTab || !dock) {
        select(state.sel, 'dock', true);
        setTimeout(() => window.ACH_PREVIEW?.openPanel?.(kind), 60);
        return;
      }
      window.ACH_PREVIEW?.togglePanel?.(kind);
      return;
    }
    const b = e.target.closest('[data-tab]');
    if (b) return select(state.sel, b.dataset.tab, true);
    const more = e.target.closest('#btnConMore');
    if (more) {
      e.stopPropagation();
      openMoreMenu(more, [
        { label: '창 앞으로 가져오기', icon: ICO.external, onClick: () => api('/api/console/focus', { method: 'POST', body: { pid } }) },
        sid ? { label: '다른 계정 · 에이전트로 이어하기', icon: ICO.swap, onClick: () => openSwitch(sid) } : null,
      ]);
    }
  };
  if (state.tab === 'files' && sid) return renderArtifacts(sid, gen, '', $('#view'), {name:c ? consoleLabel(c) : 'pid ' + pid, cwd:s?.cwd || c?.cwd || ''});
  if (state.tab === 'floorplan' && typeof renderStandaloneFloorplan === 'function') {
    return renderStandaloneFloorplan(s?.cwd || c?.cwd || '', gen, {
      sessionId: sid || '',
      onInsertPrompt: async (txt, submit) => {
        if (submit) {
          if (!matches()) throw new Error('연결된 콘솔 창을 확인할 수 없습니다.');
          await sendTerminalAction('/api/console/send', { ...address, text: txt, submit: true });
          toast('콘솔 창에 수정 지시를 전달했습니다');
        } else {
          await copyText(txt);
        }
        select(state.sel, 'dock', true);
      },
    });
  }

  let winCtl = null;
  let termCtl = null;
  let chatMounted = false;
  let codeMounted = false;
  let chatScrollEl = null;
  const ensureChatMounted = () => {
    if (chatMounted || !sid || !dock) return;
    chatMounted = true;
    const mounted = mountChatWorkspace(dock.getBody('chat'), {
      sid,
      gen,
      composerOpts: { consolePid: pid, consoleLink: link, agent: s?.agent || 'claude', cwd: s?.cwd || '', compact: true },
    });
    chatScrollEl = mounted?.scrollEl || null;
  };
  const ensureCodeMounted = () => {
    if (codeMounted || !dock) return;
    codeMounted = true;
    window.HUB_CODE?.mount?.(dock.getBody('code'), { cwd: s?.cwd || s?.codeRoot || '' });
  };

  dock = window.ACH_DOCK.createDockWorkspace({
    hostEl: $('#view'),
    mode: 'term',
    openPanels: initialPanels,
    panelsMeta: {
      term: { title: '터미널', icon: ICO.terminal },
      ...(sid ? { chat: { title: '채팅 창', icon: ICO.chat, onShow: ensureChatMounted } } : {}),
      code: { title: '코드', icon: ICO.code || ICO.folder, onShow: ensureCodeMounted },
      windows: { title: '창', icon: ICO.monitor, onShow: () => winCtl?.resume(), onHide: () => winCtl?.pause() },
    },
    onOpenChange: (openList) => {
      syncBarDockButtons(openList);
      if (openList.includes('chat')) ensureChatMounted();
      if (openList.includes('code')) ensureCodeMounted();
      termCtl?.syncChatPane(openList.includes('chat') ? chatScrollEl : null);
    },
  });

  const identity = document.createElement('div');
  identity.className = 'console-identity';
  identity.innerHTML = `<strong>외부 창 · ${esc(c?.procs?.[0]?.name || c?.title || s?.agent || '콘솔')} · ${pid}</strong><span>연결 확인 중…</span>`;
  dock.wsEl.before(identity);
  let last = '';
  link.update = (ok, error) => {
    if (!identity.isConnected) return;
    const wasReady = link.ready;
    link.ready = !!ok && matches();
    const badge = $('span',identity);
    if (link.ready) last = new Date().toLocaleTimeString(uiLocale(), { hour12:false });
    const label = (link.ready ? '연결됨' : '읽기 전용') + (last ? ` · ${last}` : '');
    if (badge.textContent !== label) badge.textContent = label;
    if (identity.dataset.readonly !== String(!link.ready)) identity.dataset.readonly = String(!link.ready);
    const tip = [identity.firstElementChild.textContent, last && `마지막 수신 ${last}`, error || (!link.ready && '대상 창 확인 필요'), '보기를 닫아도 외부 창은 유지됩니다.'].filter(Boolean).join(' · ');
    if (identity.title !== tip) identity.title = tip;
    if (wasReady !== link.ready) link.onChange?.();
  };
  if (sid && dock.isOpen('chat')) ensureChatMounted();
  if (dock.isOpen('code')) ensureCodeMounted();
  termCtl = mountConsoleScreen(dock.getBody('term'), { pid, gen, s, link, chatHost: chatScrollEl });
  winCtl = window.ACH_DOCK.mountWindowsPane({
    rootEl: dock.getBody('windows'),
    consolePid: pid,
    sessionId: sid || '',
    cwd: s?.cwd || '',
    gen,
    isOpen: () => !!dock?.isOpen('windows'),
    onCount: (n) => { const c = $('#bar [data-dock-win-cnt]'); if (c) c.textContent = n > 0 ? String(n) : ''; },
  });
}

const PTY_KEYS = { enter: '\r', esc: '\x1b', tab: '\t', 'shift+tab': '\x1b[Z', up: '\x1b[A', down: '\x1b[B', left: '\x1b[D', right: '\x1b[C', 'ctrl+c': '\x03' };
async function sendTerminalAction(endpoint, body) {
  const result = await api(endpoint, { method: 'POST', body, requireOk: true, signal: AbortSignal.timeout(45000) });
  if(!result?.ok)throw Object.assign(new Error(result?.error || '입력 전달을 확인하지 못했습니다.'),{delivery:result?.delivery});
  return result;
}

// Typing stays pipelined. Only a switch to the HTTP composer waits for the PTY.
function terminalSocketKeys(checking, stalled) {
  let sent = 0, through = 0, slow, deadline, resume;
  function watch() {
    slow = setTimeout(() => checking(true), 900);
    deadline = setTimeout(stalled, 10000);
  }
  function reset() {
    clearTimeout(slow);
    clearTimeout(deadline);
    checking(false);
  }
  function settle(ok) {
    resume?.(ok);
    resume = null;
  }
  return {
    get pending() { return through < sent; },
    get waiting() { return !!resume; },
    issue() {
      if (sent === through) watch();
      return ++sent;
    },
    wait() { return new Promise(done => { resume = done; }); },
    confirm({seq,ok}) {
      if (!Number.isSafeInteger(seq) || seq <= through || seq > sent) return;
      through = seq;
      reset();
      if (ok !== true || through === sent) settle(ok === true);
      if (through < sent) watch();
    },
    close() { reset(); settle(false); }
  };
}

async function copyText(text, button) {
  if (!text) return toast('복사할 내용이 없습니다');
  try {
    const origin = window.hubStyleFx?.copyPoint?.(button);
    let copied = false;
    if (window.isSecureContext && navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(text); copied = true; } catch {}
    }
    if (!copied) {
      const focused = document.activeElement;
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      try {
        ta.select();
        if (!document.execCommand('copy')) throw new Error('클립보드에 쓸 수 없습니다.');
      } finally {
        ta.remove();
        focused?.focus({ preventScroll: true });
      }
    }
    if (button?.isConnected) {
      button.classList.add('copy-success');
      clearTimeout(button._copyTimer);
      button._copyTimer = setTimeout(() => button.classList.remove('copy-success'), 1400);
    }
    window.hubStyleFx?.copied?.(origin);
    toast(`복사됨 (${text.length.toLocaleString()}자)`);
  } catch (e) { toast('복사 실패: ' + e.message); }
}
// selected text inside el (for the plain-text console screens)
const selectionIn = (el) => { const sel = window.getSelection(); return sel && !sel.isCollapsed && el && el.contains(sel.anchorNode) ? sel.toString() : ''; };
let termInputCollapsed = false;
try { termInputCollapsed = localStorage.getItem('ccd.dockCollapsed') === '1'; } catch {}
function getTuiKeysOpen() {
  try {
    const v = localStorage.getItem('ccd.tuiKeysOpen');
    if (v === '1') return true;
    if (v === '0') return false;
  } catch {}
  return IS_MOBILE && window.innerHeight>570;
}

function mountManagedTermScreen(hostEl, { t, gen, chatHost = null, onHintTab = null, embedded = false }) {
  if (!hostEl) return;
  const termId = t?.id || state.sel.id;
  const copyIdLabel = '터미널 ID 복사';
  const copyIdTooltip = esc(`${copyIdLabel} (t:${termId})`);
  let dockCollapsed = chatHost ? true : termInputCollapsed;
  const keysOpen = getTuiKeysOpen();
  hostEl.innerHTML = `<div class="full"><div id="termwrap"><div class="termhint" id="termConnectionStatus" role="status" hidden></div><button type="button" class="scroll-bottom-btn term-bottom-float" id="btnTermFloatBottom" hidden title="터미널 최하단으로 이동" aria-label="터미널 최하단으로 이동">${ICO.chevDown}<span>최하단</span></button></div>
    <div class="term-dock">
      ${terminalInputBar(true,dockCollapsed,keysOpen,copyIdTooltip)}
      <div class="tdock-comp" id="tDockComp" ${dockCollapsed ? 'hidden' : ''} style="flex-direction:column;align-items:stretch;gap:6px">
        <div class="att-strip" id="tAttStrip" hidden style="margin:0;max-width:none"></div>
        <div class="row" style="gap:6px;align-items:flex-end;width:100%">
          <textarea id="tin" rows="1" aria-label="터미널 프롬프트" placeholder="입력" title="터미널 프롬프트 · Enter 전송" enterkeyhint="send"></textarea>
          <button class="${chatHost ? '' : 'primary'}" id="tsend" title="터미널에 프롬프트 전송 (Enter)">터미널 전송</button>
        </div>
      </div>
    </div></div>`;

  const fullEl = $('.full', hostEl);
  const wrapEl = $('#termwrap', fullEl);
  wrapEl.setAttribute('translate', 'no');
  wrapEl.classList.add('notranslate');
  const screen = createHubTerminal({ cols: t?.cols || 80, rows: t?.rows || 24, fontFamily: terminalFallbackFont, fontSize: IS_MOBILE ? 11 : 13, cursorBlink: true, scrollback: 1000, theme: terminalTheme() });
  let screenReads = new AbortController();
  const fit = new FitAddon.FitAddon();
  screen.loadAddon(fit);
  screen.open(wrapEl);
  patchXtermWidthCache(screen);
  themedTerminals.add(screen);
  const termIdBadge = $('#tTermIdBadge', fullEl);
  termIdBadge.textContent = `t:${termId}`;
  termIdBadge.setAttribute('aria-label', `t:${termId} · 터미널 ID 복사`);
  termIdBadge.onclick = () => copyText(`t:${termId}`);
  const termFloatBtn = $('#btnTermFloatBottom', fullEl);
  let bottomRaf = 0, unread = false, readingFrom;
  let previousCols = screen.cols, previousRows = screen.rows;
  const syncTermBottom = () => {
    if (bottomRaf) return;
    bottomRaf = requestAnimationFrame(() => {
      bottomRaf = 0;
      if (!termFloatBtn || !screen || disposed) return;
      const buf = screen.buffer?.active;
      const up = buf && buf.baseY > buf.viewportY;
      termFloatBtn.hidden = !up;
      // Timer, spinner and cursor repaints do not add lines to scrollback.
      if (!up) unread = false;
      // A marker follows the old first screen line even after the 1,000-line buffer fills.
      const resized = screen.cols !== previousCols || screen.rows !== previousRows;
      if (up && !resized && readingFrom?.line >= 0 && readingFrom.line < buf.baseY) unread = true;
      if (!up || unread || resized || readingFrom?.isDisposed) {
        readingFrom?.dispose();
        readingFrom = undefined;
      }
      if (up && !unread && !readingFrom) readingFrom = screen.registerMarker(-buf.cursorY);
      previousCols = screen.cols;
      previousRows = screen.rows;
      const label = unread ? '새 출력 · 최하단' : '최하단';
      if (termFloatBtn.getAttribute('aria-label') === label) return;
      $('span:last-child',termFloatBtn).textContent = label;
      termFloatBtn.setAttribute('aria-label',label);
    });
  };
  const scrollTermBottom = () => {
    if (!screen) return;
    screen.scrollToBottom();
    syncTermBottom();
    if (!IS_MOBILE) screen.focus();
  };
  if ($('#btnTermBottom', fullEl)) $('#btnTermBottom', fullEl).onclick = scrollTermBottom;
  if (termFloatBtn) termFloatBtn.onclick = scrollTermBottom;
  screen.onScroll(syncTermBottom);
  screen.onWriteParsed(syncTermBottom);

  let hintAt = 0;
  wrapEl.addEventListener('wheel', (e) => {
    if (e.deltaY >= 0 || screen.buffer.active.viewportY > 0 || Date.now() - hintAt < 8000) return;
    hintAt = Date.now();
    const h = document.createElement('div');
    h.className = 'termhint';
    h.innerHTML = '터미널에는 화면 한 장 분량만 남습니다 (Windows 콘솔 특성). 이전 대화는 <button class="linkbtn" data-htab="chat">"채팅 창" 패널 함께 열기</button>';
    h.querySelectorAll('[data-htab]').forEach((b) => (b.onclick = () => (onHintTab ? onHintTab(b.dataset.htab) : select(state.sel, b.dataset.htab, true))));
    wrapEl.appendChild(h);
    setTimeout(() => h.remove(), 7000);
  }, { passive: true });

  const connectionNote = $('#termConnectionStatus', fullEl);
  let detectedResume = null;
  let resumeBannerShown = false;
  const resumeSessionAction = async (info, btn, idleLabel, skipPermissions) => {
    btn.disabled = true;
    btn.textContent = '세션 여는 중…';
    try {
      const res = await api('/api/term/new', {
        method: 'POST',
        body: {
          kind: info.kind,
          cwd: t?.cwd || '',
          resume: info.sessionId, skipPermissions,
          ...(t?.model ? {model:t.model} : {}), ...(t?.effort ? {effort:t.effort} : {}),
          ...(t?.account?.id ? { account: t.account.id } : {}),
        },
      });
      if (res?.id) {
        select({ kind: 'term', id: res.id }, embedded ? 'split' : undefined);
      } else {
        throw new Error('새 터미널 ID를 받지 못했습니다');
      }
    } catch (err) {
      toast(err?.message || '세션을 이어서 열지 못했습니다', 4000, 'danger');
      btn.disabled = false;
      btn.textContent = idleLabel;
    }
  };
  const makeResumeBannerContent = (targetEl, info) => {
    targetEl.replaceChildren();
    const span = document.createElement('span');
    span.textContent = `${info.kind} 세션이 종료/정지되었습니다 (${info.sessionId.slice(0, 8)})`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.cssText = 'background:var(--accent);color:var(--on-accent);border:0;border-radius:6px;padding:3px 10px;font-size:12px;font-weight:600;cursor:pointer;margin-left:8px';
    btn.textContent = '이 세션 이어서 실행 ↻';
    const auto = document.createElement('input');
    auto.type = 'checkbox';
    auto.checked = !IS_REMOTE && t?.skipPermissions === true && t.sessionId === info.sessionId && !t.folderContext?.managed;
    const label = document.createElement('label');
    label.append(auto, ' YOLO 자동 승인');
    label.hidden = IS_REMOTE;
    btn.onclick = () => resumeSessionAction(info, btn, '이 세션 이어서 실행 ↻', !IS_REMOTE && auto.checked);
    targetEl.append(span, label, btn);
  };
  let chatResumeEl = null;
  const syncChatResumeBanner = (info) => {
    const parent = chatHost?.parentElement;
    if (!parent) return;
    if (!chatResumeEl || !chatResumeEl.isConnected) {
      chatResumeEl = parent.querySelector('#chatResumeBanner') || document.createElement('div');
      chatResumeEl.id = 'chatResumeBanner';
      chatResumeEl.setAttribute('role', 'status');
      chatResumeEl.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:6px 12px;padding:8px 12px;border-radius:8px;background:var(--panel);color:var(--text);border:1px solid var(--line-strong);font-size:12.5px';
      const compHost = parent.querySelector('.composer, .chat-comp, [data-chat-comp]');
      if (compHost && compHost.parentElement === parent) parent.insertBefore(chatResumeEl, compHost);
      else chatHost.after(chatResumeEl);
    }
    makeResumeBannerContent(chatResumeEl, info);
    chatResumeEl.hidden = false;
  };
  const showResumeBanner = (info) => {
    if (!info?.sessionId) return;
    resumeBannerShown = true;
    if (connectionNote) {
      connectionNote.style.background = 'var(--panel)';
      connectionNote.style.color = 'var(--text)';
      connectionNote.style.border = '1px solid var(--line-strong)';
      connectionNote.style.boxShadow = '0 6px 20px rgba(0,0,0,0.28)';
      makeResumeBannerContent(connectionNote, info);
      connectionNote.hidden = false;
    }
    syncChatResumeBanner(info);
  };
  const checkingLabel = '이전 입력 접수 확인 중';
  let checkingInput = false, connectionText = '';
  const showConnection = (message) => {
    if (!message && resumeBannerShown) return;
    if (!message && checkingInput) message = checkingLabel;
    if (!resumeBannerShown && connectionText === message) return;
    connectionText = message;
    resumeBannerShown = false;
    connectionNote.style.background = '';
    connectionNote.style.color = '';
    connectionNote.style.border = '';
    connectionNote.style.boxShadow = '';
    connectionNote.textContent = message;
    connectionNote.hidden = !message;
    if (chatResumeEl) chatResumeEl.hidden = true;
  };
  let ws, disposed = false, connected = false, exited = t?.exited != null;
  let polling = false, httpReady = false;
  const viewHistory = terminalViewHistory(t,screen);
  const pendingInput = [];
  let lastPlain = false, bufferedChars = 0, inputTimer, inputInFlight = false, pollTimer, pollInFlight = false, refreshAfterPoll = false;
  let lastHttpInputAt = 0;
  let replaced = false;
  const start = t?.startedAt;
  const binding = { id:termId, ...(start && {expectedStartedAt:start}) };
  const current = () => !disposed && !replaced && gen === viewGen && wrapEl.isConnected;
  function launchChanged() {
    if (!current()) return;
    replaced = true;
    discardSocketInput();
    clearTimeout(retryWsTimer);
    clearTimeout(snapshotTimer);
    clearTimeout(pollTimer);
    clearInterval(viewerBeat);
    screenReads.abort();
    candidate?.close();
    ws?.close();
    screen.reset();
    screen.options.disableStdin = true;
    $('#tsend', fullEl).disabled = true;
    for (const key of fullEl.querySelectorAll('[data-key]')) key.disabled = true;
    showConnection('선택한 터미널이 바뀌었습니다.');
    const reopen = document.createElement('button');
    reopen.type = 'button';
    reopen.className = 'linkbtn';
    reopen.textContent = '다시 열기';
    reopen.onclick = async () => {
      reopen.disabled = true;
      await refreshOverview();
      if (disposed || gen !== viewGen || !wrapEl.isConnected) return;
      reopen.disabled = false;
      const next = state.terms.find(item => String(item.id) === String(termId));
      if (!next || next.restoring || state.hubDown) return toast('새 세션을 확인할 수 없습니다.');
      select({kind:'term', id:termId}, embedded ? 'split' : state.tab);
    };
    connectionNote.append(' ', reopen);
  }
  const visible = () => !document.hidden && wrapEl.offsetParent !== null;
  let wasVisible = visible() ? undefined : false;
  const streamPath = '/api/term/stream';
  const refreshOutput = () => {
    if (!current() || !polling || !visible()) return;
    clearTimeout(pollTimer);
    if (pollInFlight) refreshAfterPoll = true;
    else pollTimer = setTimeout(poll, 0);
  };
  let socketKeys;
  function checking(active) {
    if (active && (!current() || exited || resumeBannerShown)) return;
    if (checkingInput === active) return;
    checkingInput = active;
    if (active && connectionNote.hidden) showConnection(checkingLabel);
    if (!active && current() && !exited && connectionText === checkingLabel) showConnection('');
  }
  function discardSocketInput(warn = false) {
    const unknown = socketKeys?.pending;
    const queued = pendingInput.some(item => item.data || item.action);
    socketKeys?.close();
    socketKeys = null;
    clearPending();
    if (warn && current() && !exited && (unknown || queued)) toast(queued
      ? '앞선 입력을 확인하지 못해 뒤따른 입력을 중단했습니다. 터미널을 확인하세요.'
      : '입력 전달을 확인하지 못했습니다.', 5000, 'danger');
  }
  function writeSocket(data) {
    const seq = socketKeys && !isTerminalReport(data) ? socketKeys.issue() : undefined;
    ws.send(JSON.stringify({ type:'input', data, seq }));
  }
  // A resize, a control key and a dock submission are ordering boundaries.
  // Never continue a partially rejected command with its queued Enter.
  function clearPending() {
    clearTimeout(inputTimer);
    inputTimer = undefined;
    for (const item of pendingInput) item.cancel?.();
    if (current() && !exited && pendingInput.some(item => item.cols)) {
      lastCols = lastRows = 0;
      scheduleResize();
    }
    pendingInput.length = bufferedChars = 0;
  }
  async function drainInput() {
    while (pendingInput.length) {
      if (!current() || exited) { clearPending(); return; }
      const item = pendingInput.shift();
      bufferedChars -= item.data?.length || 0;
      let slow;
      try {
        if (item.action) {
          if (socketKeys?.pending && !await socketKeys.wait()) { item.cancel(); clearPending(); return; }
          if (!await item.action()) { clearPending(); return; }
          continue;
        }
        // A hidden viewer rejects input. Finish previously accepted keys through
        // the scoped HTTP route without waking the hidden screen or replaying a write.
        const live = ws?.readyState === WebSocket.OPEN;
        if (live && item.cols) {
          if (wasVisible !== false) ws.send(JSON.stringify({type:'resize', ...item}));
          else lastCols = lastRows = 0;
          continue;
        }
        const scoped = item.expectedSessionId && state.features?.streamReceipts;
        if (item.data && live && wasVisible !== false && !scoped) {
          writeSocket(item.data);
          continue;
        }
        if (item.data) slow = setTimeout(() => checking(true), 900);
        // A failed screen read doesn't invalidate a previously accepted, scoped key.
        if (!httpReady && (!start || (!polling && !live))) throw new Error('터미널 연결이 끊겼습니다. 재연결 후 다시 입력하세요.');
        const reply = await api(streamPath, { method:'POST', body:{...binding, ...item},
          signal:AbortSignal.timeout(10000), requireOk:true });
        if (reply?.ok !== true) throw new Error('입력 전달을 확인하지 못했습니다.');
        if (item.data) {
          lastHttpInputAt = Date.now();
          refreshOutput();
        }
      } catch (error) {
        if (error.code === 'TERMINAL_CHANGED') return launchChanged();
        if (item.cols) { lastCols = lastRows = 0; continue; }
        const skipped = pendingInput.some(next => next.data || next.action);
        clearPending();
        if (current() && !item.action) toast(skipped
          ? '앞선 입력을 확인하지 못해 뒤따른 입력을 중단했습니다. 터미널을 확인하세요.'
          : error.message, 5000, 'danger');
        return;
      } finally {
        if (slow) { clearTimeout(slow); checking(false); }
      }
    }
  }
  function flushInput() {
    clearTimeout(inputTimer);
    inputTimer = undefined;
    if (inputInFlight || !pendingInput.length) return;
    inputInFlight = true;
    drainInput().finally(() => {
      inputInFlight = false;
      if (pendingInput.length) flushInput();
    });
  }
  function sendDock(action) {
    return new Promise((resolve, reject) => {
      pendingInput.push({
        cancel: () => resolve(null),
        async action() {
          try {
            const result = await action();
            const skipped = result?.queued && pendingInput.some(item => item.data);
            resolve(skipped ? {...result, skippedInput:true} : result);
            return !!result && !skipped;
          }
          catch (error) { reject(error); throw error; }
        }
      });
      flushInput();
    });
  }
  const send = (data) => {
    if (!current() || !visible()) return false;
    if (data.length > 400_000) {
      toast('터미널 입력이 너무 깁니다. 나누어 입력해 주세요.', 5000, 'danger');
      return false;
    }
    const live = ws?.readyState === WebSocket.OPEN;
    if (!exited && (httpReady || (live && inputInFlight && !isTerminalReport(data)))) {
      if (bufferedChars + data.length > 400_000) flushInput();
      if (bufferedChars + data.length > 400_000 || pendingInput.length >= 512) {
        clearPending();
        toast('터미널 입력이 너무 깁니다. 나누어 입력해 주세요.', 5000, 'danger');
        return false;
      }
      const last = pendingInput.at(-1);
      const immediate = /[\x00-\x1f\x7f-\x9f]/.test(data);
      const expectedSessionId = termSubmitting ? tinTarget?.sessionId : undefined;
      if (!immediate && lastPlain && last?.data && last.expectedSessionId === expectedSessionId) last.data += data;
      else pendingInput.push({data, expectedSessionId});
      lastPlain = !immediate;
      bufferedChars += data.length;
      if (immediate) flushInput();
      else inputTimer ??= setTimeout(flushInput, 16);
      return true;
    }
    if (exited || !live) {
      showConnection(exited ? '종료된 터미널입니다.' : '터미널 연결이 끊겼습니다. 재연결 후 다시 입력하세요.');
      return false;
    }
    writeSocket(data);
    return true;
  };
  let lastCols = 0, lastRows = 0, resizeTimer = 0, awaitingSnapshot = false, resyncRaf = 0;
  const resyncTerminal = () => {
    if (resyncRaf) return;
    resyncRaf = requestAnimationFrame(() => {
      resyncRaf = 0;
      if (!current() || !visible() || !screen || !wrapEl.clientWidth || !wrapEl.clientHeight) return;
      try {
        if (awaitingSnapshot) return;
        screen.refresh(0, Math.max(0, screen.rows - 1));
        const buf = screen.buffer?.active;
        if (buf && buf.baseY === buf.viewportY) screen.scrollToBottom();
      } catch {}
    });
  };
  const resize = () => {
    if (!current()) return;
    const show = visible();
    if (show !== wasVisible) {
      const resume = wasVisible === false;
      wasVisible = show;
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type:'viewer', visible:show, deferOutput:true }));
      if (!show) {
        clearTimeout(pollTimer);
        clearTimeout(retryWsTimer);
        screenReads.abort();
      } else if (resume) { lastCols = lastRows = 0; wakeTerminal(); resyncTerminal(); }
    }
    if (!show || awaitingSnapshot || !wrapEl.clientWidth || !wrapEl.clientHeight) return;
    resyncTerminal();
    try {
      screen.element.style.zoom = '';
      const local = fit.proposeDimensions?.();
      if (local && local.cols === lastCols && local.rows === lastRows) {
        fitTerminalViewer(screen, wrapEl);
        return;
      }
      if (local && (ws?.readyState === WebSocket.OPEN || httpReady)) {
        // Keep parsing the old grid until the host acknowledges this size.
        lastCols = local.cols;
        lastRows = local.rows;
        fitTerminalViewer(screen, wrapEl);
      } else return;
    } catch { return; }
    if (screen.cols === lastCols && screen.rows === lastRows) return;
    if (ws?.readyState === WebSocket.OPEN && !inputInFlight) ws.send(JSON.stringify({ type: 'resize', cols: lastCols, rows: lastRows }));
    else {
      if (pendingInput.at(-1)?.cols) pendingInput.pop();
      pendingInput.push({ cols: lastCols, rows: lastRows });
      flushInput();
    }
  };
  const scheduleResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 80);
  };
  applyTerminalFont(screen, resize);
  const layoutObserver = new ResizeObserver(scheduleResize);
  layoutObserver.observe(wrapEl);
  wrapEl.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !current() || (screen.cols === lastCols && screen.rows === lastRows)) return;
    lastCols = lastRows = 0;
    scheduleResize();
  }, {passive:true});
  const showExit = (code) => {
    exited = true;
    discardSocketInput();
    screen?.write(`\r\n\x1b[90m[프로세스 종료: ${code}]\x1b[0m\r\n`);
    const fallbackSid = (typeof resolveTermSessionId === 'function' ? resolveTermSessionId(t) : t?.sessionId) || '';
    const info = detectedResume || (fallbackSid && ['codex', 'claude', 'agy'].includes(t?.agent)
      ? { kind: t.agent, sessionId: fallbackSid } : null);
    if (info && (code !== 0 || detectedResume)) showResumeBanner(info);
  };
  // Headless mode already answered terminal queries in buffered output.
  let replaying = 0;
  const replay = (data, done, sizes, cols, rows) => {
    replaying++;
    replayTerminal(screen, current, data, () => { replaying--; if (current()) done?.(); }, sizes, cols, rows);
  };
  const poll = async () => {
    if (!current() || exited || !polling || pollInFlight || !visible()) return;
    if (screenReads.signal.aborted) screenReads = new AbortController();
    pollInFlight = true;
    try {
      const qs = new URLSearchParams({ ...binding, cursor:viewHistory.cursor });
      const packet = await api(`${streamPath}?${qs}`, { requireOk: true, signal: AbortSignal.any([screenReads.signal, AbortSignal.timeout(5000)]) });
      if (!current() || !polling || screenReads.signal.aborted || !visible()) return;
      const needsResize = !httpReady;
      httpReady = true;
      const reply = viewHistory.append(packet, packet.reset !== false, connected);
      if (reply.reset && connected) screen?.write('\x1bc');
      connected = true;
      if (needsResize || reply.reset) {
        awaitingSnapshot = true;
        if (reply.cols > 0 && reply.rows > 0) screen.resize(reply.cols, reply.rows);
        lastCols = 0; lastRows = 0;
        replay(reply.data || '', () => {
          if (!current() || !polling) return;
          if (reply.anchor != null) screen.scrollToLine(reply.anchor);
          awaitingSnapshot = false;
          resize();
        }, reply.sizes, reply.cols, reply.rows);
      } else {
        if (reply.data || reply.cols !== screen.cols || reply.rows !== screen.rows) {
          await new Promise(done => replay(reply.data || '', done, reply.sizes, reply.cols, reply.rows));
          if (current() && polling && visible()) fitTerminalViewer(screen, wrapEl);
        }
      }
      if (reply.data) chatHost?._notifyOutput?.();
      showConnection('');
      if (reply.exited != null) { showExit(reply.exited); return; }
    } catch (error) {
      if (!current() || !polling || screenReads.signal.aborted) return;
      if (error.code === 'TERMINAL_CHANGED') return launchChanged();
      httpReady = false;
      awaitingSnapshot = false;
      if (current() && polling) showConnection(error.message);
    } finally {
      pollInFlight = false;
      if (current() && !exited && polling && visible()) {
        // HTTP fallback (no WebSocket, e.g. behind a relay that drops upgrades): poll fast enough that output does not lag visibly
        const delay = refreshAfterPoll ? 0 : !httpReady ? 2000 : Date.now() - lastHttpInputAt < 1200 ? 80 : 300;
        refreshAfterPoll = false;
        pollTimer = setTimeout(poll, delay);
      }
    }
  };
  let retryWsTimer = 0, viewerBeat = 0;
  let pendingWriteChunks = [], writeRaf = 0;
  const flushScreenWrite = () => {
    writeRaf = 0;
    if (!pendingWriteChunks.length || !current()) { pendingWriteChunks = []; return; }
    const data = pendingWriteChunks.join('');
    pendingWriteChunks = [];
    screen?.write(data);
    chatHost?._notifyOutput?.();
  };
  const queueScreenWrite = (data, recovered) => {
    if (!data) return;
    const hit = terminalResumeFromText(t,data);
    if (hit) detectedResume = hit;
    if (recovered) {
      if (writeRaf) { cancelAnimationFrame(writeRaf); flushScreenWrite(); }
      replay(data);
      chatHost?._notifyOutput?.();
      return;
    }
    pendingWriteChunks.push(data);
    if (!writeRaf) writeRaf = requestAnimationFrame(flushScreenWrite);
  };
  let candidate, snapshotTimer;
  const fallback = () => {
    if (!current() || exited || !visible()) return;
    if (!polling) {
      polling = true;
      showConnection('터미널 화면을 다시 불러오는 중…');
      void poll();
    }
    clearTimeout(retryWsTimer);
    retryWsTimer = setTimeout(() => connect(true), 10_000);
  };
  const connect = (upgradeFromPoll = false) => {
    if (!current() || exited || candidate || !visible() || (httpReady && !upgradeFromPoll)) return;
    if (!upgradeFromPoll && ws && ws.readyState < WebSocket.CLOSING) return;
    clearTimeout(retryWsTimer);
    const cursor = viewHistory.cursor;
    let socket;
    try {
      const qs = new URLSearchParams({id:termId, ...(start && {start})});
      if (cursor) qs.set('cursor',cursor);
      socket = new WebSocket(hubAuthUrl(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/term?${qs}`));
    } catch { fallback(); return; }
    candidate = socket;
    let receivedSnapshot = false, unanswered = 0, initialSize;
    const stalled = () => {
      clearTimeout(snapshotTimer);
      // A stalled close handshake must not prevent HTTP recovery.
      socket.onopen = socket.onmessage = socket.onclose = null;
      if (candidate === socket) candidate = null;
      if (ws === socket) { clearInterval(viewerBeat); awaitingSnapshot = false; discardSocketInput(true); ws = null; }
      try { socket.close(); } catch {}
      fallback();
    };
    snapshotTimer = setTimeout(stalled, window.HUB_RELAY ? 5000 : 3000);
    socket.onopen = () => {
      if (!current() || exited) { socket.close(); return; }
      clientIncident('WebSocket', termId, '연결됨');
      if (!polling) showConnection('터미널 화면을 불러오는 중…');
    };
    const backlog = [];
    let restoring = false;
    const receive = (msg) => {
      if (msg.type === 'input-ack') { socketKeys?.confirm(msg); return; }
      if (msg.type === 'viewer-ack') { unanswered = 0; return; }
      if (restoring) { backlog.push(msg); return; }
      if (msg.type === 'resize' && msg.relayHeartbeat) {
        clearInterval(viewerBeat);
        const probe = () => {
          if (!current() || exited || socket !== ws || socket.readyState !== WebSocket.OPEN || !visible()) return;
          if (unanswered >= 2) {
            stalled();
            return;
          }
          unanswered++;
          socket.send(JSON.stringify({ type:'viewer', visible:visible(), probe:true }));
        };
        viewerBeat = setInterval(probe, 10000);
        probe();
      }
      if (msg.type === 'resize' && msg.cols > 0 && msg.rows > 0) {
        if (writeRaf) { cancelAnimationFrame(writeRaf); flushScreenWrite(); }
        if (receivedSnapshot && (screen.cols !== msg.cols || screen.rows !== msg.rows)) {
          restoring = true;
          screen.write('', () => {
            if (!current() || socket !== ws) return;
            screen.resize(msg.cols, msg.rows);
            if (visible()) { fitTerminalViewer(screen, wrapEl); resyncTerminal(); }
            restoring = false;
            for (const frame of backlog.splice(0)) receive(frame);
          });
        } else if (!receivedSnapshot) screen.resize(msg.cols, msg.rows);
      }
      if (msg.type === 'data') msg = viewHistory.append(msg, !receivedSnapshot && !msg.resumed, connected);
      if (msg.type === 'data' && !receivedSnapshot) {
        if (connected && !msg.resumed) screen?.write('\x1bc');
        connected = true;
        showConnection('');
        receivedSnapshot = true;
        detectedResume ||= terminalResumeFromText(t,msg.data);
        restoring = true;
        replay(msg.data || '', () => {
          if (!current() || socket !== ws) return;
          if (msg.anchor != null) screen.scrollToLine(msg.anchor);
          restoring = false;
          awaitingSnapshot = false;
          for (const frame of backlog.splice(0)) receive(frame);
          resize();
          resyncTerminal();
          chatHost?._notifyOutput?.();
        }, msg.sizes);
      } else if (msg.type === 'data') queueScreenWrite(msg.data, msg.replay || msg.recovered);
      if (msg.type === 'input-error') toast(msg.error, 5000, 'danger');
      if (msg.type === 'exit') {
        flushScreenWrite();
        showExit(msg.code);
        void refreshOverview();
        chatHost?._notifyOutput?.();
      }
    };
    socket.onmessage = (event) => {
      if (!current() || exited || (socket !== candidate && socket !== ws)) return;
      let msg;
      try { msg = JSON.parse(event.data); } catch { stalled(); return; }
      if (candidate === socket) {
        if (msg?.type === 'resize') { initialSize = msg; return; }
        if (msg?.type !== 'data') { if (msg?.type === 'exit') stalled(); return; }
        // An in-flight HTTP read may have delivered part of this cursor's delta.
        if (inputInFlight || pendingInput.length || (msg.resumed && cursor!==viewHistory.cursor)) { stalled(); return; }
        clearTimeout(snapshotTimer);
        candidate = null;
        ws = socket;
        if (initialSize?.inputAck && start) socketKeys = terminalSocketKeys(checking, stalled);
        polling = httpReady = false;
        awaitingSnapshot = true;
        clearTimeout(pollTimer);
        wasVisible = undefined;
        lastCols = lastRows = 0;
        if (initialSize) receive(initialSize);
      }
      receive(msg);
    };
    socket.onclose = event => {
      if (socket === candidate) { clearTimeout(snapshotTimer); candidate = null; }
      else if (socket === ws) {
        clearInterval(viewerBeat);
        awaitingSnapshot = false;
        discardSocketInput(event.code !== 4009);
        ws = null;
      }
      else return;
      if (!current() || exited) return;
      if (event.code === 4009) return launchChanged();
      clientIncident('WebSocket', termId, '연결 종료 · ' + event.code);
      if (!receivedSnapshot) return fallback();
      showConnection('터미널 연결이 끊겼습니다. 재연결 중…');
      retryWsTimer = setTimeout(() => connect(false), 500);
    };
  };
  connect();
  screen.onData(data => { if (!replaying || !isTerminalReport(data)) send(data); });
  let pasteWithShift = false;
  screen.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true;
    const k = e.key.toLowerCase();
    if (t?.agent === 'codex' && e.ctrlKey && !e.altKey && !e.shiftKey && k === 'r') { e.preventDefault(); return false; }
    if ((e.ctrlKey || e.metaKey) && k === 'c' && (e.shiftKey || screen.hasSelection())) { copyText(screen.getSelection()); screen.clearSelection(); return false; }
    if ((e.ctrlKey || e.metaKey) && k === 'v') { pasteWithShift = !!e.shiftKey; return false; }
    if (window.HUB_SHORTCUTS?.match(e)) return false;
    if (e.ctrlKey && !e.altKey && !e.metaKey && e.shiftKey && (k === 'i' || k === 'm' || e.code === 'Backquote')) return false;
    if ((e.altKey || e.ctrlKey) && !e.metaKey && !e.shiftKey && /^Digit[1-9]$/.test(e.code)) return false;
    if ((e.altKey || e.ctrlKey) && !e.metaKey && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return false;
    return true;
  });
  wrapEl.addEventListener('contextmenu', (e) => { if (screen?.hasSelection()) { e.preventDefault(); copyText(screen.getSelection()); screen.clearSelection(); } });

  const tin = $('#tin', fullEl);
  const comp = $('#tDockComp', fullEl);
  const fitTin = () => {
    if (!tin) return;
    tin.style.height = 'auto';
    tin.style.height = Math.min(140, Math.max(36, tin.scrollHeight)) + 'px';
  };
  const dockToggle = $('#tDockToggle', fullEl);
  const setInputCollapsed = (collapsed) => {
    dockCollapsed = collapsed;
    if (!chatHost) {
      termInputCollapsed = dockCollapsed;
      try { localStorage.setItem('ccd.dockCollapsed', dockCollapsed ? '1' : '0'); } catch {}
    }
    comp.hidden = dockCollapsed;
    dockToggle.innerHTML = terminalInputLabel(dockCollapsed,tin);
    dockToggle.setAttribute('aria-expanded', String(!dockCollapsed));
  };
  tin.addEventListener('input', () => { if (dockCollapsed && tin.value) setInputCollapsed(false); fitTin(); });
  dockToggle.onclick = () => {
    setInputCollapsed(!dockCollapsed);
    setTimeout(() => { resize(); if (dockCollapsed && !IS_MOBILE) screen?.focus(); else if (!dockCollapsed) tin.focus(); }, 30);
  };
  const tkBtn = $('#btnTuiKeys', fullEl), tkBox = $('#tuiKeysBox', fullEl);
  if (tkBtn && tkBox) tkBtn.onclick = () => {
    const next = tkBox.hidden;
    tkBox.hidden = !next;
    tkBtn.setAttribute('aria-expanded', String(next));
    try { localStorage.setItem('ccd.tuiKeysOpen', next ? '1' : '0'); } catch {}
    setTimeout(resize, 30);
  };
  bindTerminalBar(fullEl,()=>setInputCollapsed(false));
  const tAttCtl = createAttachmentStrip($('#tAttStrip', fullEl), t?.cwd);
  const insert = (txt) => {
    if (dockCollapsed) {
      if (!send(txt.endsWith(' ') ? txt : txt + ' ')) return;
      if (!IS_MOBILE) screen?.focus();
      toast('터미널에 파일 경로를 입력했습니다');
      return;
    }
    tin.value += (tin.value && !tin.value.endsWith(' ') ? ' ' : '') + txt;
    tin.dispatchEvent(new Event('input'));
    tin.focus();
  };
  const onTermFiles = (files, items, entries) => {
    if (dockCollapsed) return false;
    tAttCtl.addFiles(files, items, entries);
    return true;
  };
  attachFileInput(fullEl, insert, t?.cwd, {
    onFiles: onTermFiles,
    onPaths: (paths, entries) => {
      if (dockCollapsed) return false;
      tAttCtl.addPaths(paths, entries);
    },
    shouldPassCtrlV: (e, dt, files) => {
      const shifted = pasteWithShift;
      pasteWithShift = false;
      return !IS_REMOTE && !IS_MOBILE && !shifted && !!t?.agent && (files.length > 0 || !dt?.getData('text/plain'));
    },
    sendCtrlV: () => send('\x16'),
  });
  let termSubmitting = false;
  let lastTermSentText = '';
  let lastTermSentAt = 0;
  const submit = async () => {
    if (replaced) return toast('세션 상태가 변경되었습니다. 다시 열어 주세요.', 4000, 'danger');
    const submitBtn = $('#tsend', fullEl);
    if (termSubmitting || submitBtn.disabled) return toast('이전 입력을 전송 중입니다.');
    if (exited) return toast('종료된 터미널입니다. 세션을 재개해 주세요.', 4000, 'danger');
    if (slash?.dispatch()) return;
    slash?.close();
    const typed = tin.value;
    const nativeCommand = slash?.native(typed.trim());
    if (!nativeCommand?.tui && !dockCollapsed && !tAttCtl.readyToSend()) return;
    const files = !nativeCommand?.tui && !dockCollapsed ? tAttCtl.snapshot() : [];
    const attPaths = files.map(file => quotePath(file.path));
    const v = [...attPaths, typed].filter(Boolean).join(' ');
    const sendText = nativeCommand
      ? (attPaths.length
          ? `${nativeCommand.command} ${[...attPaths, nativeCommand.text.slice(nativeCommand.command.length).trim()].filter(Boolean).join(' ')}`
          : nativeCommand.text)
      : v;
    const now = Date.now();
    if (!v) {
      if (now - lastTermSentAt < 600) return;
      send('\r');
      return;
    }
    if (v === lastTermSentText && now - lastTermSentAt < 1500) {
      return toast('방금 보낸 내용입니다. 다시 보내려면 잠시 후 Enter를 누르세요.');
    }
    termSubmitting = true;
    lastTermSentText = v;
    lastTermSentAt = now;
    submitBtn.disabled = true;
    submitBtn.textContent = '전송 중…';
    const target = tinTarget;
    const shell = !t?.agent && terminalShellChoices.some(([kind]) => kind === t?.kind);
    const cursor = shell ? null : chatSendCursor(chatHost);
    try {
      const isPromptSlash = Boolean(nativeCommand && !nativeCommand.tui && (nativeCommand.takesArgs || sendText.trim() !== nativeCommand.command));
      const r = await sendDock(() => {
        if (target !== tinTarget || !current() || exited) return null;
        const scope = {id:termId, expectedStartedAt:target.startedAt, expectedSessionId:target.sessionId};
        if (shell) return sendTerminalAction(streamPath, {...scope, data: sendText + '\r'});
        return sendTerminalAction('/api/term/send', {
          ...scope, text: sendText, submit: true, clearDraft: true,
          nativeSlash: Boolean(nativeCommand && !isPromptSlash), queueIfBusy: !nativeCommand || isPromptSlash,
        });
      });
      if (!r) { lastTermSentAt = 0; return; }
      target.history?.sent(typed, { preserveNewerDraft: true });
      if (target !== tinTarget || !current()) return;
      tAttCtl.discard(files);
      if (tin.value === typed) { tin.value = ''; fitTin(); }
      if (r.queued) {
        toast(r.skippedInput ? '메시지가 대기열에 있어 뒤따른 키 입력은 보내지 않았습니다.' : '전송 대기열에 추가했습니다.');
        void refreshOverview();
      }
      else if (shell) refreshOutput();
      else if (sendText.trim() && (!nativeCommand || isPromptSlash)) recordPendingChatMessage(chatHost, { termId, text: sendText.trim(), submittedText: r.submittedText, cursor });
    } catch (err) {
      lastTermSentAt = 0;
      if (target !== tinTarget || !current()) return;
      if (err.code === 'TERMINAL_CHANGED') return launchChanged();
      toast(err.message, 5000, 'danger');
      return;
    } finally {
      termSubmitting = false;
      submitBtn.disabled = replaced;
      submitBtn.textContent = '터미널 전송';
    }
    if (nativeCommand?.tui && !IS_MOBILE) screen?.focus();
  };
  const slash = typeof bindSlashPicker === 'function' ? bindSlashPicker(tin, () => {
    const term = state.terms.find(item => String(item.id) === String(termId)) || t;
    return {
      term, sid: resolveTermSessionId(term), cwd: term?.cwd || '', agent: term?.agent, accountId: term?.account?.id,
      openChatAction: (action, args) => {
        if (!chatHost?.getClientRects().length) {
          if (onHintTab) onHintTab();
          else $('#bar [data-dock-toggle="chat"]')?.click();
        }
        openSlashChatAction(action, args, $('#view .chat-comp-host'), $('#view .chat-scroll'));
      },
    };
  }, submit) : null;
  // after the slash picker, so an open picker keeps ↑/↓ for its own list
  let tinTarget;
  function bindTerminalDraft(next) {
    const sessionId = next?.sessionId || undefined;
    const startedAt = next?.startedAt;
    const previous = tinTarget;
    if (previous && (next?.restoring || (previous.startedAt === startedAt && previous.sessionId === sessionId))) return;
    const key = resolveTermSessionId(next) || termDraftKey(termId);
    const adopt = previous && !previous.sessionId && sessionId && previous.startedAt === startedAt &&
      (previous.key === key || previous.key === termDraftKey(termId));
    previous?.life.abort();
    if (previous && !adopt) {
      if (!replaced && pendingInput.some(item => item.data || item.action)) toast('연결된 대화가 바뀌었습니다.');
      clearPending();
      tin.value = '';
      tAttCtl.clear();
      lastTermSentAt = 0;
      slash?.close();
    }
    const life = new AbortController();
    const history = window.bindPromptHistory?.(tin, key, {
      onChange: fitTin, draftScope: 'terminal:', lifetime: life.signal,
    });
    if (adopt && history?.saveDraftIfEmpty() && previous.key !== key) previous.history?.clearDraft();
    tinTarget = Object.assign(adopt ? previous : {}, { key, sessionId, startedAt, history, life });
    if (previous && !tin.value) fitTin();
  }
  tin._syncTerminalDraft = () => {
    const next = state.terms.find(item => String(item.id) === String(termId));
    if (next && !next.restoring && start && next.startedAt && next.startedAt !== start) launchChanged();
    if (next) bindTerminalDraft(next);
  };
  tin._syncTerminalDraft();
  if (!tinTarget) bindTerminalDraft(t);
  $('#tsend', fullEl).onclick = submit;
  $('#tArt', fullEl).onclick = () => pickArtifact((abs) => insert(quotePath(abs)));
  if (typeof window.bindEnterSubmit === 'function') window.bindEnterSubmit(tin, submit);
  tin.onkeydown = (e) => {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) return;
    if (e.key === 'Escape') { e.preventDefault(); send(PTY_KEYS.esc); if (!IS_MOBILE) screen?.focus(); return; }
    if (!tin.value) {
      if (e.key === 'ArrowUp' && !e.altKey && !e.shiftKey) { e.preventDefault(); send(PTY_KEYS.up); return; }
      if (e.key === 'ArrowDown' && !e.altKey && !e.shiftKey) { e.preventDefault(); send(PTY_KEYS.down); return; }
      if (e.key === 'Tab') { e.preventDefault(); send(e.shiftKey ? PTY_KEYS['shift+tab'] : PTY_KEYS.tab); return; }
    }
    // ↑/↓ in the box recall sent prompts (bindPromptHistory); Alt+↑/↓ always go to the terminal (menus, CLI history)
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      send(e.key === 'ArrowUp' ? PTY_KEYS.up : PTY_KEYS.down);
    }
  };
  fullEl.addEventListener('click', async (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      if (screen?.hasSelection()) { copyText(screen.getSelection(), copy); screen.clearSelection(); return; }
      const b = screen.buffer.active, lines = [];
      for (let i = 0; i < b.length; i++) lines.push(b.getLine(i)?.translateToString(true) ?? '');
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      return copyText(lines.join('\n'), copy);
    }
    const k = e.target.closest('[data-key]')?.dataset.key;
    if (k && PTY_KEYS[k] && (k!=='ctrl+c' || await confirmHubMessage('현재 터미널 작업을 중단할까요?'))) {
      send(PTY_KEYS[k]);
      if (!IS_MOBILE) screen?.focus();
    }
  });
  bindFilePick(fullEl, insert, t?.cwd, { onFiles: onTermFiles });
  const onResizeEv = () => { if (!fullEl.isConnected) return cleanupTermListeners(); resize(); };
  const onVisEv = () => { if (!fullEl.isConnected) return cleanupTermListeners(); resize(); };
  function wakeTerminal() {
    if (!current() || exited || !visible()) return;
    if (polling) {
      refreshOutput();
      fallback();
    } else if (!ws || ws.readyState === WebSocket.CLOSED) connect();
  }
  const cleanupTermListeners = () => {
    tinTarget?.life.abort();
    clearTimeout(snapshotTimer);
    candidate?.close();
    candidate = null;
    clearTimeout(retryWsTimer);
    clearInterval(viewerBeat);
    clearTimeout(resizeTimer);
    if (bottomRaf) { cancelAnimationFrame(bottomRaf); bottomRaf = 0; }
    if (writeRaf) { cancelAnimationFrame(writeRaf); writeRaf = 0; }
    if (resyncRaf) { cancelAnimationFrame(resyncRaf); resyncRaf = 0; }
    layoutObserver.disconnect();
    window.removeEventListener('resize', onResizeEv);
    window.removeEventListener('focus', onResizeEv);
    document.removeEventListener('visibilitychange', onVisEv);
    window.removeEventListener('online',wakeTerminal);
    window.removeEventListener('pageshow',wakeTerminal);
  };
  window.addEventListener('resize', onResizeEv);
  window.addEventListener('focus', onResizeEv);
  document.addEventListener('visibilitychange', onVisEv);
  window.addEventListener('online',wakeTerminal);
  window.addEventListener('pageshow',wakeTerminal);
  const syncChatPane = (next) => {
    if (!!next === !!chatHost) return;
    chatHost = next;

    setInputCollapsed(!tin.value && (chatHost ? true : termInputCollapsed));
    $('#tsend', fullEl).classList.toggle('primary', !chatHost);
  };
  setTimeout(() => {
    if (gen !== viewGen) return;
    resize();
    if (!current() || !visible() || IS_MOBILE || document.querySelector('.drw-backdrop, dialog[open]') || document.activeElement?.matches('input, textarea, [contenteditable=true]')) return;
    if (chatHost) $('textarea', chatHost.parentElement)?.focus();
    else screen?.focus();
  }, 60);
  const dispose = () => {
    if (disposed) return;
    if (!exited && !replaced && (socketKeys?.waiting || pendingInput.some(item => item.data || item.action)))
      toast('화면 전환으로 대기 중이던 터미널 입력을 취소했습니다.', 5000, 'danger');
    if (!exited && !replaced) viewHistory.remember();
    disposed = true;
    if (disposeTerminalView === dispose) disposeTerminalView = null;
    screenReads.abort();

    cleanupTermListeners();
    discardSocketInput();
    clearTimeout(pollTimer);
    ws?.close();
    themedTerminals.delete(screen);
    screen.dispose();
  };
  if (!embedded) disposeTerminalView = dispose;
  const redraw = () => { lastCols = lastRows = 0; resize(); };
  return { resize, redraw, syncChatPane, dispose, focus: () => screen.focus() };
}

function viewTerm() {
  const gen = viewGen;
  const id = String(state.sel.id);
  clearTimeout(chatPollTimer);
  const t = state.terms.find(x => String(x.id) === id);
  const sid = resolveTermSessionId(t);
  const artSid = sid || (t ? `term:${t.id}` : '');
  const ag = t?.agent || (t?.codex ? 'codex' : t?.agy ? 'agy' : t?.claude ? 'claude' : null);

  const pj = projectOfTerm(t);
  const isContentTab = state.tab === 'files' || state.tab === 'floorplan';
  let initialPanels = window.ACH_DOCK ? window.ACH_DOCK.getDockOpen('term', isContentTab ? null : state.tab) : ['term', 'chat'];
  if (!ag && !sid) initialPanels = ['term'];
  else if (!initialPanels.length) initialPanels = ['term'];

  const title = esc(t ? termLabel(t) : '터미널');
  const projectName = esc(pj?.name || 'Project');
  const back = state.sel.project || pj
    ? `<button id="btnBackProject" class="ghost btn-sm session-back" aria-label="${projectName}" data-proj-id="${esc(state.sel.project || pj.id)}">${ICO.chevLeft}<span>${projectName}</span></button>`
    : '';
  setSessionBar(`${back}<h2 title="더블클릭하여 명칭 변경" style="cursor:pointer">${ag ? agentIcon(ag) : ''}<span data-session-title title="${title}">${title}</span></h2>
    <span id="termLiveBadge" class="term-live-pill exited">연결 확인 중…</span>`,
    dockTopSegHTML({ openSet: new Set(initialPanels), isContentTab, hasTerm: true, hasChat: true, showFiles: true, curTab: state.tab }),
    `${t?.hibernation ? '<button type="button" class="primary btn-sm" id="btnWakeTerm">세션 재개</button>' : ''}${(t?.remoteRun?.tmuxSession || t?.remoteReattach) && t.exited !== null ? '<button type="button" class="btn-sm" id="btnRemoteReattach">원격 재연결</button>' : ''}<button id="btnTermMore" class="ghost icon-btn btn-sm" aria-label="세션 메뉴" title="세션 메뉴" aria-haspopup="menu" aria-expanded="false">${ICO.more}</button>`,
    { termId: String(id), sessionId: sid, cwd: t?.cwd }, folderTarget(t || { id }, true));
  paintActiveTermStatus();

  let dock = null;
  const doRenameTerm = () => {
    const current = state.terms.find(term => String(term.id) === String(id));
    if (current) renameSessionItem({ termId: id, currentTitle: termLabel(current) });
  };
  $('#bar h2')?.addEventListener('dblclick', doRenameTerm);
  $('#bar').onclick = async (e) => {
    const remote = e.target.closest('#btnRemoteReattach');
    if (remote) {
      remote.disabled = true;
      try {
        const result = await api('/api/term/remote-reattach', { method: 'POST', requireOk: true, body: { id } });
        await refreshOverview();
        if (gen === viewGen) select({ kind: 'term', id: String(result.id) }, 'term');
      } catch (error) { toast(error.message, 5000, 'danger'); }
      finally { remote.disabled = false; }
      return;
    }
    const wake = e.target.closest('#btnWakeTerm');
    if (wake) {
      wake.disabled = true;
      wake.textContent = '재개 중…';
      try {
        const result = await api('/api/term/wake', { method: 'POST', requireOk: true, body: { id, startedAt: t?.startedAt } });
        await refreshOverview();
        if (gen === viewGen) select({ kind: 'term', id: String(result.id) }, state.tab);
      } catch (error) {
        toast(error.message, 5000, 'danger');
      } finally {
        wake.disabled = false;
        wake.textContent = '세션 재개';
      }
      return;
    }
    const bp = e.target.closest('#btnBackProject');
    if (bp) {
      const project = state.sel.project || pj?.id || t?.projectTask?.projectId;
      const version = state.sel.projectVersion ?? pj?.tasks.find((task) => task.id === t?.projectTask?.taskId)?.version;
      return openProject(project, state.sel.projectTab || (version ? 'terms' : undefined), version);
    }
    const dt = e.target.closest('[data-dock-toggle]');
    if (dt) {
      const p = dt.dataset.dockToggle;
      if (isContentTab || !dock) {
        const next = new Set(initialPanels);
        next.add(p);
        window.ACH_DOCK?.saveDockOpen('term', [...next]);
        return select(state.sel, 'dock', true);
      }
      dock.togglePanel(p);
      return;
    }
    const pvSide = e.target.closest('[data-pv-side]');
    if (pvSide) {
      const kind = pvSide.dataset.pvSide;
      if (isContentTab || !dock) {
        select(state.sel, 'dock', true);
        setTimeout(() => window.ACH_PREVIEW?.openPanel?.(kind), 60);
        return;
      }
      window.ACH_PREVIEW?.togglePanel?.(kind);
      return;
    }
    const tb = e.target.closest('[data-tab]');
    if (tb) return select(state.sel, tb.dataset.tab, true);
    const more = e.target.closest('#btnTermMore');
    if (more) {
      e.stopPropagation();
      return openMoreMenu(more, [
        ...mobileSessionItems(more),
        t?.cwd ? {heading:t.cwd} : null,
        dock?.isOpen('term') ? { label:'터미널 화면 다시 그리기', icon:ICO.refresh || ICO.terminal, onClick:() => termCtl?.redraw() } : null,
        window.openSessionShareDrawer ? { label: '현재 세션 공유', icon: ICO.share || ICO.external, onClick: () => window.openSessionShareDrawer(`term:${id}`) } : null,
        t?.cwd ? (!IS_REMOTE
          ? {
              label: '폴더 열기',
              icon: ICO.folder,
              onClick: async () => {
                const r = await api('/api/fs/open-dir', { method: 'POST', body: { path: t.cwd } }).catch((er) => ({ error: er.message }));
                if (r?.error) return toast(r.error, 4000, 'danger');
                toast('탐색기에서 폴더를 열었습니다 (PC)');
              },
            }
          : { label: '작업 폴더 복사', icon: ICO.folder, onClick: () => copyText(t.cwd) }) : null,
        t?.cwd ? {
          label: '명령창 열기 (cmd)',
          icon: ICO.terminal,
          onClick: async () => {
            const nt = await api('/api/term/new', { method: 'POST', body: { kind: 'cmd', cwd: t.cwd } }).catch((er) => ({ error: er.message }));
            if (nt?.error || !nt?.id) return toast(nt?.error || 'cmd를 열지 못했습니다', 4000, 'danger');
            await refreshOverview();
            select({ kind: 'term', id: nt.id });
          },
        } : null,
        { divider: true },
        { heading:`터미널 t:${id} · ${t?.operator ? '관제 세션' : t && closedHistoryId(t) ? '종료 시 대화 기록 삭제' : '대화 기록 유지'}` },
        {
          disabled: !!t?.operator,
          label: '터미널 종료',
          icon: ICO.trash,
          tone: 'danger',
          onClick: () => confirmAndCloseTerm(id),
        },
      ]);
    }
  };
  if (state.tab === 'files') return renderArtifacts(artSid, gen, t?.id || '');
  if (state.tab === 'floorplan' && typeof renderStandaloneFloorplan === 'function') {
    const termCwd = t?.cwd || pj?.cwd || '';
    return renderStandaloneFloorplan(termCwd, gen, {
      sessionId: artSid || sid || '',
      termId: t?.id || '',
      startedAt: t?.startedAt || 0,
      project: pj || null,
      onInsertPrompt: async (txt, submit) => {
        if (submit) {
          await sendTerminalAction('/api/term/send', { id: t.id, expectedStartedAt: t.startedAt, expectedSessionId: t.sessionId || undefined, text: txt, submit: true });
          toast('터미널에 수정 지시를 전달했습니다');
          select(state.sel, 'dock', true);
        } else {
          window.ACH_DOCK?.saveDockOpen('term', ['term', ...initialPanels.filter((p) => p !== 'term')]);
          select(state.sel, 'dock', true);
          setTimeout(() => {
            const inp = $('#tin');
            if (inp) {
              inp.value = (inp.value ? inp.value + ' ' : '') + txt;
              inp.dispatchEvent(new Event('input'));
              inp.focus();
            }
          }, 80);
        }
      },
    });
  }

  let termCtl = null;
  let winCtl = null;
  let chatMounted = false;
  let codeMounted = false;
  let chatScrollEl = null;

  const ensureTermMounted = () => {
    if (termCtl || !dock) return;
    termCtl = mountManagedTermScreen(dock.getBody('term'), {
      t,
      gen,
      chatHost: dock.isOpen('chat') ? chatScrollEl : null,
      onHintTab: () => dock?.togglePanel('chat', true),
    });
  };
  const ensureChatMounted = () => {
    if (chatMounted || !dock) return;
    chatMounted = true;
    const mounted = mountChatWorkspace(dock.getBody('chat'), {
      sid,
      gen,
      composerOpts: { termId: t?.id || state.sel.id, agent: ag || 'claude', cwd: t?.cwd || pj?.cwd || '', compact: true },
    });
    chatScrollEl = mounted?.scrollEl || null;
  };
  let progressOnTerm = false;
  function syncProgress(panes) {
    if (!window.QUICK_TUNNEL || !t || t.projectTask || t.operator || t.research || !dock) return;
    const terminalOnly = panes.includes('term') && !panes.includes('chat');
    if (terminalOnly === progressOnTerm) return;
    if (terminalOnly) ensureTermMounted();
    const shell = terminalOnly ? $('#termwrap',dock.getBody('term'))?.parentElement : chatScrollEl?.parentElement;
    if (!shell) return;
    progressOnTerm = terminalOnly;
    window.ChatProgress?.mount(shell,{termId:id,...(t.startedAt && {startedAt:t.startedAt}),...(sid && {sessionId:sid})});
  }
  const ensureCodeMounted = () => {
    if (codeMounted || !dock) return;
    codeMounted = true;
    window.HUB_CODE?.mount?.(dock.getBody('code'), { cwd: t?.cwd || t?.codeRoot || pj?.cwd || pj?.codeRoot || '' });
  };

  dock = window.ACH_DOCK.createDockWorkspace({
    hostEl: $('#view'),
    mode: 'term',
    openPanels: initialPanels,
    panelsMeta: {
      term: { title: '터미널', icon: ICO.terminal, onShow: () => {
        ensureTermMounted();
        setTimeout(() => termCtl?.resize(), 30);
      } },
      chat: { title: '채팅 창', icon: ICO.chat, onShow: ensureChatMounted },
      code: { title: '코드', icon: ICO.code || ICO.folder, onShow: ensureCodeMounted },
      windows: { title: '창', icon: ICO.monitor, onShow: () => winCtl?.resume(), onHide: () => winCtl?.pause() },
    },
    onOpenChange: (openList) => {
      syncBarDockButtons(openList);
      if (openList.includes('chat')) ensureChatMounted();
      if (openList.includes('code')) ensureCodeMounted();
      termCtl?.syncChatPane(openList.includes('chat') ? chatScrollEl : null);
      syncProgress(openList);
    },
  });

  if (dock.isOpen('chat')) ensureChatMounted();
  if (dock.isOpen('code')) ensureCodeMounted();
  if (dock.isOpen('term')) ensureTermMounted();
  syncProgress(initialPanels);
  winCtl = window.ACH_DOCK.mountWindowsPane({
    rootEl: dock.getBody('windows'),
    termId: t?.id || state.sel.id,
    sessionId: t?.sessionId || '',
    cwd: t?.cwd || pj?.cwd || '',
    gen,
    isOpen: () => !!dock?.isOpen('windows'),
    onCount: (n) => { const c = $('#bar [data-dock-win-cnt]'); if (c) c.textContent = n > 0 ? String(n) : ''; },
  });
}
