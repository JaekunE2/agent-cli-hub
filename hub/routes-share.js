'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createSessionShareService } = require('./session-share');
const { createSessionRelayManager, normalizeRelayUrl } = require('./session-relay');

const execFileAsync = promisify(execFile);

function createShareRoutes({ hub, baseDir, token, hookToken, index, sessionDisplayTitle, findTranscript, transcript, send, body, authed }) {
  const dataDir = baseDir ? path.join(baseDir, 'data') : '';
  const storeFile = dataDir ? path.join(dataDir, 'session-shares.json') : '';
  const configFile = dataDir ? path.join(dataDir, 'share-config.json') : '';

  const shareService = createSessionShareService({ storeFile });
  const relayManager = createSessionRelayManager({ store: shareService.store });
  process.once('exit', () => relayManager.stopAll());

  function loadShareConfig() {
    if (!configFile) return { relayUrl: '', relaySecret: '' };
    try {
      const raw = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      return {
        relayUrl: typeof raw?.relayUrl === 'string' ? raw.relayUrl : '',
        relaySecret: typeof raw?.relaySecret === 'string' ? raw.relaySecret : '',
      };
    } catch { return { relayUrl: '', relaySecret: '' }; }
  }

  function saveShareConfig(patch) {
    const cur = loadShareConfig();
    if (typeof patch?.relayUrl === 'string') {
      cur.relayUrl = patch.relayUrl.trim() ? normalizeRelayUrl(patch.relayUrl.trim()) : '';
    }
    if (typeof patch?.relaySecret === 'string') {
      cur.relaySecret = patch.relaySecret;
    }
    if (configFile) {
      fs.mkdirSync(path.dirname(configFile), { recursive: true });
      const tmp = `${configFile}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(cur, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, configFile);
    }
    return cur;
  }

  function resolveSessionInfo(rawKey) {
    const key = String(rawKey || '').trim();
    let termId = '';
    let sessionId = '';
    if (key.startsWith('term:')) termId = key.slice(5);
    else if (key.startsWith('recent:')) sessionId = key.slice(7);
    else if (/^\d+$/.test(key)) termId = key;
    else sessionId = key;

    const term = termId ? hub.terms?.get?.(termId) : null;
    if (term && !sessionId) {
      try { sessionId = hub.termSessionId?.(term) || ''; } catch {}
    }
    const doc = sessionId && index?.get ? index.get(sessionId) : null;
    const cwd = term?.cwd || doc?.cwd || '';
    const agent = (term && hub.agentOf ? hub.agentOf(term) : '') || doc?.agent || '';
    const title = (sessionId && sessionDisplayTitle ? sessionDisplayTitle(sessionId, doc) : '')
      || term?.meta?.customTitle || term?.title || doc?.firstPrompt?.split('\n')[0]?.slice(0, 60) || '공유된 세션';
    return { key: key || (termId ? `term:${termId}` : sessionId), termId, sessionId, term, doc, cwd, agent, title };
  }

  async function collectSessionPayload(sessionKey, { includeDiff = false, maskPaths = true } = {}) {
    const info = resolveSessionInfo(sessionKey);
    let messages = [];
    if (info.sessionId) {
      try {
        if (info.doc?.file && index?.updateFile) await index.updateFile(info.doc.file);
        const doc = index?.get?.(info.sessionId);
        if (Array.isArray(doc?.msgs) && doc.msgs.length) {
          messages = doc.msgs;
        } else if (typeof transcript === 'function' && (!findTranscript || findTranscript(info.sessionId))) {
          const tr = transcript(info.sessionId, 200);
          messages = tr?.messages || [];
        }
      } catch {}
    }
    if (!messages.length && info.term?.buf) {
      const plain = String(info.term.buf).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').slice(-16_000);
      if (plain.trim()) messages = [{ role: 'assistant', text: plain, ts: Date.now() }];
    }

    let diff = '';
    let diffStat = '';
    if (includeDiff && info.cwd && fs.existsSync(info.cwd)) {
      try {
        const [{ stdout: st }, { stdout: df }] = await Promise.all([
          execFileAsync('git', ['diff', '--stat'], { cwd: info.cwd, windowsHide: true, timeout: 5000, maxBuffer: 512 * 1024 }),
          execFileAsync('git', ['diff', '--no-ext-diff', '--no-textconv', '--no-color'], { cwd: info.cwd, windowsHide: true, timeout: 8000, maxBuffer: 2 * 1024 * 1024 }),
        ]);
        diffStat = String(st || '').trim();
        diff = String(df || '').trim();
      } catch {}
    }

    const extraSecrets = [token, hookToken].filter(Boolean);
    return shareService.sanitizePayload(
      { title: info.title, agent: info.agent, messages, diffStat, diff, createdAt: Date.now(), updatedAt: Date.now() },
      { extraSecrets, maskPaths },
    );
  }

  async function handle(p, url, req, res) {
    if (!p.startsWith('/api/share/')) return false;
    if (!authed(req, url)) { send(res, 401, { error: 'bad token' }); return true; }

    try {
      if (p === '/api/share/config' && req.method === 'GET') {
        const cfg = loadShareConfig();
        send(res, 200, { ok: true, relayUrl: cfg.relayUrl, hasSecret: !!cfg.relaySecret });
        return true;
      }
      if (p === '/api/share/config' && req.method === 'POST') {
        const b = await body(req);
        const cfg = saveShareConfig({
          ...(b?.relayUrl !== undefined ? { relayUrl: String(b.relayUrl || '') } : {}),
          ...(b?.relaySecret !== undefined ? { relaySecret: String(b.relaySecret || '') } : {}),
        });
        send(res, 200, { ok: true, relayUrl: cfg.relayUrl, hasSecret: !!cfg.relaySecret });
        return true;
      }

      if (p === '/api/share/list' && req.method === 'GET') {
        const sk = String(url.searchParams.get('session') || '').trim();
        const rows = shareService.store.list(sk).map((r) => r.kind === 'relay' ? relayManager.publicRecord(r) : r);
        send(res, 200, { ok: true, shares: rows });
        return true;
      }

      if (p === '/api/share/snapshot.html' && req.method === 'GET') {
        const sk = String(url.searchParams.get('session') || '').trim();
        const includeDiff = url.searchParams.get('diff') === '1';
        const maskPaths = url.searchParams.get('maskPaths') !== '0';
        const payload = await collectSessionPayload(sk, { includeDiff, maskPaths });
        const html = shareService.renderShareHtml(payload);
        const safeName = String(payload.title || 'session').replace(/[^a-zA-Z0-9가-힣._-]+/g, '-').slice(0, 60) || 'session';
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safeName + '.html')}`,
          'cache-control': 'no-store',
        });
        res.end(html);
        return true;
      }

      if (p === '/api/share/gist' && req.method === 'POST') {
        const b = await body(req);
        const sk = String(b?.session || '').trim();
        const payload = await collectSessionPayload(sk, { includeDiff: !!b?.includeDiff, maskPaths: b?.maskPaths !== false });
        const record = await shareService.publishGist({ sessionKey: sk, payload, desc: b?.desc });
        send(res, 200, { ok: true, share: record });
        return true;
      }

      if (p === '/api/share/gist/update' && req.method === 'POST') {
        const b = await body(req);
        const shareId = String(b?.id || '').trim();
        const existing = shareService.store.get(shareId);
        if (!existing) { send(res, 404, { ok: false, error: '공유 기록을 찾을 수 없습니다.' }); return true; }
        const payload = await collectSessionPayload(existing.sessionKey, { includeDiff: !!b?.includeDiff, maskPaths: b?.maskPaths !== false });
        const updated = await shareService.updateGist(shareId, payload);
        send(res, 200, { ok: true, share: updated });
        return true;
      }

      if (p === '/api/share/gist' && req.method === 'DELETE') {
        const shareId = String(url.searchParams.get('id') || '').trim();
        const out = await shareService.deleteGist(shareId);
        send(res, 200, out);
        return true;
      }

      if (p === '/api/share/relay/start' && req.method === 'POST') {
        const b = await body(req);
        const sk = String(b?.session || '').trim();
        const cfg = loadShareConfig();
        const relayUrl = String(b?.relayUrl || cfg.relayUrl || '').trim();
        if (!relayUrl) { send(res, 400, { ok: false, error: '릴레이 Worker URL을 먼저 설정하세요.' }); return true; }
        const relaySecret = String(b?.relaySecret || cfg.relaySecret || '');
        const ttlMinutes = Number(b?.ttlMinutes || 60);
        const includeDiff = !!b?.includeDiff;
        const maskPaths = b?.maskPaths !== false;
        const share = await relayManager.startLiveRelay({
          sessionKey: sk,
          relayUrl,
          relaySecret,
          ttlMinutes,
          collectPayload: () => collectSessionPayload(sk, { includeDiff, maskPaths }),
        });
        send(res, 200, { ok: true, share });
        return true;
      }

      if (p === '/api/share/relay/push' && req.method === 'POST') {
        const b = await body(req);
        const shareId = String(b?.id || '').trim();
        const out = await relayManager.pushOne(shareId, true);
        send(res, 200, { ok: true, ...out });
        return true;
      }

      if (p === '/api/share/relay/stop' && req.method === 'POST') {
        const b = await body(req);
        const shareId = String(b?.id || '').trim();
        const out = await relayManager.stopLiveRelay(shareId);
        send(res, 200, out);
        return true;
      }

      if (p === '/api/share/relay/suggestions' && req.method === 'GET') {
        const shareId = String(url.searchParams.get('id') || '').trim();
        const suggestions = await relayManager.fetchSuggestions(shareId);
        send(res, 200, { ok: true, suggestions });
        return true;
      }

      if (p === '/api/share/relay/suggestions/resolve' && req.method === 'POST') {
        const b = await body(req);
        const shareId = String(b?.id || '').trim();
        const sugId = String(b?.suggestionId || '').trim();
        const action = String(b?.action || '');
        if (!['approve', 'dismiss'].includes(action)) {
          send(res, 400, { ok: false, error: '유효하지 않은 처리 동작입니다.' });
          return true;
        }
        const rec = shareService.store.get(shareId);
        if (!rec || rec.kind !== 'relay') {
          send(res, 404, { ok: false, error: '공유 기록을 찾을 수 없습니다.' });
          return true;
        }
        let sent = false;
        if (action === 'approve') {
          const info = resolveSessionInfo(rec.sessionKey);
          const text = String(b?.text || '').trim();
          const author = String(b?.author || '뷰어').slice(0, 40);
          if (!info.termId || !text) {
            send(res, 400, { ok: false, error: '활성 터미널 또는 제안 내용이 없습니다.' });
            return true;
          }
          if (typeof hub.sendSessionPrompt !== 'function') {
            send(res, 503, { ok: false, error: '세션 입력 전달 기능을 사용할 수 없습니다.' });
            return true;
          }
          sent = await hub.sendSessionPrompt(info.termId, `[공유 뷰어 제안 · ${author}]\n${text}`);
          if (!sent) {
            send(res, 409, { ok: false, error: '대상 터미널이 종료되었거나 입력을 받을 수 없습니다.' });
            return true;
          }
        }
        await relayManager.dismissSuggestion(shareId, sugId);
        send(res, 200, { ok: true, action, sent });
        return true;
      }
    } catch (e) {
      send(res, 400, { ok: false, error: e.message || String(e) });
      return true;
    }
    return false;
  }

  return { handle, shareService, relayManager, collectSessionPayload };
}

module.exports = { createShareRoutes };
