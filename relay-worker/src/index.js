const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
const MAX_SUGGESTION_BYTES = 32 * 1024;
const MAX_SUGGESTIONS = 20;
const MIN_TTL_MS = 60_000;
const MAX_TTL_MS = 24 * 3600_000;
const DEFAULT_TTL_MS = 3600_000;

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      ...extraHeaders,
    },
  });
}

function randomHex(bytes = 16) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text) {
  const enc = new TextEncoder().encode(String(text || ''));
  const digest = await crypto.subtle.digest('SHA-256', enc);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEq(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

function extractBearer(request) {
  const auth = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return m ? m[1].trim() : '';
}

function renderViewerHtml(roomId) {
  const safeId = String(roomId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' wss: ws:; base-uri 'none'; frame-ancestors 'none'">
<title>Agent CLI Hub · E2EE 실시간 공유</title>
<style>
:root{--bg:#0f1117;--card:#171a23;--line:#262b3a;--tx:#e8ecf4;--sub:#9aa4b8;--user:#1e2638;--ok:#34d399;--warn:#f59e0b;--err:#ef4444}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:14px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
.wrap{max-width:900px;margin:0 auto;padding:20px 16px 48px}
header{border-bottom:1px solid var(--line);padding-bottom:14px;margin-bottom:18px}
h1{font-size:19px;margin:0 0 6px;word-break:break-word}
.meta{display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:12px;color:var(--sub)}
.badge{padding:2px 8px;border-radius:999px;border:1px solid var(--line);background:#1b202e;color:var(--tx)}
.badge.ok{color:var(--ok);border-color:rgba(52,211,153,.4)}
.badge.warn{color:var(--warn);border-color:rgba(245,158,11,.4)}
.badge.err{color:var(--err);border-color:rgba(239,68,68,.4)}
.msg{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:12px}
.msg-user{background:var(--user);border-color:#2d3a57}
.msg-hd{display:flex;justify-content:space-between;font-size:12px;color:var(--sub);margin-bottom:6px}
.role{font-weight:600;color:var(--tx)}
.msg-bd{white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere}
details.diff{margin-top:18px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px}
pre{background:#0b0d13;border:1px solid var(--line);border-radius:8px;padding:10px;overflow:auto;font:12px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1 id="title">암호화된 세션 불러오는 중…</h1>
    <div class="meta">
      <span id="status" class="badge ok">연결 중</span>
      <span class="badge ok">E2EE · 서버 열람 불가</span>
      <span id="info"></span>
    </div>
  </header>
  <main id="msgs"></main>
  <div id="diffHost"></div>
  <details class="diff" id="suggestBox" hidden>
    <summary>호스트에게 제안 보내기 (E2EE)</summary>
    <form id="suggestForm" style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
      <input id="sugAuthor" placeholder="닉네임 (선택)" maxlength="40" style="padding:7px 10px;border-radius:6px;border:1px solid var(--line);background:#0b0d13;color:var(--tx)">
      <textarea id="sugText" rows="3" maxlength="2000" required placeholder="검토 코멘트나 다음 프롬프트 제안… (호스트 승인 후에만 실행됩니다)" style="padding:7px 10px;border-radius:6px;border:1px solid var(--line);background:#0b0d13;color:var(--tx);resize:vertical"></textarea>
      <div style="display:flex;gap:8px;align-items:center;justify-content:space-between">
        <span id="sugStatus" style="font-size:12px;color:var(--sub)"></span>
        <button type="submit" id="sugSend" class="badge ok" style="cursor:pointer;padding:6px 12px">암호화 제안 전송</button>
      </div>
    </form>
  </details>
</div>
<script>
(() => {
  const roomId = ${JSON.stringify(safeId)};
  const titleEl = document.getElementById('title');
  const statusEl = document.getElementById('status');
  const infoEl = document.getElementById('info');
  const msgsEl = document.getElementById('msgs');
  const diffHost = document.getElementById('diffHost');

  const setStatus = (text, cls) => { statusEl.textContent = text; statusEl.className = 'badge ' + (cls || ''); };
  const fromB64Url = (s) => {
    const b = s.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b.length % 4 === 0 ? '' : '='.repeat(4 - (b.length % 4));
    return Uint8Array.from(atob(b + pad), (c) => c.charCodeAt(0));
  };
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  const hash = new URLSearchParams(location.hash.slice(1));
  const keyB64 = hash.get('k');
  if (!keyB64) {
    titleEl.textContent = '복호화 키(#k=)가 없습니다.';
    setStatus('키 없음', 'err');
    return;
  }

  let cryptoKey = null;
  const toB64 = (buf) => {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  };
  const sugBox = document.getElementById('suggestBox');
  const sugForm = document.getElementById('suggestForm');
  const sugStatus = document.getElementById('sugStatus');
  if (sugForm) {
    sugForm.onsubmit = async (ev) => {
      ev.preventDefault();
      if (!cryptoKey) return;
      const sendBtn = document.getElementById('sugSend');
      const author = (document.getElementById('sugAuthor').value || '').trim();
      const text = (document.getElementById('sugText').value || '').trim();
      if (!text) return;
      sendBtn.disabled = true;
      sugStatus.textContent = '암호화 전송 중…';
      try {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const pt = new TextEncoder().encode(JSON.stringify({ author, text, at: Date.now() }));
        const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, pt);
        const r = await fetch('/api/rooms/' + encodeURIComponent(roomId) + '/suggest', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ iv: toB64(iv), ciphertext: toB64(ct) }),
        });
        if (!r.ok) throw new Error('전송 실패 (HTTP ' + r.status + ')');
        document.getElementById('sugText').value = '';
        sugStatus.textContent = '제안을 보냈습니다. 호스트 승인 후 반영됩니다.';
      } catch (err) {
        sugStatus.textContent = err.message || '제안 전송 실패';
      } finally {
        sendBtn.disabled = false;
      }
    };
  }
  const render = (data) => {
    titleEl.textContent = data.title || '공유된 세션';
    infoEl.textContent = (data.agent ? data.agent.toUpperCase() + ' · ' : '') + '메시지 ' + (data.messages?.length || 0) + '개';
    msgsEl.textContent = '';
    for (const m of (data.messages || [])) {
      const art = document.createElement('article');
      art.className = 'msg msg-' + (m.role === 'user' ? 'user' : m.role === 'system' ? 'system' : 'assistant');
      const hd = document.createElement('div');
      hd.className = 'msg-hd';
      const role = document.createElement('span');
      role.className = 'role';
      role.textContent = m.role === 'user' ? '사용자' : m.role === 'system' ? '시스템' : ((data.agent || 'AI').toUpperCase());
      const ts = document.createElement('span');
      ts.textContent = m.ts ? new Date(m.ts).toLocaleTimeString('ko-KR') : '';
      hd.append(role, ts);
      const bd = document.createElement('div');
      bd.className = 'msg-bd';
      bd.textContent = m.text || '';
      art.append(hd, bd);
      msgsEl.append(art);
    }
    diffHost.textContent = '';
    if (data.diffStat || data.diff) {
      const det = document.createElement('details');
      det.className = 'diff';
      const sum = document.createElement('summary');
      sum.textContent = 'Git 변경 내역 포함';
      det.append(sum);
      if (data.diffStat) {
        const pre = document.createElement('pre');
        pre.textContent = data.diffStat;
        det.append(pre);
      }
      if (data.diff) {
        const pre = document.createElement('pre');
        pre.textContent = data.diff;
        det.append(pre);
      }
      diffHost.append(det);
    }
  };

  const applyFrame = async (frame) => {
    if (!frame || !frame.iv || !frame.ciphertext) return;
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64(frame.iv) },
      cryptoKey,
      fromB64(frame.ciphertext),
    );
    const data = JSON.parse(new TextDecoder().decode(pt));
    render(data);
  };

  const connect = async () => {
    try {
      cryptoKey = await crypto.subtle.importKey('raw', fromB64Url(keyB64), { name: 'AES-GCM' }, false, ['decrypt']);
    } catch {
      titleEl.textContent = '잘못된 복호화 키입니다.';
      setStatus('키 오류', 'err');
      return;
    }
    try {
      const r = await fetch('/api/rooms/' + encodeURIComponent(roomId) + '/latest');
      if (r.status === 404 || r.status === 410) {
        titleEl.textContent = '만료되었거나 종료된 공유 링크입니다.';
        setStatus('종료됨', 'warn');
        return;
      }
      const d = await r.json();
      if (d.latest) await applyFrame(d.latest);
      if (sugBox) sugBox.hidden = false;
      setStatus('LIVE · E2EE', 'ok');
    } catch {
      setStatus('연결 오류', 'err');
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(proto + '//' + location.host + '/api/rooms/' + encodeURIComponent(roomId) + '/ws');
    ws.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'update' && msg.frame) {
          await applyFrame(msg.frame);
          setStatus('LIVE · E2EE', 'ok');
        } else if (msg.type === 'revoked') {
          setStatus('호스트가 종료함', 'warn');
          ws.close();
        } else if (msg.type === 'expired') {
          setStatus('만료됨', 'warn');
          ws.close();
        }
      } catch {}
    };
    ws.onclose = () => {
      if (statusEl.textContent === 'LIVE · E2EE') setStatus('연결 끊김', 'warn');
    };
  };
  connect();
})();
</script>
</body>
</html>`;
}

export class ShareRoom {
  constructor(state) {
    this.state = state;
    this.sockets = new Set();
  }

  async broadcast(msg) {
    const raw = JSON.stringify(msg);
    for (const ws of this.sockets) {
      try { ws.send(raw); } catch { this.sockets.delete(ws); }
    }
  }

  async alarm() {
    await this.broadcast({ type: 'expired' });
    for (const ws of this.sockets) {
      try { ws.close(1000, 'expired'); } catch {}
    }
    this.sockets.clear();
    await this.state.storage.deleteAll();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const meta = await this.state.storage.get('meta');

    if (request.method === 'POST' && url.pathname.endsWith('/init')) {
      const body = await request.json();
      const writeTokenHash = String(body.writeTokenHash || '');
      const expiresAt = Number(body.expiresAt) || (Date.now() + DEFAULT_TTL_MS);
      await this.state.storage.put('meta', { writeTokenHash, expiresAt, createdAt: Date.now() });
      await this.state.storage.setAlarm(expiresAt);
      return json({ ok: true, expiresAt });
    }

    if (!meta || (meta.expiresAt && Date.now() >= meta.expiresAt)) {
      if (meta) await this.alarm();
      return json({ error: 'room expired or not found' }, 410);
    }

    if (request.method === 'POST' && url.pathname.endsWith('/push')) {
      const token = extractBearer(request);
      if (!token || !timingSafeEq(await sha256Hex(token), meta.writeTokenHash)) {
        return json({ error: 'unauthorized' }, 401);
      }
      const rawText = await request.text();
      if (new TextEncoder().encode(rawText).byteLength > MAX_PAYLOAD_BYTES) {
        return json({ error: 'payload too large' }, 413);
      }
      let body;
      try { body = JSON.parse(rawText); } catch { return json({ error: 'invalid json' }, 400); }
      if (typeof body?.iv !== 'string' || typeof body?.ciphertext !== 'string') {
        return json({ error: 'missing iv or ciphertext' }, 400);
      }
      const frame = { iv: body.iv, ciphertext: body.ciphertext, seq: Number(body.seq) || 1, updatedAt: Date.now() };
      await this.state.storage.put('latest', frame);
      await this.broadcast({ type: 'update', frame });
      return json({ ok: true, seq: frame.seq, viewers: this.sockets.size });
    }

    const delSug = /^\/suggestions\/([a-zA-Z0-9_-]{4,40})$/.exec(url.pathname);
    if (request.method === 'DELETE' && delSug) {
      const token = extractBearer(request);
      if (!token || !timingSafeEq(await sha256Hex(token), meta.writeTokenHash)) {
        return json({ error: 'unauthorized' }, 401);
      }
      const sugId = delSug[1];
      const list = (await this.state.storage.get('suggestions')) || [];
      const next = list.filter((x) => x.id !== sugId);
      await this.state.storage.put('suggestions', next);
      return json({ ok: true, deleted: next.length !== list.length });
    }

    if (request.method === 'DELETE') {
      const token = extractBearer(request);
      if (!token || !timingSafeEq(await sha256Hex(token), meta.writeTokenHash)) {
        return json({ error: 'unauthorized' }, 401);
      }
      await this.broadcast({ type: 'revoked' });
      for (const ws of this.sockets) {
        try { ws.close(1000, 'revoked'); } catch {}
      }
      this.sockets.clear();
      await this.state.storage.deleteAll();
      await this.state.storage.deleteAlarm?.();
      return json({ ok: true, revoked: true });
    }

    if (request.method === 'POST' && url.pathname.endsWith('/suggest')) {
      const rawText = await request.text();
      if (new TextEncoder().encode(rawText).byteLength > MAX_SUGGESTION_BYTES) {
        return json({ error: 'suggestion too large' }, 413);
      }
      let body;
      try { body = JSON.parse(rawText); } catch { return json({ error: 'invalid json' }, 400); }
      if (typeof body?.iv !== 'string' || typeof body?.ciphertext !== 'string') {
        return json({ error: 'missing iv or ciphertext' }, 400);
      }
      const list = (await this.state.storage.get('suggestions')) || [];
      if (list.length >= MAX_SUGGESTIONS) return json({ error: 'suggestion queue full' }, 429);
      const item = { id: randomHex(6), iv: body.iv, ciphertext: body.ciphertext, createdAt: Date.now() };
      list.push(item);
      await this.state.storage.put('suggestions', list);
      await this.broadcast({ type: 'suggestion', id: item.id, createdAt: item.createdAt });
      return json({ ok: true, id: item.id }, 201);
    }

    if (request.method === 'GET' && url.pathname.endsWith('/suggestions')) {
      const token = extractBearer(request);
      if (!token || !timingSafeEq(await sha256Hex(token), meta.writeTokenHash)) {
        return json({ error: 'unauthorized' }, 401);
      }
      const suggestions = (await this.state.storage.get('suggestions')) || [];
      return json({ ok: true, suggestions });
    }

    if (request.method === 'GET' && url.pathname.endsWith('/latest')) {
      const latest = await this.state.storage.get('latest') || null;
      return json({ ok: true, expiresAt: meta.expiresAt, latest });
    }

    if (request.method === 'GET' && url.pathname.endsWith('/ws')) {
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        return json({ error: 'upgrade required' }, 426);
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      this.sockets.add(server);
      server.addEventListener('close', () => this.sockets.delete(server));
      server.addEventListener('error', () => this.sockets.delete(server));
      const latest = await this.state.storage.get('latest');
      if (latest) {
        try { server.send(JSON.stringify({ type: 'update', frame: latest })); } catch {}
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    return json({ error: 'not found' }, 404);
  }
}

export async function handleWorkerRequest(request, env) {
  const url = new URL(request.url);
  const p = url.pathname;

  if (p === '/health' && request.method === 'GET') {
    return json({ ok: true, service: 'hub-share-relay', e2ee: true });
  }

  if (p === '/api/rooms' && request.method === 'POST') {
    if (env.RELAY_SECRET) {
      const supplied = request.headers.get('x-relay-secret') || '';
      if (!timingSafeEq(supplied, env.RELAY_SECRET)) return json({ error: 'forbidden' }, 403);
    }
    let body = {};
    try { body = await request.json(); } catch {}
    const ttlMs = Math.max(MIN_TTL_MS, Math.min(MAX_TTL_MS, Number(body?.ttlMs) || DEFAULT_TTL_MS));
    const roomId = randomHex(8);
    const writeToken = randomHex(24);
    const expiresAt = Date.now() + ttlMs;
    const stub = env.SHARE_ROOMS.get(env.SHARE_ROOMS.idFromName(roomId));
    const initRes = await stub.fetch(new Request('https://room/init', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ writeTokenHash: await sha256Hex(writeToken), expiresAt }),
    }));
    if (!initRes.ok) return json({ error: 'failed to initialize room' }, 500);
    return json({ ok: true, roomId, writeToken, expiresAt });
  }

  const roomApi = /^\/api\/rooms\/([a-zA-Z0-9_-]{8,64})(\/push|\/latest|\/ws|\/suggest|\/suggestions(?:\/[a-zA-Z0-9_-]{4,40})?)?$/.exec(p);
  if (roomApi) {
    const [, roomId, suffix = ''] = roomApi;
    const stub = env.SHARE_ROOMS.get(env.SHARE_ROOMS.idFromName(roomId));
    return stub.fetch(new Request(`https://room${suffix}`, {
      method: request.method,
      headers: request.headers,
      ...(['GET', 'HEAD', 'DELETE'].includes(request.method) ? {} : { body: request.body, duplex: 'half' }),
    }));
  }

  const viewMatch = /^\/s\/([a-zA-Z0-9_-]{8,64})$/.exec(p);
  if (viewMatch && request.method === 'GET') {
    return new Response(renderViewerHtml(viewMatch[1]), {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      },
    });
  }

  return json({ error: 'not found' }, 404);
}

export default {
  fetch: handleWorkerRequest,
};
