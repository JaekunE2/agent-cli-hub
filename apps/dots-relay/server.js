'use strict';
const http = require('node:http');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { root, stateFile, controlFile, port, defaultMaxTurns, pollIntervalMs, hubBase, readHubToken } = require('./runtime');
const { version } = require('./app.json');
const { RelayEngine } = require('./relay-core');
const { createTailscaleGateway } = require('./ts-gateway');
const { createMcpHandler, createSequentialThinkingMcpHandler } = require('./mcp-http');
const gatewayPort = Number(process.env.TS_GATEWAY_PORT || 7795) || 7795;

fs.mkdirSync(root, { recursive: true });
const controlToken = crypto.randomBytes(24).toString('hex');

async function hubCall(apiPath, { method = 'GET', body } = {}) {
  const token = readHubToken();
  const res = await fetch(`${hubBase}${apiPath}`, {
    method,
    headers: {
      ...(token ? { 'x-token': token } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    redirect:'error', signal: AbortSignal.timeout(40_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) throw new Error(data?.error || `HTTP ${res.status}`);
  return data;
}

const engine = new RelayEngine({
  stateFile,
  hubCall,
  defaultMaxTurns,
  log: (msg) => console.log(`[dots-relay] ${msg}`),
});
const handleMcpRpc = createMcpHandler({ hubCall, getRelayStatus: () => engine.status() });
const handleSeqMcpRpc = createSequentialThinkingMcpHandler();

let ticking = false;
const runTick = async () => {
  if (ticking) return;
  ticking = true;
  try { await engine.tick(); } catch (e) { console.error('[dots-relay]', e.message); } finally { ticking = false; }
};
let timer;

function sendJson(res, code, data) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Private-Network': 'true',
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return {}; }
}

const HTML = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dots ↔ Pickle 백그라운드 릴레이</title>
<style>
  :root { color-scheme: light dark; --bg:#0d1117; --panel:#161b22; --line:#30363d; --text:#e6edf3; --muted:#8b949e; --accent:#2f81f7; --ok:#3fb950; --warn:#d29922; }
  @media (prefers-color-scheme: light) { :root { --bg:#f6f8fa; --panel:#ffffff; --line:#d0d7de; --text:#1f2328; --muted:#656d76; --accent:#0969da; --ok:#1a7f37; --warn:#9a6700; } }
  body { margin:0; padding:18px; font-family:system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--text); font-size:13.5px; }
  .wrap { max-width:860px; margin:0 auto; display:flex; flex-direction:column; gap:14px; }
  .card { background:var(--panel); border:1px solid var(--line); border-radius:10px; padding:14px 16px; }
  .row { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
  h1 { margin:0; font-size:17px; }
  h2 { margin:0 0 10px; font-size:14px; }
  input[type=number] { width:84px; padding:5px 8px; border:1px solid var(--line); border-radius:6px; background:var(--bg); color:var(--text); }
  button { padding:6px 12px; border:1px solid var(--line); border-radius:6px; background:var(--bg); color:var(--text); cursor:pointer; font-size:12.5px; }
  button.primary { background:var(--accent); border-color:var(--accent); color:#fff; font-weight:600; }
  .badge { padding:2px 8px; border-radius:999px; font-size:11.5px; font-weight:600; border:1px solid var(--line); }
  .badge.ok { color:var(--ok); border-color:var(--ok); }
  .badge.warn { color:var(--warn); border-color:var(--warn); }
  .list { display:flex; flex-direction:column; gap:8px; }
  .item { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border:1px solid var(--line); border-radius:8px; }
  .muted { color:var(--muted); font-size:12px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card row">
    <div>
      <h1>Dots ↔ Pickle 백그라운드 릴레이</h1>
      <div class="muted">Hub UI 탭을 닫아두어도 클라우드 Dots와 로컬 Hub·Pickle 간 양방향 데이터 고도화를 자동 중계합니다.</div>
    </div>
    <span id="stateBadge" class="badge ok">실행 중</span>
  </div>
  <div class="card">
    <h2>릴레이 설정</h2>
    <div class="row">
      <label>연속 왕복 상한 (1~200): <input id="maxTurns" type="number" min="1" max="200" value="50"> 왕복</label>
      <div class="row">
        <button id="btnSave" class="primary">설정 저장</button>
        <button id="btnPauseAll">전체 일시정지</button>
      </div>
    </div>
  </div>
  <div class="card">
    <h2>연동 중인 스레드 (왕복 횟수 / 상한)</h2>
    <div id="threads" class="list"><div class="muted">연동된 작업이 아직 없습니다.</div></div>
  </div>
  <div class="card">
    <h2>최근 중계 로그</h2>
    <div id="events" class="list"><div class="muted">기록 없음</div></div>
  </div>
</div>
<script>
const api = (p, b) => fetch(p, b ? { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(b) } : undefined).then(r=>r.json());
async function refresh() {
  const s = await api('/api/status');
  const badge = document.getElementById('stateBadge');
  const problem = s.connection?.error || (s.connection?.at && Date.now()-s.connection.at>90000 ? '동기화 지연' : '');
  badge.textContent = s.paused ? '일시정지됨' : problem || (s.connection?.at ? '동기화 중' : '연결 확인 중');
  badge.className = 'badge ' + (s.paused || problem ? 'warn' : 'ok');
  document.getElementById('btnPauseAll').textContent = s.paused ? '전체 재개' : '전체 일시정지';
  document.getElementById('btnPauseAll').dataset.paused = s.paused ? '1' : '0';
  if (document.activeElement?.id !== 'maxTurns') document.getElementById('maxTurns').value = s.maxTurns;
  const thHost = document.getElementById('threads');
  thHost.innerHTML = (s.threads && s.threads.length)
    ? s.threads.filter(t=>/^P[0-9]+$/.test(t.taskId)).map(t => \`<div class="item"><div><b>\${t.taskId}</b> <span class="muted">왕복 \${t.turn} / \${s.maxTurns} · \${t.paused ? '일시정지' : '활성'}</span></div><div class="row"><button onclick="toggleTh('\${t.taskId}')">\${t.paused ? '재개' : '일시정지'}</button><button onclick="resetTh('\${t.taskId}')">카운트 초기화</button></div></div>\`).join('')
    : '<div class="muted">연동된 작업이 아직 없습니다.</div>';
  const evHost = document.getElementById('events');
  evHost.replaceChildren(...s.events.map(e=>{
    const line=document.createElement('div');
    line.className='item';
    line.textContent='['+e.type+'] '+e.detail+' · '+new Date(e.at).toLocaleTimeString();
    return line;
  }));
  if(!s.events.length) evHost.textContent='기록 없음';
}
async function toggleTh(id) { await api('/api/thread/' + encodeURIComponent(id) + '/toggle', {}); refresh(); }
async function resetTh(id) { await api('/api/thread/' + encodeURIComponent(id) + '/reset', {}); refresh(); }
document.getElementById('btnSave').onclick = async () => {
  await api('/api/config', { maxTurns: Number(document.getElementById('maxTurns').value) });
  refresh();
};
document.getElementById('btnPauseAll').onclick = async (e) => {
  await api('/api/config', { paused: e.target.dataset.paused !== '1' });
  refresh();
};
refresh();
setInterval(refresh, 3000);
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  if (req.headers.origin && !['http://127.0.0.1:'+port,'http://localhost:'+port].includes(req.headers.origin)) {
    return sendJson(res,403,{ok:false,error:'Hub에서 릴레이를 제어하세요.'});
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Private-Network': 'true',
    });
    return res.end();
  }
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  const p = url.pathname;
  if (p === '/health' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, app: 'dots-relay', version, mcp: '/mcp' });
  }
  if (p === '/mcp' && req.method === 'POST') {
    const b = await readJsonBody(req);
    if (Array.isArray(b)) {
      const results = (await Promise.all(b.map((item) => handleMcpRpc(item)))).filter(Boolean);
      if (!results.length) { res.writeHead(202); return res.end(); }
      return sendJson(res, 200, results);
    }
    const result = await handleMcpRpc(b);
    if (result === null) { res.writeHead(202); return res.end(); }
    return sendJson(res, 200, result);
  }
  if (p === '/mcp' && req.method === 'GET') {
    res.writeHead(405, { 'Allow': 'POST' });
    return res.end();
  }
  if (p === '/mcp/sequential-thinking' && req.method === 'POST') {
    const b = await readJsonBody(req);
    const inSid = String(req.headers['mcp-session-id'] || '').trim();
    const out = await handleSeqMcpRpc(b, inSid);
    if (out.body === null) {
      res.writeHead(202, { ...(out.sessionId ? { 'Mcp-Session-Id': out.sessionId } : {}) });
      return res.end();
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Mcp-Session-Id',
      ...(out.sessionId ? { 'Mcp-Session-Id': out.sessionId } : {}),
    });
    return res.end(JSON.stringify(out.body));
  }
  if (p === '/mcp/sequential-thinking' && req.method === 'GET') {
    res.writeHead(405, { 'Allow': 'POST' });
    return res.end();
  }
  if (p === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(HTML);
  }
  if (p === '/api/status' && req.method === 'GET') {
    return sendJson(res, 200, engine.status());
  }
  if (p === '/api/config' && req.method === 'POST') {
    const b = await readJsonBody(req);
    return sendJson(res, 200, engine.setConfig(b));
  }
  const mToggle = /^\/api\/thread\/(P\d{1,12})\/toggle$/i.exec(p);
  if (mToggle && req.method === 'POST') {
    const b = await readJsonBody(req);
    return sendJson(res, 200, engine.toggleThread(decodeURIComponent(mToggle[1]), b.paused));
  }
  const mReset = /^\/api\/thread\/(P\d{1,12})\/reset$/i.exec(p);
  if (mReset && req.method === 'POST') {
    return sendJson(res, 200, engine.resetThread(decodeURIComponent(mReset[1])));
  }
  if (p === '/internal/stop' && req.method === 'POST') {
    if (req.headers['x-dots-relay-control'] !== controlToken) return sendJson(res, 403, { ok: false, error: 'forbidden' });
    sendJson(res, 200, { ok: true });
    clearInterval(timer);
    try { gatewayServer.close(); } catch {}
    setTimeout(() => server.close(() => process.exit(0)), 50);
    return;
  }
  sendJson(res, 404, { ok: false, error: 'not found' });
});

const gatewayServer = createTailscaleGateway({
  hubHost: '127.0.0.1',
  hubPort: 7777,
  pickleHost: '127.0.0.1',
  picklePort: 7792,
  picklePrefix: '/pickle',
  log: (msg) => console.log(`[ts-gateway] ${msg}`),
});
gatewayServer.on('error', (err) => console.error(err.code === 'EADDRINUSE'
  ? '[ts-gateway] 기존 게이트웨이 포트 사용 중 · 릴레이는 별도 실행합니다.'
  : `[ts-gateway] listen error: ${err.message}`));
function listen(relayPort=port,proxyPort=gatewayPort) {
  server.listen(relayPort, '127.0.0.1', () => {
    fs.writeFileSync(controlFile, controlToken, { mode: 0o600 });
    timer = setInterval(runTick, pollIntervalMs);
    timer.unref?.();
    server.once('close',()=>clearInterval(timer));
    gatewayServer.listen(proxyPort,'127.0.0.1',()=>{
      console.log(`[ts-gateway] listening on http://127.0.0.1:${proxyPort}`);
    });
    void runTick();
    console.log(`[dots-relay] listening on http://127.0.0.1:${server.address().port}`);
  });
  return server;
}
if(require.main===module) listen();
module.exports={listen};
