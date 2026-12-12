'use strict';

// Pickle-style session control & guardrails for ChatGPT Dots:
// - mode: 'off' | 'ask' | 'on' (default)
// - grants: explicitly shared sessions (t:N) or sessions opened/approved for Dot
// - reqs: pending/completed dispatch requests (D1, D2, ...) awaiting user approval in 'ask' mode

const fs = require('node:fs');
const path = require('node:path');

const VALID_MODES = new Set(['off', 'ask', 'on']);
const TERM_RE = /^t:\d+$/;

function normalizeTermKey(v) {
  const s = String(v || '').trim().replace(/^(\d+)$/, 't:$1');
  return TERM_RE.test(s) ? s : '';
}

function createDotsSessions({ dataFile, defaultCwd = process.cwd() }) {
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });

  function load() {
    try {
      const raw = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
      return {
        mode: VALID_MODES.has(raw?.mode) ? raw.mode : 'ask',
        cwd: typeof raw?.cwd === 'string' && raw.cwd.trim() ? raw.cwd.trim() : defaultCwd,
        seq: Number(raw?.seq || 0),
        grants: Array.isArray(raw?.grants) ? raw.grants : [],
        reqs: Array.isArray(raw?.reqs) ? raw.reqs : [],
      };
    } catch (error) {
      return { mode: error.code === 'ENOENT' ? 'on' : 'ask', cwd: defaultCwd, seq: 0, grants: [], reqs: [] };
    }
  }

  function save(d) {
    const tmp = `${dataFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2), 'utf8');
    fs.renameSync(tmp, dataFile);
  }

  function state(liveTerms = null) {
    const d = load();
    let changed = false;
    if (Array.isArray(liveTerms)) {
      const liveSet = new Set(liveTerms.filter((t) => t.exited === null).map((t) => `t:${t.id}`));
      const nextGrants = d.grants.filter((g) => liveSet.has(g.term));
      if (nextGrants.length !== d.grants.length) {
        d.grants = nextGrants;
        changed = true;
      }
    }
    const now = Date.now();
    for (const q of d.reqs) {
      if (q.status === 'pending' && q.createdAt && (now - new Date(q.createdAt).getTime() > 24 * 3600e3)) {
        q.status = 'expired';
        q.updatedAt = new Date().toISOString();
        changed = true;
      }
    }
    if (changed) save(d);
    return d;
  }

  function setMode({ mode, cwd } = {}) {
    const d = load();
    if (mode !== undefined) {
      if (!VALID_MODES.has(mode)) throw new Error('mode는 off, ask, on 중 하나여야 합니다.');
      d.mode = mode;
    }
    if (cwd !== undefined) {
      const c = String(cwd || '').trim();
      if (c) d.cwd = c;
    }
    save(d);
    return d;
  }

  function isGranted(termId) {
    const key = normalizeTermKey(termId);
    if (!key) return false;
    return load().grants.some((g) => g.term === key);
  }

  function share(termId, on = true, { by = 'user', req = '', title = '' } = {}) {
    const key = normalizeTermKey(termId);
    if (!key) throw new Error('세션 ID는 t:숫자 형식이어야 합니다.');
    const d = load();
    d.grants = d.grants.filter((g) => g.term !== key);
    if (on) {
      d.grants.push({
        term: key,
        by,
        ...(req ? { req } : {}),
        ...(title ? { title: String(title).slice(0, 80) } : {}),
        at: new Date().toISOString(),
      });
      d.grants = d.grants.slice(-30);
    }
    save(d);
    return d;
  }

  function createRequest(payload = {}) {
    const d = load();
    const id = `D${++d.seq}`;
    const now = new Date().toISOString();
    const title = String(payload.title || payload.query || payload.context || 'Dot 세션 작업 요청')
      .replace(/\s+/g, ' ').trim().slice(0, 90);
    const req = {
      id,
      status: 'pending',
      title,
      dotName: String(payload.dotName || 'Dot').slice(0, 40),
      termId: payload.termId ? String(payload.termId) : '',
      sessionId: payload.sessionId ? String(payload.sessionId) : '',
      query: String(payload.query || '').slice(0, 300),
      cwd: String(payload.cwd || '').slice(0, 300),
      kind: String(payload.kind || 'codex'),
      forceNew: payload.forceNew === true,
      context: String(payload.context || '').slice(0, 6000),
      createdAt: now,
      updatedAt: now,
    };
    d.reqs.push(req);
    if (d.reqs.length > 60) d.reqs = d.reqs.slice(-60);
    save(d);
    return req;
  }

  function getRequest(id) {
    const key = String(id || '').trim().toUpperCase();
    return load().reqs.find((q) => q.id === key) || null;
  }

  function updateRequest(id, patch = {}) {
    const key = String(id || '').trim().toUpperCase();
    const d = load();
    const q = d.reqs.find((x) => x.id === key);
    if (!q) return null;
    Object.assign(q, patch, { updatedAt: new Date().toISOString() });
    save(d);
    return q;
  }

  return { state, setMode, isGranted, share, createRequest, getRequest, updateRequest, normalizeTermKey };
}

module.exports = { createDotsSessions };
