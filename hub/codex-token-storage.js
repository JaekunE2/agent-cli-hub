'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { setTimeout: wait } = require('node:timers/promises');
const { tokenEvent, WEEK } = require('./codex-token-events');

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

async function readState(file) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); }
  catch (e) {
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

async function saveState(file, state) {
  const tmp = file + '.' + process.pid + '.tmp';
  try {
    await fsp.writeFile(tmp, JSON.stringify(state), { mode: 0o600 });
    await retryFileOp(() => fsp.rename(tmp, file), 'rename');
  } finally {
    await fsp.unlink(tmp).catch(e => { if (e.code !== 'ENOENT') throw e; });
  }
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

module.exports = { retryFileOp, readAppend, rolloutRoots, readState, saveState, restoreWeeklyObservations };
