'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const cache = new Map();
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function readAgySubagents(id, roots = []) {
  if (!idPattern.test(id || '')) return null;
  const cli = path.join(os.homedir(), '.gemini', 'antigravity-cli');
  const dirs = new Set([...[].concat(roots).filter(Boolean).map(root => path.resolve(root, '..')), cli]);
  const key = JSON.stringify([id, [...dirs]]);
  const now = Date.now();
  const prior = cache.get(key);
  if (prior && now - prior.at < 1000) return prior.value;
  let value = null;
  for (const dir of dirs) {
    const file = path.join(dir, 'conversation_summaries.db');
    if (!fs.existsSync(file)) continue;
    let db;
    try {
      db = new (require('node:sqlite').DatabaseSync)(file, { readOnly: true });
      const rows = db.prepare(`SELECT conversation_id AS id, parent_conversation_id AS parent,
        title, agent_name AS agentName, status, not_fully_idle AS active, killed, last_modified_time AS modified
        FROM conversation_summaries WHERE conversation_id = ? OR parent_conversation_id = ?`).all(id, id);
      if (!rows.length) continue;
      const parent = rows.find(row => row.id === id);
      const children = rows.filter(row => row.parent === id && row.id !== id && idPattern.test(row.id)).map(row => ({
        id: row.id, name: row.title || row.agentName || 'Antigravity',
        at: Date.parse(row.modified) || 0,
        status: row.killed ? 'stopped' : row.active || /_RUNNING$/.test(row.status) ? 'running' :
          /_IDLE$/.test(row.status) ? 'done' : '',
      }));
      value = { running: Boolean(parent && !parent.killed && /_RUNNING$/.test(parent.status)), children };
      break;
    } catch {
      // Older AGY installs may only publish JSONL transcripts.
    } finally { db?.close(); }
  }
  if (cache.size >= 256 && !cache.has(key)) cache.delete(cache.keys().next().value);
  cache.set(key, { at: now, value });
  return value;
}

module.exports = { readAgySubagents };
