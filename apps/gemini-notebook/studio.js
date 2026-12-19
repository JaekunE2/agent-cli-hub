'use strict';
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { root } = require('./runtime');

const DOWNLOAD_DIR = path.join(root, 'downloads');
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

function findNotebooklmBin() {
  const candidates = [
    path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'notebooklm.exe' : 'notebooklm'),
    process.platform === 'win32' ? 'notebooklm.exe' : 'notebooklm',
  ];
  for (const c of candidates) {
    if (path.isAbsolute(c) && fs.existsSync(c)) return c;
  }
  return candidates[candidates.length - 1];
}

// Serialize notebooklm-py invocations so concurrent processes never clash on .storage_state.json.rotate.lock
let _cliChain = Promise.resolve();

function execCliRaw(args, { timeoutMs = 45000 } = {}) {
  return new Promise((resolve, reject) => {
    const bin = findNotebooklmBin();
    execFile(bin, args, {
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    }, (err, stdout, stderr) => {
      if (err) {
        const msg = (stderr || stdout || err.message || 'notebooklm CLI error').trim();
        const e = new Error(msg.slice(0, 600));
        e.code = err.code;
        return reject(e);
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function runCli(args, { timeoutMs = 45000, allowRefresh = true } = {}) {
  const run = async () => {
    try {
      return await execCliRaw(args, { timeoutMs });
    } catch (err) {
      const isAuthErr = /AUTH_ERROR|Authentication expired|notebooklm login/i.test(String(err.message || ''));
      const isAuthCmd = args[0] === 'auth' || args[0] === '--version';
      if (allowRefresh && isAuthErr && !isAuthCmd) {
        try {
          await execCliRaw(['auth', 'refresh'], { timeoutMs: 25000 });
          return await execCliRaw(args, { timeoutMs });
        } catch {}
      }
      throw err;
    }
  };
  const next = _cliChain.then(run, run);
  _cliChain = next.catch(() => {});
  return next;
}

function parseJsonLoose(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  try { return JSON.parse(s); } catch {}
  const idxObj = s.indexOf('{');
  const idxArr = s.indexOf('[');
  const start = idxObj === -1 ? idxArr : idxArr === -1 ? idxObj : Math.min(idxObj, idxArr);
  if (start >= 0) {
    try { return JSON.parse(s.slice(start)); } catch {}
  }
  return { raw: s };
}

let _studioStatusCache = { at: 0, data: null };
function markStudioLoggedIn() {
  _studioStatusCache = { at: Date.now(), data: { installed: true, loggedIn: true } };
}
async function getStudioStatus({ force = false } = {}) {
  const ttl = _studioStatusCache.data?.loggedIn ? 300_000 : 5_000;
  if (!force && _studioStatusCache.data && (Date.now() - _studioStatusCache.at < ttl)) {
    return _studioStatusCache.data;
  }
  const bin = findNotebooklmBin();
  let installed = false;
  try {
    await runCli(['--version'], { timeoutMs: 8000 });
    installed = true;
  } catch {
    const out = { installed: false, loggedIn: false, bin };
    _studioStatusCache = { at: Date.now(), data: out };
    return out;
  }
  try {
    const { stdout } = await runCli(['auth', 'check', '--json'], { timeoutMs: 20000 });
    const data = parseJsonLoose(stdout) || {};
    const ok = Boolean(data.authenticated || data.valid || data.ok || data.status === 'ok' || (data.checks?.storage_exists && data.checks?.cookies_valid));
    const out = { installed: true, loggedIn: ok, detail: data };
    _studioStatusCache = { at: Date.now(), data: out };
    return out;
  } catch (err) {
    const storagePaths = [
      path.join(os.homedir(), '.notebooklm', 'storage_state.json'),
      path.join(os.homedir(), '.notebooklm', 'profiles', 'default', 'storage_state.json'),
    ];
    const hasFile = storagePaths.some((p) => fs.existsSync(p));
    const out = { installed, loggedIn: false, hasStorageFile: hasFile, error: err.message };
    _studioStatusCache = { at: Date.now(), data: out };
    return out;
  }
}

let loginProc = null;
function launchStudioLogin() {
  _studioStatusCache = { at: 0, data: null };
  if (loginProc && !loginProc.killed && loginProc.exitCode === null) {
    return { ok: true, alreadyRunning: true };
  }
  const bin = findNotebooklmBin();
  const child = spawn(bin, ['login'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
    env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
  });
  child.unref();
  loginProc = child;
  child.on('exit', () => { if (loginProc === child) loginProc = null; });
  return { ok: true, started: true };
}

async function listArtifacts(notebookId) {
  const { stdout } = await runCli(['artifact', 'list', '-n', notebookId, '--json'], { timeoutMs: 30000 });
  markStudioLoggedIn();
  const data = parseJsonLoose(stdout);
  if (Array.isArray(data)) return data;
  return data?.artifacts || data?.items || [];
}

async function listNotes(notebookId) {
  const { stdout } = await runCli(['note', 'list', '-n', notebookId, '--json'], { timeoutMs: 30000 });
  markStudioLoggedIn();
  const data = parseJsonLoose(stdout);
  if (Array.isArray(data)) return data;
  return data?.notes || data?.items || [];
}

async function getNote(notebookId, noteId) {
  const { stdout } = await runCli(['note', 'get', noteId, '-n', notebookId, '--json'], { timeoutMs: 25000 });
  return parseJsonLoose(stdout);
}

async function createNote(notebookId, title, content) {
  const args = ['note', 'create', content, '-n', notebookId, '--json'];
  if (title) args.splice(3, 0, '-t', title);
  const { stdout } = await runCli(args, { timeoutMs: 30000 });
  return parseJsonLoose(stdout);
}

const ALLOWED_GEN_TYPES = new Set([
  'audio', 'report', 'quiz', 'flashcards', 'slide-deck', 'mind-map', 'infographic', 'data-table', 'video',
]);

const GEN_ENUMS = {
  audio: { format: ['deep-dive', 'brief', 'critique', 'debate'], length: ['short', 'default', 'long'] },
  video: { format: ['explainer', 'brief', 'short', 'cinematic'], style: ['auto', 'classic', 'whiteboard', 'anime', 'watercolor', 'paper-craft', 'retro-print', 'heritage', 'kawaii'] },
  report: { format: ['briefing-doc', 'study-guide', 'blog-post', 'custom'] },
  quiz: { difficulty: ['easy', 'medium', 'hard'], quantity: ['fewer', 'standard', 'more'] },
  flashcards: { difficulty: ['easy', 'medium', 'hard'], quantity: ['fewer', 'standard', 'more'] },
  'slide-deck': { format: ['detailed', 'presenter'], length: ['default', 'short'] },
  infographic: { orientation: ['landscape', 'portrait', 'square'], detail: ['concise', 'standard', 'detailed'], style: ['auto', 'professional', 'bento-grid', 'editorial', 'sketch-note', 'instructional', 'scientific', 'clay', 'anime'] },
  'mind-map': {},
  'data-table': {},
};

async function generateArtifact(notebookId, type, instructions = '', options = {}) {
  if (!ALLOWED_GEN_TYPES.has(type)) throw new Error(`지원하지 않는 결과물 유형입니다: ${type}`);
  const enums = GEN_ENUMS[type] || {};
  const args = ['generate', type];
  const inst = String(instructions || '').trim();
  const fmt = options?.format && enums.format?.includes(options.format) ? options.format : '';

  if (type === 'report') {
    if (fmt) args.push('--format', fmt);
    if (inst) {
      if (fmt === 'custom') args.push(inst);
      else args.push('--append', inst);
    }
  } else {
    if (inst) args.push(inst);
    if (fmt) args.push('--format', fmt);
  }

  for (const key of ['length', 'difficulty', 'quantity', 'orientation', 'detail', 'style']) {
    if (type === 'video' && key === 'style' && (fmt === 'cinematic' || fmt === 'short')) continue;
    const val = options?.[key];
    if (val && enums[key]?.includes(val)) args.push(`--${key}`, val);
  }
  const lang = String(options?.language || '').trim();
  if (/^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(lang)) args.push('--language', lang);

  args.push('-n', notebookId, '--json');
  const { stdout } = await runCli(args, { timeoutMs: 60000 });
  return parseJsonLoose(stdout);
}

const TYPE_TO_DOWNLOAD = {
  audio: { cmd: 'audio', ext: '.m4a', mime: 'audio/mp4' },
  'audio-overview': { cmd: 'audio', ext: '.m4a', mime: 'audio/mp4' },
  report: { cmd: 'report', ext: '.md', mime: 'text/markdown; charset=utf-8' },
  'study-guide': { cmd: 'report', ext: '.md', mime: 'text/markdown; charset=utf-8' },
  'briefing-doc': { cmd: 'report', ext: '.md', mime: 'text/markdown; charset=utf-8' },
  'blog-post': { cmd: 'report', ext: '.md', mime: 'text/markdown; charset=utf-8' },
  quiz: { cmd: 'quiz', ext: '.md', mime: 'text/markdown; charset=utf-8' },
  flashcard: { cmd: 'flashcards', ext: '.md', mime: 'text/markdown; charset=utf-8' },
  flashcards: { cmd: 'flashcards', ext: '.md', mime: 'text/markdown; charset=utf-8' },
  'slide-deck': { cmd: 'slide-deck', ext: '.pdf', mime: 'application/pdf' },
  slides: { cmd: 'slide-deck', ext: '.pdf', mime: 'application/pdf' },
  'mind-map': { cmd: 'mind-map', ext: '.json', mime: 'application/json; charset=utf-8' },
  mindmap: { cmd: 'mind-map', ext: '.json', mime: 'application/json; charset=utf-8' },
  infographic: { cmd: 'infographic', ext: '.png', mime: 'image/png' },
  'data-table': { cmd: 'data-table', ext: '.csv', mime: 'text/csv; charset=utf-8' },
  table: { cmd: 'data-table', ext: '.csv', mime: 'text/csv; charset=utf-8' },
  video: { cmd: 'video', ext: '.mp4', mime: 'video/mp4' },
  'video-overview': { cmd: 'video', ext: '.mp4', mime: 'video/mp4' },
};

async function downloadArtifact(notebookId, artifactId, rawType) {
  const norm = String(rawType || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  const spec = TYPE_TO_DOWNLOAD[norm];
  if (!spec) throw new Error(`다운로드를 지원하지 않는 유형입니다: ${rawType}`);
  const safeId = String(artifactId).replace(/[^a-zA-Z0-9_-]/g, '_');
  const outPath = path.join(DOWNLOAD_DIR, `${safeId}${spec.ext}`);
  if (!fs.existsSync(outPath) || fs.statSync(outPath).size === 0) {
    const args = ['download', spec.cmd, outPath, '-a', artifactId, '-n', notebookId];
    if (spec.cmd === 'quiz' || spec.cmd === 'flashcards') args.push('--format', 'markdown');
    await runCli(args, { timeoutMs: 90000 });
  }
  if (!fs.existsSync(outPath)) throw new Error('결과물 파일을 내려받지 못했습니다.');
  return { filePath: outPath, mime: spec.mime, ext: spec.ext };
}

async function refreshSource(id,source){
  const {stdout}=await runCli(['source','refresh',source,'-n',id,'--json']);
  const result=parseJsonLoose(stdout);
  if(result?.error||result?.success===false)throw Error('자료 새로고침 요청이 거절되었습니다.');
}

async function askNotebook(notebookId, question, { saveAsNote = false } = {}) {
  const args = ['ask', question, '-n', notebookId, '--json'];
  if (saveAsNote) args.push('--save-as-note');
  const { stdout } = await runCli(args, { timeoutMs: 90000 });
  return parseJsonLoose(stdout);
}

module.exports = {
  getStudioStatus,
  launchStudioLogin,
  listArtifacts,
  listNotes,
  getNote,
  createNote,
  generateArtifact,
  downloadArtifact,
  askNotebook,
  refreshSource,
};
