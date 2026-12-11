'use strict';

const fs = require('fs');
const path = require('path');
const { normalizeRoot, SKIP_DIRS } = require('./code-workspace');

function rank(name, query) {
  const haystack = name.toLowerCase();
  const exact = haystack.indexOf(query);
  if (exact >= 0) return exact;
  let pos = -1;
  let gaps = 0;
  for (const char of query) {
    const next = haystack.indexOf(char, pos + 1);
    if (next < 0) return Infinity;
    gaps += next - pos - 1;
    pos = next;
  }
  return 100 + gaps;
}

async function findFiles(cwd, query = '', signal, { allowPath, matchFile, maxResults = 12 } = {}) {
  const root = normalizeRoot(cwd);
  const needle = query.trim().toLowerCase().slice(0, 160);
  const pending = [''];
  const hits = [];
  let visited = 0;
  while (pending.length && visited < 20000) {
    signal?.throwIfAborted();
    const dir = pending.pop();
    const entries = await fs.promises.readdir(path.join(root, dir), { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      signal?.throwIfAborted();
      const file = dir ? `${dir}/${entry.name}` : entry.name;
      if (++visited > 20000) break;
      if (allowPath && !allowPath(file)) continue;
      if (entry.isDirectory() && !SKIP_DIRS.has(entry.name.toLowerCase())) pending.push(file);
      if (!entry.isFile() || (matchFile && !matchFile(file))) continue;
      const score = Math.min(rank(entry.name, needle), needle ? rank(file, needle) + 25 : Infinity);
      if (!Number.isFinite(score)) continue;
      let mtime = 0;
      if (!needle && !matchFile) mtime = (await fs.promises.stat(path.join(root, file)).catch(() => null))?.mtimeMs || 0;
      hits.push({ file, score, mtime });
    }
  }
  return hits.sort((a, b) => a.score - b.score || b.mtime - a.mtime || a.file.localeCompare(b.file))
    .slice(0, maxResults).map(hit => hit.file);
}

module.exports = { findFiles };
