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
  function update(keys, seen) {
    const states = keys.map(key => {
      const st = fs.statSync(file(key), { throwIfNoEntry: false });
      return st ? `${st.ino}:${st.mtimeMs}:${st.size}` : '-';
    });
    for (const job of jobs().values()) {
      if (job.status === 'running' && keys.includes(job.historyKey)) states.push(`${job.id}:${job.reply.length}`);
    }
    const directRev = crypto.createHash('sha256').update(states.join('|')).digest('base64url').slice(0, 16);
    return directRev === seen ? { directRev } : { directRev, directCalls: list(keys) };
  }
  return { save, remove, list, update, importLegacy };
}

module.exports = { createDirectCallHistory };
