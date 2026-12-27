'use strict';

const path = require('node:path');
const { realpath } = require('node:fs/promises');

async function local(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || /^[\\/]{2}/.test(file)) return;
  return realpath(file).catch(() => null);
}

function within(root, file) {
  const rel = path.relative(root, file);
  return !path.isAbsolute(rel) && rel.split(path.sep)[0] !== '..';
}

// Shared Git snapshots cannot identify writers.
function edits(hub, term, sessionId, doc) {
  const start = term.startedAt || term.meta?.spawnedAt;
  const since = Math.max(Date.now() - 15 * 60000, Number(start) || Date.parse(start) || 0);
  const last = doc?.msgs?.at(-1);
  const work = doc?._work || (last?.role === 'assistant' && last.workResult);
  const at = doc?._work ? doc.mtime : Date.parse(last?.ts);
  const files = at >= since ? (work?.files || []).map(f => f.path) : [];
  if (!term.id) return files;
  const hooks = hub.toolHooks?.getEvents({ termId: term.id });
  if (hooks?.source !== 'hook') return files;
  const from = Math.max(since, doc?.lastUserAt || 0, term.lastInputAt || 0);
  for (const e of hooks.events) {
    if (e.status !== 'done' || !/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(e.tool)) continue;
    if ((e.sessionId && e.sessionId !== sessionId) || (e.cwd && path.relative(term.cwd, e.cwd))) continue;
    if (e.ts >= from && e.target?.length < 180) files.push(e.target);
  }
  return files;
}

async function editOverlaps(hub, agents, cwd, root = cwd, sessions) {
  if (!sessions && agents.length < 2) return [];
  const base = await local(cwd);
  const top = root === cwd ? base : await local(root);
  if (!base || !top || !within(top, base)) return [];
  const dirs = await Promise.all(agents.map(t => local(t.cwd)));
  const peers = agents.filter((t, i) => dirs[i] === base || (sessions && dirs[i] && within(top,dirs[i])));
  if (!sessions && peers.length < 2) return [];

  const writers = new Map();
  for (const [i, term] of peers.entries()) {
    const live = term.pid && peers.find(s => s.sessionId && s.pid === term.pid);
    const sessionId = term.sessionId || live?.sessionId || (term.id && hub.termSessionId(term));
    if (!sessionId && !sessions) continue;
    const doc = sessionId && hub.index.get(sessionId);
    if (doc?.cwd && doc.cwd !== term.cwd && await local(doc.cwd) !== await local(term.cwd)) continue;
    const label = term.id ? `${hub.agentOf(term)} t:${term.id}` : `claude #${i + 1}`;
    const session={label,id:term.id,files:[]};
    if (sessions) {
      if (sessions.has(sessionId || term)) continue;
      sessions.set(sessionId || term,session);
      if (!sessionId) continue;
    }
    for (const file of new Set(edits(hub, term, sessionId, doc))) {
      if (!file || typeof file !== 'string') continue;
      const target = await local(path.resolve(term.cwd, file));
      if (!target || target === top || !within(top, target)) continue;
      const name = path.relative(top, target).split(path.sep).join('/');
      if (sessions) session.files.push(name);
      if (!writers.has(name)) writers.set(name, new Map());
      const owners = writers.get(name);
      if (!owners.has(sessionId)) owners.set(sessionId, label);
    }
  }
  return [...writers].filter(([, owners]) => owners.size > 1)
    .map(([path, owners]) => ({ path, agents: [...owners.values()] }));
}

module.exports = { editOverlaps, edits };
