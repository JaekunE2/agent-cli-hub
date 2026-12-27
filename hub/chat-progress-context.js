'use strict';

function eligible(hub, key, term) {
  const meta = term?.meta;
  if (!key || meta?.research || meta?.projectTask || meta?.projectMerge || meta?.operator || meta?.appId ||
      key === hub.config?.operator?.apiChatId) return false;
  return !hub.projects?.sessionOwners?.().has(key) && !hub.projects?.hidden?.().has(key);
}

const provisional = term => `pty:${term.id}:${term.startedAt || term.meta?.spawnedAt || 0}`;

function context(hub, store, term, sid) {
  if (!term) return sid;
  const name = provisional(term);
  sid ||= hub.termSessionId?.(term) || term.meta?.sessionId || term._progressLinked;
  if (!sid) return name;
  if (term._progressLinked !== sid) {
    if (eligible(hub,sid,term)) store.bind(name, sid);
    term._progressLinked = sid;
  }
  return sid;
}

function resolve(hub, store, input) {
  const term = input.termId ? hub.terms?.get(String(input.termId)) : null;
  const sid = input.sessionId;
  if (term) {
    if (input.startedAt && Number(input.startedAt) !== (term.startedAt || term.meta?.spawnedAt)) return;
    if (!['codex','claude','agy','cursor'].includes(hub.agentOf?.(term))) return;
    const key = context(hub, store, term);
    if (sid && !key.startsWith('pty:') && sid !== key) return;
    if (eligible(hub,key,term)) return { key, term };
  } else if (!input.termId && typeof sid === 'string' && /^[\w.-]{1,200}$/.test(sid)) {
    const record = hub.index?.get(sid) || hub.structuredChat?.load(sid) || hub.geminiChat?.load(sid);
    if (record && !record.cli && !record.auto && eligible(hub,sid)) return { key:sid };
  }
}
module.exports = { eligible, provisional, context, resolve };
