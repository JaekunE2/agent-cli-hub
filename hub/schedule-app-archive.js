'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { lifetime, maxSize, privateDir, prune, readBounded } = require('./schedule-app-storage');

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const appKey = app => hash(JSON.stringify([app.id, app.createdAt])).slice(0, 32);

// Derive names from the current registration and run, never a supplied archive path.
function filename(dir, app, id, actionId, ref) {
  const { at, digest } = ref.archive;
  if (!Number.isSafeInteger(at) || !/^\d{13}$/.test(at)) throw new Error('Invalid archive date');
  const key = hash(JSON.stringify([id, actionId, fs.realpathSync(app.cwd), ref.kind,
    ref.path, ref.size, ref.mtimeMs, digest]));
  const ext = path.extname(ref.path).toLowerCase();
  return path.join(privateDir(dir), appKey(app) + '-' + at + '-' + key + (/^\.[a-z0-9]{1,16}$/.test(ext) ? ext : '.bin'));
}

function capture(dir, app, run, file, kind, real) {
  const { size, mtimeMs } = file;
  const ref = { path: file.path, size, mtimeMs, kind };
  if (size > maxSize) return { ...ref, archive: 'oversize' };
  try {
    const bytes = readBounded(real, size, mtimeMs);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    prune(dir, size);
    ref.archive = { at: Date.now(), digest: hash(bytes) };
    const target = filename(dir, app, run.runId, run.actionId, ref);
    fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
  } catch { ref.archive = 'failed'; }
  return ref;
}

function lookup(dir, app, run) {
  const ref = run.appOutput;
  const until = ref.archive.at + lifetime;
  if (until <= Date.now()) return { status: 'expired' };
  const file = filename(dir, app, run.id, run.targetSnapshot.actionId, ref);
  const st = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!st) return { status: 'evicted' };
  if (!st.isFile() || st.nlink !== 1 || st.size !== ref.size || st.size > maxSize) return { status: 'unavailable' };
  return { file, status: 'archived', expiresAt: new Date(until).toISOString() };
}

function intact(file, ref) {
  try { return hash(readBounded(file, ref.size)) === ref.archive.digest; }
  catch { return false; }
}

module.exports = { capture, lookup, intact, appKey };
