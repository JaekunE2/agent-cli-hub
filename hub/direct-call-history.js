'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');

function createDirectCallHistory(baseDir, jobs) {
  function file(key) {
    const name = crypto.createHash('sha256').update(key).digest('hex');
    return path.join(baseDir, 'data', 'direct-calls', name + '.json');
  }
  const read = key => readJsonSafe(file(key), []);
  const lostResponse = 'Hub 재시작으로 진행 중이던 응답을 이어받을 수 없습니다.';
  function write(key, entries) {
    entries = entries.map(item => item.status === 'running' && !jobs().has(item.jobId)
      ? { ...item, status: 'error', error: lostResponse } : item);
    const done = entries.filter(item => item.status !== 'running' && item.status !== 'deleted')
      .sort((a, b) => a.ts - b.ts).slice(-30);
    const active = entries.filter(item => item.status === 'running');
    const removed = entries.filter(item => item.status === 'deleted').slice(-60);
    writeJsonAtomic(file(key), [...done, ...active, ...removed]);
  }

  function save(key, entry) {
    const list = read(key).filter(item => item.id !== entry.id);
    write(key, [...list, entry]);
  }

  function importLegacy(key, entries) {
    const list = read(key);
    const ids = new Set(list.map(entry => entry.id));
    const additions = entries.filter(entry => {
      if (ids.has(entry.id)) return false;
      ids.add(entry.id);
      return true;
    });
    if (additions.length) write(key, [...list, ...additions]);
  }

  function remove(keys, id) {
    for (const key of new Set(keys.filter(Boolean))) {
      const list = read(key);
      if (list.some(item => item.id === id && item.status !== 'deleted' &&
          (item.status !== 'running' || !jobs().has(item.jobId)))) {
        write(key, [...list.filter(item => item.id !== id), { id, status: 'deleted' }]);
      }
    }
  }

  function list(keys) {
    const entries = new Map();
    for (const key of new Set(keys.filter(Boolean))) for (const entry of read(key)) {
      if (entry.status === 'deleted') continue;
      if (entry.status !== 'running') entries.set(entry.id, entry);
      else {
        const job = jobs().get(entry.jobId);
        entries.set(entry.id, job
          ? { ...entry, status: job.status, reply: job.reply.slice(0, 150000), error: job.error, ms: job.ms }
          : { ...entry, status: 'error', error: lostResponse });
      }
    }
    return [...entries.values()].sort((a, b) => a.ts - b.ts);
  }
  // Running replies only append. Keep offsets, never message bodies, for recent readers.
  const cursors = new Map();
  function update(keys, seen, delta = false) {
    const states = keys.map(key => {
      const st = fs.statSync(file(key), { throwIfNoEntry: false });
      return st ? `${st.ino}:${st.mtimeMs}:${st.size}` : '-';
    });
    const live = [...jobs().values()].filter(job => job.status === 'running' && keys.includes(job.historyKey));
    const scope = JSON.stringify([keys, states, live.map(job => job.id)]);
    const sizes = live.map(job => Math.min(job.reply.length, 150000));
    const directRev = crypto.createHash('sha256').update(scope).update(JSON.stringify(sizes)).digest('base64url').slice(0, 16);
    if (directRev === seen) return { directRev };
    if (delta && live.length) {
      const prior = cursors.get(seen);
      cursors.delete(directRev);
      cursors.set(directRev, { scope, sizes });
      if (cursors.size > 48) cursors.delete(cursors.keys().next().value);
      // Changed membership, completed jobs and evicted cursors all need a fresh list.
      if (prior?.scope === scope && sizes.every((size, i) => size >= prior.sizes[i])) {
        const parts = [];
        live.forEach((job, i) => {
          const offset = prior.sizes[i];
          if (sizes[i] > offset) parts.push({ jobId: job.id, offset, text: job.reply.slice(offset, sizes[i]) });
        });
        return { directRev, directDelta: { base: seen, parts } };
      }
    }
    return { directRev, directCalls: list(keys) };
  }
  return { save, remove, list, update, importLegacy };
}

module.exports = { createDirectCallHistory };
