'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');
const { tokenEvent, WEEK } = require('./codex-token-events');

const SHARD_THRESHOLD = 500;
const shardHashCache = new Map();

function shardDirFor(file) {
  const dir = path.dirname(file);
  const base = path.basename(file, path.extname(file));
  return path.join(dir, `${base}-shards`);
}

function eventMonth(row) {
  const rawTs = Number(row?.at ?? row?.ts ?? (row?.reset ? row.reset * 1000 : NaN));
  if (!Number.isFinite(rawTs) || rawTs <= 0) return 'legacy';
  const d = new Date(rawTs);
  if (!Number.isFinite(d.getTime())) return 'legacy';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function isValidShardName(name) {
  return /^(?:\d{4}-\d{2}|legacy)$/.test(String(name || ''));
}

async function readAppend(file, saved, onEvent) {
  const stat = await fsp.stat(file);
  const cursor = saved?.birth === stat.birthtimeMs && saved.offset <= stat.size
    ? saved : { birth: stat.birthtimeMs, offset: 0, session: path.basename(file) };
  if (cursor.offset === stat.size) return cursor;
  let pending = Buffer.alloc(0);
  const stream = fs.createReadStream(file, { start: cursor.offset, end: stat.size - 1 });
  for await (const bytes of stream) {
    const data = pending.length ? Buffer.concat([pending, bytes]) : bytes;
    let start = 0;
    for (let end = data.indexOf(10); end >= 0; end = data.indexOf(10, start)) {
      const result = tokenEvent(data.toString('utf8', start, end), cursor);
      cursor.offset += end - start + 1;
      if (result) onEvent(result, cursor);
      start = end + 1;
    }
    pending = data.subarray(start);
  }
  return cursor;
}

// Keep recent changes in the existing index until the next startup compaction.
const pendingEvents = new WeakMap();
function needsCompaction(state) {
  return Object.keys(pendingEvents.get(state) || state.events).length > SHARD_THRESHOLD;
}

async function readState(file) {
  try {
    const parsed = JSON.parse(await fsp.readFile(file, 'utf8'));
    if (parsed && parsed.sharded === true && Array.isArray(parsed.shards)) {
      const shardDir = shardDirFor(file);
      const pending = parsed.events || {};
      const events = {};
      for (const name of parsed.shards) {
        if (!isValidShardName(name)) continue;
        const sf = path.join(shardDir, `${name}.json`);
        try {
          const part = JSON.parse(await fsp.readFile(sf, 'utf8'));
          if (part && typeof part === 'object') Object.assign(events, part);
        } catch (e) { if (e.code !== 'ENOENT') throw e; }
      }
      const state = { ...parsed, events: Object.assign(events, pending) };
      pendingEvents.set(state, pending);
      return state;
    }
    return parsed;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return { files: {}, events: {}, windows: {}, collectedAt: null };
  }
}

async function rolloutRoots(homes) {
  const roots = new Set();
  for (const home of homes) {
    for (const name of ['sessions', 'archived_sessions']) {
      try { roots.add(await fsp.realpath(path.join(home, name))); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
  }
  return roots;
}

// On Windows replacing a file still open by a reader can take longer than opening a lock.
async function retryFileOp(operation, syscall) {
  const retries = syscall === 'rename' ? 9 : 4;
  for (let n = 0; ; n++) {
    try { return await operation(); }
    catch (e) {
      if (process.platform !== 'win32' || n >= retries || e.syscall !== syscall ||
          !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      await wait(25 * (n + 1));
    }
  }
}

async function writeAtomicJson(file, raw) {
  const tmp = file + '.' + process.pid + '.tmp';
  try {
    await fsp.writeFile(tmp, raw, { mode: 0o600 });
    await retryFileOp(() => fsp.rename(tmp, file), 'rename');
  } finally {
    await fsp.unlink(tmp).catch(e => { if (e.code !== 'ENOENT') throw e; });
  }
}

async function saveState(file, state, { forceShard = false, changed } = {}) {
  const pending = pendingEvents.get(state);
  if (changed && pending && !forceShard) {
    for (const key of changed) pending[key] = state.events[key];
    await writeAtomicJson(file, JSON.stringify({ ...state, events: pending }));
    return;
  }
  const eventEntries = state?.events && typeof state.events === 'object' ? Object.entries(state.events) : [];
  if (forceShard || state?.sharded === true || eventEntries.length > SHARD_THRESHOLD) {
    const shardDir = shardDirFor(file);
    await fsp.mkdir(shardDir, { recursive: true });
    const buckets = new Map();
    for (const [k, row] of eventEntries) {
      const month = eventMonth(row);
      if (!buckets.has(month)) buckets.set(month, {});
      buckets.get(month)[k] = row;
    }
    const shards = [...buckets.keys()].sort();
    for (const month of shards) {
      const raw = JSON.stringify(buckets.get(month));
      const hash = crypto.createHash('sha1').update(raw).digest('hex');
      const cacheKey = `${path.resolve(file)}:${month}`;
      if (shardHashCache.get(cacheKey) === hash) {
        const exists = await fsp.access(path.join(shardDir, `${month}.json`)).then(() => true, () => false);
        if (exists) continue;
      }
      await writeAtomicJson(path.join(shardDir, `${month}.json`), raw);
      shardHashCache.set(cacheKey, hash);
    }
    const indexObj = { ...state, events: {}, sharded: true, shards };
    await writeAtomicJson(file, JSON.stringify(indexObj));
    state.sharded = true;
    state.shards = shards;
    pendingEvents.set(state, {});
    return { sharded: true, shards };
  }
  await writeAtomicJson(file, JSON.stringify(state));
  return { sharded: false, shards: [] };
}

async function stateSignature(file) {
  const stat = await fsp.stat(file).catch(e => { if (e.code !== 'ENOENT') throw e; return null; });
  if (!stat) return null;
  let sig = [file, stat.ino, stat.mtimeMs, stat.size].join(':');
  const shardDir = shardDirFor(file);
  try {
    const names = (await fsp.readdir(shardDir)).filter((n) => n.endsWith('.json')).sort();
    for (const n of names) {
      const st = await fsp.stat(path.join(shardDir, n)).catch(() => null);
      if (st) sig += `|${n}:${st.mtimeMs}:${st.size}`;
    }
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return sig;
}

async function restoreWeeklyObservations(state, now = Date.now()) {
  if (state.weeklyObservationsReady) return false;
  if (!Object.keys(state.events).length) { state.weeklyObservationsReady = true; return false; }
  for (const file of Object.keys(state.files)) {
    try {
      if ((await fsp.stat(file)).mtimeMs < now - WEEK * 1000) continue;
      await readAppend(file, null, ({ key, row }) => {
        if (row && Number.isFinite(row.weeklyUsed) && state.events[key]?.reset === row.reset) {
          state.events[key].weeklyUsed = row.weeklyUsed;
        }
      });
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  state.weeklyObservationsReady = true;
  return true;
}

module.exports = { retryFileOp, readAppend, rolloutRoots, readState, saveState, needsCompaction, restoreWeeklyObservations, stateSignature, shardDirFor, SHARD_THRESHOLD };
