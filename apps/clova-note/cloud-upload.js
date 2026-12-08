'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const MAX_BYTES = 300 * 1024 * 1024;
const EXTENSIONS = new Set(['.m4a', '.mp3', '.aac', '.amr', '.wav']);
const ACTIVE = new Set(['receiving', 'uploading', 'transcribing', 'importing']);
const REMOTE_ID = /^[a-z0-9_-]{1,128}$/i;

function fail(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

function audioName(filename) {
  const name = path.win32.basename(String(filename || '').trim()).replace(/[\x00-\x1f<>:"|?*]/g, '_');
  const ext = path.extname(name).toLowerCase();
  if (!EXTENSIONS.has(ext)) throw fail('M4A, MP3, AAC, AMR, WAV 파일을 선택하세요.');
  const stem = path.basename(name, path.extname(name)).slice(0, 120).replace(/[ .]+$/, '');
  return (stem && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(stem) ? stem : 'audio') + ext;
}

async function receiveAudio(req, file) {
  let total = 0;
  const limiter = new Transform({
    transform(chunk, _encoding, callback) {
      total += chunk.length;
      callback(total > MAX_BYTES ? fail('파일 크기는 최대 300MB입니다.', 413) : null, chunk);
    },
  });
  await pipeline(req, limiter, fs.createWriteStream(file, { flags: 'wx', mode: 0o600 }));
  if (!total) throw fail('비어 있는 파일입니다.');
}

function createCloudUpload({ root, read, save, runWorker, importNote, log }) {
  const stateFile = path.join(root, 'cloud-upload.json');
  let job = read(stateFile, null);
  let running = false;
  const set = patch => {
    const next = { ...job, ...patch };
    save(stateFile, next);
    job = next;
  };
  const hasReceipt = () => REMOTE_ID.test(job?.noteId || '') && REMOTE_ID.test(job?.workspaceId || '');

  function onLine(line) {
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if (!event || !['uploading', 'transcribing'].includes(event.phase)) return;
    const next = { phase: event.phase, progress: null };
    if (Number.isFinite(event.progress)) next.progress = Math.round(Math.max(0, Math.min(100, event.progress)));
    if (typeof event.noteId === 'string' && typeof event.workspaceId === 'string' &&
        REMOTE_ID.test(event.noteId) && REMOTE_ID.test(event.workspaceId)) {
      next.noteId = event.noteId;
      next.workspaceId = event.workspaceId;
    }
    set(next);
  }

  async function execute(tempFile) {
    try {
      const args = tempFile ? ['--audio', tempFile] : ['--wait', job.workspaceId, job.noteId];
      const result = await runWorker(args, onLine);
      if (!result.ok) throw new Error(result.stderr.trim() || '네이버 업로드 또는 전사를 확인하지 못했습니다.');
      if (!hasReceipt()) throw new Error('네이버 노트 ID를 확인하지 못했습니다.');
      set({ phase: 'importing', progress: null });
      const filename = await importNote(job.noteId, job.workspaceId);
      set({ phase: 'done', filename });
      log('네이버 전사 Vault 저장 완료');
    } catch (err) {
      set({ phase: 'failed', progress: null, error: err.message.slice(0, 400) });
      log(job.error, 'error');
    } finally {
      if (tempFile) await cleanup(tempFile);
      running = false;
    }
  }

  async function cleanup(file) {
    await fs.promises.unlink(file).catch(() => {});
    await fs.promises.rmdir(path.dirname(file)).catch(() => {});
  }

  function startBackground(file) {
    void execute(file).catch(err => log(err.message, 'error'));
    return job;
  }

  async function start(req, filename) {
    if (running) throw fail('이미 음성 파일을 처리 중입니다.', 409);
    const length = Number(req.headers['content-length']);
    if (length > MAX_BYTES) throw fail('파일 크기는 최대 300MB입니다.', 413);
    const name = audioName(filename);
    running = true;
    let file;
    try {
      const stage = await fs.promises.mkdtemp(path.join(root, 'clova-audio-'));
      file = path.join(stage, name);
      job = null;
      set({ phase: 'receiving', name, progress: null });
      await receiveAudio(req, file);
      set({ phase: 'uploading' });
    } catch (err) {
      if (file) await cleanup(file);
      running = false;
      if (job?.phase === 'receiving') set({ phase: 'failed', error: err.message });
      throw err;
    }
    return startBackground(file);
  }

  function retry() {
    if (running) throw fail('이미 네이버 전사를 확인 중입니다.', 409);
    if (!hasReceipt()) throw fail('확인할 네이버 노트가 없습니다.');
    set({ phase: 'transcribing', progress: null, error: '' });
    running = true;
    return startBackground();
  }

  function resume() {
    if (!ACTIVE.has(job?.phase)) return;
    if (hasReceipt()) return retry();
    set({ phase: 'failed', error: '서버가 재시작되었습니다. 네이버 원격 목록을 확인한 뒤 다시 업로드하세요.' });
  }

  return { start, retry, resume, status: () => job, busy: () => running };
}

module.exports = { createCloudUpload };
