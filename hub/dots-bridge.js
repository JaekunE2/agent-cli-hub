'use strict';

/**
 * Pickle-style standalone loopback HTTP + MCP bridge for ChatGPT Dots.
 * Runs on 127.0.0.1:<DOTS_PORT> (default 7794) so scripts, curl, Python,
 * external tools, and MCP clients can inspect/dispatch Hub sessions immediately
 * without keeping the browser UI open.
 */

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { URL } = require('node:url');

const DEFAULT_DOTS_PORT = 7794;

function readJsonBody(req, limitBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > limitBytes) {
        reject(new Error('payload too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(new Error('invalid json body')); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function sendText(res, code, text) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

function normalizeTid(v) {
  const m = /(\d+)/.exec(String(v || '').trim());
  return m ? m[1] : '';
}

const isChatId = id => /^(?:chat|gemini)-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(String(id || ''));

function buildGuideText(port) {
  const base = `http://127.0.0.1:${port}`;
  return [
    `Agent CLI Hub — ChatGPT Dots Script Bridge (${base})`,
    '',
    'Endpoints (loopback 127.0.0.1 only):',
    `  GET  ${base}/health                 -> bridge & Dot session mode status`,
    `  GET  ${base}/guide.txt              -> this guide`,
    `  GET  ${base}/sessions               -> Dot session mode, grants, requests, live Hub terminals`,
    `  POST ${base}/dispatch               -> { target: "t:179"|"new"|query, prompt, kind?, cwd?, dotName? }`,
    `  POST ${base}/send                   -> { id: "t:179", text: "...", submit: true }`,
    `  GET  ${base}/read?id=t:179&lines=80 -> read terminal tail (respects off/ask/on & grants)`,
    `  POST ${base}/decide                 -> { id: "D3", ok: true|false }`,
    `  GET  ${base}/messages               -> read latest ChatGPT Dot messages`,
    `  POST ${base}/ask                    -> { message: "...", dotId?: "..." }`,
    `  POST ${base}/mcp                    -> Streamable HTTP MCP (JSON-RPC 2.0)`,
    '',
    'Quick PowerShell example:',
    `  Invoke-RestMethod "${base}/sessions"`,
    `  Invoke-RestMethod -Method Post "${base}/dispatch" -ContentType "application/json" -Body '{"target":"t:179","prompt":"Hello from script"}'`,
    '',
    'Quick curl example:',
    `  curl -s ${base}/sessions`,
    `  curl -s -X POST ${base}/dispatch -H "Content-Type: application/json" -d "{\\"target\\":\\"t:179\\",\\"prompt\\":\\"Check status\\"}"`,
  ].join('\n');
}

function createDotsBridge({ hubDir = __dirname, hubPort = 7777, getToken, port } = {}) {
  const listenPort = Number(port || process.env.DOTS_PORT || DEFAULT_DOTS_PORT);
  const tokenFile = path.join(hubDir, '.token');
  const resolveToken = () => {
    const t = typeof getToken === 'function' ? getToken() : '';
    if (t) return String(t).trim();
    try { return fs.readFileSync(tokenFile, 'utf8').trim(); } catch { return ''; }
  };

  async function hubApi(apiPath, { method = 'GET', body } = {}) {
    const tok = resolveToken();
    const res = await fetch(`http://127.0.0.1:${hubPort}${apiPath}`, {
      method,
      headers: {
        ...(tok ? { 'x-token': tok } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30000),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  }

  async function checkSessionAccess(tid) {
    const s = await hubApi('/api/dots/sessions');
    const data = s.json || {};
    const mode = data.mode || 'ask';
    const grants = Array.isArray(data.grants) ? data.grants : [];
    const granted = grants.some((g) => g.term === `t:${tid}`);
    if (mode === 'off' && !granted) {
      return { ok: false, code: 403, error: 'Dot 세션 제어가 꺼져 있습니다(off). 모드를 켜거나 세션을 공유하세요.' };
    }
    if (mode === 'ask' && !granted) {
      return { ok: false, code: 403, error: `ask 모드에서는 공유되지 않은 세션(t:${tid})에 직접 접근할 수 없습니다. /dispatch 또는 ccd dot share t:${tid}를 사용하세요.` };
    }
    return { ok: true, state: data };
  }

  async function chatAccess(id, text) {
    const mode = (await hubApi('/api/dots/sessions')).json?.mode;
    if (mode !== 'on') return { status: 403, json: { ok: false, error: 'Dot의 상시 세션 접근이 켜져 있어야 합니다.' } };
    const endpoint = id.startsWith('gemini-') ? '/api/gemini-chat' : '/api/structured-chat';
    const details = await hubApi(endpoint + '?id=' + encodeURIComponent(id));
    if (details.status !== 200 || text === undefined) return details;
    return hubApi(endpoint, { method: 'POST',
      body: { id, action: 'dot-send', text, settingsRevision: details.json.settingsRevision,
        revision: details.json.revision ?? details.json.messages.length } });
  }

  async function chatList(mode) {
    if (mode !== 'on') return [];
    const [structured, gemini] = await Promise.all([hubApi('/api/structured-chat'), hubApi('/api/gemini-chat')]);
    return [...(structured.json?.chats || []), ...(gemini.json?.chats || []).filter(chat => !chat.cli)
      .map(chat => ({ ...chat, agent: 'gemini' }))];
  }

  const mcpTools = [
    { name: 'dot_guide', description: 'Return Dots script bridge guide and HTTP endpoints.', inputSchema: { type: 'object', properties: {} } },
    { name: 'dot_sessions', description: 'List Dot session mode, grants, pending/failed requests, and live Hub terminals.', inputSchema: { type: 'object', properties: {} } },
    {
      name: 'dot_dispatch',
      description: 'Send prompt to an existing Hub session (t:ID or query) or open a new session.',
      inputSchema: {
        type: 'object',
        properties: {
          target: { type: 'string', description: 't:ID, keyword, or new' },
          prompt: { type: 'string', description: 'Instruction text' },
          kind: { type: 'string', description: 'codex or claude' },
          cwd: { type: 'string', description: 'Working directory' },
          dotName: { type: 'string', description: 'Caller label' },
        },
        required: ['prompt'],
      },
    },
    {
      name: 'dot_send',
      description: 'Send text directly to a granted or open-mode Hub session.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Terminal ID (e.g. t:179)' },
          text: { type: 'string', description: 'Text to send' },
          submit: { type: 'boolean', description: 'Press Enter after sending (default true)' },
        },
        required: ['id', 'text'],
      },
    },
    {
      name: 'dot_read',
      description: 'Read recent lines from a granted or open-mode Hub session.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Terminal ID (e.g. t:179)' },
          lines: { type: 'number', description: 'Number of lines (default 80)' },
        },
        required: ['id'],
      },
    },
    {
      name: 'dot_ask',
      description: 'Send a message to ChatGPT Dot.',
      inputSchema: {
        type: 'object',
        properties: {
          message: { type: 'string' },
          dotId: { type: 'string' },
        },
        required: ['message'],
      },
    },
  ];

  async function callMcpTool(name, args = {}) {
    if (name === 'dot_guide') return buildGuideText(listenPort);
    if (name === 'dot_sessions') {
      const [ds, ls] = await Promise.all([hubApi('/api/dots/sessions'), hubApi('/api/overview')]);
      return { ...(ds.json || {}), liveTerms: (ls.json?.terms || []).filter((t) => t.exited === null && !t.operator),
        chats: await chatList(ds.json?.mode) };
    }
    if (name === 'dot_dispatch') {
      const target = String(args.target || '').trim();
      if (isChatId(target)) return (await chatAccess(target, String(args.prompt || ''))).json;
      const tid = normalizeTid(/^t:\d+$/i.test(target) ? target : '');
      const isNew = /^(new|새\s*세션)$/i.test(target);
      const r = await hubApi('/api/dots/dispatch', {
        method: 'POST',
        body: {
          dotName: args.dotName || 'Script',
          ...(isNew ? { forceNew: true } : {}),
          ...(tid ? { termId: tid } : {}),
          ...(!isNew && !tid && target ? { query: target } : {}),
          ...(args.cwd ? { cwd: args.cwd } : {}),
          ...(args.kind ? { kind: args.kind } : {}),
          context: String(args.prompt || ''),
        },
      });
      return r.json || { status: r.status, text: r.text };
    }
    if (name === 'dot_send') {
      if (isChatId(args.id)) return (await chatAccess(args.id, String(args.text || ''))).json;
      const tid = normalizeTid(args.id);
      if (!tid) throw new Error('유효한 세션 ID(예: t:179)가 필요합니다.');
      const acc = await checkSessionAccess(tid);
      if (!acc.ok) throw new Error(acc.error);
      const r = await hubApi('/api/term/send', {
        method: 'POST',
        body: { id: Number(tid), text: String(args.text || ''), submit: args.submit !== false, resendIfMissing: true, queueIfBusy: true },
      });
      return r.json || { status: r.status, text: r.text };
    }
    if (name === 'dot_read') {
      if (isChatId(args.id)) return (await chatAccess(args.id)).json;
      const tid = normalizeTid(args.id);
      if (!tid) throw new Error('유효한 세션 ID(예: t:179)가 필요합니다.');
      const acc = await checkSessionAccess(tid);
      if (!acc.ok) throw new Error(acc.error);
      const lines = Math.min(400, Math.max(10, Number(args.lines || 80)));
      const r = await hubApi(`/api/term/tail?id=${encodeURIComponent(tid)}&lines=${lines}`);
      return r.json || { status: r.status, text: r.text };
    }
    if (name === 'dot_ask') {
      const r = await hubApi('/api/dots/send', { method: 'POST', body: { message: String(args.message || ''), ...(args.dotId ? { dotId: args.dotId } : {}) } });
      return r.json || { status: r.status, text: r.text };
    }
    throw new Error(`Unknown tool: ${name}`);
  }

  let server = null;
  let listenError = '';

  async function handleRequest(req, res) {
    const url = new URL(req.url || '/', `http://127.0.0.1:${listenPort}`);
    const p = url.pathname;
    if (req.method === 'GET' && p === '/health') {
      const ds = await hubApi('/api/dots/sessions').catch(() => ({ json: null }));
      const j = ds.json || {};
      return sendJson(res, 200, {
        ok: true,
        port: listenPort,
        mode: j.mode || 'ask',
        grants: (j.grants || []).length,
        pending: (j.reqs || []).filter((q) => q.status === 'pending').length,
      });
    }
    if (req.method === 'GET' && (p === '/guide.txt' || p === '/llms.txt' || p === '/')) {
      return sendText(res, 200, buildGuideText(listenPort));
    }
    if (req.method === 'GET' && p === '/sessions') {
      const [ds, ls] = await Promise.all([hubApi('/api/dots/sessions'), hubApi('/api/overview')]);
      const liveTerms = (ls.json?.terms || []).filter((t) => t.exited === null && !t.operator).map((t) => ({
        id: `t:${t.id}`,
        title: t.title || '',
        agent: t.agent || '',
        cwd: t.cwd || '',
        status: t.status || '',
      }));
      return sendJson(res, ds.status, { ...(ds.json || {}), port: listenPort, liveTerms, chats: await chatList(ds.json?.mode) });
    }
    if (req.method === 'POST' && (p === '/dispatch' || p === '/sessions')) {
      const b = await readJsonBody(req);
      const target = String(b.target || '').trim();
      if (isChatId(target)) {
        const r = await chatAccess(target, String(b.context || b.prompt || ''));
        return sendJson(res, r.status, r.json);
      }
      const tid = normalizeTid(b.termId || (/^t:\d+$/i.test(target) ? target : ''));
      const isNew = b.forceNew === true || /^(new|새\s*세션)$/i.test(target);
      const prompt = b.context || b.prompt || '';
      if (!prompt && !isNew && !tid && !b.query && !target) {
        return sendJson(res, 400, { ok: false, error: 'prompt 또는 target이 필요합니다.' });
      }
      const r = await hubApi('/api/dots/dispatch', {
        method: 'POST',
        body: {
          dotName: b.dotName || 'Script',
          ...(b.forceUser === true ? { forceUser: true } : {}),
          ...(isNew ? { forceNew: true } : {}),
          ...(tid ? { termId: tid } : {}),
          ...(!isNew && !tid && (b.query || target) ? { query: b.query || target } : {}),
          ...(b.cwd ? { cwd: b.cwd } : {}),
          ...(b.kind ? { kind: b.kind } : {}),
          ...(prompt ? { context: String(prompt) } : {}),
        },
      });
      return sendJson(res, r.status, r.json || { ok: false, error: r.text });
    }
    if (req.method === 'POST' && p === '/send') {
      const b = await readJsonBody(req);
      if (isChatId(b.id)) {
        const r = await chatAccess(b.id, String(b.text || b.prompt || ''));
        return sendJson(res, r.status, r.json);
      }
      const tid = normalizeTid(b.id || b.termId);
      if (!tid) return sendJson(res, 400, { ok: false, error: '유효한 id (예: t:179)가 필요합니다.' });
      if (b.forceUser !== true) {
        const acc = await checkSessionAccess(tid);
        if (!acc.ok) return sendJson(res, acc.code, { ok: false, error: acc.error });
      }
      const r = await hubApi('/api/term/send', {
        method: 'POST',
        body: { id: Number(tid), text: String(b.text || b.prompt || ''), submit: b.submit !== false, resendIfMissing: true, queueIfBusy: true },
      });
      return sendJson(res, r.status, r.json || { ok: false, error: r.text });
    }
    if (req.method === 'GET' && p === '/read') {
      const id = url.searchParams.get('id');
      if (isChatId(id)) {
        const r = await chatAccess(id);
        return sendJson(res, r.status, r.json);
      }
      const tid = normalizeTid(id);
      if (!tid) return sendJson(res, 400, { ok: false, error: '쿼리 ?id=t:179가 필요합니다.' });
      const acc = await checkSessionAccess(tid);
      if (!acc.ok) return sendJson(res, acc.code, { ok: false, error: acc.error });
      const lines = Math.min(400, Math.max(10, Number(url.searchParams.get('lines') || 80)));
      const r = await hubApi(`/api/term/tail?id=${encodeURIComponent(tid)}&lines=${lines}`);
      return sendJson(res, r.status, r.json || { ok: false, error: r.text });
    }
    if (req.method === 'POST' && p === '/decide') {
      const b = await readJsonBody(req);
      const r = await hubApi('/api/dots/sessions/decide', { method: 'POST', body: b });
      return sendJson(res, r.status, r.json || { ok: false, error: r.text });
    }
    if (req.method === 'GET' && p === '/messages') {
      const r = await hubApi('/api/dots/messages', { method: 'POST', body: {} });
      return sendJson(res, r.status, r.json || { ok: false, error: r.text });
    }
    if (req.method === 'POST' && p === '/ask') {
      const b = await readJsonBody(req);
      const r = await hubApi('/api/dots/send', { method: 'POST', body: b });
      return sendJson(res, r.status, r.json || { ok: false, error: r.text });
    }
    if (p === '/mcp') {
      if (req.method === 'DELETE') return sendText(res, 204, '');
      if (req.method !== 'POST') return sendText(res, 405, 'use POST (streamable HTTP MCP)');
      const msg = await readJsonBody(req);
      const id = msg?.id ?? null;
      const method = String(msg?.method || '');
      if (method === 'initialize') {
        return sendJson(res, 200, {
          jsonrpc: '2.0',
          id,
          result: { protocolVersion: '2024-11-05', serverInfo: { name: 'hub-dots-bridge', version: '1.0.0' }, capabilities: { tools: {} } },
        });
      }
      if (method === 'notifications/initialized') return sendText(res, 202, '');
      if (method === 'tools/list') return sendJson(res, 200, { jsonrpc: '2.0', id, result: { tools: mcpTools } });
      if (method === 'tools/call') {
        try {
          const out = await callMcpTool(msg?.params?.name, msg?.params?.arguments || {});
          const txt = typeof out === 'string' ? out : JSON.stringify(out, null, 2);
          return sendJson(res, 200, { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: txt }] } });
        } catch (err) {
          return sendJson(res, 200, { jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: err.message }] } });
        }
      }
      return sendJson(res, 200, { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
    return sendJson(res, 404, { ok: false, error: `not found: ${req.method} ${p}` });
  }

  function start() {
    if (server) return { port: listenPort, url: `http://127.0.0.1:${listenPort}` };
    server = http.createServer((req, res) => {
      handleRequest(req, res).catch((err) => {
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: err?.message || 'internal error' });
      });
    });
    server.on('error', (err) => {
      listenError = err?.message || 'listen error';
      console.error(`[dots-bridge] listen error on 127.0.0.1:${listenPort}:`, listenError);
    });
    server.listen(listenPort, '127.0.0.1', () => {
      listenError = '';
      console.log(`[dots-bridge] listening on http://127.0.0.1:${listenPort}`);
    });
    return { port: listenPort, url: `http://127.0.0.1:${listenPort}` };
  }

  function stop() {
    if (!server) return;
    try { server.close(); } catch {}
    server = null;
  }

  function status() {
    return { ok: !listenError, port: listenPort, url: `http://127.0.0.1:${listenPort}`, listening: !!server?.listening, error: listenError };
  }

  return { start, stop, status, port: listenPort };
}

if (require.main === module) {
  const bridge = createDotsBridge({
    hubDir: __dirname,
    hubPort: Number(process.env.HUB_PORT || 7777),
    port: Number(process.env.DOTS_PORT || DEFAULT_DOTS_PORT),
  });
  bridge.start();
}

module.exports = { createDotsBridge, DEFAULT_DOTS_PORT };
