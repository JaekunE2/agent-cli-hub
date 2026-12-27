'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { readAppend } = require('./codex-token-storage');

async function restoreEndedUsage(state, roots) {
  let changed = !state.endedUsageRestored;
  const first = Object.values(state.events).reduce((min, row) => Math.min(min, row.ts), Infinity);
  async function scan(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) { await scan(file); continue; }
      if (!/^rollout-.*\.jsonl$/i.test(entry.name) || (await fs.stat(file)).mtimeMs < first) continue;
      const pending = new Map();
      const saved = state.endedUsageRestored && state.files?.[file];
      await readAppend(file, saved && { ...saved }, (event, cursor) => {
        if (event.key) {
          const rows = pending.get(event.turn) || [];
          rows.push(event);
          pending.set(event.turn, rows);
        }
        if (!event.ended) return;
        const rows = pending.get(event.ended) || [];
        pending.delete(event.ended);
        for (const { key, row } of rows) {
          if (row.ts >= first && !state.events[key]) {
            state.events[key] = event.completed ? row : { ...row, aborted: true };
            changed = true;
          }
        }
        if (rows.length) {
          state.files ||= {};
          if (state.files[file]?.offset !== cursor.offset) changed = true;
          state.files[file] = { ...cursor };
        }
      });
    }
  }
  if (Number.isFinite(first)) for (const root of roots) await scan(root);
  state.endedUsageRestored = true;
  return changed;
}

module.exports = { restoreEndedUsage };
