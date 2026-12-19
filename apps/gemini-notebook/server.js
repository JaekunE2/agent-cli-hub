'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { port, root, controlFile } = require('./runtime');
const { version } = require('./app.json');
const { MCP_URL, getProjectId, callMcp, callTool } = require('./oauth');
const studio = require('./studio');

fs.mkdirSync(root, { recursive: true });
const CONTROL_TOKEN = crypto.randomBytes(18).toString('hex');
fs.writeFileSync(controlFile, CONTROL_TOKEN, 'utf8');

const WEB_INDEX = path.join(__dirname, 'web', 'index.html');
const _cache = {
  status: { at: 0, data: null },
  notebooks: { at: 0, data: null },
  sources: new Map(), // id -> { at, data }
  studio: new Map(),  // id -> { at, data }
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
  const p = url.pathname;

  try {
    if (p === '/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, app: 'gemini-notebook', version, projectId: getProjectId() });
    }

    if (p === '/internal/stop' && req.method === 'POST') {
      if (req.headers['x-gemini-notebook-control'] !== CONTROL_TOKEN) {
        return sendJson(res, 403, { ok: false, error: 'Forbidden' });
      }
      sendJson(res, 200, { ok: true });
      setImmediate(() => process.exit(0));
      return;
    }

    if ((p === '/' || p === '/index.html') && req.method === 'GET') {
      const html = fs.readFileSync(WEB_INDEX, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (p === '/api/status' && req.method === 'GET') {
      const force = url.searchParams.get('force') === '1';
      if (!force && _cache.status.data && (Date.now() - _cache.status.at < 300_000)) {
        return sendJson(res, 200, _cache.status.data);
      }
      const info = await callMcp('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'hub-gemini-notebook', version },
      }, 1);
      const toolsRes = await callMcp('tools/list', {}, 2);
      const tools = (toolsRes?.tools || []).map((t) => t.name);
      const out = { ok: true, mcpUrl: MCP_URL, projectId: getProjectId(), serverInfo: info?.serverInfo || null, tools };
      _cache.status = { at: Date.now(), data: out };
      return sendJson(res, 200, out);
    }

    if (p === '/api/notebooks' && req.method === 'GET') {
      const force = url.searchParams.get('force') === '1';
      if (!force && _cache.notebooks.data && (Date.now() - _cache.notebooks.at < 60_000)) {
        return sendJson(res, 200, _cache.notebooks.data);
      }
      const data = await callTool('list_notebooks', {});
      const out = { ok: true, notebooks: data?.notebooks || [] };
      _cache.notebooks = { at: Date.now(), data: out };
      return sendJson(res, 200, out);
    }

    if (p === '/api/notebooks' && req.method === 'POST') {
      const body = await readBody(req);
      const displayName = String(body.displayName || '').trim();
      if (!displayName) return sendJson(res, 400, { ok: false, error: '노트북 이름을 입력하세요.' });
      const notebook = await callTool('create_notebook', { notebook: { displayName } });
      _cache.notebooks.at = 0;
      return sendJson(res, 201, { ok: true, notebook });
    }

    const nbPatch = p.match(/^\/api\/notebooks\/([^/]+)$/);
    if (nbPatch && req.method === 'PATCH') {
      const id = decodeURIComponent(nbPatch[1]);
      const body = await readBody(req);
      const displayName = String(body.displayName || '').trim();
      if (!displayName) return sendJson(res, 400, { ok: false, error: '노트북 이름을 입력하세요.' });
      const notebook = await callTool('update_notebook', {
        notebook: { name: `notebooks/${id}`, displayName },
        updateMask: 'displayName',
      });
      _cache.notebooks.at = 0;
      return sendJson(res, 200, { ok: true, notebook });
    }

    const srcMatch = p.match(/^\/api\/notebooks\/([^/]+)\/sources$/);
    if (srcMatch && req.method === 'GET') {
      const id = decodeURIComponent(srcMatch[1]);
      const force = url.searchParams.get('force') === '1';
      const c = _cache.sources.get(id);
      if (!force && c && (Date.now() - c.at < 30_000)) return sendJson(res, 200, c.data);
      const data = await callTool('list_sources', { parent: `notebooks/${id}` });
      const out = { ok: true, sources: data?.sources || [] };
      _cache.sources.set(id, { at: Date.now(), data: out });
      return sendJson(res, 200, out);
    }

    const refreshSource=p.match(/^\/api\/notebooks\/([a-zA-Z0-9][\w-]{1,127})\/sources\/([a-zA-Z0-9][\w-]{1,127})\/refresh$/);
    if(refreshSource&&req.method==='POST'){
      const [,id,key]=refreshSource;
      const data=_cache.sources.get(id)?.data||await callTool('list_sources',{parent:`notebooks/${id}`});
      const row=(data.sources||[]).find(s=>String(s.name||s.id||'').split('/').pop()===key);
      if(!row)return sendJson(res,404,{ok:false,error:'자료를 확인한 뒤 다시 시도하세요.'});
      if(!row.webContent?.url&&!row.originalUrl&&!row.driveContent&&!row.driveDocument&&!row.url){
        return sendJson(res,400,{ok:false,error:'원본 파일이나 글을 다시 지정하세요.'});
      }
      await studio.refreshSource(id,key);
      _cache.sources.delete(id);
      return sendJson(res,200,{ok:true});
    }

    if (srcMatch && req.method === 'POST') {
      const id = decodeURIComponent(srcMatch[1]);
      const body = await readBody(req);
      const kind = body.kind === 'text' ? 'text' : 'web';
      const displayName = String(body.displayName || '').trim();
      const source = {};
      if (displayName) source.displayName = displayName;
      if (kind === 'web') {
        const targetUrl = String(body.url || '').trim();
        if (!/^https?:\/\//i.test(targetUrl)) {
          return sendJson(res, 400, { ok: false, error: '유효한 http(s) URL을 입력하세요.' });
        }
        source.webContent = { url: targetUrl };
      } else {
        const content = String(body.content || '').trim();
        if (!content) return sendJson(res, 400, { ok: false, error: '텍스트 내용을 입력하세요.' });
        source.mimeType = body.mimeType === 'text/plain' ? 'text/plain' : 'text/markdown';
        source.textContent = { content };
      }
      const created = await callTool('create_source', { parent: `notebooks/${id}`, source });
      _cache.sources.delete(id);
      return sendJson(res, 201, { ok: true, source: created });
    }

    // Local file upload via official MCP upload_source
    const uploadMatch = p.match(/^\/api\/notebooks\/([^/]+)\/upload$/);
    if (uploadMatch && req.method === 'POST') {
      const id = decodeURIComponent(uploadMatch[1]);
      const body = await readBody(req, 28 * 1024 * 1024);
      const displayName = String(body.displayName || 'file').trim();
      const mimeType = String(body.mimeType || 'application/octet-stream').trim();
      const content = String(body.content || '').trim();
      if (!content) return sendJson(res, 400, { ok: false, error: '파일 데이터가 비어 있습니다.' });
      const uploaded = await callTool('upload_source', {
        parent: `notebooks/${id}`,
        displayName,
        mimeType,
        content,
      });
      _cache.sources.delete(id);
      return sendJson(res, 201, { ok: true, source: uploaded });
    }

    // Studio / Notes / Q&A via notebooklm-py
    if (p === '/api/studio/status' && req.method === 'GET') {
      const force = url.searchParams.get('force') === '1';
      const st = await studio.getStudioStatus({ force });
      return sendJson(res, 200, { ok: true, ...st });
    }
    if (p === '/api/studio/login' && req.method === 'POST') {
      const r = studio.launchStudioLogin();
      return sendJson(res, 200, r);
    }

    const studioListMatch = p.match(/^\/api\/notebooks\/([^/]+)\/studio$/);
    if (studioListMatch && req.method === 'GET') {
      const id = decodeURIComponent(studioListMatch[1]);
      const force = url.searchParams.get('force') === '1';
      const c = _cache.studio.get(id);
      if (!force && c && (Date.now() - c.at < 60_000)) return sendJson(res, 200, c.data);
      const [artRes, noteRes] = await Promise.allSettled([
        studio.listArtifacts(id),
        studio.listNotes(id),
      ]);
      const artOk = artRes.status === 'fulfilled';
      const noteOk = noteRes.status === 'fulfilled';
      const artifacts = artOk ? artRes.value : (c?.data?.artifacts || []);
      const notes = noteOk ? noteRes.value : (c?.data?.notes || []);
      const out = {
        ok: true,
        artifacts,
        notes,
        ...(artOk ? {} : { artifactsError: artRes.reason?.message || '결과물 조회 실패' }),
        ...(noteOk ? {} : { notesError: noteRes.reason?.message || '노트 조회 실패' }),
      };
      // Only cache when both succeeded (never poison cache with empty [] from a transient CLI failure)
      if (artOk && noteOk) _cache.studio.set(id, { at: Date.now(), data: { ok: true, artifacts, notes } });
      return sendJson(res, 200, out);
    }

    const genMatch = p.match(/^\/api\/notebooks\/([^/]+)\/generate$/);
    if (genMatch && req.method === 'POST') {
      const id = decodeURIComponent(genMatch[1]);
      const body = await readBody(req);
      const result = await studio.generateArtifact(
        id,
        String(body.type || ''),
        String(body.instructions || ''),
        body.options && typeof body.options === 'object' ? body.options : {}
      );
      _cache.studio.delete(id);
      return sendJson(res, 201, { ok: true, result });
    }

    const notesMatch = p.match(/^\/api\/notebooks\/([^/]+)\/notes$/);
    if (notesMatch && req.method === 'POST') {
      const id = decodeURIComponent(notesMatch[1]);
      const body = await readBody(req);
      const content = String(body.content || '').trim();
      if (!content) return sendJson(res, 400, { ok: false, error: '노트 내용을 입력하세요.' });
      const note = await studio.createNote(id, String(body.title || '').trim(), content);
      _cache.studio.delete(id);
      return sendJson(res, 201, { ok: true, note });
    }

    const noteGetMatch = p.match(/^\/api\/notebooks\/([^/]+)\/notes\/([^/]+)$/);
    if (noteGetMatch && req.method === 'GET') {
      const id = decodeURIComponent(noteGetMatch[1]);
      const noteId = decodeURIComponent(noteGetMatch[2]);
      const note = await studio.getNote(id, noteId);
      return sendJson(res, 200, { ok: true, note });
    }

    const artViewMatch = p.match(/^\/api\/notebooks\/([^/]+)\/artifacts\/([^/]+)\/view$/);
    if (artViewMatch && req.method === 'GET') {
      const id = decodeURIComponent(artViewMatch[1]);
      const artifactId = decodeURIComponent(artViewMatch[2]);
      const type = String(url.searchParams.get('type') || '');
      const dl = await studio.downloadArtifact(id, artifactId, type);
      const buf = fs.readFileSync(dl.filePath);
      const isDownload = url.searchParams.get('download') === '1';
      res.writeHead(200, {
        'Content-Type': dl.mime,
        'Cache-Control': 'private, max-age=300',
        ...(isDownload ? { 'Content-Disposition': `attachment; filename="artifact${dl.ext}"` } : {}),
      });
      res.end(buf);
      return;
    }

    const askMatch = p.match(/^\/api\/notebooks\/([^/]+)\/ask$/);
    if (askMatch && req.method === 'POST') {
      const id = decodeURIComponent(askMatch[1]);
      const body = await readBody(req);
      const question = String(body.question || '').trim();
      if (!question) return sendJson(res, 400, { ok: false, error: '질문을 입력하세요.' });
      const answer = await studio.askNotebook(id, question, { saveAsNote: !!body.saveAsNote });
      if(body.saveAsNote)_cache.studio.delete(id);
      return sendJson(res, 200, { ok: true, answer });
    }

    return sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err?.message || 'Internal error' });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Gemini Notebook app listening on http://127.0.0.1:${port}`);
});
