'use strict';

const { hasAgyCliConversation } = require('./agy-session');

function createWorkspaceSessions(hub, liveSessions) {
  function nativeKeyOf(term, hidden) {
    if (!term?.meta?.spawnedAt) return;
    const agent = hub.agentOf(term);
    if (!agent) return;
    const id = hub.termSessionId(term) || term.meta.workspaceFolders?.nativeKey?.split(':')[2];
    if (hub.validSessionId(id) && !hidden?.has(id)) return `session:${agent}:${id}`;
  }

  function linkedTerms(hidden = hub.projects.hidden(), byTerm, runningOnly = false) {
    const links = new Map();
    for (const [id, term] of hub.terms) {
      if (runningOnly && term.exited !== null) continue;
      const nativeKey = nativeKeyOf(term, hidden);
      if (!nativeKey) continue;
      byTerm?.set(term, nativeKey);
      if (!links.has(nativeKey)) links.set(nativeKey, []);
      links.get(nativeKey).push({ termKey: `term:${id}`, generation: term.meta.spawnedAt, nativeKey, term });
    }
    for (const [key, matches] of links) {
      const running = matches.filter(({ term }) => term.exited === null);
      if (running.length) links.set(key, running);
    }
    return links;
  }

  function resolveFrom(sessionKey, { hidden, links, byTerm, getLive, summaryOnly }) {
    const termId = /^term:(\d+)$/.exec(sessionKey)?.[1];
    if (termId) {
      const term = hub.terms.get(termId);
      if (!term) return null;
      const nativeKey = byTerm.get(term);
      const applied = term.meta?.workspaceFolders?.applied;
      const matches = links.get(nativeKey) || [];
      const linked = matches.find((link) => link.term === term);
      return { sessionKey, termKey: sessionKey, generation: term.meta?.spawnedAt, cwd: term.cwd,
        nativeKey: linked?.nativeKey, ambiguous: !!linked && matches.length > 1, editable: true, applied };
    }

    const native = /^session:(claude|codex|agy|cursor):([\w-]{8,100})$/.exec(sessionKey);
    if (!native || hidden.has(native[2])) return null;
    const [, agent, id] = native;
    const doc = hub.index.get(id);
    if (doc && (doc.agent || 'claude') !== agent) return null;
    const linked = links.get(sessionKey) || [];
    const live = agent === 'claude' && !doc?.cwd ? getLive().find((item) => item.sessionId === id) : null;
    if (!doc && !live && !linked.length) return null;
    const match = linked.length === 1 ? linked[0] : null;
    return { sessionKey, nativeKey: sessionKey, termKey: match?.termKey, generation: match?.generation,
      cwd: doc?.cwd || live?.cwd || match?.term.cwd, observedDirs: doc?.observedDirs,
      ambiguous: linked.length > 1, candidates: linked.length > 1 ? linked : undefined,
      applied: match?.term.meta?.workspaceFolders?.applied,
      editable: !!match || (!summaryOnly && !!doc && (agent !== 'agy' || hasAgyCliConversation(id))) };
  }

  function sessionLinks(pending) {
    if (pending) {
      let matched = false;
      for (const [key, generation] of pending) {
        const term = hub.terms.get(key.slice(5));
        if (term && generation && term.meta?.spawnedAt === generation) { matched = true; break; }
      }
      if (!matched) return [];
    }
    return [...linkedTerms().values()].filter((links) => links.length === 1).map(([link]) => link);
  }

  function resolveMany(keys, { summaryOnly = false, runningOnly = false } = {}) {
    const hidden = hub.projects.hidden();
    const byTerm = new Map();
    const links = linkedTerms(hidden, byTerm, runningOnly);
    let live;
    const context = { hidden, links, byTerm, summaryOnly, getLive: () => live ??= liveSessions() };
    return keys.map((key) => resolveFrom(key, context));
  }

  function resolve(key, { nativeOnly = false } = {}) {
    const term = key?.startsWith('term:') && hub.terms.get(key.slice(5));
    if (nativeOnly) return { nativeKey: nativeKeyOf(term) };
    // A running terminal can only conflict with another running terminal.
    return resolveMany([key], { runningOnly: term?.exited === null })[0];
  }

  return { resolve, resolveMany, sessionLinks };
}

module.exports = { createWorkspaceSessions };
