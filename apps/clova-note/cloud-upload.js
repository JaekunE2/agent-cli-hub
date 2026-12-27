'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { EXTENSIONS, MAX_BYTES, inspectAudio } = require('./hub-plugin/audio-format');

const ACTIVE = new Set(['receiving', 'queued', 'uploading', 'transcribing', 'importing']);
const MAX_PENDING = 10;
const HISTORY = 40;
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
  const saved = read(stateFile, null);
  let jobs = Array.isArray(saved) ? saved : (saved ? [{ ...saved, id: randomUUID() }] : []);
  let working = false;
  const pending = () => jobs.filter(job => ACTIVE.has(job.phase)).length;
  const hasReceipt = job => REMOTE_ID.test(job.noteId || '') && REMOTE_ID.test(job.workspaceId || '');
  const find = id => jobs.find(job => job.id === id);
  const publicJob = job => {
    if (!job) return null;
    const { staged, ...value } = job;
    return value;
  };
  const fileFor = job => path.join(root, 'clova-audio-' + job.id, audioName(job.name));

  function set(id, patch) {
    let next = jobs.map(job => job.id === id ? { ...job, ...patch } : job);
    if (!find(id)) next.push({ id, ...patch });
    while (next.length > HISTORY) {
      next.splice(next.findIndex(job => !ACTIVE.has(job.phase)), 1);
    }
    save(stateFile, next);
    jobs = next;
    return find(id);
  }

  function onLine(id, line) {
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
    set(id, next);
  }

  async function execute(job) {
    const { id } = job;
    const file = job.staged ? fileFor(job) : null;
    let final;
    try {
      set(id, { phase: file ? 'uploading' : 'transcribing', progress: null });
      const args = file ? ['--audio', file] : ['--wait', job.workspaceId, job.noteId];
      const result = await runWorker(args, line => onLine(id, line));
      if (!result.ok) throw new Error(result.stderr?.trim() || '네이버 업로드 또는 전사를 확인하지 못했습니다.');
      const receipt = find(id);
      if (!hasReceipt(receipt)) throw new Error('네이버 노트 ID를 확인하지 못했습니다.');
      set(id, { phase: 'importing', progress: null });
      const filename = await importNote(receipt.noteId, receipt.workspaceId);
      final = { phase: 'done', filename };
      log('네이버 전사 Vault 저장 완료');
    } catch (err) {
      final = { phase: 'failed', error: err.message.slice(0, 400) };
      log(final.error, 'error');
    } finally {
      if (file) await cleanup(file);
    }
    set(id, { ...final, progress: null, staged: false });
  }

  async function cleanup(file) {
    await fs.promises.unlink(file).catch(() => {});
    await fs.promises.rmdir(path.dirname(file)).catch(() => {});
  }

  function pump() {
    const job = jobs.find(item => item.phase === 'queued');
    if (working || !job) return;
    working = true;
    void execute(job).then(() => {
      working = false;
      pump();
    }, err => {
      working = false;
      log(err.message, 'error');
    });
  }

  async function start(req, filename, { enqueue = false } = {}) {
    if ((!enqueue && pending()) || pending() >= MAX_PENDING) throw fail('음성 파일 처리 대기열이 가득 찼습니다.', 409);
    const length = Number(req.headers['content-length']);
    if (length > MAX_BYTES) throw fail('파일 크기는 최대 300MB입니다.', 413);
    const name = audioName(filename);
    const id = randomUUID();
    const job = set(id, { phase: 'receiving', name, progress: null, staged: true });
    const file = fileFor(job);
    try {
      await fs.promises.mkdir(path.dirname(file), { mode: 0o700 });
      await receiveAudio(req, file);
      await inspectAudio(file).catch(err => { throw fail(err.message, err.statusCode || 400); });
      set(id, { phase: 'queued' });
    } catch (err) {
      await cleanup(file);
      set(id, { phase: 'failed', error: err.message, staged: false });
      throw err;
    }
    pump();
    return publicJob(find(id));
  }

  function retry(id) {
    const job = id ? find(id) : jobs.at(-1);
    if (!job || job.phase !== 'failed' || !hasReceipt(job)) throw fail('다시 확인할 네이버 노트가 없습니다.');
    if (pending() >= MAX_PENDING) throw fail('음성 파일 처리 대기열이 가득 찼습니다.', 409);
    set(job.id, { phase: 'queued', progress: null, error: '', staged: false });
    pump();
    return publicJob(find(job.id));
  }

  function resume() {
    for (const job of jobs) {
      if (!ACTIVE.has(job.phase) || job.phase === 'queued') continue;
      if (job.staged) void cleanup(fileFor(job));
      if (hasReceipt(job)) set(job.id, { phase: 'queued', staged: false });
      else set(job.id, { phase: 'failed', staged: false, error: '서버가 재시작되었습니다. 네이버 원격 목록을 확인한 뒤 다시 업로드하세요.' });
    }
    pump();
  }

  return { start, retry, resume, status: () => publicJob(jobs.at(-1)), history: () => jobs.map(publicJob), busy: () => pending() > 0 };
}

module.exports = { createCloudUpload };
