'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SW_PATH = path.join(__dirname, '..', 'public', 'sw.js');
const VALID_FIXED = 'https://web--chbook--2h22nb99gs2g.code.run/h/chb-4de0-0be4/';

test('mobile worker keeps relay navigation, sharing and push together', async () => {
  const handlers = {};
  const self = {
    location: { origin: 'https://hub.test' },
    addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
  };
  const ctx = vm.createContext({
    self, URL, Response, setTimeout, clearTimeout,
    fetch: async () => { throw Error('offline'); },
    importScripts(url) {
      const file = url === '/sw.js' ? SW_PATH : path.join(__dirname, '..', url);
      const src = fs.readFileSync(file, 'utf8').replace("const DEFAULT_RELAY_FIXED_URL = '';",
        "const DEFAULT_RELAY_FIXED_URL = '" + VALID_FIXED + "';");
      vm.runInContext(src, ctx);
    },
  });
  ctx.importScripts('/plugins/mobile-web/sw.js');
  assert.ok(handlers.push?.length);
  assert.ok(handlers.notificationclick?.length);
  const responses = [];
  for (const handler of handlers.fetch) handler({
    request: { method: 'GET', mode: 'navigate', url: self.location.origin + '/' },
    respondWith(p) { responses.push(p); },
  });
  assert.equal(responses.length, 1);
  assert.match(await (await responses[0]).text(), /id="goRelay"/);
  assert.equal(handlers.fetch.length, 2);
});

function createSwHarness({ fetchImpl, bakedFixedUrl = '', timeoutMs, beforePut } = {}) {
  const listeners = new Map();
  const store = new Map();
  const mockCache = {
    put: async (key, res) => { await beforePut?.(); store.set(key, res); },
    match: async (key) => store.get(key) || undefined,
  };
  const mockSelf = {
    location: { origin: 'https://km-office.taile97cc9.ts.net:8443' },
    caches: {
      open: async () => mockCache,
    },
    skipWaiting: () => {},
    clients: { claim: async () => {} },
    addEventListener: (type, fn) => { listeners.set(type, fn); },
  };
  const sandbox = {
    self: mockSelf,
    caches: mockSelf.caches,
    URL,
    Response,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: fetchImpl || (async () => new Response('direct-ok', { status: 200 })),
    console,
  };
  vm.createContext(sandbox);
  let src = fs.readFileSync(SW_PATH, 'utf8');
  if (bakedFixedUrl) {
    src = src.replace("const DEFAULT_RELAY_FIXED_URL = '';", () => `const DEFAULT_RELAY_FIXED_URL = ${JSON.stringify(bakedFixedUrl)};`);
  }
  if (typeof timeoutMs === 'number') {
    src = src.replace('const DIRECT_TIMEOUT_MS = 1600;', `const DIRECT_TIMEOUT_MS = ${timeoutMs};`);
  }
  vm.runInContext(src, sandbox, { filename: SW_PATH });

  async function postMessage(data) {
    const fn = listeners.get('message');
    const pending = [];
    fn({ data, waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
  }

  function dispatchFetch(req) {
    const fn = listeners.get('fetch');
    let responded = null;
    fn({
      request: req,
      respondWith: (p) => { responded = p; },
    });
    return responded;
  }

  return { store, postMessage, dispatchFetch };
}

test('sw.js validates and saves SET_RELAY_FALLBACK URL only when valid https /h/:hubId/', async () => {
  const h = createSwHarness();
  await h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: 'http://example.com/h/chb-4de0-0be4/', enabled: true });
  assert.equal(h.store.size, 0, 'http:// must be rejected');

  await h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: 'https://example.com/not-relay/', enabled: true });
  assert.equal(h.store.size, 0, 'non-/h/ path must be rejected');

  await h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: VALID_FIXED, enabled: true });
  assert.equal(h.store.size, 1, 'valid fixedUrl must be persisted');
  const saved = await h.store.get('/__relay_meta__').json();
  assert.equal(saved.fixedUrl, VALID_FIXED);
  assert.equal(saved.enabled, true);
});

test('sw.js passes through direct navigate response when Tailscale is reachable', async () => {
  const h = createSwHarness({
    fetchImpl: async () => new Response('<html>direct-hub</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
  });
  await h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: VALID_FIXED, enabled: true });

  const p = h.dispatchFetch({ mode: 'navigate', url: 'https://km-office.taile97cc9.ts.net:8443/' });
  assert.ok(p, 'navigate request should be handled');
  const res = await p;
  assert.equal(await res.text(), '<html>direct-hub</html>');
});

test('disabled relay respects direct failures even with a baked URL', async () => {
  const h = createSwHarness({
    bakedFixedUrl: VALID_FIXED,
    fetchImpl: async () => new Response('offline', { status: 503 }),
  });
  await h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: VALID_FIXED, enabled: false });
  const url = 'https://km-office.taile97cc9.ts.net:8443/';
  assert.equal(h.dispatchFetch({ mode: 'navigate', method: 'POST', url }), null);
  const res = await h.dispatchFetch({ mode: 'navigate', url });
  assert.equal(res.status, 503);
  await h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: VALID_FIXED, enabled: true });
  await h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: '', enabled: false });
  assert.equal((await h.dispatchFetch({ mode: 'navigate', url })).status, 503);
});

test('a slow write cannot restore a disabled relay address', async () => {
  const first = Promise.withResolvers(), release = Promise.withResolvers();
  let writes = 0;
  const h = createSwHarness({ beforePut: () => {
    if (++writes === 1) { first.resolve(); return release.promise; }
  } });
  const saving = h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: VALID_FIXED, enabled: true });
  await first.promise;
  const disabling = h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: '', enabled: false });
  await new Promise(resolve => setImmediate(resolve));
  release.resolve();
  await Promise.all([saving, disabling]);
  const saved = await h.store.get('/__relay_meta__').json();
  assert.equal(saved.enabled, false);
  assert.equal(saved.fixedUrl, '');
});

test('sw.js renders 3-step connection progress page when direct navigate fails', async () => {
  const h = createSwHarness({
    fetchImpl: async () => { throw new TypeError('Failed to fetch'); },
  });
  await h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: VALID_FIXED, enabled: true });

  const p = h.dispatchFetch({ mode: 'navigate', url: 'https://km-office.taile97cc9.ts.net:8443/' });
  assert.ok(p);
  const res = await p;
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/html/i);
  const html = await res.text();
  assert.ok(html.includes('기본 주소 연결'));
  assert.ok(html.includes('고정 URL 릴레이(다른 기기 접속) 확인'));
  assert.ok(html.includes('고정 URL 허브로 전환'));
  assert.ok(html.includes(VALID_FIXED));
  assert.ok(html.includes('앱 안에서 릴레이 연결'));
  assert.ok(html.includes('기본 주소 다시 시도'));
  assert.doesNotMatch(html, /location\.(replace|assign)|href="https:/);
  assert.ok(html.includes("document.createElement('iframe')"));
  assert.ok(html.includes('frame.src = fixedUrl'));
});

test('relay fallback never replaces app frames or standalone app documents', () => {
  const h = createSwHarness({ bakedFixedUrl: VALID_FIXED, fetchImpl: async () => new Response('app error', {status:502}) });
  const origin = 'https://km-office.taile97cc9.ts.net:8443';
  for (const [destination, path] of [
    ['iframe','/'], ['frame','/?open=chbook'], ['iframe','/app-ai-relay/fixture/'],
    ['document','/app-gemini-notebook/fixture/'], ['document','/api/dots/app'],
    ['document','/api/apps/report/view/result.html'], ['document','/app-signal-hud/fixture/']
  ]) {
    assert.equal(h.dispatchFetch({mode:'navigate',destination,url:origin+path}), null, path);
  }
});

test('sw.js ignores non-navigate requests like /api/overview and /hub-bundle.js', async () => {
  const h = createSwHarness();
  await h.postMessage({ type: 'SET_RELAY_FALLBACK', fixedUrl: VALID_FIXED, enabled: true });

  assert.equal(h.dispatchFetch({ mode: 'cors', url: 'https://km-office.taile97cc9.ts.net:8443/api/overview' }), null);
  assert.equal(h.dispatchFetch({ mode: 'no-cors', url: 'https://km-office.taile97cc9.ts.net:8443/hub-bundle.js' }), null);
  assert.equal(h.dispatchFetch({ mode: 'navigate', url: 'https://km-office.taile97cc9.ts.net:8443/local-proxy/3000/' }), null);
  assert.equal(h.dispatchFetch({ mode: 'navigate', url: 'https://km-office.taile97cc9.ts.net:8443/h/chb-4de0-0be4/' }), null);
});

test('sw.js uses baked DEFAULT_RELAY_FIXED_URL without postMessage and calls fetch(req) with 1 arg', async () => {
  const fetchArgs = [];
  const h = createSwHarness({
    bakedFixedUrl: VALID_FIXED,
    timeoutMs: 40,
    fetchImpl: async (...args) => {
      fetchArgs.push(args);
      return new Promise(() => {}); // hang forever to test timeout fallback
    },
  });

  const req = { mode: 'navigate', url: 'https://km-office.taile97cc9.ts.net:8443/' };
  const p = h.dispatchFetch(req);
  assert.ok(p);
  const res = await p;
  assert.equal(fetchArgs.length, 1);
  assert.equal(fetchArgs[0].length, 1, 'fetch must be called with strictly 1 arg (req) for Chrome navigate compatibility');
  assert.equal(fetchArgs[0][0], req);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes('응답 시간 초과'));
  assert.ok(html.includes(VALID_FIXED));
});
