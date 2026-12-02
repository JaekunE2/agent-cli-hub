'use strict';

// Gmail OAuth connector reusing data/secrets/google-oauth-client.json.
// Supports reading/searching messages, creating drafts, and sending mail.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send',
].join(' ');

function b64urlEncode(input) {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function b64urlDecode(str) {
  if (!str) return '';
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = String(str).replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64').toString('utf8');
}

function encodeMimeHeader(value) {
  const s = String(value || '');
  if (!/[^\x20-\x7E]/.test(s)) return s;
  return `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
}

function extractBodyText(payload) {
  if (!payload) return '';
  if (payload.body?.data && (!payload.mimeType || payload.mimeType === 'text/plain')) {
    return b64urlDecode(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return b64urlDecode(part.body.data);
      }
    }
    for (const part of payload.parts) {
      const nested = extractBodyText(part);
      if (nested) return nested;
    }
  }
  if (payload.body?.data) {
    return b64urlDecode(payload.body.data).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

function headerMap(headers) {
  const out = {};
  for (const h of Array.isArray(headers) ? headers : []) {
    if (h?.name) out[String(h.name).toLowerCase()] = String(h.value || '');
  }
  return out;
}

function createGmail({ baseDir, port, config = {} }) {
  const SECRETS = path.join(baseDir, 'data', 'secrets');
  const CLIENT = path.join(SECRETS, 'google-oauth-client.json');
  const TOKEN = path.join(SECRETS, 'gmail-token.json');
  const REDIRECT = `http://127.0.0.1:${port}/api/gmail/google/callback`;
  const ACCOUNT = config.googleAccount || '';

  const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  const writeJson = (f, o) => {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(o, null, 2));
    fs.renameSync(tmp, f);
  };

  let gState = readJson(TOKEN, null);
  let oauthNonce = null;

  function client() {
    const j = readJson(CLIENT, null);
    const c = j && (j.installed || j.web);
    return c && c.client_id ? c : null;
  }

  async function accessToken() {
    if (!gState?.refresh_token) {
      const err = new Error('Gmail이 연결되지 않았습니다.');
      err.code = 'NOT_CONNECTED';
      throw err;
    }
    if (gState.access_token && gState.expires_at > Date.now() + 60_000) {
      return gState.access_token;
    }
    const c = client();
    if (!c) throw new Error(`OAuth 클라이언트 파일이 없습니다: ${CLIENT}`);
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: c.client_id,
        client_secret: c.client_secret || '',
        refresh_token: gState.refresh_token,
        grant_type: 'refresh_token',
      }),
    });
    const j = await r.json();
    if (!r.ok || !j.access_token) {
      throw new Error(`Gmail 토큰 갱신 실패: ${j.error_description || j.error || r.status}`);
    }
    gState = {
      ...gState,
      access_token: j.access_token,
      expires_at: Date.now() + Number(j.expires_in || 3600) * 1000,
    };
    writeJson(TOKEN, gState);
    return gState.access_token;
  }

  async function gmailApi(apiPath, opts = {}) {
    const token = await accessToken();
    const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me${apiPath}`, {
      method: opts.method || 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        ...(opts.body ? { 'content-type': 'application/json' } : {}),
        ...(opts.headers || {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(opts.timeoutMs || 15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gmail HTTP ${res.status}`);
    }
    return data;
  }

  function status() {
    return {
      configured: Boolean(client()),
      connected: Boolean(gState?.refresh_token),
      email: gState?.email || null,
      connectedAt: gState?.connectedAt || null,
    };
  }

  function authStart() {
    const c = client();
    if (!c) throw new Error(`OAuth 클라이언트 파일이 없습니다: ${CLIENT}`);
    oauthNonce = crypto.randomBytes(16).toString('hex');
    const q = new URLSearchParams({
      client_id: c.client_id,
      redirect_uri: REDIRECT,
      response_type: 'code',
      scope: GMAIL_SCOPES,
      access_type: 'offline',
      prompt: 'consent',
      state: oauthNonce,
      ...(ACCOUNT ? { login_hint: ACCOUNT } : {}),
    });
    return { ok: true, url: `https://accounts.google.com/o/oauth2/v2/auth?${q}` };
  }

  async function oauthCallback(url, res) {
    const html = (code, msg) => {
      res.writeHead(code, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;padding:40px;background:#17171a;color:#ecebe6">${msg}<p><a style="color:#e0825f" href="/">대시보드로 돌아가기</a></p></body>`);
    };
    if (!oauthNonce || url.searchParams.get('state') !== oauthNonce) {
      return html(400, '잘못된 요청입니다 (대시보드에서 Gmail 연결을 다시 시작하세요).');
    }
    oauthNonce = null;
    if (url.searchParams.get('error')) {
      return html(400, `Gmail 연결이 취소되었습니다: ${url.searchParams.get('error')}`);
    }
    const c = client();
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: url.searchParams.get('code') || '',
        client_id: c.client_id,
        client_secret: c.client_secret || '',
        redirect_uri: REDIRECT,
        grant_type: 'authorization_code',
      }),
    });
    const j = await r.json();
    if (!r.ok || !j.refresh_token) {
      return html(400, `Gmail 토큰을 받지 못했습니다: ${j.error_description || j.error || r.status}`);
    }
    gState = {
      refresh_token: j.refresh_token,
      access_token: j.access_token,
      expires_at: Date.now() + Number(j.expires_in || 3600) * 1000,
      connectedAt: new Date().toISOString(),
    };
    writeJson(TOKEN, gState);
    try {
      const profile = await gmailApi('/profile');
      gState.email = profile.emailAddress || null;
      writeJson(TOKEN, gState);
    } catch {}
    return html(200, `✔ Gmail 연결됨 (${gState.email || '계정 확인 중'})`);
  }

  function disconnect() {
    gState = null;
    try { fs.unlinkSync(TOKEN); } catch {}
    return { ok: true };
  }

  async function listMessages({ q = '', maxResults = 10 } = {}) {
    const qs = new URLSearchParams({
      maxResults: String(Math.min(Math.max(1, Number(maxResults) || 10), 30)),
    });
    if (q) qs.set('q', String(q));
    const list = await gmailApi(`/messages?${qs}`);
    const ids = Array.isArray(list?.messages) ? list.messages : [];
    const items = [];
    for (const m of ids.slice(0, 15)) {
      try {
        const d = await gmailApi(`/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`);
        const hm = headerMap(d?.payload?.headers);
        const labels = Array.isArray(d?.labelIds) ? d.labelIds : [];
        items.push({
          id: d.id,
          threadId: d.threadId,
          from: hm.from || '',
          to: hm.to || '',
          subject: hm.subject || '(제목 없음)',
          date: hm.date || '',
          snippet: d.snippet || '',
          unread: labels.includes('UNREAD'),
        });
      } catch {}
    }
    return { ok: true, items };
  }

  async function getMessage(id) {
    if (!id) throw new Error('메시지 id가 필요합니다.');
    const d = await gmailApi(`/messages/${encodeURIComponent(id)}?format=full`);
    const hm = headerMap(d?.payload?.headers);
    return {
      ok: true,
      id: d.id,
      threadId: d.threadId,
      from: hm.from || '',
      to: hm.to || '',
      subject: hm.subject || '(제목 없음)',
      date: hm.date || '',
      snippet: d.snippet || '',
      body: extractBodyText(d.payload).slice(0, 12000),
    };
  }

  function buildRawMime({ to, subject, body }) {
    const cleanTo = String(to || '').replace(/[\r\n]/g, '').trim();
    if (!cleanTo) throw new Error('수신자(to)가 필요합니다.');
    const cleanSub = String(subject || '').replace(/[\r\n]/g, ' ').trim() || '(제목 없음)';
    const lines = [
      `To: ${cleanTo}`,
      `Subject: ${encodeMimeHeader(cleanSub)}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      String(body || ''),
    ];
    return b64urlEncode(lines.join('\r\n'));
  }

  async function createDraft({ to, subject, body }) {
    const raw = buildRawMime({ to, subject, body });
    const d = await gmailApi('/drafts', { method: 'POST', body: { message: { raw } } });
    return { ok: true, id: d.id || null };
  }

  async function sendMessage({ to, subject, body }) {
    const raw = buildRawMime({ to, subject, body });
    const d = await gmailApi('/messages/send', { method: 'POST', body: { raw } });
    return { ok: true, id: d.id || null, threadId: d.threadId || null };
  }

  return {
    status,
    authStart,
    oauthCallback,
    disconnect,
    listMessages,
    getMessage,
    createDraft,
    sendMessage,
  };
}

module.exports = { createGmail, buildRawMime: (opts) => b64urlEncode([`To: ${opts.to}`, `Subject: ${encodeMimeHeader(opts.subject)}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset="UTF-8"', '', String(opts.body || '')].join('\r\n')) };
