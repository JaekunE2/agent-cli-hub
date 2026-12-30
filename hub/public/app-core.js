// Agent CLI Hub — frontend
const qs = new URLSearchParams(location.search);
let TOKEN = qs.get('t') || '';
try { if (TOKEN) localStorage.setItem('ccd-token', TOKEN); else TOKEN = localStorage.getItem('ccd-token') || ''; } catch {}
// opened on this PC (127.0.0.1/localhost): the server put the token into the page — any browser profile works
if (window.LOCAL_TOKEN && TOKEN !== window.LOCAL_TOKEN) { TOKEN = window.LOCAL_TOKEN; try { localStorage.setItem('ccd-token', TOKEN); } catch {} }
if (qs.get('t')) { qs.delete('t'); history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash); }
let hubCookieReady = !window.QUICK_TUNNEL && !!window.LOCAL_TOKEN;
const hubRelayPrefix = window.HUB_RELAY_BASE?.replace(/\/+$/, '') || location.pathname.match(/^\/h\/[a-z0-9-]+(?=\/|$)/i)?.[0] || '';
window.hubWebAppUnavailable = () => window.HUB_RELAY_READONLY
  ? '읽기 전용 기기에서는 앱을 열 수 없습니다. 허브 PC에서 이 기기에 전체 권한을 허용하세요.'
  : '허브 PC의 config.json에서 해당 webApps 항목에 HTTPS remoteUrl을 등록하고 허브를 다시 시작하세요. 전체 권한 기기에서 열 수 있습니다.';
window.hubWebAppBase = (id) => window.HUB_NATIVE_WEB_APPS
  ? (window.HUB_RELAY_NATIVE ? (window.hubApprovedAppUrl?.(id) || hubRelayPrefix + '/api/webapps/unavailable') : `/api/webapps/${encodeURIComponent(id)}/view`)
  : `${hubRelayPrefix}/app-${encodeURIComponent(id)}/${hubRelayPrefix ? 'relay-session' : encodeURIComponent(TOKEN)}`;
window.hubAuthUrl = (u) => {
  if (!u || typeof u !== 'string') return u || '';
  if (window.HUB_NATIVE_WEB_APPS && !u.startsWith('/api/')) {
    try { if (new URL(u,location.href).origin !== location.origin) return u; } catch { return ''; }
  }
  if (hubRelayPrefix && u.startsWith('/api/')) return hubRelayPrefix + u;
  if (!window.QUICK_TUNNEL && hubCookieReady) return u;
  const tok = typeof TOKEN === 'string' ? TOKEN : '';
  if (!tok || /[?&]t=/.test(u)) return u;
  return `${u}${u.includes('?') ? '&' : '?'}t=${encodeURIComponent(tok)}`;
};
if (!window.QUICK_TUNNEL && TOKEN && !hubCookieReady) {
  fetch('/api/auth/cookie', { headers: { 'x-token': TOKEN }, credentials: 'same-origin' })
    .then((r) => { if (r.ok) hubCookieReady = true; })
    .catch(() => {});
}
function hubLazyView(path,names) {
  for (const name of names) {
    let pending;
    const open = async (...args) => {
      const gen = viewGen;
      const host = args[0] instanceof HTMLElement ? args[0] : null;
      if (pending?.gen===gen && pending.host===host) return;
      const ticket=pending={gen,host};
      const src=new URL(path.slice(1), document.baseURI).href;
      const dest = host || (name==='viewVault' ? $('#view') : null);
      const note = document.createElement('span');
      note.setAttribute('role','status');
      note.className='ums';
      note.textContent='화면 불러오는 중…';
      const timer=setTimeout(()=>{if(gen===viewGen && dest?.isConnected) dest.append(note);},150);
      try {
        await hubLoadScript(src);
        if (window[name]===open) throw Error(name);
      } catch {
        _loadedScripts.delete(src);
        if (gen!==viewGen) return;
        if (dest?.isConnected) {
          const retry=document.createElement('button');
          retry.type='button';
          retry.className='btn-sm';
          retry.textContent='화면 불러오기 실패 · 다시 시도';
          retry.onclick=()=>{retry.remove();if(gen===viewGen)void window[name](...args);};
          dest.append(retry);
        } else toast('화면을 불러오지 못했습니다. 연결을 확인하고 다시 열어주세요.',4500,'danger');
        return;
      } finally {
        if (pending===ticket) pending=null;
        clearTimeout(timer);
        note.remove();
      }
      if (gen!==viewGen || (host && !host.isConnected)) return;
      return window[name](...args);
    };
    window[name]=open;
  }
}
for (const entry of document.querySelectorAll('meta[name="hub-view"]')) {
  hubLazyView(entry.dataset.src, entry.content.split(' '));
}
function termDraftKey(id) {
  const started=state.terms.find(t=>String(t.id)===String(id))?.startedAt;
  return 'term:'+id+(started?'@'+started:'');
}
const _loadedScripts = new Map();
window.hubLoadScript = (src) => {
  if (!src) return Promise.reject(new Error('invalid script src'));
  if (_loadedScripts.has(src)) return _loadedScripts.get(src);
  const p = new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = () => resolve(true);
    el.onerror = () => { _loadedScripts.delete(src); reject(new Error(`failed to load ${src}`)); };
    document.head.appendChild(el);
  });
  _loadedScripts.set(src, p);
  return p;
};

const $ = (s, el = document) => el.querySelector(s);
const desktopInvoke = window.__TAURI_INTERNALS__?.invoke?.bind(window.__TAURI_INTERNALS__);
const uiLocale = () => (document.documentElement.lang === 'en' ? 'en-US' : 'ko-KR');
const isEnUI = () => document.documentElement.lang === 'en';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ago = (ms) => {
  if (!ms) return '';
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
};
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const termsOf = (q) => String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
// Escape text and wrap every occurrence of any term in <mark>.
function hl(text, terms) {
  if (!terms || !terms.length) return esc(text);
  const re = new RegExp(terms.map(reEsc).join('|'), 'gi');
  let out = '', last = 0, m;
  while ((m = re.exec(text))) { out += esc(text.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>'; last = m.index + m[0].length; if (!m[0]) re.lastIndex++; }
  return out + esc(text.slice(last));
}
const base = (p) => (p || '').split(/[\\/]/).filter(Boolean).pop() || p || '';

// Keep diagnostics local and short. No console text, URLs, prompts or tokens.
const clientIncidents = [];
if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
  new PerformanceObserver(list=>{
    for(const task of list.getEntries()) if(task.duration>=150 && !document.hidden)
      clientIncident('화면 지연',null,Math.round(task.duration)+' ms');
  }).observe({type:'longtask'});
}
function termScopeQuery(startedAt,sessionId) {
  return (startedAt ? '&expectedStartedAt='+encodeURIComponent(startedAt) : '')+
    (sessionId ? '&expectedSessionId='+encodeURIComponent(sessionId) : '');
}
function clientIncident(kind, id, detail, request) {
  const term = id && state.terms.find(t=>String(t.id)===String(id));
  const startedAt = request?.expectedStartedAt ?? term?.startedAt;
  const sessionId = request?.expectedSessionId || term?.sessionId;
  clientIncidents.unshift({ at: Date.now(), id: String(id || ''), kind, detail, startedAt, sessionId });
  clientIncidents.length = Math.min(clientIncidents.length, 60);
}
window.addEventListener('error', e => {
  const file = (e.filename || '').split('?')[0].split('/').pop();
  clientIncident('화면 오류', null, /^[\w.-]+\.js$/i.test(file) ? file + ':' + e.lineno : '스크립트');
});
window.addEventListener('unhandledrejection', () => clientIncident('비동기 처리 오류', null, '처리되지 않은 오류'));
window.addEventListener('offline', () => clientIncident('네트워크', null, '연결 끊김'));
window.addEventListener('online', () => clientIncident('네트워크', null, '연결 복원'));

// Only associate requests started by a user action, never a later polling cycle.
let hubTrigger;
for (const type of ['click', 'submit', 'change', 'drop']) {
  document.addEventListener(type, e => {
    const control = e.submitter || e.target.closest?.('button, [role=button], [role=menuitem], select, input[type=file], [data-file-input]');
    if (!control) return;
    const trigger = hubTrigger = {control};
    setTimeout(() => { if (hubTrigger === trigger) hubTrigger = null; }, 0);
  }, true);
}
const hubPending = new Set();
const actionNames = {
  '/api/transcript/fork':'대화 분기 생성', '/api/term/new':'새 세션 시작',
  '/api/term/cleanup':'세션 정리', '/api/session/archive':'세션 보관',
  '/api/projects/plan':'작업 계획 생성', '/api/git/push':'Git 푸시',
  '/api/term/hibernate':'세션 보류', '/api/term/wake':'세션 다시 열기', '/api/term/close':'세션 종료',
  '/api/term/remote-reattach':'원격 세션 다시 연결', '/api/term/discard-unused':'미사용 세션 정리',
  '/api/git/checkpoint/restore':'체크포인트 복원', '/api/git/commit':'Git 커밋',
  '/api/git/stage':'Git 스테이징', '/api/git/unstage':'Git 스테이징 취소',
  '/api/git/pr/create':'PR 생성', '/api/git/commit-message':'커밋 메시지 생성',
  '/api/projects/start':'프로젝트 시작', '/api/projects/plan/cancel':'계획 취소',
  '/api/apps/import':'앱 가져오기', '/api/artifacts/open-native':'산출물 열기',
  '/api/drive/upload':'Drive 업로드',
  '/api/upload':'파일 업로드', '/api/artifacts/add':'산출물 추가'
};
async function trackHubAction(path, opts, run) {
  const endpoint = String(path).split('?')[0];
  const control = hubTrigger?.control;
  const name = endpoint === '/api/transcript/edit'
    ? ({'fork-edit':'분기 후 재실행','rewind-edit':'되감기 후 재실행'}[opts?.body?.mode] || '대화 수정')
    : endpoint === '/api/code/file' && opts?.method === 'POST' ? '파일 저장'
    : endpoint === '/api/converter-kit' && opts?.method === 'POST' ? '파일 변환'
    : actionNames[endpoint];
  if (endpoint === '/api/term/seen' || endpoint === '/api/attention/seen') return run();
  if (!control && !name) return run();
  // The prompt already announces the pending save in its own live region.
  if (control?.closest('.hub-prompt-form')?.querySelector('[role=status]')) return run();
  const caption = name || control.getAttribute('aria-label') || control.title ||
    (control.matches('button,[role=menuitem]') && control.innerText?.trim()) || '요청';
  const task = {control, start:performance.now(), caption:caption.replace(/\s+/g,' ').slice(0,42)};
  let tick;
  const show = setTimeout(() => {
    hubPending.add(task);
    if (control?.isConnected && !control.hasAttribute('aria-busy')) {
      control.dataset.hubPending = '';
      control.setAttribute('aria-busy','true');
    }
    paintHubPending();
    tick = setInterval(paintHubPending,1000);
  }, 400);
  try { return await run(); }
  finally {
    clearTimeout(show);
    clearInterval(tick);
    if (hubPending.delete(task)) {
      if (control?.hasAttribute('data-hub-pending') && ![...hubPending].some(t => t.control === control)) {
        delete control.dataset.hubPending;
        control.removeAttribute('aria-busy');
      }
      paintHubPending();
    }
  }
}
function paintHubPending() {
  const current = [...hubPending].at(-1);
  let box = document.getElementById('hubPending');
  if (!current) return box?.remove();
  if (!box) {
    box = document.createElement('div');
    box.id = 'hubPending';
    box.innerHTML = '<i aria-hidden="true"></i><span role="status"></span><time></time>';
  }
  const parent = current.control?.closest('dialog[open]');
  const host = parent?.isConnected ? parent : document.body;
  if (box.parentNode !== host) host.append(box);
  const label = current.caption + ' 처리 중' + (hubPending.size > 1 ? ' 외 ' + (hubPending.size-1) + '건' : '');
  if (box.children[1].textContent !== label) box.children[1].textContent = label;
  box.lastChild.textContent = Math.floor((performance.now()-current.start)/1000) + '초';
}

// Merge only concurrent snapshot reads. Each consumer can mutate its own result.
const hubReads = new Map();
const sharedSnapshot = /^\/api\/(?:overview|recent|projects(?:\/cli-options)?|calendar|gpu|apps|schedules|relay\/status|research|usage|git\/(?:review|history|target))(?:\?|$)/;
async function requestProjectJob(path,opts) {
  const id=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
  const url=path+'?receipt='+id;
  const until=Date.now()+240000;
  let delay=350, missing=0, lookup=false;
  while(Date.now()<until) {
    opts.signal?.throwIfAborted();
    let reply;
    try {
      const timeout=AbortSignal.timeout(12000);
      const signal=opts.signal?AbortSignal.any([timeout,opts.signal]):timeout;
      reply=await requestHub(url+(lookup?'&lookup=1':''),{
        ...opts,signal,body:lookup?{}:opts.body,requireOk:true
      });
    } catch(error) {
      opts.signal?.throwIfAborted();
      if(lookup && error.status===404) {
        if(++missing>=4)break;
      } else if(error.status && (error.status<500 || !lookup && error.status===503 && /처리 중인 요청/.test(error.message)))throw error;
    }
    if(reply?.done) {
      if(opts.requireOk && reply.status>=400)throw Object.assign(Error(reply.result?.error || 'HTTP '+reply.status),
        {status:reply.status,delivery:reply.result?.delivery,code:reply.result?.code});
      return reply.result;
    }
    // A missing acknowledgment must never cause a second launch.
    lookup=true;
    await new Promise(resolve=>setTimeout(resolve,delay));
    delay=Math.min(2000,delay*1.5);
  }
  throw Object.assign(Error('접수 결과를 확인할 수 없습니다. 다시 실행하기 전에 프로젝트 상태를 확인하세요.'),{delivery:'unconfirmed'});
}

async function api(path, opts) {
  if (window.HUB_RELAY_READONLY && (opts?.method && !['GET','HEAD'].includes(opts.method) ||
      window.HUB_RELAY_NATIVE && /^\/api\/(?:apps|converter-kit|projects\/cli-options|switch\/candidates|delegation\/(?:config|state)|usage|gpu|calendar|schedules|research|agy\/(?:quota|benefits))(?:\?|$)/.test(path))) {
    throw Object.assign(Error('읽기 전용 기기에서는 사용할 수 없습니다.'), {status:403, delivery:'not-sent'});
  }
  const queued=window.HUB_RELAY && state.features?.projectRequests && opts?.method==='POST' &&
    /^\/api\/projects\/(start|plan|leader|subtasks)$/.test(path);
  const run = () => trackHubAction(path, opts, () => queued?requestProjectJob(path,opts):requestHub(path, opts));
  // Plain typing and fitting a terminal don't invalidate unrelated in-flight snapshots.
  if (path === '/api/term/stream' && opts?.body?.data !== '\x1b' && !/[\r\n\x03]/.test(opts?.body?.data || '')) return run();
  if (path === '/api/term/delivery' || path === '/api/console/delivery' || path === '/api/term/launch') return run();
  if (opts?.body || (opts?.method && opts.method !== 'GET')) {
    hubReads.clear();
    try { return await run(); } finally { hubReads.clear(); }
  }
  if (!sharedSnapshot.test(path) || (opts && Object.keys(opts).some(k=>k!=='requireOk'))) return run();
  const key = (opts?.requireOk || path==='/api/gpu' ? 'strict ' : '') + path;
  const current = hubReads.get(key);
  if (current) return current.then(value=>structuredClone(value));
  const task = trackHubAction(path, opts, () => requestSnapshot(path, {
    ...opts, signal: AbortSignal.timeout(/^\/api\/overview(?:\?|$)/.test(path) ? 7000 : window.HUB_RELAY ? 16_000 : 25_000)
  }));
  hubReads.set(key, task);
  try { return await task; }
  finally { if (hubReads.get(key) === task) hubReads.delete(key); }
}

// User navigation paints immediately. Background feeds share a frame.
const hubNarrow = matchMedia('(max-width: 760px)');
function hubSidebarVisible() {
  return hubNarrow.matches ? document.body.classList.contains('drawer')
    : !document.body.classList.contains('side-collapsed');
}
let hubFrame = 0, refreshFolders = false, pendingSidePaint = false;
function queueHubPaint(folders = false) {
  refreshFolders ||= folders;
  pendingSidePaint = true;
  if (document.hidden || hubFrame) return;
  hubFrame = requestAnimationFrame(() => {
    hubFrame = 0;
    if (document.hidden) return;
    const side = hubSidebarVisible();
    if (side) {
      pendingSidePaint = false;
      renderSide(false);
    } else if (typeof attentionItems === 'function') {
      const {replies,attention} = attentionItems();
      syncAttentionShortcut(replies,attention);
    }
    if (state.sel.kind === 'home') refreshHomeWidgets();
    if (!side && refreshFolders && booted && state.sel.kind === 'terms' && state.termsTab !== 'active') paintTermsBody();
    if (refreshFolders && !side) $('#bar [data-session-wiki]')?._syncGroup?.();
    if (refreshFolders) updateFolderBadges(side);
    refreshFolders = false;
  });
}

function actionFetch(url, opts) {
  return trackHubAction(url, opts, () => fetch(url, opts));
}

async function shortReceiptBody(json, consoleMessage) {
  const input = JSON.parse(json);
  const scope = consoleMessage ? 'console:' : '';
  async function digest(text) {
    const data = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(data), b=>b.toString(16).padStart(2,'0')).join('');
  }
  const hash = await digest(scope + JSON.stringify(input, Object.keys(input).sort()));
  const receiptDigest = await digest('receipt-v1:'+scope+hash);
  return JSON.stringify({deliveryId:input.deliveryId,receiptDigest});
}

function streamRefusal(path, response, data) {
  if (path === '/api/term/stream' && response.status === 409 && ['TERMINAL_CHANGED','INPUT_FAILED'].includes(data?.code))
    return Object.assign(new Error(data.error), {code:data.code,delivery:'not-sent',status:response.status});
}

// A relay can lose the reply after the Hub accepted a send or launch.
// A matching acknowledgement or an explicit stream refusal settles the pending write.
async function waitForTerminalReceipt(path, init, launch, uncertain, readReceipt, polling, confirmed) {
  const write = new AbortController(), check = new AbortController();
  const signal = AbortSignal.any([init.signal, write.signal]);
  const original = fetch(path, {...init,signal}).then(async response => {
    if (!response.ok) return {response};
    try { return {response, data:await response.json()}; }
    catch (error) { return {response,error}; }
  });
  let timer;
  const receipt = new Promise(resolve => {
    const lifetime = AbortSignal.any([init.signal,check.signal]);
    // Retry the receipt only. A slow PTY may still be processing the original write.
    let probe, retries = 0, pendingChecks = 0;
    function retry() {
      if (lifetime.aborted || navigator.onLine === false || retries >= 2) return;
      timer = setTimeout(verify, 650 * 2 ** retries++);
    }
    async function verify() {
      if (lifetime.aborted || navigator.onLine === false || probe) return;
      clearTimeout(timer);
      const current = probe = new AbortController();
      const deadline = retries < 2 ? setTimeout(() => current.abort(), 8000) : null;
      let transient = true;
      try {
        const signal = AbortSignal.any([lifetime,current.signal]);
        const response = await readReceipt(signal);
        transient = response.ok || response.status === 408 || response.status >= 500;
        const data = await response.json();
        if (signal.aborted) return;
        const refusal = streamRefusal(path, response, data);
        if (refusal) return resolve({verified:true,refusal});
        if (data?.code === 'DELIVERY_PENDING') {
          uncertain(data.code);
          if (pendingChecks < 14) timer = setTimeout(verify, Math.min(4000, 700 * 2 ** pendingChecks++));
          return;
        }
        if (data?.code === 'DELIVERY_UNKNOWN') uncertain(data.code);
        if (polling && ['DELIVERY_MISSING','DELIVERY_UNKNOWN'].includes(data?.code)) return retry();
        if (response.ok && confirmed(data)) resolve({response,data,verified:true});
        else if (transient && (!response.ok || !data?.code)) retry();
      } catch (error) {
        // The delivery guard can decline a probe after a session switch. Leave
        // the original write alone and let its owner check the receipt later.
        if (error?.delivery==='not-sent') return resolve({refusal:error});
        if (probe === current && transient) retry();
      } finally {
        clearTimeout(deadline);
        if (probe === current) probe = null;
      }
    }
    timer = setTimeout(() => {
      // A suspended response can outlive the network that carried it.
      const disconnect = () => { clearTimeout(timer); probe?.abort(); probe = null; };
      // Resume the receipt probe, never the write, when mobile restores a frozen page.
      let hiddenAt = document.hidden ? Date.now() : 0, frozen = false;
      const resumeProbe = () => {
        hiddenAt = 0;
        frozen = false;
        disconnect();
        if (!state.hubDown) void verify();
      };
      window.addEventListener('pagehide', e => { if (e.persisted) { frozen = true; disconnect(); } }, {signal:lifetime});
      window.addEventListener('pageshow', e => { if (e.persisted) resumeProbe(); }, {signal:lifetime});
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) hiddenAt = Date.now();
        else if (!frozen && hiddenAt && Date.now()-hiddenAt >= 3000) resumeProbe();
      }, {signal:lifetime});
      window.addEventListener('offline', disconnect, {signal:lifetime});
      window.addEventListener('online', () => { if (!state.hubDown) void verify(); }, {signal:lifetime});
      window.addEventListener('hub-reconnected', () => { disconnect(); void verify(); }, {signal:lifetime});
      void verify();
    },launch?2000:1200);
  });
  try {
    const result = await Promise.race([original,receipt]);
    if (result.verified) write.abort();
    return result;
  } finally {
    clearTimeout(timer);
    check.abort();
  }
}

async function requestHub(path, { requireOk = false, responseAsBlob = false, deferOffline = false, onDeliveryUnknown, checkDeliveryTarget, ...opts } = {}) {
  const message = path === '/api/term/send' && opts.body?.submit && opts.body.text && !opts.body.keys?.length;
  const launch = path === '/api/term/new' && state.features?.launchReceipts && opts.body
    && !opts.body.admin;
  const consoleMessage = path === '/api/console/send' && state.features?.consoleReceipts && state.features.deliveryLookup
    && opts.body?.submit && opts.body.text && !opts.body.keys?.length;
  const receiptPath = launch ? '/api/term/launch' : consoleMessage ? '/api/console/delivery' : '/api/term/delivery';
  const streamInput = path === '/api/term/stream' && opts.body?.data && opts.body.expectedStartedAt && state.features?.streamReceipts;
  const recover = streamInput || launch || consoleMessage || (message && state.features?.deliveryReceipts && opts.body.expectedStartedAt);
  const receipt = streamInput ? 'inputId' : launch ? 'launchId' : 'deliveryId';
  // Restored outbox entries share the recovery window. Only the outbox may submit them.
  const receiptOnly = path==='/api/term/delivery' && opts.body?.deliveryId && state.features?.deliveryLookup && !requireOk;
  // Keep this request's recovery contract even if an overview refresh replaces the features.
  const canLookup = streamInput || ((recover || receiptOnly) && state.features.deliveryLookup);
  if (recover && !opts.signal) opts.signal = AbortSignal.timeout(60000);
  if (recover && !opts.body[receipt]) {
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
    opts.body = { ...opts.body, [receipt]: id };
  }
  const deliveryStart=performance.now();
  const init = {
    ...opts,
    headers: { 'x-token': TOKEN, 'content-type': 'application/json', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  };
  const confirmed = data => data?.ok === true && (!launch || data.id) && (!streamInput || data.inputId === opts.body.inputId);
  const polling = streamInput || (canLookup && state.features?.receiptPolling);
  let compact = polling && !streamInput && !launch && init.body.length >= 4096 && crypto.subtle;
  let shortBody;
  async function readReceipt(signal) {
    if (streamInput) {
      const {id, expectedStartedAt, inputId} = opts.body;
      const query = new URLSearchParams({id, expectedStartedAt, inputId});
      return fetch(path+'?'+query, {headers:init.headers, signal, cache:'no-store'});
    }
    // Prepare once, only if the original acknowledgement is late or lost.
    const body = compact ? await (shortBody ??= shortReceiptBody(init.body, consoleMessage).catch(()=>init.body)) : init.body;
    // The terminal can be rebound during a digest or between receipt probes.
    checkDeliveryTarget?.();
    return fetch(polling ? receiptPath+'?poll=1' : receiptPath, {...init,body,signal});
  }
  let uncertain=false;
  function markUncertain(code) {
    // The PTY's persisted queue needs the original id and start time after a restart.
    if (code === 'DELIVERY_UNKNOWN' && !consoleMessage) compact = false;
    if (uncertain) return;
    uncertain=true;
    onDeliveryUnknown?.();
  }
  const lookup=async (error, replay = !uncertain)=>{
    if(!canLookup || opts.signal?.reason?.name==='AbortError')throw error;
    // An interrupted Hub may take more than ten seconds to restore its PTY snapshot.
    const windowSignal=ms=>receiptOnly && opts.signal
      ? AbortSignal.any([AbortSignal.timeout(ms),opts.signal]) : AbortSignal.timeout(ms);
    const deadline=windowSignal(streamInput ? 5000 : 20000);
    const delays=[0,350,700,1400,2500,3000,4000,4000];
    let missing = 0, probes = 0, pending;
    for(let i=0; i<delays.length || pending; i++) {
      const signal=pending || deadline;
      const ms=delays[i] ?? 4000;
      if(signal.aborted)break;
      if(ms)await new Promise(resolve=>setTimeout(resolve,ms));
      if(signal.aborted || opts.signal?.reason?.name==='AbortError' || ((receiptOnly || deferOffline || consoleMessage || streamInput) && navigator.onLine===false))break;
      try {
        // A half-open relay must not consume the full recovery window on the first read.
        const probe=probes<2 || pending
          ? AbortSignal.any([signal,AbortSignal.timeout(Math.min(8000,3000 * ++probes))]) : signal;
        const response=await readReceipt(probe);
        if(response.status===408 || response.status>=500)continue;
        if(response.status===401 || response.status===403)break;
        const result=await response.json();
        const refusal = streamRefusal(path, response, result);
        if (refusal) throw refusal;
        if(response.ok && confirmed(result)) {
          clientIncident('접수 기록 확인',launch?result.id:opts.body.id,'HTTP '+response.status,opts.body);
          return result;
        }
        if (response.ok && !result?.code) continue;
        // A ready check can take 45s. Only an active dispatch gets the rest of its original minute.
        if (result.code === 'DELIVERY_PENDING') {
          const left = Math.ceil((streamInput ? 15000 : 60000) - (performance.now()-deliveryStart));
          if (left > 0) pending ??= windowSignal(left);
        } else pending = null;
        if (result.code === 'DELIVERY_UNKNOWN' || result.code === 'DELIVERY_PENDING') {
          markUncertain(result.code);
          replay = false;
          continue;
        }
        if (result.code !== 'DELIVERY_MISSING') break;
        if(receiptOnly){
          if(replay && (response.ok || response.status===409))return result;
          continue;
        }
        // Never replay raw keys or write to a possibly reused external window.
        if (consoleMessage || streamInput) {
          if (result.code === 'DELIVERY_MISSING' && ++missing >= 2) break;
          continue;
        }
        // Reuse the exact request and id only after the Hub confirms there is no receipt.
        if (replay && response.status === 409 && result.code === 'DELIVERY_MISSING' &&
            ++missing >= 2 && !opts.signal.aborted && navigator.onLine !== false) {
          replay = false;
          checkDeliveryTarget?.();
          const retry = await fetch(path, {...init,signal});
          const data = await retry.json();
          if (retry.ok && (launch ? data?.id : data?.ok === true)) return data;
          if (data.delivery === 'not-sent') {
            if (!requireOk) return data;
            throw Object.assign(new Error(data.error), {delivery:data.delivery,code:data.code,status:retry.status});
          }
        }
      } catch (failure) {
        if (failure.delivery === 'not-sent') throw failure;
      }
    }
    // Never return an uncertain write to automatic replay on the next connection.
    if (consoleMessage || streamInput || (!replay && (receiptOnly || deferOffline))) throw Object.assign(
      new Error('전송 결과를 확인하지 못했습니다. 중복 전송을 보류합니다.'),
      {code:'DELIVERY_UNKNOWN',delivery:'unconfirmed'});
    throw error;
  };
  if(receiptOnly)return lookup(new Error('접수 여부를 확인하지 못했습니다. 중복 전송을 보류합니다.'));
  let r;
  attempts: for (let attempt = 0; ; attempt++) {
    if (deferOffline && navigator.onLine === false) throw new Error('재연결 후 접수 확인');
    checkDeliveryTarget?.();
    try {
      const ack = canLookup && !responseAsBlob
        ? await waitForTerminalReceipt(path, init, launch, markUncertain, readReceipt, polling, confirmed) : null;
      if (ack?.refusal) throw ack.refusal;
      r = ack ? ack.response : await fetch(path, init);
      if (r.ok && !opts.body && /^\/api\/(overview|transcript|term\/read)(?:\?|$)/.test(path))
        hubReadPace.observe(performance.now()-deliveryStart);
      if (message || (!r.ok && path.startsWith('/api/term/'))) {
        clientIncident(message ? '메시지 전송' : '터미널 요청', opts.body?.id, (opts.body?.deliveryId ? '#'+String(opts.body.deliveryId).slice(-8)+' · ' : '')+
          (attempt ? '재확인 · ' : '') + 'HTTP ' + r.status + ' · '+Math.round(performance.now()-deliveryStart)+' ms'+(window.HUB_RELAY?' · 릴레이':' · 직접'), opts.body);
      }
      if (ack && r.ok) {
        if (ack.verified) clientIncident('접수 기록 확인',launch?ack.data.id:opts.body.id,'HTTP '+r.status,opts.body);
        const data = ack.data;
        if (streamInput && !confirmed(data)) return lookup(new Error('입력 전달을 확인하지 못했습니다.'));
        if (ack.error || (!data?.error && data?.ok !== false && (launch ? !data?.id : data?.ok !== true)))
          return lookup(ack.error || new Error('접수 응답을 확인할 수 없습니다.'));
        return data;
      }
      if (recover && !attempt && !uncertain && message && r.status===404 && r.clone) {
        const failed=await r.clone().json().catch(()=>null);
        if (failed?.code==='TERMINAL_EXITED' && failed.delivery==='not-sent') {
          // During PTY recovery a missing terminal can reappear. Never retarget a saved message.
          const id=String(opts.body.id);
          const signal=AbortSignal.timeout(3000);
          for (const ms of [0,700]) {
            if (ms) await new Promise(resolve=>setTimeout(resolve,ms));
            if (opts.signal.aborted || signal.aborted) break;
            const live=await requestHub('/api/term/read?id='+encodeURIComponent(id)+'&lines=1'+
              termScopeQuery(opts.body.expectedStartedAt,opts.body.expectedSessionId),{signal}).catch(()=>null);
            if (!live?.ok) continue;
            if (String(live.id)===id && live.exited===null && live.startedAt===opts.body.expectedStartedAt &&
                (!opts.body.expectedSessionId || live.sessionId===opts.body.expectedSessionId) &&
                !opts.signal.aborted) continue attempts;
            break;
          }
        }
      }
      if (recover && r.status===409 && r.clone && canLookup) {
        const result=await r.clone().json().catch(()=>null);
        if (result?.code==='DELIVERY_UNKNOWN') {
          markUncertain();
          return lookup(Object.assign(new Error(result.error || '접수 여부를 확인하지 못했습니다.'),{code:result.code}));
        }
      }
      if (recover && r.status>=500 && r.clone) {
        const known=await r.clone().json().catch(()=>null);
        if(known?.delivery==='not-sent' && known.error){
          if(!requireOk)return known;
          throw Object.assign(new Error(known.error),{status:r.status,delivery:'not-sent',code:known.code});
        }
      }
      // A lost acknowledgement is common on relays. Check the receipt before another POST.
      if (!recover || canLookup || launch || attempt || uncertain || ![502, 503, 504].includes(r.status)) break;
    } catch (error) {
      if(error.delivery==='not-sent')throw error;
      if (message) clientIncident('전송 응답 없음', opts.body?.id, opts.signal?.aborted ? '시간 초과' : '연결 실패',opts.body);
      if (!recover || canLookup || launch || attempt || uncertain || opts.signal?.aborted || error.name !== 'TypeError' ||
          (deferOffline && navigator.onLine === false)) return lookup(error);
    }
    await new Promise(resolve => setTimeout(resolve, 650));
  }
  if(canLookup && (r.status>=500 || r.status===408))return lookup(new Error('HTTP '+r.status));
  if (r.status === 401) throw Object.assign(new Error('토큰이 없거나 틀립니다. 서버 콘솔/url.txt의 주소로 여세요.'), { status: 401 });
  if (responseAsBlob === 'frame' && r.status === 304) return null;
  if (requireOk && !r.ok) {
    const result = await r.json().catch(() => null);
    throw Object.assign(new Error(result?.error || `HTTP ${r.status} ${r.statusText}`.trim()), { status: r.status, code:result?.code, delivery:result?.delivery, hidden:result?.hidden===true });
  }
  if(recover && !responseAsBlob && r.ok)return r.json().catch(lookup);
  if (responseAsBlob === 'frame') return { blob:await r.blob(), etag:r.headers.get('etag') };
  return responseAsBlob ? (r.status === 204 ? null : r.blob()) : r.json();
}

let booted = false;
let bootedAt = 0;
let activeBuildId = null;
let loadedUiRevision = new URL(document.currentScript?.src || location.href).searchParams.get('v') || '';
let uiUpdateAvailable = false;
let needsHubUpgrade = false;
const initialBusyTerms = new Set();
const termBusySince = new Map();
const termPendingDone = new Map();
const TERM_DONE_SETTLE_MS = 3500;
function clearPendingTermDone(id) {
  const key = String(id);
  const timer = termPendingDone.get(key);
  if (timer) { clearTimeout(timer); termPendingDone.delete(key); }
}
const state = {
  sel: { kind: 'home' }, tab: 'screen', showHidden: false, favs: new Set(), sessionGroups: { version: 1, groups: [], assignments: {}, groupOrders: {} }, showDesktop: (() => { try { return !!localStorage.getItem('ccd-show-desktop'); } catch { return false; } })(),
  live: [], consoles: [], terms: [], recent: [], projects: [], err: null, recentLoading: false, recentError: null, sidePerf: null,
  usage: null, research: [], gpu: null, services: null, hubDown: false, hubAuthRequired: false,
  recentFilter: (() => {
    // Each new Quick Tunnel hostname starts with empty storage. An explicit '' means All.
    let saved = null;
    try { saved = localStorage.getItem('ach-session-filter'); } catch {}
    return saved === 'live' || (saved === null && window.QUICK_TUNNEL) ? 'live' : '';
  })(),
  termFilter: '', termsTab: 'active', termsView: 'list', recentQuery: '', sysTab: 'usage',
  usageFilter: 'all', usageSort: 'headroom-desc', gpuTab: 'queue', rActSub: 'timeline',
  filter: '', sideFilter: '', search: { q: '', role: 'all', cwd: '', auto: false, screens: true },
  unreadTerms: new Set(), justDoneTerms: new Set(),
  termGroupByProject: (() => { try { return localStorage.getItem('ach-term-group') === '1'; } catch { return false; } })(),
  notifyEnabled: readNotificationPreference(),
};
function readNotificationPreference() {
  try { return (desktopInvoke || window.Notification?.permission === 'granted') && localStorage.getItem('ach-notify') === '1'; }
  catch { return false; }
}
window.addEventListener('storage', e => {
  if (e.key === 'ach-notify' || e.key === null) state.notifyEnabled = readNotificationPreference();
});
window.addEventListener('pageshow', e => {
  if (e.persisted) state.notifyEnabled = readNotificationPreference();
});
const prevTermStates = new Map();
let lastFaviconKey = '';
function updateDynamicFavicon(tone) {
  const dotMap = { ok: '#4ade80', warn: '#fbbf24', down: '#f87171' };
  const dot = dotMap[tone] || dotMap.ok;
  const unread = state.unreadTerms.size;
  const key = `${tone}:${unread > 0 ? 1 : 0}`;
  if (key === lastFaviconKey) return;
  lastFaviconKey = key;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">`
    + `<rect width="64" height="64" rx="15" fill="#161922"/>`
    + `<path d="M32 29 L18 18 M32 29 L46 18 M32 29 L32 47" stroke="#f8fafc" stroke-width="4.5" stroke-linecap="round"/>`
    + `<circle cx="18" cy="18" r="5" fill="#f8fafc"/>`
    + `<circle cx="46" cy="18" r="5" fill="#f8fafc"/>`
    + `<circle cx="32" cy="47" r="5" fill="#f8fafc"/>`
    + `<circle cx="32" cy="29" r="7.5" fill="#e07a54" stroke="#161922" stroke-width="2.5"/>`
    + `<circle cx="51" cy="51" r="12" fill="#161922"/>`
    + `<circle cx="51" cy="51" r="8.5" fill="${dot}"/>`
    + (unread > 0 ? `<circle cx="13" cy="13" r="8.5" fill="#3b82f6" stroke="#161922" stroke-width="2.5"/>` : '')
    + `</svg>`;
  const link = document.querySelector('link[rel="icon"]');
  if (link) link.href = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
function computeHubHealth() {
  const hubOk = !state.hubDown;
  const srv = state.services || {};
  const usageOk = hubOk && (srv.usage ? !!srv.usage.ok : (state.usage ? !!state.usage.available : true));
  const usageOffline = hubOk && !usageOk && srv.usage?.state==='offline';
  const usageLabel = usageOk ? 'ON' : usageOffline ? 'OFF' :
    srv.usage?.state==='delayed' ? '응답 지연' : '확인 중';
  const usageNote = !hubOk ? '허브 연결을 확인하세요.' : usageOk ? '사용량 서버 정상 응답' :
    usageOffline ? '두 번 연속 연결이 거부됐습니다.' :
    srv.usage?.state==='unexpected' ? '사용량 서버의 응답 형식을 확인하세요.' :
    '연결 상태를 다시 확인하고 있습니다.';
  const ptyOk = hubOk && (srv.ptyHost ? !!srv.ptyHost.ok : true);
  const agyOk = hubOk && !!(state.agyQuota?.groups?.length || srv.agyQuota?.ok);
  const tone = !hubOk ? 'down' : (!usageOk || !ptyOk || srv.verification?.warning) ? 'warn' : 'ok';
  return { hubOk, usageOk, usageOffline, usageLabel, usageNote, ptyOk, agyOk, tone };
}
function paintBrandStatus() {
  const { hubOk, usageOk, usageLabel, usageNote, ptyOk, tone } = computeHubHealth();
  updateDynamicFavicon(tone);
  for (const [markId, ledId, subId] of [['brandMark', 'brandLed', 'brandSub'], ['mBrandMark', 'mBrandLed', 'mBrandSub']]) {
    const mark = document.getElementById(markId);
    const led = document.getElementById(ledId);
    const sub = document.getElementById(subId);
    if (mark) mark.className = `brand-mark st-${tone}`;
    if (led) led.className = `brand-led${tone === 'ok' ? '' : ' ' + tone}`;
    if (sub) {
      const html = !hubOk
        ? `<span class="srv-pip down"><i></i>${state.hubAuthRequired ? '접속 인증 필요' : '허브 연결 끊김'}</span>`
        : `<span class="srv-pip ${ptyOk ? 'ok' : 'warn'}"><i></i>${ptyOk ? '허브 연결됨' : '터미널 재연결'}</span><span>·</span><span class="srv-pip ${usageOk ? 'ok' : 'warn'}"><i></i>사용량 ${usageOk ? '정상' : usageLabel === 'OFF' ? '꺼짐' : usageLabel}</span>`;
      if (sub.innerHTML !== html) sub.innerHTML = html;
    }
  }
  const btn = document.getElementById('brandHome');
  if (btn) {
    btn.title = !hubOk
      ? '허브 연결 끊김 · 눌러서 상태 확인'
      : (ptyOk ? '허브 연결 정상' : '터미널 재연결 중') + ' · ' + usageNote;
  }
  const pop = document.getElementById('srvStatusPop');
  if (pop) paintServerStatusPopover(pop);
  paintHubStatusBanner();
}
function paintHubStatusBanner() {
  const banner = document.getElementById('diskBanner');
  if (!banner) return;
  const msgs = [];
  if (state.hubAuthRequired) msgs.push('<button type="button" class="btn-sm" data-hub-connect>접속 인증 필요</button>');
  else if (state.hubDown) msgs.push('⚠ 허브 서버(:7777)와 연결이 끊어졌습니다. 자동 재연결을 시도 중입니다.');
  if (state.disk) msgs.push(`⚠ ${esc(state.disk.drive)} 남은 공간 ${state.disk.freeGB} GB — 디스크가 가득 차면 세션이 멈춥니다.`);
  if (state.hubUpdateAvailable) msgs.push(`<button type="button" class="btn-sm" data-hub-update-open>새 허브 버전 ${esc(state.hubUpdateAvailable.tag)} · 업데이트</button>`);
  const content = msgs.join(' &nbsp;·&nbsp; ');
  if (content === banner._hubStatusContent) return;
  banner._hubStatusContent = content;
  banner.toggleAttribute('data-offline', !!state.hubDown && !state.hubAuthRequired);
  banner.innerHTML = content;
  banner.querySelector('[data-hub-connect]')?.addEventListener('click', openHubConnect);
  banner.querySelector('[data-hub-update-open]')?.addEventListener('click', () => select({ kind: 'appearance', focusSection: 'hub-update' }));
}
function openHubConnect() {
  const drawer = openDrawer({ title: '허브 접속 인증', focus: true,
    bodyHTML: `<form id="hubConnectForm">
      <p>PC 허브의 ‘다른 기기에서 열기’에서 토큰 포함 링크를 복사해 붙여넣으세요.</p>
      <label>토큰 또는 접속 링크 <input type="password" name="credential" required autocomplete="off" spellcheck="false"></label>
      <p role="status"></p><button type="submit" class="primary">연결</button>
    </form>` });
  const form = $('#hubConnectForm', drawer);
  form.onsubmit = async event => {
    event.preventDefault();
    const field = form.elements.credential;
    const status = $('[role=status]', form);
    const submit = $('button', form);
    let candidate = field.value.trim();
    if (/^https?:\/\//i.test(candidate)) {
      try { candidate = new URL(candidate).searchParams.get('t') || ''; } catch { candidate = ''; }
    }
    if (!candidate || /[^\x21-\x7e]/.test(candidate)) {
      status.textContent = '토큰이 포함된 접속 링크를 입력하세요.';
      return;
    }
    submit.disabled = true;
    try {
      await api('/api/overview', { requireOk: true, headers: { 'x-token': candidate } });
      TOKEN = candidate;
      field.value = '';
      try {
        localStorage.setItem('ccd-token', candidate);
        location.reload();
        return;
      } catch { /* Continue in this app window. */ }
      drawer.close();
      await Promise.all([refreshOverview(), refreshRecent(), refreshProjects()]);
      select(state.sel, state.tab);
    } catch (error) {
      status.textContent = error.status === 401 ? '접속 토큰이 올바르지 않습니다.' : '허브에 접속할 수 없습니다. 연결을 확인하세요.';
    } finally { submit.disabled = false; }
  };
}
function serverRecoveryRows(info) {
  const r=info?.recovery;
  if (!r) return '';
  const time=at=>at ? new Date(at).toLocaleString(uiLocale()) : '확인 중';
  const row=(name,value)=>`<div class="srv-row"><span>${esc(name)}</span><span>${esc(value)}</span></div>`;
  const last=info.lastError;
  const hint={
    ENOSPC:'디스크 여유 공간 확인',
    EACCES:'실행 계정과 파일 권한 확인',EPERM:'파일 잠금 및 권한 확인',
    EMFILE:'열린 파일 수 확인',ENFILE:'열린 파일 수 확인',
    EADDRINUSE:'같은 포트를 사용하는 프로세스 확인',
    ENOMEM:'메모리 여유 확인',ENOBUFS:'네트워크 버퍼 사용량 확인',
    ERR_STREAM_WRITE_AFTER_END:'응답 종료 후 중복 쓰기 확인'
  }[last?.code];
  return (r.lostAt ? row('예기치 않은 연결 종료',time(r.lostAt))+
    row('이전 프로세스 종료 코드',r.exitCode || '확인되지 않음')+
    (r.readyAt ? row('API·터미널 복구',((r.readyAt-r.lostAt)/1000).toFixed(1)+' s') : '') : '') +
    (r.disconnectedAt ? row('터미널 연결 끊김',time(r.disconnectedAt)) : '')+
    (r.reattachedAt ? row('터미널 다시 연결',time(r.reattachedAt)) : '')+
    row('실행 환경 · Hub / PTY',(r.runtime || r.node || '미확인')+' / '+(r.ptyRuntime || r.ptyNode || '미확인'))+
    (last ? row('최근 오류 · '+last.tag+' × '+last.count,time(last.at)) : '')+
    (hint ? row(last.code,hint) : '');
}
function paintServerStatusPopover(pop) {
  const { hubOk, usageOk, usageOffline, usageLabel, usageNote, ptyOk, agyOk } = computeHubHealth();
  const srv = state.services || {};
  const activeTerms = (state.terms || []).filter((t) => t.exited === null).length;
  const busyTerms = (state.terms || []).filter((t) => termStateOf(t) === 'busy').length;
  const swapAccs = state.agySwapAccounts || [];
  const activeSwap = swapAccs.find((a) => a.active);
  const agySelectHTML = swapAccs.length > 1
    ? `<select id="popAgySwap" class="btn-sm" aria-label="Antigravity 활성 계정 전환">${swapAccs.map((a) => `<option value="${esc(a.email)}" ${a.active ? 'selected' : ''}>${a.active ? '● ' : ''}${esc(a.name || a.email.replace(/@.*/, ''))}</option>`).join('')}</select>`
    : (agyOk ? '<span class="badge ok">연결됨</span>' : '');
  const summary = !hubOk ? (state.hubAuthRequired ? '채팅 전송 중단 · 접속 인증이 필요합니다.' : '채팅 전송 중단 · 허브 PC에서 start.bat 또는 ccd up을 실행하세요.')
    : !ptyOk ? '터미널 입력 중단 · 자동 재연결 중입니다.'
    : !usageOk ? '사용량만 확인할 수 없습니다. 채팅은 이용 가능합니다.'
    : `허브 연결 정상 · 터미널 ${activeTerms}개 중 ${busyTerms}개 실행 중`;
  const focus = pop.contains(document.activeElement) ? document.activeElement : null;
  const markup = `
    <div class="srv-pop-hd"><span>서버 및 연동 상태</span>${state.hubDisplayVersion ? `<span class="badge">Hub ${esc(state.hubDisplayVersion)}</span>` : ''}</div>
    <div class="srv-row ${hubOk && ptyOk && usageOk ? '' : 'srv-alert'}" role="status">${esc(summary)}</div>
    ${srv.verification?.warning ? `<div class="srv-row"><div><b>검증 이력 확인 필요</b><div class="srv-row-sub">${esc(srv.verification.warning)}</div></div></div>` : ''}
    ${hubOk && !usageOk ? `<div class="srv-row"><span class="srv-row-sub">${esc(usageNote)}</span>
      ${usageOffline && srv.usage?.hasLocalServer ? '<button type="button" class="primary btn-sm" id="btnStartUsageSrv">지금 켜기</button>' : `<span class="badge warn">${esc(usageLabel)}</span>`}</div>` : ''}
    <div class="srv-row">
      <div class="srv-row-l"><div><b>Antigravity 쿼터</b><div class="srv-row-sub">${esc(activeSwap?.email || state.agyQuota?.account || srv.agyQuota?.account || (state.agyRefreshing ? '조회 중…' : '대기 중'))}</div></div></div>
      ${agySelectHTML}
    </div>
    <div class="srv-detail">
      <div class="srv-detail-hd">연결 상세</div>
      <div class="srv-row">허브 서버 · ${esc(location.port || location.protocol)}<span class="${hubOk ? 'srv-ok' : 'srv-bad'}">${hubOk ? '정상' : '끊김'}</span></div>
      <div class="srv-row">터미널 호스트${srv.ptyHost?.pid ? ` · PID ${esc(srv.ptyHost.pid)}` : ''}<span class="${ptyOk ? 'srv-ok' : 'srv-bad'}">${ptyOk ? '정상' : '재연결 대기 중'}</span></div>
      <div class="srv-row">AI 사용량 서버 · 4777<span class="${usageOk ? 'srv-ok' : usageOffline ? 'srv-bad' : 'srv-warn'}">${usageOk ? '정상' : usageOffline ? '꺼짐' : esc(usageLabel)}</span></div>
      ${serverRecoveryRows(srv.hub)}
    </div>
    ${srv.hub?.uiIssue ? `<div class="srv-row" role="status"><div><b>화면 업데이트 보류</b><div class="srv-row-sub">${esc(srv.hub.uiIssue)}</div></div></div>`
      : needsHubUpgrade ? '<div class="srv-row"><span>서버 업데이트 필요 · 계획 승인과 읽음 동기화는 새 서버에서 사용할 수 있습니다.</span></div>'
      : uiUpdateAvailable ? '<div class="srv-row"><span>새 화면을 적용할 수 있습니다.</span><button type="button" class="btn-sm" data-refresh-ui>지금 새로고침</button></div>' : ''}
    <div class="srv-pop-foot">
      <button type="button" class="btn-sm" id="btnPopUsage">${ICO.chart} 사용량 보기</button>
    </div>`;
  if (pop._markup === markup || (focus?.id === 'popAgySwap' && pop.querySelector('#popAgySwap'))) return;
  pop._markup = markup;
  pop.innerHTML = markup;
  if (focus?.id) pop.querySelector('#' + CSS.escape(focus.id))?.focus({ preventScroll: true });
  else if (focus?.matches('summary')) pop.querySelector('summary')?.focus({ preventScroll: true });
  pop.querySelector('[data-refresh-ui]')?.addEventListener('click', () => location.reload());
  const startBtn = pop.querySelector('#btnStartUsageSrv');
  if (startBtn) {
    startBtn.onclick = async (e) => {
      e.stopPropagation();
      startBtn.disabled = true;
      startBtn.textContent = '시작 중…';
      try {
        const r = await api('/api/services/usage/start', { method: 'POST', body: {} });
        if (!r.ok) throw new Error(r.error || '시작 실패');
        toast(r.alreadyRunning ? '사용량 서버가 이미 실행 중입니다.' : 'AI 사용량 서버(:4777)를 시작했습니다');
        await Promise.all([refreshOverview(), refreshUsage(true)]);
      } catch (er) {
        toast(er.message, 5000, 'danger');
        if (startBtn.isConnected) { startBtn.disabled = false; startBtn.textContent = '지금 켜기'; }
      }
    };
  }
  const popAgySel = pop.querySelector('#popAgySwap');
  if (popAgySel) {
    popAgySel.onclick = (e) => e.stopPropagation();
    popAgySel.onchange = async () => {
      popAgySel.disabled = true;
      await switchAgyAccount(popAgySel.value);
      if (pop.isConnected) paintServerStatusPopover(pop);
    };
  }
  pop.querySelector('#btnPopUsage').onclick = () => { pop.closePopover(); select({ kind: 'usage' }); };
}
function toggleServerStatusPopover(anchor) {
  const existing = document.getElementById('srvStatusPop');
  if (existing) { existing.closePopover(); return; }
  const pop = document.createElement('div');
  pop.id = 'srvStatusPop';
  pop.className = 'srv-pop';
  pop.setAttribute('role','dialog');
  pop.setAttribute('aria-label','서버 및 연동 상태');
  anchor?.setAttribute('aria-expanded','true');
  paintServerStatusPopover(pop);
  document.body.appendChild(pop);
  const position = () => {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const minTop = document.documentElement.classList.contains('is-tauri') ? 38 : 8;
    const maxLeft = Math.max(8, document.documentElement.clientWidth - pop.offsetWidth - 8);
    pop.style.top = `${Math.max(minTop, Math.round(r.bottom + 6))}px`;
    pop.style.maxHeight = `calc(100dvh - ${pop.style.top} - 8px)`;
    pop.style.left = `${Math.min(maxLeft, Math.max(8, Math.round(r.left)))}px`;
  };
  position();
  window.addEventListener('resize', position);
  const closePop = pop.closePopover = () => {
    anchor?.setAttribute('aria-expanded','false');
    document.removeEventListener('click', onDoc, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', position);
    pop.remove();
  };
  const onDoc = (e) => {
    if (pop.contains(e.target) || anchor?.contains(e.target)) return;
    closePop();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closePop(); anchor?.focus?.(); }
  };
  pop.querySelector('summary, button:not(:disabled), select')?.focus({preventScroll:true});
  document.addEventListener('click', onDoc, true);
  document.addEventListener('keydown', onKey, true);
}
function updateDocTitle() {
  const n = state.unreadTerms.size;
  const { hubOk } = computeHubHealth();
  const title = !hubOk
    ? '⚠ [연결 끊김] Agent CLI Hub'
    : n
      ? `(${n}) Agent CLI Hub`
      : 'Agent CLI Hub';
  paintBrandStatus();
}
const projectBoardReadAt = new WeakMap();
function projectBoardUrl(target = state.sel.kind === 'projects' ? state.sel.id || '' : '.') {
  return '/api/projects?board=' + encodeURIComponent(target);
}
function applyProjectBoard(r) {
  if (!Array.isArray(r.projects)) return;
  const prior = new Map(state.projects.map(p => [p.id, p]));
  state.projects = r.projects.map(row => {
    const current = prior.get(row.id);
    if (current?.revision > row.revision && !current.summaryOnly) return current;
    if (!row.summaryOnly) projectBoardReadAt.set(row, Date.now());
    return row;
  });
  state.projectCapabilities = r.capabilities || {};
  if (r.defaultCwd) state.defaultProjectCwd = r.defaultCwd;
  if (r.harness) state.projectHarness = r.harness;
}
async function refreshProjects() {
  try {
    const url = projectBoardUrl();
    const r = await api(url, { requireOk:true });
    if (projectBoardUrl() !== url || !Array.isArray(r?.projects)) return false;
    applyProjectBoard(r);
  } catch { return false; }
  queueHubPaint();
}
window.refreshProjects = refreshProjects;
let viewTimer = null, viewGen = 0, disposeTerminalView = null, minis = [];

function fmtTok(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(v);
}
window.fmtTok = fmtTok;

const termDoneMotion = new Set();

function interruptedTerm(t) {
  if (t?.directOutcome) return t.directOutcome === 'done' ? '' : t.directOutcome;
  if (t?.turnStoppedAt || (t?.turnAborted && (!t.turnEndedAt || t.turnEndedAt >= (t.lastInputAt || 0)))) return 'stopped';
  return '';
}

const _seenSentAt = new Map();
const termReadVersions = new WeakMap();
let termReadVersion = 0;
function termCompletionSeen(t) {
  const done = Number(t.turnEndedAt || t.lastOutputAt);
  return !t.manualUnread && done > 0 && done > Number(t.lastInputAt || 0) && t.seenAt >= done;
}
function clearReadCompletion(t) {
  const id = String(t.id);
  t.unreadDone = false;
  state.unreadTerms.delete(id);
  termDoneMotion.delete('term:' + id);
  if (!interruptedTerm(t)) clearPendingTermDone(id);
  const banner = document.getElementById('hubDoneBanner');
  if (banner?.dataset.termId === id) banner.classList.remove('show');
}
function receiveTermSeen(event, before=Infinity) {
  const byId=event.items && new Map(event.items.map(item=>[String(item.id),item]));
  const bySession=event.items && new Map(event.items.filter(item=>item.sessionId).map(item=>[item.sessionId,item]));
  let changed = false;
  for (const t of state.terms) {
    const key=String(t.id);
    const read=byId ? byId.get(key) || bySession.get(t.sessionId) : event;
    if (!read || (termReadVersions.get(t)||0)>before) continue;
    const {id,sessionId,at,all,manual,startedAt,doneAt}=read;
    if (!all && (sessionId ? sessionId!==t.sessionId : key!==String(id))) continue;
    if (key===String(id) && startedAt!=null &&
        (t.startedAt!==startedAt || (t.sessionId||'')!==(sessionId||''))) continue;
    const done=Number(t.turnEndedAt||t.lastOutputAt||0);
    if (doneAt!=null && doneAt!==done) continue;
    if (manual) {
      if (done!==manual || t.status!=='idle' || t.lastInputAt>=manual) continue;
      t.manualUnread=t.unreadDone=true;
      _seenSentAt.delete(key+':'+(t.sessionId||''));
      state.unreadTerms.add(key);
      changed=true;
    } else {
      if (!Number.isFinite(at) || (t.manualUnread && at<done)) continue;
      t.manualUnread=false;
      t.seenAt=Math.max(t.seenAt||0,at);
      const exactItem=byId && key===String(id) && doneAt===done;
      if (!exactItem && !termCompletionSeen(t)) continue;
      changed ||= state.unreadTerms.has(key);
      clearReadCompletion(t);
    }
    termReadVersions.set(t,++termReadVersion);
  }
  if (changed) {
    updateDocTitle();
    if (!document.hidden) queueHubPaint(true);
  }
}
function markTermSeen(t) {
  if (!t || (t.id == null && !t.sessionId)) return;
  const id = t.id != null ? String(t.id) : '';
  const sid = t.sessionId || '';
  const done=Number(t.turnEndedAt||t.lastOutputAt||0);
  const stamp = Math.max(Date.now(),done);
  const key = `${id}:${sid}`;
  if (t.status==='idle' && termCompletionSeen(t) && !state.unreadTerms.has(id)) return;
  const last = _seenSentAt.get(key);
  if (last && last.startedAt===t.startedAt && last.done===done && last.input===t.lastInputAt &&
      (last.pending || (!t.manualUnread && stamp-last.stamp<1500))) return;
  const entry={startedAt:t.startedAt,done,input:t.lastInputAt,stamp,pending:true};
  _seenSentAt.set(key,entry);
  const before=termReadVersion;
  const body={id,sessionId:sid,startedAt:t.startedAt,at:stamp};
  if (t.status==='idle' && done>t.lastInputAt) body.doneAt=done;
  void api('/api/term/seen', { method:'POST',requireOk:true,signal:AbortSignal.timeout(10000),body })
    .then(result=>{
      entry.pending=false;
      if (_seenSentAt.get(key)===entry) receiveTermSeen({...body,at:result.seenAt??stamp},before);
    })
    .catch(()=>{ if (_seenSentAt.get(key)===entry) _seenSentAt.delete(key); });
}
window.hubLocalProxyUrl = function hubLocalProxyUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  const isLocalHost = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(location.hostname);
  const nativeRelay=window.HUB_NATIVE_WEB_APPS&&window.HUB_RELAY_NATIVE;
  if ((!nativeRelay&&isLocalHost) || !s) return s;
  const m = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):(\d{4,5})(\/.*|\?.*|#.*)?$/i.exec(s);
  if (window.HUB_NATIVE_WEB_APPS) {
    if (!m) return /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?:[:/?#]|$)/i.test(s) ? '' : s;
    return nativeRelay && window.HUB_RELAY_READONLY===false ? window.hubApprovedAppUrl?.('', Number(m[1])) || '' : '';
  }
  if (!m) return s;
  const port = Number(m[1]);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return s;
  const rawRest = m[2] || '/';
  const rest = rawRest.startsWith('/') ? rawRest : `/${rawRest}`;
  const basePrefix = hubRelayPrefix;
  if (basePrefix && (port === 17841 || [17836,17837,17838,17842,17843].includes(port))) {
    return location.origin + hubWebAppBase('hud-studio') + (port === 17841 ? '/rig' : '') + rest;
  }
  if (port === 7777) return `${location.origin}${basePrefix}${rest}`;
  const proxyTok = (window.HUB_RELAY || basePrefix)
    ? 'relay-session'
    : (window.QUICK_TUNNEL ? 'quick-session' : (TOKEN || ''));
  return `${location.origin}${basePrefix}/local-proxy/${port}/${encodeURIComponent(proxyTok)}${rest}`;
};
function openLocalProxyModal(rawUrl, proxiedUrl) {
  const prev = document.getElementById('hubLocalProxyDlg');
  if (prev) prev.close();
  const d = document.createElement('dialog');
  d.id = 'hubLocalProxyDlg';
  d.className = 'pj-dialog';
  d.style.cssText = 'width:min(1180px,calc(100vw - 16px));height:min(88dvh,calc(100dvh - 20px));max-width:none;max-height:none;padding:0;overflow:hidden;display:flex;flex-direction:column';
  d.setAttribute('aria-label', `원격 로컬 미리보기 · ${rawUrl}`);
  d.innerHTML = `<div class="dlg-head" style="padding:8px 10px;border-bottom:1px solid var(--line);gap:6px;flex-shrink:0;flex-wrap:wrap">
    <span class="ums" style="flex:1;min-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:0" title="${esc(rawUrl)}">${esc(rawUrl)}</span>
    <span class="row" role="group" aria-label="화면 크기" style="gap:2px;flex-shrink:0">
      <button type="button" class="ghost btn-sm" data-lp-vp="100%" aria-pressed="true" title="데스크톱">PC</button>
      <button type="button" class="ghost btn-sm" data-lp-vp="768px" aria-pressed="false" title="태블릿 (768px)">태블릿</button>
      <button type="button" class="ghost btn-sm" data-lp-vp="390px" aria-pressed="false" title="모바일 (390px)">모바일</button>
    </span>
    <button type="button" class="ghost btn-sm" data-lp-reload title="새로고침" aria-label="새로고침">${window.UI_ICO.refresh}</button>
    <a class="ghost btn-sm" href="${esc(proxiedUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">새 탭 ↗</a>
    <button type="button" class="ghost icon-btn btn-sm" data-lp-close aria-label="닫기">${ICO.close}</button>
  </div>
  <div style="flex:1;min-height:0;display:flex;justify-content:center;background:var(--bg-alt,var(--bg));overflow:auto">
    <iframe referrerpolicy="no-referrer" ${window.HUB_RELAY_NATIVE?'credentialless sandbox="allow-scripts allow-forms allow-downloads"':''} src="${esc(proxiedUrl)}" title="${esc(rawUrl)}" style="flex:none;width:100%;max-width:100%;height:100%;border:0;background:var(--bg);transition:width .16s ease"></iframe>
  </div>`;
  document.body.append(d);

  let closedByPop = false;
  let pushedState = false;
  try {
    history.pushState({ ...(history.state || {}), hubLocalProxy: true }, '');
    pushedState = true;
  } catch {}

  const onPop = () => {
    if (!d.open) return;
    closedByPop = true;
    d.close();
  };
  window.addEventListener('popstate', onPop);

  d.onclose = () => {
    window.removeEventListener('popstate', onPop);
    d.remove();
    if (pushedState && !closedByPop && history.state?.hubLocalProxy) {
      try { history.back(); } catch {}
    }
  };
  d.querySelectorAll('[data-lp-vp]').forEach((btn) => {
    btn.onclick = () => {
      const f = d.querySelector('iframe');
      if (f) f.style.width = btn.dataset.lpVp;
      d.querySelectorAll('[data-lp-vp]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    };
  });
  d.querySelector('[data-lp-close]').onclick = () => { if (d.open) d.close(); };
  d.querySelector('[data-lp-reload]').onclick = () => {
    const f = d.querySelector('iframe');
    if (f) f.src = proxiedUrl;
  };
  d.showModal();
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[href]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.closest('#hubLocalProxyDlg')) return;
    const raw = a.getAttribute('href') || '';
    if (!/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{4,5}/i.test(raw)) return;
    const proxied = window.hubLocalProxyUrl(raw);
    if (window.HUB_NATIVE_WEB_APPS && window.HUB_RELAY_NATIVE) {
      e.preventDefault();
      const open = () => {
        const url = window.hubLocalProxyUrl(raw);
        if (url && url !== raw) openLocalProxyModal(url, url);
        else toast(window.hubWebAppUnavailable(), 6500);
      };
      if (proxied || window.HUB_RELAY_READONLY) open();
      else Promise.resolve(window.hubLoadWebApps?.()).then(open);
      return;
    }
    if (!proxied || proxied === raw) return;
    e.preventDefault();
    openLocalProxyModal(raw, proxied);
  });
}

function fireTermDoneNotice(t, nextState) {
  const id = String(t.id);
  const label = termLabel(t);
  const outcome = nextState === 'idle' && interruptedTerm(t);
  if (nextState === 'idle' && !outcome && termCompletionSeen(t)) return;
  if (outcome) {
    state.justDoneTerms.delete(id);
    state.unreadTerms.delete(id);
    termDoneMotion.delete('term:' + id);
    const active = state.sel.kind === 'term' && String(state.sel.id) === id;
    const status = outcome === 'failed' ? '작업 실패' : '작업 중단';
    const msg = status + ' · ' + label;
    const open = () => select({kind:'term',id});
    toast(msg,4500,outcome === 'failed' ? 'danger' : 'default',active ? null : {label:'열기',onClick:open,onBodyClick:open});
    notifyTerminal(id,msg,active,label,status);
    updateDocTitle();
    return;
  }
  const muted=nextState==='idle' && typeof sessionGroupForEntry==='function' &&
    sessionGroupForEntry({kind:'term',item:t})?.muteCompletion;
  const pj = projectOfTerm(t);
  const task = pj && t.projectTask?.taskId ? (pj.tasks || []).find((x) => x.id === t.projectTask.taskId) : null;
  const viewing = state.sel.kind === 'term' && String(state.sel.id) === id;
  state.justDoneTerms.add(id);

  if (viewing) {
    if (nextState !== 'exited' && t?.lastInputAt && t.turnEndedAt - t.lastInputAt >= 60000)
      window.hubStyleFx?.feedback?.($('#bar [data-session-tokens]') || $('#bar .badge'),'milestone');
    const wrap = $('#termwrap');
    if (wrap) {
      wrap.classList.remove('term-done-flash');
      void wrap.offsetWidth;
      wrap.classList.add('term-done-flash');
    }
    paintActiveTermStatus();
  } else {
    state.unreadTerms.add(id);
    termDoneMotion.add(`term:${id}`);
    updateDocTitle();
    if(!muted)window.HUB_UX?.showSessionDoneBanner?.({ termId: id, title: label, nextState });
  }

  const msg = nextState === 'exited' ? `터미널 종료됨: ${label}` : `✓ 작업 완료: ${label}`;
  if (pj && task && pj.autopilot && (nextState === 'idle' || nextState === 'exited')) {
    refreshOverview?.();
    refreshProjects?.();
    if (state.sel.kind === 'projects' && (state.sel.id === pj.id || projectId === pj.id)) openProject(pj.id);
  }
  if(muted)return;
  const action = (pj && task && task.stage === 'doing')
    ? {
      label: '검토로 이동',
      onClick: async () => {
        try {
          const r = await api(projectBoardUrl(pj.id));
          const curP = (r.projects || []).find((x) => x.id === pj.id);
          if (!curP) return;
          const nextTasks = curP.tasks.map((x) => (x.id === task.id ? { ...x, stage: 'review' } : x));
          await api('/api/projects', { method: 'POST', requireOk: true, body: { ...curP, tasks: nextTasks } });
          await refreshProjects();
          if (state.sel.kind === 'projects' && (state.sel.id === curP.id || projectId === curP.id)) openProject(curP.id);
          toast(`“${task.title}”을(를) 검토 단계로 이동했습니다`);
        } catch (e) { toast(e.message, 4000, 'danger'); }
      },
      onBodyClick: !viewing ? () => select({ kind: 'term', id }) : null,
    }
    : (!viewing ? { label: '열기', onClick: () => select({ kind: 'term', id }), onBodyClick: () => select({ kind: 'term', id }) } : null);
  toast(msg, 6500, 'default', action);

  notifyTerminal(id, msg, viewing, label, nextState === 'exited' ? '터미널 종료됨' : '작업 완료');
}

async function notifyTerminal(id, msg, viewing, label, status) {
  if (!state.notifyEnabled) return;
  if (desktopInvoke) {
    try {
      if (await desktopInvoke('notify_terminal', { id, body: msg, viewing })) return;
    } catch (error) { console.warn('Windows terminal notification failed', error); }
  }
  if (!desktopInvoke && state.mobileWeb?.push && window.HubSessionPush?.enabled()) {
    const t = state.terms.find(t => String(t.id) === String(id));
    if (t?.agent && t.agent !== 'shell' && !t.appSession && !t.projectTask && !t.projectMerge && !t.research) return;
  }
  if (!viewing && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const name = String(label || '').split(/[\r\n]|\[Hub SMART\b/i,1)[0].trim();
      const sensitive = /[a-z]:[\\/]|\\\\|(?:^|\s)(?:\.\.?|~)?[\\/]\S|https?:|HUB_PROGRESS|\b(?:token|api[_-]?key|password|secret)\s*[:=]|\b(?:sk-|gh[pousr]_|Bearer\s+)\S{16,}/i;
      const title = name && !sensitive.test(name) ? name : 'Agent CLI Hub · #' + id;
      const n = new Notification(title, {
        body:status || msg, tag:`term-${id}`, data:{target:'term:'+id},
      });
      n.onclick = () => { window.focus(); select({ kind: 'term', id }); n.close(); };
    } catch {}
  }
}

// Taskbar badge + flash for alerts that do not belong to a terminal (plugins such as Pickle). Desktop app only
// (needs a build with the notify_attention command); returns false in a browser or an older desktop build.
async function notifyAttention(body) {
  if (!desktopInvoke || !String(body || '').trim()) return false;
  try { await desktopInvoke('notify_attention', { body: String(body).trim().slice(0, 500) }); return true; } catch { return false; }
}
window.notifyAttention = notifyAttention;

function terminalStartupLabel(t) {
  if (t?.startupHandling) return 'CLI 초기 설정 처리 중';
  if (t?.startupBlock === 'hooks-menu') return '훅 설정 확인 필요';
  if (t?.startupBlock === 'hooks-running') return '시작 훅 실행 중';
  if (t?.startupBlock === 'conversation-lock') return '다른 앱에서 대화 사용 중';
  if (t?.startupBlock === 'folder-trust') return '폴더 신뢰 확인 필요';
  if (t?.startupBlock === 'term-dumb') return '터미널 환경 확인 필요';
  if (t?.startupBlock === 'copy-mode') return '터미널 복사 모드';
  if (t?.startupBlock === 'login') return 'CLI 로그인 필요';
  if (t?.startupBlock === 'permission' || t?.startupBlock === 'confirmation') return '터미널에서 확인 필요';
  if (t?.dispatchPending) return '작업 시작 확인 중';
  if (t?.inputDraft) return '미제출 입력';
  return '';
}

function paintActiveTermStatus() {
  const pill = $('#termLiveBadge');
  if (!pill || state.sel.kind !== 'term') return;
  const t = state.terms.find((x) => String(x.id) === String(state.sel.id));
  if (!t) return;
  if (typeof paintSessionTokens==='function') paintSessionTokens(t.tokenCost);
  const meta = termStatusMeta(t);
  if (t.hibernation) {
    pill.className = 'term-live-pill dormant';
    pill.title = meta.title;
    if (pill.textContent !== meta.label) pill.textContent = meta.label;
    return;
  }
  const st = meta.state;
  const startup = terminalStartupLabel(t);
  if (meta.needsInput) {
    pill.className = 'term-live-pill approval';
    pill.title = meta.title;
    if (pill.textContent !== (startup || meta.label)) pill.textContent = startup || meta.label;
    return;
  }
  if (meta.outcome) {
    pill.className = 'term-live-pill ' + meta.outcome;
    pill.title = meta.title;
    if (pill.textContent !== meta.label) pill.textContent = meta.label;
    return;
  }
  const justDone = st === 'idle' && state.justDoneTerms.has(String(t.id));
  pill.className = `term-live-pill ${startup || st === 'busy' ? 'busy' : justDone ? 'done' : st === 'exited' ? 'exited' : meta.dormant ? 'dormant' : 'idle'}`;
  pill.title = meta.dormant ? `${dormantHoursSetting()}시간 이상 입력·출력 활동 없음` : '';
  const html = startup ? esc(startup) : st === 'busy'
    ? '<span class="dot busy" style="width:6px;height:6px"></span>실행 중'
    : justDone
      ? `${ICO.check} 작업 완료`
      : st === 'exited'
        ? `<span class="dot dead" style="width:6px;height:6px"></span>종료됨 (${t.exited})`
        : meta.dormant
          ? '<span class="dot dormant" style="width:6px;height:6px"></span>유휴'
          : '대기';
  if (pill.innerHTML !== html) pill.innerHTML = html;
}

// ---------- data ----------
function shouldSuppressTermDoneNotice(t, busyInfo, now = Date.now()) {
  if (!t || isEphemeralTerm(t) || t.restoring) return true;
  const startedAt = Number(t.startedAt) || 0;
  const lastInputAt = Number(t.lastInputAt) || 0;
  const lastResizeAt = Number(t.lastResizeAt) || 0;
  const hadPostStartInput = !startedAt || lastInputAt > startedAt + 1500;
  // Cold-boot CLI startup banner/spinner finishing without user input is not a completed task.
  if (startedAt && (now - startedAt) < 15_000 && !t.hasInitialPrompt && !hadPostStartInput) return true;
  // Terminal load/resize TUI redraw flicker without new input after resize.
  if (lastResizeAt && (now - lastResizeAt) < 6000 && (!busyInfo || busyInfo.at >= lastResizeAt - 2000) && lastInputAt < lastResizeAt) return true;
  // Initial page-load settle window: ignore resize/attach glitches for terminals that were idle on boot.
  if (bootedAt && (now - bootedAt) < 8000 && !initialBusyTerms.has(String(t.id)) && lastInputAt < bootedAt) return true;
  return false;
}

const remoteHubReads = window.HUB_RELAY || window.QUICK_TUNNEL ||
  !['localhost','127.0.0.1','[::1]'].includes(location.hostname);
// Use existing reads as samples, never add probing traffic or throttle user actions.
const hubReadPace = (() => {
  let mean=0, samples=0, consecutiveSlow=0, slow=false, observedAt=0;
  let disconnected=0, recovered=0, recoveryMs=0;
  // Numeric samples only. Sort on demand, never in the typing or polling path.
  const echoes=[], requests=[];
  function record(list,ms) {
    if (!Number.isFinite(ms) || ms<0 || document.hidden) return;
    list.push({at:Date.now(),ms:Math.round(ms)});
    if (list.length>64) list.shift();
  }
  function resetReads() {
    mean=samples=observedAt=consecutiveSlow=requests.length=0;
    slow=false;
  }
  function connection(up){
    if(!up)disconnected ||= Date.now();
    else if(disconnected){
      resetReads();
      recovered=Date.now();
      recoveryMs=recovered-disconnected;
      disconnected=0;
      window.dispatchEvent(new Event('hub-reconnected'));
    }
  }
  function observe(ms) {
    if (!Number.isFinite(ms) || ms<0) return;
    const now=Date.now();
    if (now-observedAt>=30000) resetReads();
    observedAt=now;
    record(requests,ms);
    ms=Math.min(ms,3000);
    mean=samples ? mean*.75+ms*.25 : ms;
    consecutiveSlow=ms>700 ? consecutiveSlow+1 : 0;
    if (++samples>=3) slow=consecutiveSlow>=3 || mean>(slow?320:700);
  }
  function delay(ms) {
    if (!remoteHubReads || !slow || Date.now()-observedAt>=30000) return ms;
    return Math.round(ms+Math.min(ms,mean*1.5));
  }
  window.addEventListener('online',resetReads);
  function distribution(label,list){
    const since=Date.now()-30000;
    const values=list.filter(row=>row.at>since).map(row=>row.ms).sort((a,b)=>a-b);
    const n=values.length;
    if (!n) return '';
    const middle=Math.round((values[(n-1)>>1]+values[n>>1])/2);
    return label+' '+n+'건 · 중앙값 '+middle+' ms · '+
      (n<20?'최대 '+values[n-1]:'P95 '+values[Math.ceil(n*.95)-1])+' ms';
  }
  function diagnosis() {
    const network = samples >= 3 && Date.now()-observedAt < 30000;
    const frame = clientIncidents.find(e => e.kind==='화면 지연' && Date.now()-e.at < 30000);
    const labels = [];
    if (network && slow) labels.push('허브 응답 지연');
    if (frame) labels.push('화면 처리 지연');
    const details = [network && '허브 응답 평균 '+Math.round(mean)+' ms', frame && '화면 작업 '+frame.detail].filter(Boolean);
    // Inspect the browser's bounded resource buffer only when opening diagnostics.
    const since=performance.now()-30000;
    let bytes=0,reads=0;
    for(const e of performance.getEntriesByType?.('resource')||[]){
      if(e.responseEnd<since || !e.encodedBodySize || !e.name.startsWith(location.origin+'/') ||
        !/\/api\/(overview|transcript|term\/read|subagents)(?:[/?]|$)/.test(e.name))continue;
      bytes+=e.encodedBodySize;
      reads++;
    }
    if(reads)details.push('조회 응답 '+reads+'건 · 본문 '+(bytes/1024).toFixed(1)+' KiB');
    if(delay(2000)>2000)details.push('백그라운드 조회 간격 조절 중');
    if(disconnected)details.push('재연결 대기 '+Math.floor((Date.now()-disconnected)/1000)+'초');
    else if(recovered && Date.now()-recovered<30000)details.push('허브 복구 '+recoveryMs+' ms');
    const measurements=[distribution('전송 표시',echoes),distribution(remoteHubReads?'원격 조회':'로컬 조회',requests)].filter(Boolean);
    return {label:labels.join(' · '), detail:details.join(' · '), measurements};
  }
  return {observe,delay,diagnosis,connection,echo:ms=>record(echoes,ms)};
})();
function expandHubRows(data,base,fields) {
  if (!data?.rowBase) return data;
  if (base?.rowRevision!==data.rowBase) return null;
  const expanded={...data};
  for (const k of fields) {
    if (!Array.isArray(data[k]) || !Array.isArray(base[k])) return null;
    expanded[k]=data[k].map(row=>Number.isInteger(row)?base[k][row]:row);
    if (expanded[k].some(row=>!row || typeof row!=='object')) return null;
  }
  delete expanded.rowBase;
  return expanded;
}
const retriedTranscriptAt = new WeakMap();
// Only an empty opening view can spend a retry before the first GET times out.
// Both reads share one deadline. Only the winner reaches the view or row cache.
async function readOpeningPage(path,opts) {
  opts.signal.throwIfAborted();
  const history=path.startsWith('/api/transcript?');
  const controller=new AbortController();
  const signal=AbortSignal.any([opts.signal,controller.signal]);
  let timer, started=0, pending=0, previous;
  try {
    return await new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      function retry() {
        if (signal.aborted || started!==1) return;
        if (!document.hidden && navigator.onLine!==false) return void read();
        // Reuse the original deadline when the phone wakes, even if both events fire.
        document.addEventListener('visibilitychange',retry,{signal});
        window.addEventListener('online',retry,{signal});
      }
      async function read() {
        if (signal.aborted) return;
        const retriedAt = history && started===1 ? performance.now() : 0;
        if(remoteHubReads)previous?.abort();
        const attempt=previous=new AbortController();
        started++;
        pending++;
        try {
          const data=await requestHub(path,{...opts,signal:AbortSignal.any([signal,attempt.signal]),cache:'no-store',requireOk:true});
          if (attempt.signal.aborted||signal.aborted) return;
          if (history) {
            if (data?.hidden) return resolve(data);
            if (data?.error && pending>1) { pending--; return; }
            if (!data?.error && !Array.isArray(data?.messages)) throw new Error('대화 기록을 불러오지 못했습니다');
            if (retriedAt && !data.error) retriedTranscriptAt.set(data,retriedAt);
          } else if (!Array.isArray(data?.terms)) throw new Error('세션 목록을 다시 확인하고 있습니다.');
          resolve(data);
        } catch (error) {
          if (signal.aborted) return;
          pending--;
          if(attempt.signal.aborted)return;
          if (error.status>=400 && error.status<500) return reject(error);
          if (pending) return;
          if (started===2 || navigator.onLine===false) return reject(error);
          clearTimeout(timer);
          timer=setTimeout(retry,500);
        }
      }
      timer=setTimeout(retry,remoteHubReads?3500:1500);
      void read();
    });
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
const rowSnapshots=new Map();
async function requestSnapshot(path,opts) {
  const feed=path.split('?')[0];
  if(feed==='/api/gpu'){
    const readGpu=()=>requestHub(path,{...opts,requireOk:true});
    try{return await readGpu();}catch(error){
      if(!window.HUB_RELAY||opts.signal?.aborted||navigator.onLine===false||
          !(error.name==='TypeError'||[502,503,504].includes(error.status)))throw error;
      await new Promise(resolve=>setTimeout(resolve,450));
      if(opts.signal?.aborted||navigator.onLine===false||document.hidden)throw error;
      return readGpu();
    }
  }
  const read=!booted && opts.requireOk && feed==='/api/overview' ? readOpeningPage : requestHub;
  if (!remoteHubReads || path.includes('summary=1')) return read(path,opts);
  const keys=feed==='/api/git/history'?['branches','commits']:
    feed==='/api/git/review'?['staged','unstaged','untracked']:
    feed==='/api/overview'?['terms','consoles','live','activeApiChats']:
    path.startsWith('/api/projects?board=')?['projects']:feed==='/api/recent'?['sessions']:null;
  if (!keys) return requestHub(path,opts);
  const key=path.includes('&agent=')?feed+'-agent':feed;
  const base=rowSnapshots.get(key);
  const raw=await read(path+(path.includes('?')?'&':'?')+'rows='+(base?.rowRevision || 'new'),opts);
  const data=expandHubRows(raw,base,keys);
  if (!data) return requestHub(path,opts);
  if (!data.rowRevision) return data;
  // Parallel reads can still hold an older base. Never lend its objects to UI edits.
  const snapshot={rowRevision:data.rowRevision};
  for (const k of keys) snapshot[k]=data[k];
  if (base===rowSnapshots.get(key)) rowSnapshots.set(key,snapshot);
  return {...data,...structuredClone(snapshot)};
}
let overviewRequest = 0;
let overviewApplied = 0;
async function refreshOverview() {
  const request = ++overviewRequest, readVersion = termReadVersion;
  const receivePrefs = window.beginAccountPrefsRead?.();
  const reconcileDirect = window.HUB_DIRECT_CLI?.observeBusy?.();
  const opening = !booted;
  let projectRevisions;
  let previousTerms = state.terms;
  const wasHubDown = state.hubDown, ovT0 = performance.now();
  let buildChanged = false;
  try {
    const readOverview = async () => {
      const known = state.groupSnapshot === state.sessionGroups && state.groupRevision;
      const snapshot = await api('/api/overview'+(known?'?groups='+encodeURIComponent(known):''), { requireOk:true });
      if (!Array.isArray(snapshot?.terms)) throw new Error('세션 목록을 다시 확인하고 있습니다.');
      return snapshot;
    };
    let o;
    try { o = await readOverview(); }
    catch (firstErr) {
      if (opening || firstErr?.status === 401) throw firstErr;
      await new Promise((r) => setTimeout(r, 500));
      o = await readOverview();
    }
    if (request < overviewApplied) return;
    overviewApplied = request;
    const ovMs = Math.round(performance.now() - ovT0), sp = state.sidePerf || {}, ovReason = o.timing?.slowReason || '';
    state.sidePerf = { ...sp, ovMs, ovReason, apiMs: Math.max(ovMs, sp.recMs || 0), reason: ovReason || sp.recReason || '', detail: o.timing ? `PTY ${o.timing.ptyMs}ms · 집계 ${o.timing.decorateMs}ms` : sp.detail || '' };
    state.hubAuthRequired = false;
    projectRevisions = o.projectRevisions;
    const starts=o.projectStarts || {};
    if (state.sel?.kind==='projects' && (Object.keys(starts).length || Object.keys(state.projectStarts || {}).length)) {
      for(const el of document.querySelectorAll('[data-project-start]')){
        const label=projectStartLabel(starts[el.dataset.projectStart]);
        if(el.textContent!==label){
          el.textContent=label;
          el.hidden=!label;
        }
      }
    }
    state.projectStarts=starts;
    if (o.buildId) {
      buildChanged = !!activeBuildId && o.buildId !== activeBuildId;
      activeBuildId = o.buildId;
    }
    if (o.uiRevision) {
      loadedUiRevision ||= o.uiRevision;
      const changed = loadedUiRevision !== o.uiRevision;
      if (changed && !uiUpdateAvailable) toast('새 화면이 준비됐습니다. 서버 상태에서 새로고침할 수 있습니다.', 3500);
      uiUpdateAvailable = changed;
    }
    previousTerms = state.terms;
    state.attention = o.attention || [];
    window.syncAlertReads?.(state.attention);
    reconcileDirect?.(o.directBusy);
    state.directBusy = o.directBusy || { sessions: [], terms: [] };
    state.structuredStates = o.structuredStates || {};
    if (state.sel.kind === 'projects' && typeof projectApiStatusLabel === 'function') {
      for (const badge of document.querySelectorAll('[data-pj-api-state]')) {
        const label = projectApiStatusLabel(state.structuredStates[badge.dataset.pjApiState]);
        if (badge.textContent !== label) badge.textContent = label;
        badge.hidden = !label;
      }
    }
    state.activeApiChats = o.activeApiChats || [];
    Object.assign(state, { live: o.live || [], consoles: o.consoles || [], terms: o.terms || [], err: o.consoleError || null, services: o.services || state.services, hubDown: false });
    if (typeof openChatTerminalControls==='function') openChatTerminalControls.revalidate?.();
    // The terminal input can also be in a detached panel or a linked chat.
    for (const input of document.querySelectorAll('#tin')) input._syncTerminalDraft?.();
    if (state.sel.kind === 'term') {
      const selected = terms => terms.find(t => String(t.id) === String(state.sel.id));
      const prev = selected(previousTerms), next = selected(state.terms);
      let rebound = false;
      if (next && (prev?.sessionId !== next.sessionId || prev?.startedAt !== next.startedAt ||
          prev?.linkedTerm?.id !== next.linkedTerm?.id || prev?.agent !== next.agent || prev?.account?.id !== next.account?.id || prev?.restoring !== next.restoring)) {
        rebound = $('.chat-scroll', $('#view'))?._syncChatSession?.(next);
        $('.chat-comp-host', $('#view'))?._syncSendTarget?.();
        window.ChatProgress?.syncTerm?.(next,prev);
        // A replacement already shown in this tab is the launch to restore.
        if (!document.hidden && !next.restoring && next.startedAt && (prev?.restoring || prev?.startedAt !== next.startedAt)) {
          try {
            const saved = JSON.parse(localStorage.getItem('ach-last-sel'));
            if (saved?.sel?.kind === 'term' && String(saved.sel.id) === String(next.id)) {
              saved.termStartedAt = next.startedAt;
              localStorage.setItem('ach-last-sel', JSON.stringify(saved));
            }
          } catch {}
        }
      }
      if (!rebound && (wasHubDown || ['sessionId', 'status', 'turnActive', 'turnEndedAt', 'lastInputAt', 'lastOutputAt', 'exited']
        .some(field => prev?.[field] !== next?.[field]))) $('.chat-scroll')?._notifyOutput?.();
    } else if (state.sel.kind === 'recent' && typeof chatSendRecovery !== 'undefined') {
      const failed = chatSendRecovery.get(state.sel.id);
      if (failed?.error && failed.destination) {
        const target = terms => terms.find(t => String(t.id) === failed.destination.id && t.exited === null);
        const before = target(previousTerms), after = target(state.terms);
        if (before?.sessionId !== after?.sessionId || before?.startedAt !== after?.startedAt)
          $('.chat-comp-host', $('#view'))?._syncSendTarget?.();
      }
    }
    syncTerminalAttention();
    receivePrefs?.(o.accountPrefs);
    if (Array.isArray(o.favs)) state.favs = new Set(o.favs);
    if (o.sessionGroups && Array.isArray(o.sessionGroups.groups)) {
      state.sessionGroups = state.groupSnapshot = o.sessionGroups;
      state.groupRevision = o.groupRevision;
    }
    state.disk = o.disk || null;
    state.consolesOff = !!o.consolesOff;
    $('[data-clean-dormant]')?.syncAvailability?.();
    // optional features the server turned on (Antigravity is off unless config "antigravity": true)
    state.features = o.features || state.features || { agy: true };
    needsHubUpgrade = !!o.buildId && !state.features.projectPlanApproval;
    if (typeof offlineChat !== 'undefined') offlineChat.connected();
    if (o.pluginState && typeof o.pluginState === 'object') Object.assign(state, o.pluginState); // fields the enabled plugins add (plugins.js)
  } catch (e) {
    if (request < overviewApplied) return;
    overviewApplied = request;
    state.err = e.message;
    state.hubAuthRequired = e.status === 401;
    state.hubDown = true;
  }
  hubReadPace.connection(!state.hubDown);
  window.maybeShowRelayFallbackOverlay?.(state.hubDown, state.hubAuthRequired);

  // Detect busy → idle / exited transitions for subtle completion indicator & notification
  const now = Date.now();
  if (booted && !bootedAt) bootedAt = now;
  const resyncQuiet = state.hubDown || wasHubDown || buildChanged;
  const aliveIds = new Set();
  const previousById = new Map(previousTerms.map((t) => [String(t.id), t]));
  let projTermChanged = false;
  if (!state.hubDown) withTermSnapshot(() => {
    for (const t of state.terms) {
      const id = String(t.id);
      aliveIds.add(id);
      const cur = termStateOf(t);
      const prev = prevTermStates.get(id);
      const previous = previousById.get(id);
      // Only carry newer read decisions across a snapshot of the same completion.
      if (previous && previous.startedAt === t.startedAt && previous.sessionId === t.sessionId) {
        if (previous.seenAt) t.seenAt = Math.max(t.seenAt || 0, previous.seenAt);
        const version=termReadVersions.get(previous);
        if (version && (previous.turnEndedAt||previous.lastOutputAt)===(t.turnEndedAt||t.lastOutputAt) &&
            previous.lastInputAt===t.lastInputAt) {
          termReadVersions.set(t,version);
          if (version>readVersion) {
            t.manualUnread=previous.manualUnread;
            t.unreadDone=previous.unreadDone;
          }
        }
      }
      const startup = terminalStartupLabel(t);
      if (t.projectTask && (prev !== cur || terminalStartupLabel(previous) !== startup)) projTermChanged = true;
      if (desktopInvoke && booted && !resyncQuiet && !t.startupHandling &&
          (previous?.startupBlock !== t.startupBlock || previous?.startupHandling) &&
          ['folder-trust', 'permission', 'confirmation', 'login', 'hooks-menu', 'conversation-lock'].includes(t.startupBlock)) {
        const label=termLabel(t);
        notifyTerminal(id, `${startup}: ${label}`, state.sel.kind === 'term' && String(state.sel.id) === id, label, startup);
      }
      if (cur === 'idle' && interruptedTerm(t)) {
        if (t.turnStoppedAt && t.turnStoppedAt !== previous?.turnStoppedAt &&
            ((state.sel.kind === 'term' && String(state.sel.id) === id) ||
             (state.sel.kind !== 'term' && t.sessionId && currentSessionId() === t.sessionId))) {
          $('.chat-scroll')?._triggerPoll?.();
        }
        state.justDoneTerms.delete(id);
        state.unreadTerms.delete(id);
        termDoneMotion.delete('term:' + id);
      }
      if (cur !== 'busy' && termCompletionSeen(t)) {
        clearReadCompletion(t);
      } else if (t.unreadDone && cur !== 'busy') {
        const viewing = !document.hidden && ((state.sel.kind === 'term' && String(state.sel.id) === id) ||
          (state.sel.kind === 'recent' && state.sel.id === t.sessionId));
        if (viewing && !t.manualUnread) {
          state.unreadTerms.delete(id);
          markTermSeen(t);
        } else {
          state.unreadTerms.add(id);
        }
      } else if (t.seenAt && t.seenAt >= (t.turnEndedAt || t.lastOutputAt || 0) && cur !== 'busy') {
        state.unreadTerms.delete(id);
      }
      if (!booted && cur === 'busy') initialBusyTerms.add(id);
      if (resyncQuiet) {
        clearPendingTermDone(id);
        if (cur === 'busy') termBusySince.set(id, { at: now, polls: 1 });
        else termBusySince.delete(id);
        prevTermStates.set(id, cur);
        continue;
      }
      if (cur === 'busy') {
        clearPendingTermDone(id);
        state.justDoneTerms.delete(id);
        const info = termBusySince.get(id);
        if (info) info.polls += 1;
        else termBusySince.set(id, { at: now, polls: 1 });
      } else {
        const busyInfo = termBusySince.get(id) || null;
        if (cur === 'exited') {
          clearPendingTermDone(id);
          if (booted && prev === 'busy' && !startup && !shouldSuppressTermDoneNotice(t, busyInfo, now)) {
            fireTermDoneNotice(t, cur);
          }
        } else if (booted && prev === 'busy' && cur === 'idle' && !startup && !t.needsInput && !shouldSuppressTermDoneNotice(t, busyInfo, now)) {
          if (!termPendingDone.has(id)) {
            const timer = setTimeout(() => {
              termPendingDone.delete(id);
              const latest = state.terms.find((x) => String(x.id) === id);
              if (!latest || latest.startedAt !== t.startedAt) return;
              const latestState = termStateOf(latest);
              const latestStartup = terminalStartupLabel(latest);
              if (latestState === 'idle' && !latestStartup && !latest.needsInput) {
                fireTermDoneNotice(latest, 'idle');
                if (!document.hidden && hubSidebarVisible()) renderSide(false);
                else pendingSidePaint = true;
                if (!document.hidden) paintActiveTermStatus?.();
              }
            }, TERM_DONE_SETTLE_MS);
            termPendingDone.set(id, timer);
          }
        } else if (startup || t.needsInput) {
          clearPendingTermDone(id);
        }
        termBusySince.delete(id);
      }
      prevTermStates.set(id, cur);
    }
    for (const id of [...prevTermStates.keys()]) {
      if (!aliveIds.has(id)) {
        clearPendingTermDone(id);
        prevTermStates.delete(id);
        termBusySince.delete(id);
        initialBusyTerms.delete(id);
        state.unreadTerms.delete(id);
        state.justDoneTerms.delete(id);
        // A reconnect can briefly omit a terminal. Keep its failed head in
        // place so later messages cannot pass it when the PTY returns.
        if (typeof chatSendRecovery !== 'undefined') {
          const key='term:'+id;
          const waiting=chatSendRecovery.get(key);
          if(waiting && !waiting.sending && !waiting.heldId && !waiting.saveFailed && !chatOutboxes.has(key))chatSendRecovery.delete(key);
        }
      }
    }
  });
  updateDocTitle();
  window.HUB_OPS?.syncInboxBadge?.();
  if (document.hidden) return;
  if (booted) $('#view [data-restore-session]')?._restore?.();
  paintActiveTermStatus();
  queueHubPaint(true);
  window.HUB_UX?.syncNetStatus?.(state.hubDown && !state.hubAuthRequired);
  window.HUB_UX?.syncFloatingDirectPill?.();
  if (booted && state.sel.kind === 'projects' && !$('.pj-dialog[open]')) {
    const project = state.projects.find((p) => p.id === state.sel.id);
    const revision = projectRevisions?.[project?.id];
    if (project && projectTab === 'board' && typeof updateProjectWorkers === 'function') {
      updateProjectWorkers(scopedProject(project, state.sel.version));
    }
    const drawer = $('.drw-backdrop');
    const badge = drawer?.querySelector('[data-handoff-task]');
    if (badge && project && revision > Number(badge.dataset.handoffRevision)) {
      try {
        const { projects } = await api(projectBoardUrl(project.id));
        const latest = projects.find((p) => p.id === project.id);
        if (badge.isConnected && latest?.revision > Number(badge.dataset.handoffRevision)) {
          const task = latest.tasks.find(t => t.id === badge.dataset.handoffTask);
          badge.innerHTML = projectHandoffBadgeHTML(task);
          const checks = drawer.querySelector('[data-task-checks]');
          if (checks) {
            const keepFocus = checks.contains(document.activeElement);
            const html = projectChecksHTML(task, checks.querySelector('details')?.open ?? true);
            if (html !== checks.dataset.rendered) {
              checks.innerHTML = html;
              checks.dataset.rendered = html;
              if (keepFocus) checks.querySelector('summary')?.focus({ preventScroll: true });
            }
          }
          const timing = drawer.querySelector('[data-task-timing]');
          if (timing && typeof projectTaskTimingHTML === 'function') {
            const open = timing.querySelector('details')?.open;
            const focused = timing.contains(document.activeElement);
            timing.innerHTML = projectTaskTimingHTML(task);
            if (open && timing.firstElementChild) timing.firstElementChild.open = true;
            if (focused) timing.querySelector('summary')?.focus({ preventScroll: true });
          }
          badge.dataset.handoffRevision = latest.revision;
          const snapshots = drawer.querySelector('[data-drw-file-runs]');
          if (snapshots) {
            const html = projectFileRunLinksHTML(latest, badge.dataset.handoffTask);
            if (html !== snapshots.dataset.rendered) {
              snapshots.innerHTML = html;
              snapshots.dataset.rendered = html;
            }
          }
        }
      } catch (e) { console.warn('[project-handoff]', e.message); }
    } else if (!drawer && !$('#projectLeaderHistory [data-plan-editor]') && (revision > project?.revision || (projTermChanged && ['design', 'board', 'terms'].includes(projectTab)))) {
      const gen = viewGen;
      if (revision > project?.revision && typeof refreshProjects === 'function') await refreshProjects();
      if (gen === viewGen && !$('.drw-backdrop, .pj-dialog[open], #projectLeaderHistory [data-plan-editor]') && typeof openProject === 'function') openProject(state.sel.id, projectTab);
    }
  }
  if (booted && state.sel.kind === 'terms' && state.termsTab === 'active') {
    withTermSnapshot(() => {
      if (activeTerminalsKey() !== activeTerminalListKey) paintTermsBody();
    });
  }
}
const sessionAgents = ['claude','codex','agy','cursor','local','gemini','gflow'];
try { const saved = localStorage.getItem('ach-session-agent'); if (sessionAgents.includes(saved)) state.recentAgent = saved; } catch {}
function sessionAgentPicker() {
  const current = state.recentAgent || '', choices = sessionAgents.filter(id => !['gemini','gflow'].includes(id) || current === id || [state.terms,state.recent,state.activeApiChats].some(rows => rows?.some(row => row.agent === id)));
  const label = id => id === 'agy' ? 'AGY' : id === 'claude' ? 'Claude' : id === 'gemini' ? 'Gemini' : providerName(id);
  return `<select class="btn-sm" data-session-agent aria-label="에이전트 필터" title="에이전트 필터"><option value="">${current ? '필터 해제' : '모든 AI'}</option>${choices.map(id => `<option value="${id}"${id === current ? ' selected' : ''}>${esc(label(id))}</option>`).join('')}</select>`;
}
function chooseSessionAgent(id) {
  const agent = sessionAgents.includes(id) ? id : '';
  if (state.recentAgent !== agent) state.recentByAgent = {};
  state.recentAgent = agent;
  try { localStorage.setItem('ach-session-agent', state.recentAgent); } catch {}
  recentVisibleCount = recentPageSize;
  renderSide();
  void refreshRecent();
}

let recentRead = 0, recentScan;
function forgetRecentSession(id) {
  recentRead++;
  recentScan = null;
  forgetTranscript(id);
  const keep = row => row.sessionId !== id;
  state.recent = state.recent.filter(keep);
  for (const [agent,rows] of Object.entries(state.recentByAgent || {})) state.recentByAgent[agent] = rows.filter(keep);
  state.activeApiChats = state.activeApiChats?.filter(keep) || [];
  if (state.search.sessions) state.search.sessions = state.search.sessions.filter(keep);
  state.favs.delete('sid:' + id);
  renderSide();
}
async function refreshRecent(fresh = false) {
  const branches = typeof groupBranches !== 'undefined' && groupBranches ? '&branches=1' : '', agent = state.recentAgent, running = recentScan;
  if (!fresh && running?.generation === recentRead && running.agent === agent && running.branches === branches) return running.task;
  const generation = ++recentRead;
  if (running && !fresh) { await running.index; if (generation !== recentRead) return; if (recentScan === running) recentScan = null; }
  if (!fresh) return readRecent(generation, branches, agent);
  for (const key of hubReads.keys()) if (key.includes('/api/recent?')) hubReads.delete(key);
  const scan = { generation, branches, agent }; scan.task = readRecent(generation, branches, agent, scan); recentScan = scan;
  try { return await scan.task; } finally { if (recentScan === scan) recentScan = null; }
}

async function readRecent(generation, branches, agent, scan) {
  const sid = (generation > 1 || scan) && !state.chatEventsOnline?.() && currentSessionId(), previous = sid && recentSession(sid);
  const url = `/api/recent?n=100${branches}${scan ? '&fresh=1' : ''}`;
  state.recentLoading = true;
  let recErr = null;
  const read = async path => {
    const t0 = performance.now();
    try { const d = await api(path, { requireOk: true }); return Array.isArray(d?.sessions) ? { sessions: d.sessions, ms: Math.round(performance.now() - t0), timing: d.timing } : undefined; }
    catch (err) { recErr = err; return undefined; }
  };
  const all = read(url);
  if (scan) { scan.index = all; await all; }
  if (generation !== recentRead || state.recentAgent !== agent) return;
  const [recentRes, filteredRes] = await Promise.all([all, agent ? read(`/api/recent?n=100${branches}&agent=${encodeURIComponent(agent)}`) : undefined]);
  if (generation !== recentRead || state.recentAgent !== agent) return;
  state.recentLoading = false;
  const recent = recentRes?.sessions, filtered = filteredRes?.sessions, sp = state.sidePerf || {};
  if (recent) {
    const recReason = recentRes.timing?.slowReason || (recentRes.ms >= 500 ? '세션 목록 지연' : '');
    state.recent = recent; state.recentError = null;
    state.sidePerf = { ...sp, recMs: recentRes.ms, recReason, apiMs: Math.max(recentRes.ms, sp.ovMs || 0), reason: recReason || sp.ovReason || '', detail: recentRes.timing ? `스캔 ${recentRes.timing.discoverMs}ms · 미리보기 ${recentRes.timing.previewMs}ms · ${recentRes.timing.scanned}건` : sp.detail || '' };
  } else if (recErr) {
    state.recentError = recErr.status ? `HTTP ${recErr.status}` : (recErr.message || '조회 실패');
    state.sidePerf = { ...sp, reason: recErr.status === 429 ? '요청 과다(429)' : recErr.status === 503 ? '목록 일시 불가(503)' : '세션 조회 오류', detail: recErr.message || state.recentError };
  }
  if (recent || filtered) state.recentByAgent = filtered ? { [agent]: filtered } : {};
  if (state.sel.kind === 'recent') {
    const record = recentSession(state.sel.id), heading = record && $('#bar [data-session-title]');
    if (heading) { const title = sessionLabel(record); if (heading.title !== title) { heading.title = title; heading.innerHTML = sessionTitleHTML(title); } }
  }
  if (sid && sid === currentSessionId()) { const next = recentSession(sid); if (next && previous?.mtime !== next.mtime) $('.chat-scroll')?._notifyOutput?.(); }
  queueHubPaint(true);
  return !!recent && (!agent || !!filtered);
}

const consoleOf = (pid) => state.consoles.find((c) => c.pids.includes(pid));
const sessionOfConsole = (c) => state.live.find((s) => c.pids.includes(s.pid));
function consoleAddressCurrent(target) {
  if (!target) return false;
  const current = consoleAddress(target.pid, target.expectedSessionId);
  return !!state.consoles.find(c => Number(c.id) === Number(target.pid)) &&
    (!target.expectedWindowId || current.expectedWindowId === target.expectedWindowId) &&
    (!target.expectedSessionId || (!!target.expectedConsolePid && current.expectedConsolePid === target.expectedConsolePid &&
      current.expectedStartedAt === target.expectedStartedAt));
}
function consoleAddress(pid, sessionId) {
  const con = state.consoles.find(c => Number(c.id) === Number(pid));
  const owner = sessionId && state.live.find(s => s.sessionId === sessionId && con?.pids.includes(s.pid));
  return { pid, ...(con?.windowId && {expectedWindowId:con.windowId}),
    ...(sessionId && {expectedSessionId:sessionId, expectedConsolePid:owner?.pid, expectedStartedAt:owner?.startedAt}) };
}
// claude sets its terminal title to the session name ("✳ task"); strip the status glyph
const stripGlyph = (s) => String(s || '').replace(/^[^\p{L}\p{N}]+\s*/u, '');
const providerName = agent => ({ claude: 'Claude Code', 'claude-api': 'Claude API', codex: 'Codex', agy: 'Antigravity CLI', cursor: 'Cursor', gemini: 'Gemini', gflow: 'Google Flow', local: '로컬 LLM' })[agent] || '터미널';
function displayAgent(record, sid = record?.sessionId) {
  const identity = x => x?.codex ? 'codex' : x?.agy ? 'agy' : x?.agent || (x?.claude ? 'claude' : '');
  const known = identity(record);
  if (known || !sid) return known;
  return identity(state.live?.find(s => s.sessionId === sid)) || identity(recentSession(sid));
}
function recentSession(id) {
  if (!id) return undefined;
  return state.recent.find(r => r.sessionId === id)
    || Object.values(state.recentByAgent || {}).flat().find(r => r.sessionId === id)
    || state.search.sessions?.find(r => r.sessionId === id);
}
function windowTitle(raw) {
  // test the title without the CLI's status glyph too: "✳ Claude Code" is as generic as "Claude Code"
  const title = String(raw || '').trim();
  const bare = stripGlyph(title).trim();
  if ([title, bare].some((x) => /^(?:[a-z]:[\\/]|\\\\|\/)|\.(?:exe|cmd|bat|ps1)$|^(?:claude(?: code)?|codex|agy|antigravity(?: cli)?|cursor(?: agent)?|(?:windows )?powershell|cmd|windows terminal)$/i.test(x))) return '';
  return cleanSideTitle(bare);
}
// Session name first (hub custom title, the name the CLI puts in its window title, the session's
// custom title/summary), the first prompt only as a fallback: a long first prompt or a placeholder
// such as "⭐ 7e16fb63" must not replace a name the session already has.
function termLabel(t) {
  if (t.operator) return '관제 세션';
  const custom = cleanSideTitle(t.customTitle);
  if (custom) return custom;
  if (t.projectTask) return t.title;
  const ownTitle = termOwnTitle(t);
  if (/^🔬/u.test(ownTitle)) return ownTitle; // research directors: the project slug says more than "BRIEF.md 기반 자율 연구 P1"
  const session = recentSession(t.sessionId || (t.agy && state.sel.kind === 'term' && state.sel.id === t.id ? state.sel.agyResume : null));
  const con = t.pid && state.consoles.find(c => c.managed && (c.pids || []).includes(t.pid));
  // like the old hub and `ccd ls`: the name the CLI shows in its own window title first
  const label = windowTitle(con?.title) || windowTitle(t.liveTitle)
    || cleanSideTitle(session?.title) || windowTitle(ownTitle)
    || cleanSideTitle(t.sessionName) || cleanSideTitle(session?.firstPrompt);
  if (label) return label;
  if (/^(?:powershell|pwsh)(?:\.exe)?$/i.test(ownTitle)) return 'PowerShell';
  if (/^cmd(?:\.exe)?$/i.test(ownTitle)) return 'Command Prompt';
  return providerName(t.agent);
}
// The title the terminal was opened with, minus decorations ("⭐ " from a resumed favorite, " ⇄ account")
// and minus placeholders that are not a name ("⭐ 7e16fb63", "claude", "claude --resume <id>").
function termOwnTitle(t) {
  const title = String(t?.title || '').replace(/\s*⇄\s*\S+$/u, '').replace(/^⭐\s*/u, '').trim();
  if (/^[\da-f]{8}$/i.test(title)) return '';
  if (/^(?:claude|codex|agy|cursor)(?:\.exe)?$/i.test(title)) return '';
  if (/^(?:agy|codex resume|claude resume|claude --resume|claude -r|codex --resume)\s+[\da-f-]+$/i.test(title)) return '';
  return title;
}
function renameSessionItem({ sessionId = '', termId = '', currentTitle = '' } = {}) {
  const dialog = projectDialog('세션 명칭 수정', `
    <label>세션 명칭<input name="title" value="${esc(currentTitle)}" maxlength="140" autofocus></label>
    <small>기본 제목으로 복원하려면 비워 두세요.</small>`, async form => {
    const id = sessionId || `term:${termId}`;
    const res = await api('/api/transcript/title', { method: 'POST', requireOk: true, body: { id, title: form.get('title') } });
    const nextCustom = res.customTitle ?? (String(form.get('title') || '').trim());
    for (const item of [...state.recent, ...Object.values(state.recentByAgent || {}).flat(), ...(state.search.sessions || [])]) {
      if (res.sessionId && item.sessionId === res.sessionId) item.title = res.displayTitle;
    }
    for (const t of (state.terms || [])) {
      if ((termId && String(t.id) === String(termId)) || (res.sessionId && t.sessionId === res.sessionId)) {
        t.customTitle = nextCustom;
        if (res.displayTitle) t.sessionName = res.displayTitle;
      }
    }
    const syncTopHeading = () => {
      const active = state.sel;
      const term = active.kind === 'term' && state.terms.find(t => String(t.id) === String(active.id));
      const label = term ? termLabel(term) : active.kind === 'recent' ? sessionLabel(recentSession(active.id), active.id) : '';
      const heading = $('#bar .session-head h2 [data-session-title]') || $('#bar .session-head h2 > span:last-of-type');
      if (heading && label) {
        heading.title = label;
        heading.innerHTML = sessionTitleHTML(label);
      }
    };
    syncTopHeading();
    renderSide();
    await Promise.all([refreshOverview(), refreshRecent()]);
    syncTopHeading();
    renderSide();
    updateDocTitle();
    toast('세션 명칭을 수정했습니다');
  });
  dialog.querySelector('input').select();
  return dialog;
}
function consoleLabel(c) {
  const mt = c.managed && state.terms.find((t) => t.pid && c.pids.includes(t.pid));
  if (mt) return termLabel(mt);
  const s = sessionOfConsole(c);
  const title = (c.title || '').replace(/^[^\p{L}\p{N}]+\s*/u, '');
  return title || (s ? s.name : c.procs[0]?.name) || `pid ${c.id}`;
}
// sessions the Claude desktop app runs headless (stream-json over pipes): no screen to show
const isDesktopSession = (s) => s?.entrypoint === 'claude-desktop';
const desktopConsole = (c) => c.pids.some((p) => isDesktopSession(state.live.find((s) => s.pid === p)));
const visibleConsoles = () => state.consoles.filter((c) => !c.managed && !desktopConsole(c) && (state.showHidden || (c.visible && !!sessionOfConsole(c))));

const ICO = window.UI_ICO || {};
window.ICO = ICO;

// Only share derived state inside a single synchronous pass. A later event must
// see other tabs' writes and the latest terminal or controller state.
let termSnapshot;
function withTermSnapshot(run) {
  if (termSnapshot) return run();
  termSnapshot = { states:new WeakMap(), hours:dormantHoursSetting(),
    running:window.HUB_DIRECT_CLI?.runningSnapshot?.() };
  try { return run(); } finally { termSnapshot = null; }
}
// Canonical terminal & console state for status filter tabs: 'busy' (실행 중) | 'idle' (대기) | 'exited' (종료됨)
function isDirectCallRunning(sessionId = '', termId = '') {
  const running = termSnapshot?.running || window.HUB_DIRECT_CLI?.hasRunning;
  if (running?.(sessionId, termId)) return true;
  const db = state.directBusy;
  if (!db) return false;
  if (termId && Array.isArray(db.terms) && db.terms.includes(String(termId))) return true;
  if (sessionId && Array.isArray(db.sessions) && db.sessions.includes(String(sessionId))) return true;
  return false;
}
function termStateOf(t) {
  if (!t || t.exited !== null || t.status === 'exited') return 'exited';
  if (!termSnapshot) return liveTermState(t);
  let value = termSnapshot.states.get(t);
  if (!value) {
    value = liveTermState(t);
    termSnapshot.states.set(t, value);
  }
  return value;
}
function liveTermState(t) {
  if (t.linkedTerm) return 'idle';
  if (t.directBusy || isDirectCallRunning(t.sessionId, t.id)) return 'busy';
  const s = t.pid && state.live.find((x) => consoleOf(x.pid)?.pids.includes(t.pid));
  const st = s ? s.status : t.status;
  return st === 'busy' ? 'busy' : 'idle';
}
function consoleStateOf(c) {
  const s = sessionOfConsole(c);
  if (s?.sessionId && isDirectCallRunning(s.sessionId)) return 'busy';
  return s?.status === 'busy' ? 'busy' : 'idle';
}
const TERM_DORMANT_MS = 60 * 60 * 1000;
function dormantHoursSetting() {
  if (termSnapshot) return termSnapshot.hours;
  try {
    const n = Number(localStorage.getItem('ach-dormant-hours'));
    if (Number.isFinite(n) && n >= 1 && n <= 24) return Math.floor(n);
  } catch {}
  return 1;
}
function isTermDormant(t, now = Date.now()) {
  if (!t || termStateOf(t) !== 'idle') return false;
  const ts = termActivityTs(t);
  return ts > 0 && (now - ts) >= dormantHoursSetting() * TERM_DORMANT_MS;
}
function termStatusMeta(t, now = Date.now()) {
  if (!t) return { state: 'exited', dormant: false, label: '종료됨', shortLabel: '종료됨', badgeClass: '', dot: 'dead', title: '' };
  const st = termStateOf(t);
  if (t.hibernation) return { state: 'exited', dormant: false, label: '절전 중', shortLabel: '절전', badgeClass: 'dormant', dot: 'dormant', title: '저장된 대화에서 재개할 수 있습니다' };
  if (st === 'exited') return { state: 'exited', dormant: false, label: `종료됨 (${t.exited ?? '?'})`, shortLabel: '종료됨', badgeClass: '', dot: 'dead', title: '' };
  if (t.linkedTerm) return {state:'idle',dormant:false,label:'↗ t:'+t.linkedTerm.id,shortLabel:'↗ t:'+t.linkedTerm.id,
    badgeClass:'dormant',dot:'dormant',title:'같은 대화의 실행 터미널 · t:'+t.linkedTerm.id};
  if (t.startupHandling || t.startupBlock === 'hooks-running') return { state: 'busy', dormant: false, label: terminalStartupLabel(t), shortLabel: '준비 중', badgeClass: 'warn', dot: 'busy', title: terminalStartupLabel(t) };
  const prompt = t.responseKind === 'approval' ? '승인 필요' : t.responseKind === 'selection' ? '선택 필요' : '';
  const needsWait = ['permission', 'confirmation', 'folder-trust', 'login', 'hooks-menu', 'term-dumb', 'copy-mode', 'conversation-lock'].includes(t.startupBlock) || !!t.needsInput || !!prompt;
  if (st === 'busy' && !needsWait) return { state: 'busy', dormant: false, label: '실행 중', shortLabel: '실행 중', badgeClass: 'warn', dot: 'busy', title: '' };
  if (needsWait) return { state: 'idle', needsInput: true, dormant: false, label: prompt || '입력 대기', shortLabel: prompt || '입력 대기', badgeClass: 'wait', dot: 'wait', title: terminalStartupLabel(t) || '세션이 사용자 확인·입력을 기다리고 있습니다' };
  const outcome = interruptedTerm(t);
  if (outcome) {
    const failed = outcome === 'failed';
    const label = failed ? '작업 실패' : '작업 중단';
    return {state:'idle',outcome,label,shortLabel:failed?'실패':'중단',title:label,
      badgeClass:'warn',dot:'idle',dormant:isTermDormant(t,now)};
  }
  if (termPendingDone.has(String(t.id))) return { state: 'busy', dormant: false, label: '실행 중', shortLabel: '실행 중', badgeClass: 'warn', dot: 'busy', title: '' };
  if (isTermDormant(t, now)) return { state: 'idle', dormant: true, label: '유휴', shortLabel: '유휴', badgeClass: 'dormant', dot: 'dormant', title: `${dormantHoursSetting()}시간 이상 새 작업이나 입력 없음` };
  if (state.unreadTerms.has(String(t.id)) || (t.turnEndedAt>0 && t.turnEndedAt>=(t.lastInputAt||0)))
    return { state:'idle', completed:true, dormant:false, label:'완료', shortLabel:'완료', badgeClass:'ok', dot:'idle', title:'' };
  return { state: 'idle', dormant: false, label: '대기', shortLabel: '대기', badgeClass: 'ok', dot: 'idle', title: '' };
}
function termStatusLabel(t) {
  return termStatusMeta(t).label;
}

function canOfferDormantCleanup(t) {
  return !!t.pid && !t.operator && !t.restoring && !t.projectTask && !t.projectMerge && !t.research
    && termStatusMeta(t).dormant && !window.HUB_UX?.drafts?.has?.(t.sessionId, t.id);
}

function canOfferHibernation(t) {
  return state.features?.hibernation && t?.sessionId && ['codex', 'claude', 'agy'].includes(t.agent)
    && canOfferDormantCleanup(t) && !t.directBusy && !t.queuedChatCount
    && !(state.sel.kind === 'term' && String(state.sel.id) === String(t.id));
}

async function requestTermHibernation(t) {
  if (!canOfferHibernation(t) || !await confirmHubMessage(`“${termLabel(t)}” 세션을 절전할까요? 다음에 같은 대화에서 재개할 수 있습니다.`)) return;
  try {
    await api('/api/term/hibernate', { method: 'POST', requireOk: true, body: { id: t.id, startedAt: t.startedAt } });
    await refreshOverview();
    toast('세션을 절전했습니다');
  } catch (error) { toast(error.message, 5000, 'danger'); }
}

function showCleanupSkipped(reasons) {
  if(!reasons.length)return;
  openDrawer({title:'정리를 건너뛴 항목 '+reasons.length+'개',
    bodyHTML:reasons.map(([id,reason])=>'<p><strong>'+esc(String(id))+'</strong> · '+esc(reason||'상태 변경으로 보호됨')+'</p>').join('')});
}
function sleepUnavailable(t){
  if(!state.features?.hibernation)return '절전 기능 사용 불가';
  if(!t.sessionId)return '재개할 대화 미확인';
  if(t.directBusy||t.queuedChatCount)return '전송 또는 응답 대기';
  return '현재 선택했거나 유휴 상태가 변경됨';
}

function openTerminalCleanup(afterCleanup) {
  const exited = state.terms.filter(t => t.exited !== null && !t.hibernation);
  const dormant = state.terms.filter(canOfferDormantCleanup);
  if (!exited.length && !dormant.length) return;
  const d = openDrawer({
    title: '터미널 정리',
    bodyHTML: `<p>종료된 터미널 <strong data-clean-exited>${exited.length}</strong></p>
      <label class="row"><input type="checkbox" data-clean-dormant disabled> 유휴 터미널 정리 <strong>${dormant.length}</strong></label>
      <p class="ums">${dormantHoursSetting()}시간 이상 유휴인 Codex는 대화를 보존해 절전하고, 다른 유휴 터미널은 종료합니다. 활성 창·입력 초안·실행 중인 자식 작업은 건너뜁니다.</p>
      <button type="button" class="btn-sm" data-measure>유휴 Codex CPU 측정</button>
      <div data-samples aria-live="polite"></div>
      <p class="ums" role="alert" data-clean-blocked hidden>프로세스 목록을 확인할 수 없어 유휴 종료가 비활성화됐습니다. 허브 서버의 Python과 콘솔 설정을 확인하세요.</p>
      <p class="ums" role="status" data-clean-status></p>`,
    footerHTML: '<button type="button" data-drw-close>취소</button><button type="button" class="danger" data-clean-confirm>정리</button>',
    focus: true,
  });
  const include = $('[data-clean-dormant]', d), submit = $('[data-clean-confirm]', d);
  const measure=$('[data-measure]',d),samples=$('[data-samples]',d);
  measure.hidden=!dormant.some(t=>t.agent==='codex');
  measure.onclick=async()=>{
    measure.disabled=true;
    try{
      const totals=new Map();
      for(let i=0;i<5;i++){
        samples.textContent='Codex CPU 측정 중 · '+(i+1)+'/5';
        const batch=await api('/api/term/cpu',{requireOk:true});
        if(!d.isConnected)return;
        for(const row of batch.rows){
          const key=[row.id,row.pid,row.startedAt].join('/');
          if(!i)totals.set(key,{...row,pct:0,count:0});
          const sum=totals.get(key);
          if(sum){sum.pct+=row.pct;sum.count++}
        }
      }
      const rows=[...totals.values()].filter(r=>r.count===5).sort((a,b)=>b.pct-a.pct);
      samples.textContent='Codex 본체 · 5회 평균 CPU 사용량 순';
      for(const row of rows){
        const find=()=>candidates().find(t=>t.agent==='codex'&&t.id===row.id&&t.pid===row.pid&&t.startedAt===row.startedAt);
        const t=find();
        if(!t)continue;
        const line=document.createElement('div'),button=document.createElement('button');
        line.style.overflowWrap='anywhere';
        line.textContent=(row.pct/row.count).toFixed(1)+'% · t:'+t.id+' · '+termLabel(t)+' ';
        button.className='btn-sm';
        button.textContent=canOfferHibernation(t)?'절전':'보호됨';
        button.disabled=!canOfferHibernation(t);
        button.onclick=async()=>{
          const current=find();
          if(!current||current.sessionId!==t.sessionId)return;
          button.disabled=true;
          await requestTermHibernation(current);
          button.disabled=!find();
          if(button.disabled)button.textContent='대상 제외';
          syncAvailability();
        };
        line.append(button);
        samples.append(line);
      }
      if(!samples.childElementCount)samples.textContent='측정 가능한 유휴 Codex가 없습니다.';
    }catch(e){samples.textContent=e.message}
    finally{measure.disabled=false}
  };
  const status = $('[data-clean-status]', d);
  const warning = $('[data-clean-blocked]', d);
  const candidates = () => dormant.filter(t => {
    const current = state.terms.find(row => row.id === t.id && row.startedAt === t.startedAt);
    return current && canOfferDormantCleanup(current);
  });
  include.onchange = () => { submit.disabled = !exited.length && !include.checked; };
  const syncAvailability = () => {
    const blocked = state.services?.helper?.ok === false || state.consolesOff;
    const count = candidates().length;
    const exitedCount = $('[data-clean-exited]', d);
    if (exitedCount.textContent !== String(exited.length)) exitedCount.textContent = String(exited.length);
    const label = include.parentElement.querySelector('strong');
    if (label.textContent !== String(count)) label.textContent = String(count);
    warning.hidden = !blocked || !count;
    include.disabled = blocked || !count;
    if (include.disabled) include.checked = false;
    include.onchange();
  };
  include.syncAvailability = syncAvailability;
  syncAvailability();
  const failed = async message => {
    status.textContent = message;
    await refreshOverview();
    if (!include.isConnected) return;
    include.syncAvailability = syncAvailability;
    syncAvailability();
  };
  submit.onclick = async () => {
    include.syncAvailability = null;
    const targets = [...exited.map(t => ({ id: t.id, cleanup: 'exited' }))];
    if (include.checked && !include.disabled) targets.push(...candidates()
      .map(t => ({ id: t.id, startedAt: t.startedAt, cleanup: 'dormant' })));
    include.disabled = submit.disabled = true;
    let cleaned = 0, skipped = 0, slept = 0;
    const reasons=[];
    const skip=(body,reason)=>{skipped++;reasons.push(['t:'+body.id,reason])};
    for (const body of targets) {
      status.textContent = `정리 중 ${cleaned + skipped + 1}/${targets.length} · 완료 ${cleaned} · 건너뜀 ${skipped}`;
      let result;
      const current=body.cleanup==='dormant'&&state.terms.find(t=>t.id===body.id);
      if(body.cleanup==='dormant'&&!current){skip(body,'목록에서 사라짐');continue}
      const sleep=current?.agent==='codex';
      if(sleep&&!canOfferHibernation(current)){skip(body,sleepUnavailable(current));continue}
      try { result = await api(sleep?'/api/term/hibernate':'/api/term/cleanup', { method: 'POST', body }); }
      catch (error) { return failed(error.message); }
      if (result.ok) {
        cleaned++;
        if(sleep)slept++;
        const list = body.cleanup === 'exited' ? exited : dormant;
        const i = list.findIndex(t => t.id === body.id);
        if (i >= 0) list.splice(i, 1);
      }
      else if (result.skipped) skip(body,result.error);
      else {
        return failed(result.error === 'unknown api'
          ? 'Hub 서버를 다시 시작하면 터미널 정리를 사용할 수 있습니다.'
          : result.error || '터미널 정리에 실패했습니다.');
      }
    }
    d.close();
    await refreshOverview();
    toast(`터미널 ${cleaned}개를 정리했습니다${slept ? ` · 절전 ${slept}개` : ''}${skipped ? ` · 건너뜀 ${skipped}개` : ''}`);
    afterCleanup?.();
    showCleanupSkipped(reasons);
  };
}
const STATE_RANK = { busy: 0, idle: 1, exited: 2 };
const SIDE_LIVE_RANK = { busy: 0, idle: 0, exited: 2 };
function termActivityTs(t, recentMap = null) {
  if (!t) return 0;
  // An idle Codex TUI redraw is not a new turn. Keep raw PTY timestamps for server safeguards.
  const ended = Number(t.turnEndedAt) || 0;
  if ((t.codex || t.agent === 'codex') && t.turnActive === false && ended && t.status === 'idle'
      && !t.directBusy && !t.needsInput && !t.queuedChatCount && !t.restoring && !t.startupBlock) {
    return Math.max(ended, Number(t.lastInputAt) || 0);
  }
  const own = Number(t.lastActivityAt)
    || Math.max(Number(t.lastInputAt) || 0, Number(t.lastOutputAt) || 0, Number(t.startedAt) || 0);
  if (own) return own;
  const r = t.sessionId ? (recentMap ? recentMap.get(t.sessionId) : (state.recent || []).find((x) => x.sessionId === t.sessionId)) : null;
  return Math.max(Number(r?.lastUserAt) || 0, Number(r?.mtime) || 0);
}
function consoleActivityTs(c) {
  const cs = sessionOfConsole(c);
  return Math.max(Number(c?.lastInputAt) || 0, Number(cs?.lastUserAt) || 0, Number(cs?.mtime) || 0, Number(c?.mtime) || 0);
}
function entryActivityTs(entry, recentMap = null) {
  if (!entry) return 0;
  if (entry.kind === 'term') return termActivityTs(entry.item, recentMap);
  if (entry.kind === 'console') return consoleActivityTs(entry.item);
  return Math.max(Number(entry.item?.lastUserAt) || 0, Number(entry.item?.mtime) || 0);
}
function compareUnifiedEntries(a, b, recentMap = null) {
  const rd = (a.rank ?? 9) - (b.rank ?? 9);
  if (rd !== 0) return rd;
  const td = entryActivityTs(b, recentMap) - entryActivityTs(a, recentMap);
  if (td !== 0) return td;
  return (Number(b.item?.id) || 0) - (Number(a.item?.id) || 0);
}
function sortTermsByState(list) {
  const recentMap = new Map((state.recent || []).map((r) => [r.sessionId, r]));
  return [...list].sort((a, b) => {
    const rd = (SIDE_LIVE_RANK[termStateOf(a)] ?? 9) - (SIDE_LIVE_RANK[termStateOf(b)] ?? 9);
    if (rd !== 0) return rd;
    const td = termActivityTs(b, recentMap) - termActivityTs(a, recentMap);
    return td !== 0 ? td : (Number(b.id) || 0) - (Number(a.id) || 0);
  });
}
function sortConsolesByState(list) {
  return [...list].sort((a, b) => {
    const rd = (SIDE_LIVE_RANK[consoleStateOf(a)] ?? 9) - (SIDE_LIVE_RANK[consoleStateOf(b)] ?? 9);
    if (rd !== 0) return rd;
    return consoleActivityTs(b) - consoleActivityTs(a);
  });
}
// Sidebar order. 'activity' (default): the most recently used session first, so rows move as
// sessions get input or produce output. 'stable': rows stay where they are while sessions work; terminals in the
// order they were opened, status changes only update badges. Set per hub with config.json
// "sidebar": { "order": "stable" }. Keep reading the preference saved by previous versions.
const SIDE_ORDER_KEY = 'ach-side-order';
function sideOrderMode() {
  try { const v = localStorage.getItem(SIDE_ORDER_KEY); if (v === 'stable' || v === 'activity') return v; } catch {}
  return state.features?.sidebar?.order === 'stable' ? 'stable' : 'activity';
}
// Favorites also listed again under the session list? (config "sidebar": { "favoritesInList": false } hides them there)
function sideFavsInList() {
  return state.features?.sidebar?.favoritesInList !== false;
}
const SIDE_KIND_ORDER = { term: 0, console: 1, recent: 2 };
function stableEntryCompare(a, b) {
  const rd = (a.rank ?? 9) - (b.rank ?? 9);
  if (rd !== 0) return rd;
  const kd = (SIDE_KIND_ORDER[a.kind] ?? 9) - (SIDE_KIND_ORDER[b.kind] ?? 9);
  if (kd !== 0) return kd;
  if (a.kind === 'recent') {
    // running sessions without a hub terminal: by start time; history records: newest first (they only change when resumed)
    const la = (state.live || []).find((s) => s.sessionId === a.item?.sessionId);
    const lb = (state.live || []).find((s) => s.sessionId === b.item?.sessionId);
    if (la && lb) return (Number(la.startedAt) || 0) - (Number(lb.startedAt) || 0) || String(a.item.sessionId).localeCompare(String(b.item.sessionId));
    return (Number(b.item?.mtime) || 0) - (Number(a.item?.mtime) || 0) || String(a.item?.sessionId).localeCompare(String(b.item?.sessionId));
  }
  return (Number(a.item?.id) || 0) - (Number(b.item?.id) || 0);
}
function compareSideEntries(a, b, recentMap = null) {
  return sideOrderMode() === 'stable' ? stableEntryCompare(a, b) : compareUnifiedEntries(a, b, recentMap);
}
function sortTermsForSide(list) {
  if (sideOrderMode() !== 'stable') return sortTermsByState(list);
  return [...list].sort((a, b) => stableEntryCompare(
    { kind: 'term', rank: SIDE_LIVE_RANK[termStateOf(a)] ?? 9, item: a },
    { kind: 'term', rank: SIDE_LIVE_RANK[termStateOf(b)] ?? 9, item: b }));
}
function sortConsolesForSide(list) {
  if (sideOrderMode() !== 'stable') return sortConsolesByState(list);
  return [...list].sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
}
function projectOfSession(sessionId) {
  return sessionId ? (state.projects || []).find((p) => p.sessionIds?.includes(sessionId)) || null : null;
}
function projectOfTerm(t) {
  if (!t) return null;
  const pid = t.projectTask?.projectId;
  if (pid) return (state.projects || []).find((p) => p.id === pid) || null;
  return projectOfSession(t.sessionId) || projectOfSession(t.branch?.parentSessionId)
    || (state.projects || []).find((p) => (p.termIds || []).includes(t.id)) || null;
}
function isEphemeralInternalText(txt) {
  const s = String(txt || '').trim();
  if (!s) return false;
  return /^(?:You are an independent automated reviewer|Create a proposed work plan only\.|Read the entire UTF-8 project task file at\b|Answer the user question concisely based on the selected excerpt|Resolve this Git merge in the current integration worktree\.|\[?프로젝트\s*(?:통합|병합)|프로젝트 병합 최종 검증 세션:|\[병합\]|Reply with (?:just|only|exactly)\s+(?:OK|HUB[A-Z0-9_-]+)\b)/i.test(s)
    || /\[사용자가 드래그해 선택한 부분\]|\[사이드 채팅 이전 질문\/답변\]|\[Primary Sources & Assumptions\]|\[Methods & Boundaries\]|\[Project version:\s*v?[\d.]/i.test(s);
}
function isEphemeralTerm(t) {
  if (!t || t.operator) return false;
  return !!(t.projectMerge || /^\[병합\]/.test(t.title || '') || isEphemeralInternalText(t.title)
    || /[\\/]\.hub-worktrees[\\/]/i.test(t.cwd || '') || /[\\/]hub-project-plan-[\w-]+/i.test(t.cwd || ''));
}
function isProjectSubSession(t) {
  if (!t) return false;
  return !!(t.projectTask || isEphemeralTerm(t));
}
function isProjectSubRecent(r) {
  if (!r) return false;
  return !!(r.auto || projectOfSession(r.sessionId)
    || ((r.agent || '') === 'agy' && !r.firstPrompt && !r.title)
    || /[\\/]\.hub-worktrees[\\/]/i.test(r.cwd || '') || /[\\/]hub-(?:project-plan|accept-cli|badge-probe|subagent-probe|app-export)-[\w-]+/i.test(r.cwd || '')
    || isEphemeralInternalText(r.firstPrompt || r.title));
}
function termKindLabel(t) {
  if (t.operator) return '관제';
  if (t.agent === 'claude') return '터미널 · Claude';
  if (t.agent === 'codex') return '터미널 · Codex';
  if (t.agent === 'agy') return '터미널 · AGY';
  if (t.agent === 'cursor') return '터미널 · Cursor';
  return '셸 터미널';
}

// ---------- TopNav & shared session helpers ----------
function favKeyOf(key) {
  const i = key.indexOf(':');
  if (i < 0) return null;
  const kind = key.slice(0, i), id = key.slice(i + 1);
  if (kind === 'session' || kind === 'recent') return `sid:${id}`;
  if (kind === 'term') { const t = state.terms.find((x) => x.id === id); return t?.sessionId ? `sid:${t.sessionId}` : `term:${id}`; }
  return null;
}
function selKey() {
  const s = state.sel;
  return ['home', 'terms', 'projects', 'search', 'usage', 'gpu', 'calendar', 'vault'].includes(s.kind) ? s.kind : `${s.kind}:${s.id}`;
}
const AG_SVG = {
  claude: '<img src="./icon-claude.png" alt="Claude">',
  codex: '<img src="./icon-openai.png" alt="ChatGPT">',
  agy: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"><defs><linearGradient id="agG" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#34A853"/><stop offset="35%" stop-color="#FBBC05"/><stop offset="68%" stop-color="#EA4335"/><stop offset="100%" stop-color="#4285F4"/></linearGradient></defs><path d="M4.2 19.5C6.8 11.8 9.2 4.5 12 4.5s5.2 7.3 7.8 15c.3.9-.6 1.6-1.4 1.1-2.5-1.6-4.4-2.4-6.4-2.4s-3.9.8-6.4 2.4c-.8.5-1.7-.2-1.4-1.1Z" fill="url(#agG)"/></svg>',
  gflow: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"><defs><linearGradient id="gfG" x1="3" y1="21" x2="21" y2="3" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#4285F4"/><stop offset="55%" stop-color="#9B72CB"/><stop offset="100%" stop-color="#D96570"/></linearGradient></defs><path d="M12 2.5l2.1 5.9 5.9 2.1-5.9 2.1L12 18.5l-2.1-5.9L4 10.5l5.9-2.1L12 2.5Z" fill="url(#gfG)"/><circle cx="18.5" cy="18.5" r="2.2" fill="#4285F4"/></svg>',
  bot: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="12" rx="3"/><path d="M12 3v5M9 3h6"/><circle cx="9" cy="14" r="1.2" fill="currentColor"/><circle cx="15" cy="14" r="1.2" fill="currentColor"/><path d="M9.5 17.5h5"/></svg>',
  cursor: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 3l14 9-6.5 1.5L9.5 20 5 3Z"/></svg>',
  operator: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/></svg>',
  shell: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
};
function agentIcon(agent, dot = '') {
  const wrap = (ico) => (dot ? `<span class="ag-wrap">${ico}<span class="dot ${dot}"></span></span>` : ico);
  if (agent === 'operator') return wrap(`<span class="ag-ico operator" title="관제 세션">${AG_SVG.operator}</span>`);
  if (agent === 'shell') return wrap(`<span class="ag-ico shell" title="터미널">${AG_SVG.shell}</span>`);
  if (agent === 'bot') return wrap(`<span class="ag-ico bot" title="AI 계정">${AG_SVG.bot}</span>`);
  if (agent === 'local') return wrap(`<span class="ag-ico bot" title="로컬 LLM">${AG_SVG.bot}</span>`);
  if (agent === 'codex') return wrap(`<span class="ag-ico codex" title="ChatGPT / Codex">${AG_SVG.codex}</span>`);
  if (agent === 'cursor') return wrap(`<span class="ag-ico cursor" title="Cursor">${AG_SVG.cursor}</span>`);
  if (agent === 'agy') {
    const acc = state.agyQuota?.account;
    return wrap(`<span class="ag-ico agy" title="Antigravity${acc ? ` (${esc(acc)})` : ''}">${AG_SVG.agy}</span>`);
  }
  if (agent === 'gflow') return wrap(`<span class="ag-ico gflow" title="Google Flow">${AG_SVG.gflow}</span>`);
  if (agent === 'claude' || agent === 'claude-api') return wrap(`<span class="ag-ico claude" title="${agent === 'claude' ? 'Claude' : 'Claude API'}">${AG_SVG.claude}</span>`);
  return wrap(`<span class="ag-ico bot" title="${agent === 'gemini' ? 'Gemini' : 'AI'}">${AG_SVG.bot}</span>`);
}
function agentBadge(agent) {
  if (agent === 'codex') return '<span class="badge cx">Codex</span>';
  if (agent === 'cursor') return '<span class="badge">Cursor</span>';
  if (agent === 'gflow') return '<span class="badge">Google Flow</span>';
  if (agent === 'agy') {
    const acc = state.agyQuota?.account;
    return `<span class="badge agy">antigravity${acc ? ` [${esc(acc)}]` : ''}</span>`;
  }
  return '';
}
const cleanSideTitle = (s) => {
  const t = String(s || '')
    .replace(/<(external_codex_apps_[\w-]+|environment_context|user_instructions|skills_instructions|permissions|collaboration_mode|model_instructions|INSTRUCTIONS)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .trim();
  const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const l of lines) {
    if (/^#{1,6}\s*(?:Referenced ChatGPT|Files mentioned by the user|Context from|Active file|Open files|AGENTS\.md)/i.test(l)) return '';
    if (/^<\/?[a-z_][\w-]*[^>]*>/i.test(l)) continue;
    if (/^(?:계속 진행해(?:\s*주세요)?|keep going|continue)[.!?\s]*(?:⇄.*)?$/i.test(l)) continue;
    return l.replace(/^#{1,6}\s+/, '').slice(0, 120);
  }
  return '';
};
const sessionLabel = (r, id = r?.sessionId, liveName = '') =>
  cleanSideTitle(r?.title) || cleanSideTitle(r?.firstPrompt) || cleanSideTitle(liveName)
  || [providerName(displayAgent(r, id)), id?.slice(0, 8)].filter(Boolean).join(' · ');

function branchTooltip(br) {
  if (!br) return '';
  const parts = [];
  if (br.isBranch) parts.push(`원본: ${br.parentTitle || br.parentSessionId?.slice(0, 8) || '대화'}${br.atIndex != null ? ` (#${br.atIndex + 1})` : ''}`);
  if (br.childCount > 0) parts.push(`이 대화에서 파생된 분기 ${br.childCount}개`);
  return parts.join('\n');
}

function branchTagHTML(br, compact = false) {
  if (!br) return '';
  const cls = compact ? 'srow-tag' : 'badge';
  const tip = branchTooltip(br);
  const out = [];
  if (compact && br.isBranch && br.childCount > 0) {
    return `<span class="${cls} branch" title="${esc(tip)}">${ICO.branch} 분기·${br.childCount}</span>`;
  }
  if (br.isBranch) {
    out.push(`<span class="${cls} branch"${tip ? ` title="${esc(tip)}"` : ''}>${ICO.branch} 분기</span>`);
  }
  if (br.childCount > 0) {
    const srcTip = `이 대화에서 파생된 분기 ${br.childCount}개`;
    out.push(`<span class="${cls} branch-src" title="${esc(srcTip)}">${ICO.branch} ${br.childCount}</span>`);
  }
  return out.join('');
}

// ---------- Linear-Style Minimal Workspace Sidebar (Projects + Terminals + Recent; System Grouped) ----------
function systemTopHTML(activeTab, actionsHTML = '') {
  state.sysTab = activeTab;
  const gpuWait = state.gpu?.waiting?.length || 0;
  const tab = (id, icon, label, shortLabel, badge = '') =>
    `<button role="tab" data-systab="${id}" aria-selected="${activeTab === id}" tabindex="${activeTab === id ? 0 : -1}" class="${activeTab === id ? 'on' : ''}" title="${label}">${icon} <span class="sys-lbl-full">${label}</span><span class="sys-lbl-sm">${shortLabel}</span>${badge}</button>`;
  const title = { appearance: '기본 설정', usage: 'AI 사용량', vault: '공통 자원' }[activeTab];
  return `<div class="sys-top hub-system-top">
    ${title ? `<h1 class="sr-only">${title}</h1>` : ''}
    <div class="tablist" role="tablist" data-keyboard-tabs aria-label="설정 메뉴">
      ${tab('appearance', ICO.settings, '기본 설정', '기본')}
      ${tab('usage', ICO.chart, 'AI 사용량', '사용량')}
      ${tab('gpu', ICO.gpu, 'GPU 대기열', 'GPU', gpuWait ? ` <span class="badge lim" style="margin-left:3px">${gpuWait}</span>` : '')}
      ${tab('vault', ICO.layers, '공통 자원', '자원')}
    </div>
    ${actionsHTML ? `<div class="sys-acts">${actionsHTML}</div>` : ''}
  </div>`;
}
window.systemTopHTML = systemTopHTML;

async function activateSystemTab(tab) {
  const kind = tab.dataset.systab;
  const nextView = viewGen + 1;
  await select({ kind });
  if (nextView === viewGen && document.activeElement === document.body) {
    $(`[data-systab="${CSS.escape(kind)}"]`)?.focus({ preventScroll: true });
  }
}

function sideFolded() {
  try { return new Set(JSON.parse(localStorage.getItem('ach-sec-fold') || '[]')); } catch { return new Set(); }
}
function toggleSideFold(sec) {
  const s = sideFolded(), isFolded = !s.has(sec);
  isFolded ? s.add(sec) : s.delete(sec);
  const side = $('#side'), blk = side && sec.startsWith('sgrp:') ? side.querySelector(`.sgrp-block[data-sgrp-id="${CSS.escape(sec.slice(5))}"]`) : null;
  const body = blk?.querySelector('.sgrp-body'), btn = blk?.querySelector('button[data-sec-fold]');
  if (btn) { btn.setAttribute('aria-expanded', String(!isFolded)); btn.innerHTML = isFolded ? ICO.chevRight : ICO.chevDown; }
  if (body) body.hidden = isFolded;
  try { localStorage.setItem('ach-sec-fold', JSON.stringify([...s])); } catch {}
  if (side) side._lastSig = null;
  if (body) return void requestAnimationFrame(() => renderSide(false));
  renderSide();
}
const foldBtnHTML = (sec, isFolded, label) => {
  const foldAria = isEnUI() ? `${isFolded ? 'Expand' : 'Collapse'} ${label}` : `${label} ${isFolded ? '펼치기' : '접기'}`;
  return `<button class="ghost icon-btn ssec-fold" data-sec-fold="${sec}" aria-expanded="${!isFolded}" aria-label="${esc(foldAria)}" title="${esc(foldAria)}">${isFolded ? ICO.chevRight : ICO.chevDown}</button>`;
};

(function initRelayFallbackSW() {
  const RELAY_FIXED_KEY = 'ach-relay-fixed-url';
  const isRelayContext = Boolean(window.HUB_RELAY || window.HUB_RELAY_BASE || location.pathname.startsWith('/h/'));
  const isLocalHost = /^(?:127\.0\.0\.1|localhost|\[::1\])$/i.test(location.hostname || '');
  const isValidRelayUrl = (raw) => {
    try {
      const u = new URL(String(raw || ''));
      return u.protocol === 'https:' && /^\/h\/[a-z0-9-]{4,40}\/?$/i.test(u.pathname);
    } catch { return false; }
  };
  let lastMeta = null;
  let swReg = null;
  let overlayDismissed = false;
  let downCount = 0;

  const getSavedFixedUrl = () => {
    if (lastMeta?.enabled === false) return '';
    if (lastMeta && isValidRelayUrl(lastMeta.fixedUrl)) return lastMeta.fixedUrl;
    try {
      const raw = localStorage.getItem(RELAY_FIXED_KEY) || '';
      return isValidRelayUrl(raw) ? raw : '';
    } catch { return ''; }
  };

  window.maybeShowRelayFallbackOverlay = (isDown, authRequired) => {
    if (isRelayContext || isLocalHost) return;
    const existing = document.getElementById('hubRelaySwitchOverlay');
    if (existing?.querySelector('iframe')) return;
    if (!isDown) {
      downCount = 0;
      overlayDismissed = false;
      existing?.remove();
      return;
    }
    if (authRequired || overlayDismissed) return;
    const fixedUrl = getSavedFixedUrl();
    if (!fixedUrl) return;
    downCount += 1;
    if (existing || downCount < 1) return;

    let relayOrigin = '';
    let relayHost = '';
    try {
      const parsed = new URL(fixedUrl);
      relayOrigin = parsed.origin;
      relayHost = parsed.host;
    } catch { return; }

    const wrap = document.createElement('div');
    wrap.id = 'hubRelaySwitchOverlay';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', '접속 경로 전환');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(15,17,23,.82);backdrop-filter:blur(6px)';
    wrap.innerHTML = `<div style="width:100%;max-width:420px;background:var(--card,#171a23);color:var(--tx,#e8ecf4);border:1px solid var(--line,#262b3a);border-radius:16px;padding:22px;box-shadow:0 16px 40px rgba(0,0,0,.35);font:14px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans KR',sans-serif">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
        <div style="width:34px;height:34px;border-radius:9px;background:rgba(91,140,255,.16);color:var(--acc,#5b8cff);display:grid;place-items:center;font-weight:800">H</div>
        <div>
          <div style="font-size:17px;font-weight:700">Agent CLI Hub</div>
          <div data-ro-sub style="font-size:12.5px;color:var(--sub,#9aa4b8)">접속 경로 확인 중…</div>
        </div>
      </div>
      <div style="height:6px;border-radius:999px;background:rgba(148,163,184,.2);overflow:hidden;margin:10px 0 14px">
        <div data-ro-bar style="height:100%;width:45%;background:var(--acc,#5b8cff);border-radius:999px;transition:width .35s ease"></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 11px;border:1px solid rgba(251,191,36,.45);border-radius:9px">
          <div style="min-width:0"><div style="font-weight:600;font-size:13px">1. 기본 주소 연결 끊김</div><div style="font-size:11.5px;color:var(--sub,#9aa4b8);word-break:break-all">${esc(location.host)} · Tailscale 꺼짐 / 응답 없음</div></div>
          <span style="font-size:11px;font-weight:600;color:#fbbf24;white-space:nowrap">연결 안 됨</span>
        </div>
        <div data-ro-s2 style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 11px;border:1px solid rgba(91,140,255,.5);border-radius:9px">
          <div style="min-width:0"><div style="font-weight:600;font-size:13px">2. 고정 URL 릴레이(다른 기기 접속) 확인</div><div style="font-size:11.5px;color:var(--sub,#9aa4b8);word-break:break-all">${esc(relayHost)}</div></div>
          <span data-ro-s2b style="font-size:11px;font-weight:600;color:#5b8cff;white-space:nowrap">확인 중…</span>
        </div>
        <div data-ro-s3 style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 11px;border:1px solid var(--line,#262b3a);border-radius:9px">
          <div style="min-width:0"><div style="font-weight:600;font-size:13px">3. 고정 URL 허브로 전환</div><div style="font-size:11.5px;color:var(--sub,#9aa4b8);word-break:break-all">${esc(fixedUrl)}</div></div>
          <span data-ro-s3b style="font-size:11px;font-weight:600;color:var(--sub,#9aa4b8);white-space:nowrap">대기 중</span>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        <button type="button" data-ro-connect style="display:flex;align-items:center;justify-content:center;min-height:40px;border-radius:9px;background:var(--acc,#5b8cff);color:#fff;font-weight:600;font-size:13.5px;text-decoration:none">앱 안에서 릴레이 연결</button>
        <button type="button" data-ro-cancel style="min-height:38px;border-radius:9px;border:1px solid var(--line,#262b3a);background:transparent;color:var(--tx,#e8ecf4);font-weight:600;font-size:13px;cursor:pointer">취소 (기본 주소 대기)</button>
      </div>
    </div>`;
    document.body.appendChild(wrap);

    let cancelled = false;
    function openRelay() {
      if (cancelled || !wrap.isConnected) return;
      cancelled = true;
      const frame = document.createElement('iframe');
      frame.title = 'Agent CLI Hub 릴레이';
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation allow-modals');
      frame.setAttribute('allow', 'clipboard-read; clipboard-write; microphone');
      frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483647;background:Canvas';
      frame.src = fixedUrl;
      wrap.style.padding = '0';
      wrap.replaceChildren(frame);
      frame.focus();
    }
    wrap.querySelector('[data-ro-connect]').addEventListener('click', openRelay);
    wrap.querySelector('[data-ro-cancel]')?.addEventListener('click', () => {
      cancelled = true;
      overlayDismissed = true;
      wrap.remove();
    });
    const bar = wrap.querySelector('[data-ro-bar]');
    const sub = wrap.querySelector('[data-ro-sub]');
    const s2 = wrap.querySelector('[data-ro-s2]');
    const s2b = wrap.querySelector('[data-ro-s2b]');
    const s3 = wrap.querySelector('[data-ro-s3]');
    const s3b = wrap.querySelector('[data-ro-s3b]');
    if (bar) bar.style.width = '75%';

    let pending = false, retry, failures = 0;
    const checkRelay = () => {
      if (pending || cancelled || !wrap.isConnected || document.hidden) return;
      pending = true;
      clearTimeout(retry);
      if (s2b) s2b.textContent = '확인 중…';
      if (sub) sub.textContent = '릴레이 연결을 확인하고 있습니다.';
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
      fetch(`${relayOrigin}/api/health`, { mode: 'no-cors', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
        .then(res => {
          if (res.type !== 'opaque' && !res.ok) throw new Error('HTTP ' + res.status);
          if (t) clearTimeout(t);
          if (cancelled || !wrap.isConnected) return;
          if (s2) s2.style.borderColor = 'rgba(52,211,153,.55)';
          if (s2b) { s2b.style.color = '#34d399'; s2b.textContent = '응답 수신'; }
          if (s3) s3.style.borderColor = 'rgba(91,140,255,.55)';
          if (s3b) { s3b.style.color = '#5b8cff'; s3b.textContent = '연결 중…'; }
          if (bar) bar.style.width = '100%';
          if (sub) sub.textContent = '앱 안에서 릴레이 연결 중…';
          setTimeout(openRelay, 500);
        })
        .catch(() => {
          if (t) clearTimeout(t);
          if (cancelled || !wrap.isConnected) return;
          pending = false;
          retry = setTimeout(checkRelay, Math.min(15000, 1500 * 2 ** failures++));
          if (s2) s2.style.borderColor = 'rgba(248,113,113,.55)';
          if (s2b) { s2b.style.color = '#f87171'; s2b.textContent = '연결 대기'; }
          if (sub) sub.textContent = '연결을 다시 확인합니다. 인터넷 연결을 확인해 주세요.';
        });
    };
    wrap.retryRelay = checkRelay;
    checkRelay();
  };

  if (isRelayContext) return;

  const postMeta = (target) => {
    if (!target || !lastMeta) return;
    try { target.postMessage({ type: 'SET_RELAY_FALLBACK', ...lastMeta }); } catch {}
  };
  const pushToAll = () => {
    if (!lastMeta) return;
    const workers = new Set([navigator.serviceWorker?.controller, swReg?.active, swReg?.waiting, swReg?.installing]);
    for (const worker of workers) postMeta(worker);
  };
  let relayRevision = 0;
  window.syncRelayFallbackSW = async (status) => {
    const revision = ++relayRevision;
    try {
      // Startup only needs the configured fallback. Never overwrite a newer toggle.
      const st = status || await api('/api/relay/status?view=fallback', { signal: AbortSignal.timeout(10000) });
      if (revision !== relayRevision) return;
      if (st?.ok && (st.enabled === false || (st.enabled === true && isValidRelayUrl(st.fixedUrl)))) {
        if (!st.enabled || getSavedFixedUrl() !== st.fixedUrl) window.maybeShowRelayFallbackOverlay(false);
        lastMeta = { fixedUrl: st.enabled ? st.fixedUrl : '', enabled: st.enabled };
        try { if (st.enabled) localStorage.setItem(RELAY_FIXED_KEY, st.fixedUrl); else localStorage.removeItem(RELAY_FIXED_KEY); } catch {}
        pushToAll();
      }
    } catch {}
  };

  const retryVisibleRelay = () => document.getElementById('hubRelaySwitchOverlay')?.retryRelay?.();
  window.addEventListener('online', retryVisibleRelay);
  window.addEventListener('pageshow', retryVisibleRelay);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      retryVisibleRelay();
      overlayDismissed = false;
      void refreshOverview?.();
    }
  });

  if (!('serviceWorker' in navigator)) {
    void window.syncRelayFallbackSW();
    return;
  }
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.source !== navigator.serviceWorker.controller || event.data?.type !== 'RELAY_TARGET') return;
    const url = event.data.fixedUrl;
    if (lastMeta || !isValidRelayUrl(url)) return;
    try { localStorage.setItem(RELAY_FIXED_KEY, url); } catch {}
    if (state.hubDown) window.maybeShowRelayFallbackOverlay(true, state.hubAuthRequired);
  });
  const syncController = () => {
    pushToAll();
    navigator.serviceWorker.controller?.postMessage({ type: 'GET_RELAY_FALLBACK' });
  };
  navigator.serviceWorker.addEventListener('controllerchange', syncController);
  syncController();
  const register = async url => {
    // Let the fallback finish the navigation it is serving before replacing it.
    const controller = navigator.serviceWorker.controller;
    if (controller && new URL(controller.scriptURL).pathname === '/sw.js' && url !== '/sw.js') {
      if (document.readyState !== 'complete')
        await new Promise(done => window.addEventListener('load', done, { once:true }));
      // A hidden tab might not paint. Bound the wait independently of the UI.
      await new Promise(done => {
        const limit = setTimeout(done, 80);
        requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(limit); done(); }));
      });
    }
    return navigator.serviceWorker.register(url, { scope:'/', updateViaCache:'none' });
  };
  register('/plugins/mobile-web/sw.js').catch(() => register('/sw.js')).then((reg) => {
    swReg = reg;
    if (!reg.installing && !reg.waiting) void reg.update().catch(() => {});
    // register() may resolve after updatefound. An installed push worker must
    // take over from the navigation fallback even while Hub tabs stay open.
    let watched;
    const watch = () => {
      const worker = reg.installing || reg.waiting;
      if (!worker || watched === worker) return;
      watched = worker;
      const changed = () => {
        if (worker.state === 'installed' && worker.scriptURL.endsWith('/plugins/mobile-web/sw.js') &&
            reg.active && reg.active.scriptURL !== worker.scriptURL)
          worker.postMessage({type:'ACTIVATE_HUB_PUSH'});
        if (worker.state === 'activated' || worker.state === 'installed') pushToAll();
      };
      worker.addEventListener('statechange', changed);
      postMeta(worker);
      changed();
    };
    reg.addEventListener('updatefound', watch);
    watch();
    pushToAll();
  }).catch(() => {});
  void window.syncRelayFallbackSW();
})();
