/* Agent CLI Hub - Connection Progress & CHBook Fixed-URL Relay Fallback SW */
'use strict';

// A shared relay gets only the push handler under this Hub's own path.
const relayPush = /^\/h\/[a-z0-9-]{4,40}\/sw\.js$/i.test(self.location?.pathname);
if (relayPush) importScripts('./plugins/mobile-web/push-worker.js');

const META_CACHE = 'ach-relay-meta-v1';
const META_KEY = '/__relay_meta__';
const DIRECT_TIMEOUT_MS = 1600;
const DEFAULT_RELAY_FIXED_URL = '';

function isValidFixedUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:' && /^\/h\/[a-z0-9-]{4,40}\/?$/i.test(u.pathname);
  } catch {
    return false;
  }
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

async function saveMeta(data) {
  try {
    if (!self.caches) return;
    const cache = await self.caches.open(META_CACHE);
    const payload = {
      fixedUrl: String(data.fixedUrl),
      enabled: Boolean(data.enabled),
      updatedAt: Date.now(),
    };
    await cache.put(
      META_KEY,
      new Response(JSON.stringify(payload), {
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }),
    );
  } catch {}
}

async function loadMeta() {
  try {
    if (!self.caches) return null;
    const cache = await self.caches.open(META_CACHE);
    const res = await cache.match(META_KEY);
    if (!res) return null;
    const json = await res.json();
    return json && typeof json === 'object' ? json : null;
  } catch {
    return null;
  }
}

function renderProgressHtml({ primaryHost, fixedUrl, reason }) {
  let relayOrigin = '';
  let relayHost = '';
  try {
    const parsed = new URL(fixedUrl);
    relayOrigin = parsed.origin;
    relayHost = parsed.host;
  } catch {}
  const failText = reason === 'timeout' ? '응답 시간 초과' : 'Tailscale 꺼짐 / 연결 불가';
  const safePrimary = escapeHtml(primaryHost);
  const safeRelayHost = escapeHtml(relayHost || 'CHBook 릴레이');
  const safeFixed = escapeHtml(fixedUrl);
  const safeFixedJson = JSON.stringify(fixedUrl).replace(/</g, '\\u003c');
  const safeProbeJson = JSON.stringify(relayOrigin ? `${relayOrigin}/api/health` : '').replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>Agent CLI Hub · 접속 경로 확인 중</title>
<style>
:root{--bg:#f5f6fa;--card:#ffffff;--line:#e2e6ef;--tx:#181c26;--sub:#5f6779;--acc:#3b6ef6;--ok:#129963;--warn:#d97706;--err:#dc2626;--bar-bg:#e7ebf4}
@media (prefers-color-scheme:dark){
:root{--bg:#0f1117;--card:#171a23;--line:#262b3a;--tx:#e8ecf4;--sub:#9aa4b8;--acc:#5b8cff;--ok:#34d399;--warn:#fbbf24;--err:#f87171;--bar-bg:#222838}
}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;background:var(--bg);color:var(--tx);font:14px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans KR',sans-serif;padding:20px}
.card{width:100%;max-width:440px;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:24px;box-shadow:0 12px 32px rgba(0,0,0,.14)}
.hd{display:flex;align-items:center;gap:12px;margin-bottom:16px}
.logo{width:38px;height:38px;border-radius:10px;background:var(--bar-bg);display:grid;place-items:center;flex:none;color:var(--acc);font-weight:800;font-size:17px}
h1{font-size:18px;margin:0;letter-spacing:-.2px}
.sub{color:var(--sub);font-size:12.5px;margin:2px 0 0}
.bar-wrap{height:7px;border-radius:999px;background:var(--bar-bg);overflow:hidden;margin:14px 0 18px}
.bar{height:100%;width:35%;background:var(--acc);border-radius:999px;transition:width .35s ease}
.steps{display:flex;flex-direction:column;gap:10px;margin:0 0 20px;padding:0;list-style:none}
.step{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 12px;border:1px solid var(--line);border-radius:10px}
.step-main{min-width:0;display:flex;align-items:flex-start;gap:9px}
.ico{width:20px;height:20px;border-radius:999px;display:grid;place-items:center;font-size:11px;font-weight:700;flex:none;margin-top:1px;border:1.5px solid var(--line);color:var(--sub)}
.step.fail .ico{border-color:var(--warn);color:var(--warn)}
.step.run .ico{border-color:var(--acc);color:var(--acc)}
.step.ok .ico{border-color:var(--ok);background:var(--ok);color:#fff}
.step.err .ico{border-color:var(--err);color:var(--err)}
.step-t{font-size:13.5px;font-weight:600;line-height:1.3}
.step-d{font-size:12px;color:var(--sub);word-break:break-all}
.badge{font-size:11.5px;font-weight:600;padding:3px 8px;border-radius:999px;border:1px solid var(--line);color:var(--sub);white-space:nowrap;flex:none}
.step.fail .badge{border-color:var(--warn);color:var(--warn)}
.step.run .badge{border-color:var(--acc);color:var(--acc)}
.step.ok .badge{border-color:var(--ok);color:var(--ok)}
.step.err .badge{border-color:var(--err);color:var(--err)}
.acts{display:flex;flex-direction:column;gap:8px}
.btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:42px;padding:10px 14px;border-radius:10px;font:600 13.5px/1.2 inherit;text-decoration:none;cursor:pointer;border:1px solid transparent}
.btn.primary{background:var(--acc);color:#fff}
.btn.ghost{background:transparent;border-color:var(--line);color:var(--tx)}
.btn:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.foot{margin:14px 0 0;font-size:12px;color:var(--sub);text-align:center}
@media (prefers-reduced-motion:no-preference){
.card{animation:swIn 340ms cubic-bezier(.22,1.28,.36,1) both}
.logo{animation:swPop 420ms cubic-bezier(.22,1.28,.36,1) 60ms both}
.step{animation:swStep 300ms cubic-bezier(.22,1,.36,1) both}
.step:nth-child(1){animation-delay:70ms}.step:nth-child(2){animation-delay:120ms}.step:nth-child(3){animation-delay:170ms}
.step.run .ico{animation:swPulse 1.3s ease-in-out infinite}
@keyframes swIn{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}
@keyframes swPop{0%{opacity:0;transform:scale(.55) rotate(-14deg)}70%{opacity:1;transform:scale(1.08) rotate(3deg)}100%{opacity:1;transform:none}}
@keyframes swStep{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes swPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.16)}}
}
</style>
</head>
<body>
<main class="card" role="status" aria-live="polite">
  <div class="hd">
    <div class="logo" aria-hidden="true">H</div>
    <div>
      <h1>Agent CLI Hub</h1>
      <p class="sub" id="subtitle">접속 경로 확인 중…</p>
    </div>
  </div>
  <div class="bar-wrap" aria-hidden="true"><div class="bar" id="bar"></div></div>
  <ol class="steps">
    <li class="step fail" id="s1">
      <div class="step-main">
        <span class="ico" aria-hidden="true">!</span>
        <div>
          <div class="step-t">1. 기본 주소 연결</div>
          <div class="step-d">${safePrimary} · ${escapeHtml(failText)}</div>
        </div>
      </div>
      <span class="badge">연결 안 됨</span>
    </li>
    <li class="step run" id="s2">
      <div class="step-main">
        <span class="ico" id="s2i" aria-hidden="true">…</span>
        <div>
          <div class="step-t">2. 고정 URL 릴레이(다른 기기 접속) 확인</div>
          <div class="step-d">${safeRelayHost}</div>
        </div>
      </div>
      <span class="badge" id="s2b">확인 중…</span>
    </li>
    <li class="step" id="s3">
      <div class="step-main">
        <span class="ico" id="s3i" aria-hidden="true">3</span>
        <div>
          <div class="step-t">3. 고정 URL 허브로 전환</div>
          <div class="step-d">${safeFixed}</div>
        </div>
      </div>
      <span class="badge" id="s3b">대기 중</span>
    </li>
  </ol>
  <div class="acts">
    <button type="button" class="btn primary" id="goRelay">앱 안에서 릴레이 연결</button>
    <button type="button" class="btn ghost" id="retryDirect">기본 주소 다시 시도</button>
  </div>
  <p class="foot">Tailscale이 켜져 있으면 기본 주소로 바로 열립니다.</p>
</main>
<script>
(function(){
  var fixedUrl = ${safeFixedJson};
  var probeUrl = ${safeProbeJson};
  var bar = document.getElementById('bar');
  var sub = document.getElementById('subtitle');
  var s2 = document.getElementById('s2');
  var s2i = document.getElementById('s2i');
  var s2b = document.getElementById('s2b');
  var s3 = document.getElementById('s3');
  var s3i = document.getElementById('s3i');
  var s3b = document.getElementById('s3b');
  var retryBtn = document.getElementById('retryDirect');
  var cancelled = false;
  if (retryBtn) {
    retryBtn.addEventListener('click', function(){
      cancelled = true;
      location.reload();
    });
  }
  function setStep(el, icoEl, badgeEl, cls, ico, text){
    if (el) el.className = 'step ' + cls;
    if (icoEl) icoEl.textContent = ico;
    if (badgeEl) badgeEl.textContent = text;
  }
  function openRelay(){
    if (cancelled) return;
    cancelled = true;
    const frame = document.createElement('iframe');
    frame.title = 'Agent CLI Hub 릴레이';
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation allow-modals');
    frame.setAttribute('allow', 'clipboard-read; clipboard-write; microphone');
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483647;background:Canvas';
    frame.src = fixedUrl;
    document.body.replaceChildren(frame);
  }
  document.getElementById('goRelay').addEventListener('click', openRelay);
  function goRelay(){
    if (cancelled) return;
    setStep(s3, s3i, s3b, 'run', '→', '연결 중…');
    if (bar) bar.style.width = '100%';
    if (sub) sub.textContent = '앱 안에서 릴레이 연결 중…';
    setTimeout(openRelay, 350);
  }
  if (bar) bar.style.width = '75%';
  if (!probeUrl) {
    goRelay();
    return;
  }
  let pending = false, retry, failures = 0;
  async function checkRelay() {
    if (pending || cancelled || document.hidden) return;
    pending = true;
    clearTimeout(retry);
    setStep(s2, s2i, s2b, 'run', '…', '확인 중…');
    if (sub) sub.textContent = '릴레이 연결을 확인하고 있습니다.';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    try {
      const res = await fetch(probeUrl, { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
      if (res.type !== 'opaque' && !res.ok) throw new Error('HTTP ' + res.status);
      setStep(s2, s2i, s2b, 'ok', '✓', '응답 수신');
      goRelay();
    } catch {
      pending = false;
      if (cancelled) return;
      setStep(s2, s2i, s2b, 'err', '×', '연결 대기');
      if (sub) sub.textContent = '연결을 다시 확인합니다. 인터넷 연결을 확인해 주세요.';
      retry = setTimeout(checkRelay, Math.min(15000, 1500 * 2 ** failures++));
    } finally {
      clearTimeout(timer);
    }
  }
  window.addEventListener('online', checkRelay);
  window.addEventListener('pageshow', checkRelay);
  document.addEventListener('visibilitychange', checkRelay);
  checkRelay();
})();
</script>
</body>
</html>`;
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Keep a late cache write from restoring an address after the relay is disabled.
let metaWrite = Promise.resolve();
self.addEventListener('message', (event) => {
  if (relayPush) return;
  const data = event.data;
  if (data?.type === 'ACTIVATE_HUB_PUSH' && self.location.pathname === '/plugins/mobile-web/sw.js') {
    event.waitUntil(self.skipWaiting());
    return;
  }
  if (data?.type === 'GET_RELAY_FALLBACK') {
    event.waitUntil(relayTarget().then(fixedUrl => event.source?.postMessage({ type: 'RELAY_TARGET', fixedUrl })));
  }
  if (data?.type === 'SET_RELAY_FALLBACK' && (data.enabled === false || isValidFixedUrl(data.fixedUrl))) {
    const next = data.enabled === false ? {enabled:false,fixedUrl:''} : data;
    metaWrite = metaWrite.then(() => saveMeta(next));
    event.waitUntil(metaWrite);
  }
});

async function relayTarget() {
  await metaWrite;
  const meta = await loadMeta();
  if (meta?.enabled === false) return '';
  if (isValidFixedUrl(meta?.fixedUrl)) return meta.fixedUrl;
  return isValidFixedUrl(DEFAULT_RELAY_FIXED_URL) ? DEFAULT_RELAY_FIXED_URL : '';
}

self.addEventListener('fetch', (event) => {
  if (relayPush) return;
  const req = event.request;
  if (!req || (req.method && req.method !== 'GET') || req.mode !== 'navigate') return;
  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return;
  // Only the top-level Hub entry can switch to the relay. Leave app navigations alone.
  if ((req.destination && req.destination !== 'document') || url.pathname !== '/') return;

  event.respondWith((async () => {
    const targetFixedUrl = await relayTarget();
    if (!targetFixedUrl) {
      return fetch(req);
    }
    let timer = null;
    let reason = 'offline';
    try {
      const res = await Promise.race([
        fetch(req),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            const e = new Error('timeout');
            e.name = 'TimeoutError';
            reject(e);
          }, DIRECT_TIMEOUT_MS);
        }),
      ]);
      if (timer) clearTimeout(timer);
      if (res && res.status < 500) return res;
      reason = 'server_error';
    } catch (err) {
      if (timer) clearTimeout(timer);
      if (err && err.name === 'TimeoutError') reason = 'timeout';
    }
    return new Response(
      renderProgressHtml({ primaryHost: url.host, fixedUrl: targetFixedUrl, reason }),
      {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
        },
      },
    );
  })());
});
