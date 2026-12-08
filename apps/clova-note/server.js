'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const {
  port,
  root,
  controlFile,
  configFile,
  clovaHome,
  defaultVaultOut,
  envFile,
  sessionFile,
} = require('./runtime');
const { version } = require('./app.json');

const WEB_DIR = path.join(__dirname, 'web');
const SCRIPTS_DIR = path.join(__dirname, 'scripts');
const IMPORT_SCRIPT = path.join(SCRIPTS_DIR, 'clova_import.py');
const LOGIN_SCRIPT = path.join(SCRIPTS_DIR, 'clova_login.py');
const HUB_CCD = path.resolve(__dirname, '..', '..', 'hub', 'ccd.js');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function readJsonSafe(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

function loadAppConfig() {
  const saved = readJsonSafe(configFile, {});
  const autoSyncMin = Math.max(0, Math.min(1440, Number(saved.autoSyncMin ?? process.env.CLOVA_NOTE_AUTO_SYNC_MIN ?? 0) || 0));
  const autoSummarizeOnSync = Boolean(saved.autoSummarizeOnSync ?? (process.env.CLOVA_NOTE_AUTO_SUMMARIZE === '1'));
  const summaryCli = ['codex', 'claude', 'agy'].includes(saved.summaryCli)
    ? saved.summaryCli
    : (['codex', 'claude', 'agy'].includes(process.env.CLOVA_NOTE_SUMMARY_CLI) ? process.env.CLOVA_NOTE_SUMMARY_CLI : 'codex');
  const vaultOut = path.resolve(String(saved.vaultOut || defaultVaultOut).trim() || defaultVaultOut);
  const pythonExe = String(saved.pythonExe || process.env.CLOVA_PYTHON || 'python').trim() || 'python';
  return { vaultOut, autoSyncMin, autoSummarizeOnSync, summaryCli, pythonExe };
}

function metaFileFor(vaultOut) {
  return path.join(vaultOut, '.clova-note-meta.json');
}

function loadNoteMetaMap(vaultOut) {
  const data = readJsonSafe(metaFileFor(vaultOut), {});
  return data && typeof data === 'object' ? data : {};
}

function saveNoteMeta(vaultOut, key, patch) {
  const map = loadNoteMetaMap(vaultOut);
  const cur = map[key] && typeof map[key] === 'object' ? map[key] : {};
  const next = { ...cur, ...patch, updatedAt: new Date().toISOString() };
  if (next.speakerMap && typeof next.speakerMap === 'object') {
    const cleaned = {};
    for (const [k, v] of Object.entries(next.speakerMap)) {
      const val = String(v || '').trim();
      if (val) cleaned[String(k)] = val;
    }
    next.speakerMap = cleaned;
  }
  map[key] = next;
  writeJsonAtomic(metaFileFor(vaultOut), map);
  return next;
}

function getNoteMetaEntry(metaMap, noteId, filename) {
  return (noteId && metaMap[noteId]) || metaMap[filename] || {};
}

function getHubConnection() {
  const base = String(process.env.CCD_BASE || `http://127.0.0.1:${process.env.ACH_HOOK_PORT || 7777}`).replace(/\/+$/, '');
  const tokenCandidates = [
    path.join(path.dirname(HUB_CCD), '.token'),
    path.join(process.env.USERPROFILE || process.env.HOME || '', '.agent-cli-hub', '.token'),
  ];
  let token = process.env.CCD_TOKEN || '';
  if (!token) {
    for (const tf of tokenCandidates) {
      if (fs.existsSync(tf)) {
        try { token = fs.readFileSync(tf, 'utf8').trim(); if (token) break; } catch {}
      }
    }
  }
  return { base, token };
}

async function callHubApi(apiPath, { method = 'GET', body } = {}) {
  const { base, token } = getHubConnection();
  const headers = {};
  if (token) headers['x-token'] = token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${base}${apiPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Hub API 오류 (${res.status})`);
  return data;
}

function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  try {
    const raw = fs.readFileSync(file, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#') || !t.includes('=')) continue;
      const idx = t.indexOf('=');
      const k = t.slice(0, idx).trim();
      let v = t.slice(idx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (k) out[k] = v;
    }
  } catch {}
  return out;
}

function upsertEnvFile(file, patch) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const cur = parseEnvFile(file);
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v === null || v === '') delete cur[k];
    else cur[k] = String(v);
  }
  const lines = [
    '# Clova Note Vault credentials & paths (stored outside git repo)',
    ...Object.entries(cur).map(([k, v]) => `${k}=${/[\s#"'`]/.test(v) ? JSON.stringify(v) : v}`),
    '',
  ];
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, lines.join('\n'), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
}

function buildPyEnv(cfg) {
  return {
    ...process.env,
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8',
    CLOVANOTE_HOME: clovaHome,
    CLOVANOTE_OUT: cfg.vaultOut,
    CLOVANOTE_ENV: envFile,
  };
}

function runPython(args, { cfg, timeoutMs = 120000, visible = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cfg.pythonExe, ['-X', 'utf8', ...args], {
      cwd: __dirname,
      env: buildPyEnv(cfg),
      windowsHide: !visible,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch {}
    }, timeoutMs);
    child.stdout.on('data', (c) => { stdout += c.toString('utf8'); });
    child.stderr.on('data', (c) => { stderr += c.toString('utf8'); });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, code: -1, stdout, stderr: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        ok: !timedOut && code === 0,
        code: timedOut ? -2 : (code ?? -1),
        stdout,
        stderr: timedOut ? `시간 초과 (${Math.round(timeoutMs / 1000)}초)` : stderr,
      });
    });
  });
}

let cachedPlaywright = null;
async function checkPlaywright(cfg) {
  if (cachedPlaywright && Date.now() - cachedPlaywright.at < 60000) return cachedPlaywright.ok;
  const r = await runPython(['-c', 'import playwright; print("OK")'], { cfg, timeoutMs: 8000 });
  const ok = r.ok && r.stdout.includes('OK');
  cachedPlaywright = { at: Date.now(), ok };
  return ok;
}

function parseFrontmatter(md) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(String(md || ''));
  if (!m) return { meta: {}, body: String(md || '') };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const k = line.slice(0, idx).trim();
    let v = line.slice(idx + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      try { v = JSON.parse(v); } catch { v = v.slice(1, -1); }
    } else if (v.startsWith('[') && v.endsWith(']')) {
      try { v = JSON.parse(v); } catch {}
    }
    meta[k] = v;
  }
  return { meta, body: m[2] };
}

function parseTranscriptBody(body) {
  const segments = [];
  let speaker = '';
  let title = '';
  for (const rawLine of String(body || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (!title && line.startsWith('# ')) { title = line.slice(2).trim(); continue; }
    const sp = /^\*\*화자\s+(.+?)\*\*$/.exec(line);
    if (sp) { speaker = sp[1].trim(); continue; }
    const seg = /^-\s+`([0-9:]+)`\s+(.+)$/.exec(line);
    if (seg) {
      segments.push({ speaker, clock: seg[1], text: seg[2] });
    }
  }
  return { title, segments };
}

function safeNotePath(vaultOut, filename) {
  const clean = path.basename(String(filename || '').trim());
  if (!clean || !clean.endsWith('.md') || clean.endsWith('.summary.md') || clean.startsWith('.')) return null;
  const full = path.resolve(vaultOut, clean);
  if (path.dirname(full).toLowerCase() !== path.resolve(vaultOut).toLowerCase()) return null;
  return full;
}

function summaryPathFor(notePath) {
  return notePath.replace(/\.md$/i, '.summary.md');
}

function listLocalNotes(vaultOut) {
  if (!fs.existsSync(vaultOut)) return [];
  const syncState = readJsonSafe(path.join(vaultOut, '.clova-sync-state.json'), {});
  const metaMap = loadNoteMetaMap(vaultOut);
  const ents = fs.readdirSync(vaultOut, { withFileTypes: true });
  const notes = [];
  for (const e of ents) {
    if (!e.isFile() || !e.name.endsWith('.md') || e.name.endsWith('.summary.md') || e.name.startsWith('.')) continue;
    const full = path.join(vaultOut, e.name);
    let st;
    try { st = fs.statSync(full); } catch { continue; }
    let raw = '';
    try { raw = fs.readFileSync(full, 'utf8'); } catch { continue; }
    const { meta, body } = parseFrontmatter(raw);
    const parsed = parseTranscriptBody(body);
    const noteId = String(meta.noteId || meta.clova_note_id || meta.note_id || meta.id || '');
    const customMeta = getNoteMetaEntry(metaMap, noteId, e.name);
    const tracked = noteId && syncState[noteId];
    const currentHash = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
    const edited = Boolean(tracked?.note_sha256 && tracked.note_sha256 !== currentHash);
    const speakers = [...new Set(parsed.segments.map((s) => s.speaker).filter(Boolean))];
    const speakerMap = customMeta.speakerMap && typeof customMeta.speakerMap === 'object' ? customMeta.speakerMap : {};
    const sumPath = summaryPathFor(full);
    notes.push({
      filename: e.name,
      path: full,
      id: noteId,
      title: String(customMeta.title || meta.title || parsed.title || e.name.replace(/\.md$/i, '')),
      date: String(meta.date || meta.created || '').slice(0, 10),
      duration: String(meta.duration || ''),
      keywords: Array.isArray(meta.keywords) ? meta.keywords : [],
      speakers,
      speakerMap,
      segmentCount: parsed.segments.length,
      preview: parsed.segments.slice(0, 2).map((s) => s.text).join(' ').slice(0, 140),
      hasSummary: fs.existsSync(sumPath),
      edited,
      size: st.size,
      mtimeMs: st.mtimeMs,
    });
  }
  notes.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.mtimeMs - a.mtimeMs);
  return notes;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > 1024 * 1024) { req.destroy(); reject(new Error('요청 본문이 너무 큽니다.')); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new Error('잘못된 JSON 형식입니다.')); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, code, data) {
  const buf = Buffer.from(JSON.stringify(data), 'utf8');
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': buf.length });
  res.end(buf);
}

const runtimeState = {
  syncing: false,
  authRunning: false,
  summarizing: new Set(),
  batchSummary: { running: false, total: 0, done: 0, failed: 0, current: '' },
  lastSyncAt: null,
  lastSyncResult: null,
  lastSyncError: '',
  logs: [],
};

function addLog(tag, message, level = 'info') {
  runtimeState.logs.unshift({
    at: new Date().toISOString(),
    level,
    tag,
    message: String(message || '').slice(0, 500),
  });
  if (runtimeState.logs.length > 60) runtimeState.logs.length = 60;
}

async function runSyncOnce(args, cfg) {
  let r = await runPython(args, { cfg, timeoutMs: 240000 });
  // If session expired (401) and credentials exist, try 1 auto-relogin then retry
  if (!r.ok && /401|세션 만료|SessionExpired/i.test(r.stderr + '\n' + r.stdout)) {
    const env = parseEnvFile(envFile);
    if (env.NAVER_ID && env.NAVER_PW) {
      addLog('auth', '세션 만료 감지 → 자동 재로그인(--auto) 시도', 'warn');
      const relogin = await runPython([LOGIN_SCRIPT, '--auto'], { cfg, timeoutMs: 90000 });
      if (relogin.ok) {
        addLog('auth', '자동 재로그인 성공', 'info');
        r = await runPython(args, { cfg, timeoutMs: 240000 });
      } else {
        addLog('auth', `자동 재로그인 실패: ${(relogin.stderr || relogin.stdout || '').trim().slice(0, 200)}`, 'error');
      }
    }
  }
  return r;
}

async function runSync({ all = false, limit = 10, noteId = '', noteIds = [], force = false } = {}) {
  if (runtimeState.syncing) return { ok: false, error: '이미 동기화가 진행 중입니다.' };
  runtimeState.syncing = true;
  runtimeState.lastSyncError = '';
  const cfg = loadAppConfig();
  const targetIds = Array.isArray(noteIds) ? noteIds.map((x) => String(x || '').trim()).filter(Boolean) : [];
  addLog('sync', targetIds.length ? `선택 동기화 시작 (${targetIds.length}건)` : (noteId ? `단일 동기화 시작 (${noteId})` : `동기화 시작 (${all ? '전체' : `최근 ${limit}건`})`));
  try {
    let results = [];
    if (targetIds.length) {
      for (const id of targetIds) {
        const args = [IMPORT_SCRIPT, 'import', '--json', '--note-id', id];
        if (force) args.push('--force');
        const r = await runSyncOnce(args, cfg);
        if (!r.ok) {
          const errMsg = (r.stderr || r.stdout || `동기화 실패 (exit ${r.code})`).trim().slice(0, 400);
          runtimeState.lastSyncError = errMsg;
          addLog('sync', `선택 동기화 실패 (${id}): ${errMsg}`, 'error');
          return { ok: false, error: errMsg, needsLogin: /세션 없음|401|세션 만료|login\.py/i.test(errMsg) };
        }
        try {
          const line = r.stdout.trim().split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{'));
          if (line) {
            const parsed = JSON.parse(line);
            if (Array.isArray(parsed.results)) results.push(...parsed.results);
          }
        } catch {}
      }
    } else {
      const args = [IMPORT_SCRIPT, 'import', '--json'];
      if (noteId) args.push('--note-id', noteId);
      else if (all) args.push('--all');
      else args.push('--limit', String(Math.max(1, Math.min(200, Number(limit) || 10))));
      if (force) args.push('--force');
      const r = await runSyncOnce(args, cfg);
      if (!r.ok) {
        const errMsg = (r.stderr || r.stdout || `동기화 실패 (exit ${r.code})`).trim().slice(0, 400);
        runtimeState.lastSyncError = errMsg;
        addLog('sync', `동기화 실패: ${errMsg}`, 'error');
        return { ok: false, error: errMsg, needsLogin: /세션 없음|401|세션 만료|login\.py/i.test(errMsg) };
      }
      try {
        const line = r.stdout.trim().split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{'));
        if (line) {
          const parsed = JSON.parse(line);
          if (Array.isArray(parsed.results)) results = parsed.results;
        }
      } catch {}
    }

    const savedFiles = results.filter((x) => x.status === 'saved' && x.path).map((x) => x.path);
    addLog('sync', `동기화 완료 · 총 ${results.length}건 (저장 ${savedFiles.length}건)`);
    runtimeState.lastSyncAt = new Date().toISOString();
    runtimeState.lastSyncResult = { ok: true, results };

    if (cfg.autoSummarizeOnSync && savedFiles.length) {
      addLog('summary', `신규 노트 ${savedFiles.length}건 자동 AI 요약 시작 (${cfg.summaryCli})`);
      for (const filePath of savedFiles) {
        const baseName = path.basename(filePath);
        if (fs.existsSync(summaryPathFor(filePath)) || runtimeState.summarizing.has(baseName)) continue;
        runtimeState.summarizing.add(baseName);
        try {
          await runSummary(filePath, cfg.summaryCli);
          addLog('summary', `자동 요약 완료: ${baseName}`);
        } catch (err) {
          addLog('summary', `자동 요약 실패 (${baseName}): ${err.message}`, 'error');
        } finally {
          runtimeState.summarizing.delete(baseName);
        }
      }
    }
    return { ok: true, results, syncedAt: runtimeState.lastSyncAt };
  } finally {
    runtimeState.syncing = false;
  }
}

async function runSummary(notePath, cliChoice) {
  const raw = fs.readFileSync(notePath, 'utf8');
  const { meta, body } = parseFrontmatter(raw);
  const cfg = loadAppConfig();
  const metaMap = loadNoteMetaMap(cfg.vaultOut);
  const noteId = String(meta.noteId || meta.clova_note_id || meta.note_id || meta.id || '');
  const customMeta = getNoteMetaEntry(metaMap, noteId, path.basename(notePath));
  const title = String(customMeta.title || meta.title || path.basename(notePath, '.md'));
  const date = String(meta.date || '').slice(0, 10);
  const speakerMap = customMeta.speakerMap && typeof customMeta.speakerMap === 'object' ? customMeta.speakerMap : {};
  let mappedBody = body.trim();
  const speakerEntries = Object.entries(speakerMap).filter(([, name]) => name);
  if (speakerEntries.length) {
    for (const [id, name] of speakerEntries) {
      mappedBody = mappedBody.replace(new RegExp(`\\*\\*화자\\s+${id.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}\\*\\*`, 'g'), `**${name}**`);
    }
  }
  const excerpt = mappedBody.slice(0, 14000);
  const prompt = [
    '아래는 네이버 클로바노트 회의/통화 전사 기록입니다.',
    '한국어 Markdown으로 간결하고 실무적으로 요약해 주세요.',
    '형식:',
    '## 한 줄 요약',
    '## 핵심 논의 사항 (화자 관점 포함)',
    '## 결정 사항',
    '## 할 일 / 후속 조치 (담당자·일정이 언급된 경우 함께 표기)',
    '',
    `[제목] ${title}${date ? ` (${date})` : ''}`,
    speakerEntries.length ? `[화자] ${speakerEntries.map(([id, name]) => `화자 ${id} = ${name}`).join(', ')}` : '',
    '',
    excerpt,
  ].filter((x, idx, arr) => x !== '' || (idx > 0 && arr[idx - 1] !== '')).join('\n');

  const cli = ['codex', 'claude', 'agy'].includes(cliChoice) ? cliChoice : 'codex';
  if (!fs.existsSync(HUB_CCD)) throw new Error('Hub ccd.js를 찾을 수 없습니다.');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [HUB_CCD, 'ask', cli, prompt], {
      cwd: path.dirname(notePath),
      env: { ...process.env, PYTHONUTF8: '1' },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => { try { child.kill(); } catch {} reject(new Error('AI 요약 시간 초과 (180초)')); }, 180000);
    child.stdout.on('data', (c) => { stdout += c.toString('utf8'); });
    child.stderr.on('data', (c) => { stderr += c.toString('utf8'); });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      const text = stdout.trim();
      if (code !== 0 || !text) return reject(new Error((stderr || text || `AI 요약 실패 (exit ${code})`).trim().slice(0, 300)));
      const outPath = summaryPathFor(notePath);
      const header = `---\nsource_note: ${JSON.stringify(path.basename(notePath))}\nsummarized_by: ${JSON.stringify(cli)}\nsummarized_at: ${JSON.stringify(new Date().toISOString())}\n---\n\n`;
      fs.writeFileSync(outPath, header + text + '\n', 'utf8');
      resolve({ path: outPath, cli, summary: text, summarizedAt: new Date().toISOString() });
    });
  });
}

let autoSyncTimer = null;
function scheduleAutoSync() {
  if (autoSyncTimer) { clearInterval(autoSyncTimer); autoSyncTimer = null; }
  const cfg = loadAppConfig();
  if (!cfg.autoSyncMin) return;
  autoSyncTimer = setInterval(() => {
    if (!fs.existsSync(sessionFile) || runtimeState.syncing || runtimeState.authRunning) return;
    void runSync({ limit: 10 });
  }, cfg.autoSyncMin * 60 * 1000);
  autoSyncTimer.unref?.();
}

fs.mkdirSync(root, { recursive: true });
const controlToken = crypto.randomBytes(24).toString('hex');
fs.writeFileSync(controlFile, controlToken, { encoding: 'utf8', mode: 0o600 });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
  const p = url.pathname;
  try {
    if (p === '/health') {
      const cfg = loadAppConfig();
      const env = parseEnvFile(envFile);
      return sendJson(res, 200, {
        ok: true,
        app: 'clova-note',
        version,
        port,
        vaultOut: cfg.vaultOut,
        hasSession: fs.existsSync(sessionFile),
        hasCredentials: Boolean(env.NAVER_ID && env.NAVER_PW),
      });
    }
    if (p === '/internal/stop' && req.method === 'POST') {
      if (req.headers['x-clova-note-control'] !== controlToken) return sendJson(res, 403, { error: 'forbidden' });
      sendJson(res, 200, { ok: true });
      setTimeout(() => process.exit(0), 50);
      return;
    }
    if (p === '/api/status' && req.method === 'GET') {
      const cfg = loadAppConfig();
      const env = parseEnvFile(envFile);
      const hasSession = fs.existsSync(sessionFile);
      let sessionUpdatedAt = null;
      if (hasSession) { try { sessionUpdatedAt = new Date(fs.statSync(sessionFile).mtimeMs).toISOString(); } catch {} }
      const playwrightReady = await checkPlaywright(cfg);
      const localNotes = listLocalNotes(cfg.vaultOut);
      return sendJson(res, 200, {
        ok: true,
        version,
        platform: process.platform,
        hasSession,
        sessionUpdatedAt,
        hasCredentials: Boolean(env.NAVER_ID && env.NAVER_PW),
        naverIdMasked: env.NAVER_ID ? `${env.NAVER_ID.slice(0, 2)}***` : '',
        playwrightReady,
        clovaHome,
        envFile,
        vaultOut: cfg.vaultOut,
        autoSyncMin: cfg.autoSyncMin,
        autoSummarizeOnSync: cfg.autoSummarizeOnSync,
        summaryCli: cfg.summaryCli,
        pythonExe: cfg.pythonExe,
        syncing: runtimeState.syncing,
        authRunning: runtimeState.authRunning,
        batchSummary: runtimeState.batchSummary,
        lastSyncAt: runtimeState.lastSyncAt,
        lastSyncError: runtimeState.lastSyncError,
        localNoteCount: localNotes.length,
        unsummarizedCount: localNotes.filter((n) => !n.hasSummary).length,
        recentLogs: runtimeState.logs.slice(0, 20),
      });
    }
    if (p === '/api/config' && req.method === 'POST') {
      const b = await readJsonBody(req);
      const cur = loadAppConfig();
      const next = {
        vaultOut: typeof b.vaultOut === 'string' && b.vaultOut.trim() ? path.resolve(b.vaultOut.trim()) : cur.vaultOut,
        autoSyncMin: b.autoSyncMin !== undefined ? Math.max(0, Math.min(1440, Number(b.autoSyncMin) || 0)) : cur.autoSyncMin,
        autoSummarizeOnSync: b.autoSummarizeOnSync !== undefined ? Boolean(b.autoSummarizeOnSync) : cur.autoSummarizeOnSync,
        summaryCli: ['codex', 'claude', 'agy'].includes(b.summaryCli) ? b.summaryCli : cur.summaryCli,
        pythonExe: typeof b.pythonExe === 'string' && b.pythonExe.trim() ? b.pythonExe.trim() : cur.pythonExe,
      };
      writeJsonAtomic(configFile, next);
      const envPatch = { CLOVANOTE_OUT: next.vaultOut };
      if (typeof b.naverId === 'string' && b.naverId.trim()) envPatch.NAVER_ID = b.naverId.trim();
      if (typeof b.naverPw === 'string' && b.naverPw.trim()) envPatch.NAVER_PW = b.naverPw.trim();
      upsertEnvFile(envFile, envPatch);
      cachedPlaywright = null;
      scheduleAutoSync();
      return sendJson(res, 200, { ok: true, config: next });
    }
    if ((p === '/api/auth/seed' || p === '/api/auth/auto') && req.method === 'POST') {
      if (runtimeState.authRunning) return sendJson(res, 409, { ok: false, error: '로그인 절차가 이미 실행 중입니다.' });
      const cfg = loadAppConfig();
      const isSeed = p === '/api/auth/seed';
      runtimeState.authRunning = true;
      try {
        const r = await runPython([LOGIN_SCRIPT, isSeed ? '--seed' : '--auto'], {
          cfg,
          timeoutMs: isSeed ? 300000 : 90000,
          visible: isSeed,
        });
        if (!r.ok) {
          return sendJson(res, 400, { ok: false, error: (r.stderr || r.stdout || `로그인 실패 (exit ${r.code})`).trim().slice(0, 500) });
        }
        return sendJson(res, 200, { ok: true, hasSession: fs.existsSync(sessionFile), message: (r.stdout || '로그인 완료').trim().slice(0, 300) });
      } finally {
        runtimeState.authRunning = false;
      }
    }
    if (p === '/api/notes' && req.method === 'GET') {
      const cfg = loadAppConfig();
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
      let notes = listLocalNotes(cfg.vaultOut);
      if (q) {
        notes = notes.filter((n) =>
          n.title.toLowerCase().includes(q)
          || n.preview.toLowerCase().includes(q)
          || n.keywords.some((k) => String(k).toLowerCase().includes(q))
          || Object.values(n.speakerMap || {}).some((name) => String(name).toLowerCase().includes(q))
          || n.date.includes(q)
        );
      }
      return sendJson(res, 200, { ok: true, vaultOut: cfg.vaultOut, notes });
    }
    if (p === '/api/notes/remote' && req.method === 'GET') {
      const cfg = loadAppConfig();
      const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') || 30) || 30));
      const r = await runPython([IMPORT_SCRIPT, 'list', '--limit', String(limit), '--json'], { cfg, timeoutMs: 60000 });
      if (!r.ok) {
        return sendJson(res, 400, { ok: false, error: (r.stderr || r.stdout || '원격 목록 조회 실패').trim().slice(0, 400) });
      }
      try {
        const line = r.stdout.trim().split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{'));
        const data = JSON.parse(line || '{"ok":true,"notes":[]}');
        const localById = new Map(listLocalNotes(cfg.vaultOut).filter((n) => n.id).map((n) => [n.id, n.filename]));
        const notes = Array.isArray(data.notes) ? data.notes.map((n) => ({
          ...n,
          synced: localById.has(String(n.id || '')),
          localFilename: localById.get(String(n.id || '')) || '',
        })) : [];
        return sendJson(res, 200, { ...data, notes });
      } catch {
        return sendJson(res, 500, { ok: false, error: '원격 목록 응답을 해석하지 못했습니다.' });
      }
    }
    if (p === '/api/sync' && req.method === 'POST') {
      const b = await readJsonBody(req);
      const out = await runSync({
        all: Boolean(b.all),
        limit: b.limit,
        noteId: b.noteId || '',
        noteIds: Array.isArray(b.noteIds) ? b.noteIds : [],
        force: Boolean(b.force),
      });
      return sendJson(res, out.ok ? 200 : 400, out);
    }
    if (p === '/api/note' && req.method === 'GET') {
      const cfg = loadAppConfig();
      const file = safeNotePath(cfg.vaultOut, url.searchParams.get('file'));
      if (!file || !fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: '노트 파일을 찾을 수 없습니다.' });
      const raw = fs.readFileSync(file, 'utf8');
      const { meta, body } = parseFrontmatter(raw);
      const parsed = parseTranscriptBody(body);
      const noteId = String(meta.noteId || meta.clova_note_id || meta.note_id || meta.id || '');
      const metaMap = loadNoteMetaMap(cfg.vaultOut);
      const customMeta = getNoteMetaEntry(metaMap, noteId, path.basename(file));
      const sumFile = summaryPathFor(file);
      let summary = null;
      if (fs.existsSync(sumFile)) {
        const sRaw = fs.readFileSync(sumFile, 'utf8');
        const sParsed = parseFrontmatter(sRaw);
        summary = { path: sumFile, meta: sParsed.meta, markdown: sParsed.body.trim() };
      }
      return sendJson(res, 200, {
        ok: true,
        id: noteId,
        filename: path.basename(file),
        path: file,
        meta,
        rawTitle: String(meta.title || parsed.title || path.basename(file, '.md')),
        title: String(customMeta.title || meta.title || parsed.title || path.basename(file, '.md')),
        speakerMap: customMeta.speakerMap && typeof customMeta.speakerMap === 'object' ? customMeta.speakerMap : {},
        segments: parsed.segments,
        markdown: raw,
        summary,
        summarizing: runtimeState.summarizing.has(path.basename(file)),
      });
    }
    if (p === '/api/note/meta' && req.method === 'POST') {
      const cfg = loadAppConfig();
      const b = await readJsonBody(req);
      const file = safeNotePath(cfg.vaultOut, b.file);
      if (!file || !fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: '노트 파일을 찾을 수 없습니다.' });
      const raw = fs.readFileSync(file, 'utf8');
      const { meta } = parseFrontmatter(raw);
      const noteId = String(meta.noteId || meta.clova_note_id || meta.note_id || meta.id || '');
      const key = noteId || path.basename(file);
      const patch = {};
      if (typeof b.title === 'string') patch.title = b.title.trim();
      if (b.speakerMap && typeof b.speakerMap === 'object') patch.speakerMap = b.speakerMap;
      const saved = saveNoteMeta(cfg.vaultOut, key, patch);
      addLog('meta', `노트 메타 저장: ${path.basename(file)}`);
      return sendJson(res, 200, { ok: true, key, meta: saved });
    }
    if (p === '/api/note/summarize' && req.method === 'POST') {
      const cfg = loadAppConfig();
      const b = await readJsonBody(req);
      const file = safeNotePath(cfg.vaultOut, b.file);
      if (!file || !fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: '노트 파일을 찾을 수 없습니다.' });
      const key = path.basename(file);
      if (runtimeState.summarizing.has(key)) return sendJson(res, 409, { ok: false, error: '이미 AI 요약을 생성 중입니다.' });
      runtimeState.summarizing.add(key);
      try {
        const cli = b.cli || cfg.summaryCli;
        addLog('summary', `AI 요약 시작 (${key} · ${cli})`);
        const resSum = await runSummary(file, cli);
        addLog('summary', `AI 요약 완료 (${key})`);
        return sendJson(res, 200, { ok: true, ...resSum });
      } catch (err) {
        addLog('summary', `AI 요약 실패 (${key}): ${err.message}`, 'error');
        throw err;
      } finally {
        runtimeState.summarizing.delete(key);
      }
    }
    if (p === '/api/notes/summarize-batch' && req.method === 'POST') {
      if (runtimeState.batchSummary.running) {
        return sendJson(res, 409, { ok: false, error: '이미 일괄 AI 요약이 진행 중입니다.' });
      }
      const cfg = loadAppConfig();
      const b = await readJsonBody(req);
      const cli = ['codex', 'claude', 'agy'].includes(b.cli) ? b.cli : cfg.summaryCli;
      const maxCount = Math.max(1, Math.min(30, Number(b.limit || 10) || 10));
      const targets = listLocalNotes(cfg.vaultOut).filter((n) => !n.hasSummary).slice(0, maxCount);
      if (!targets.length) return sendJson(res, 200, { ok: true, started: false, total: 0, message: '미요약 노트가 없습니다.' });

      runtimeState.batchSummary = { running: true, total: targets.length, done: 0, failed: 0, current: targets[0].filename };
      addLog('summary', `일괄 AI 요약 시작 (${targets.length}건 · ${cli})`);
      void (async () => {
        try {
          for (const n of targets) {
            runtimeState.batchSummary.current = n.filename;
            if (runtimeState.summarizing.has(n.filename)) continue;
            runtimeState.summarizing.add(n.filename);
            try {
              await runSummary(n.path, cli);
              runtimeState.batchSummary.done += 1;
              addLog('summary', `일괄 요약 완료: ${n.filename}`);
            } catch (err) {
              runtimeState.batchSummary.failed += 1;
              addLog('summary', `일괄 요약 실패 (${n.filename}): ${err.message}`, 'error');
            } finally {
              runtimeState.summarizing.delete(n.filename);
            }
          }
        } finally {
          runtimeState.batchSummary = { ...runtimeState.batchSummary, running: false, current: '' };
          addLog('summary', `일괄 AI 요약 종료 (성공 ${runtimeState.batchSummary.done} / 실패 ${runtimeState.batchSummary.failed})`);
        }
      })();
      return sendJson(res, 200, { ok: true, started: true, total: targets.length, cli });
    }
    if (p === '/api/hub/sessions' && req.method === 'GET') {
      try {
        const ov = await callHubApi('/api/overview');
        const terms = Array.isArray(ov.terms) ? ov.terms : [];
        return sendJson(res, 200, {
          ok: true,
          hubAvailable: true,
          sessions: terms.map((t) => ({
            id: t.id,
            title: t.title || t.sessionTitle || `세션 t:${t.id}`,
            kind: t.kind || '',
            cwd: t.cwd || '',
            busy: Boolean(t.busy),
          })),
        });
      } catch (err) {
        return sendJson(res, 200, { ok: true, hubAvailable: false, sessions: [], error: err.message });
      }
    }
    if (p === '/api/hub/send' && req.method === 'POST') {
      const cfg = loadAppConfig();
      const b = await readJsonBody(req);
      const file = safeNotePath(cfg.vaultOut, b.file);
      if (!file || !fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: '노트 파일을 찾을 수 없습니다.' });

      const raw = fs.readFileSync(file, 'utf8');
      const { meta } = parseFrontmatter(raw);
      const noteId = String(meta.noteId || meta.clova_note_id || meta.note_id || meta.id || '');
      const customMeta = getNoteMetaEntry(loadNoteMetaMap(cfg.vaultOut), noteId, path.basename(file));
      const title = String(customMeta.title || meta.title || path.basename(file, '.md'));
      const sumFile = summaryPathFor(file);
      const mode = b.mode === 'summary' && fs.existsSync(sumFile) ? 'summary' : 'transcript';
      const targetPath = mode === 'summary' ? sumFile : file;
      const userPrompt = String(b.instruction || '').trim() || '아래 클로바노트 기록을 검토하고 후속 작업이나 핵심 정리를 진행해 주세요.';
      const text = `${userPrompt}\n\n[클로바노트: ${title}]\n파일: ${targetPath}`;

      if (b.termId) {
        await callHubApi('/api/term/send', { method: 'POST', body: { id: Number(b.termId), text, submit: true } });
        addLog('hub', `Hub 세션 t:${b.termId}로 ${mode === 'summary' ? 'AI 요약' : '전사본'} 전달 (${title})`);
        return sendJson(res, 200, { ok: true, mode, termId: Number(b.termId) });
      }
      const kind = ['codex', 'claude', 'agy'].includes(b.newKind) ? b.newKind : cfg.summaryCli;
      const created = await callHubApi('/api/term/new', {
        method: 'POST',
        body: { kind, cwd: cfg.vaultOut, prompt: text, submit: true },
      });
      const newId = created?.id || created?.term?.id || null;
      addLog('hub', `새 Hub 세션(${kind}${newId ? ` t:${newId}` : ''})으로 전달 (${title})`);
      return sendJson(res, 200, { ok: true, mode, termId: newId, created: true });
    }
    if (p === '/api/logs' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, logs: runtimeState.logs });
    }
    if (p === '/api/open-vault' && req.method === 'POST') {
      const cfg = loadAppConfig();
      fs.mkdirSync(cfg.vaultOut, { recursive: true });
      if (process.platform === 'win32') {
        execFile('explorer.exe', [cfg.vaultOut], { windowsHide: true }, () => {});
      }
      return sendJson(res, 200, { ok: true, path: cfg.vaultOut });
    }
    // Static files
    const rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
    const target = path.resolve(WEB_DIR, rel);
    if (!target.startsWith(WEB_DIR) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(target).pipe(res);
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err?.message || '서버 오류' });
  }
});

scheduleAutoSync();
server.listen(port, '127.0.0.1', () => {
  console.log(`[clova-note] listening on http://127.0.0.1:${port}`);
});
