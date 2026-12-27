'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');

const keepMs = 7 * 24 * 3600_000;
const markerOf = job => `[Hub 작업 ${job.id}]`;
const startedAt = term => Number(term.meta?.spawnedAt || term.startedAt) || 0;

function createDotJobs(hub) {
  const file = path.join(hub.baseDir || __dirname, 'data', 'dot-jobs.json');
  const saved = readJsonSafe(file, null);
  const unreadable = !Array.isArray(saved) && fs.existsSync(file);
  const jobs = new Map((Array.isArray(saved) ? saved : [])
    .filter(job => job?.key && job.id && job.at > Date.now() - keepMs).map(job => [job.key, job]));
  const pending = new Map();
  const persist = () => writeJsonAtomic(file, [...jobs.values()]);
  const findTerm = id => hub.terms?.get(String(id)) || [...(hub.terms?.values() || [])].find(t => String(t.id) === String(id));
  function originalTerm(job) {
    const term = job.termId && findTerm(job.termId);
    return term && startedAt(term) === job.startedAt && (!job.pid || term.pid === job.pid) ? term : null;
  }

  function view(job) {
    const term = originalTerm(job);
    const live = term?.exited === null && term;
    const info = live && hub.termInfo(live);
    const marker = markerOf(job);
    const queued = live?.meta?.queuedChat?.find(item => item.id === job.queueId || item.text?.includes(marker));
    const receipt = live?.meta?.queuedChatReceipt;
    const blocked = info && (info.startupBlock || info.needsInput || info.responseKind);
    const terminalDoc = term && hub.termDocOf?.(term);
    const doc = terminalDoc || (job.sessionId && hub.index?.get?.(job.sessionId));
    const msgs = doc?.msgs || [];
    const start = msgs.findIndex(m => m.role === 'user' && m.text?.includes(marker));
    const turn = start >= 0 ? msgs.slice(start + 1) : [];
    const next = turn.findIndex(m => m.role === 'user');
    const reply = (next < 0 ? turn : turn.slice(0, next)).findLast(m =>
      m.role === 'assistant' && m.text?.trim() && !m.text.startsWith('⚙'));
    let observed = job.outcome;
    if (!observed && receipt?.state === 'skipped' && (receipt.id === job.queueId || receipt.preview?.includes(marker))) observed = 'skipped';
    if (!observed && reply && (next >= 0 || (info?.status === 'idle' && !info.restoring && !blocked && !queued))) observed = 'completed';

    if (observed !== job.outcome || (start >= 0 && doc.sessionId && doc.sessionId !== job.sessionId)) {
      job.outcome = observed;
      if (start >= 0 && doc.sessionId) job.sessionId = doc.sessionId;
      persist();
    }
    let state = observed || (job.submitted ? 'unknown' : 'uncertain');
    if (!observed && (pending.has(job.key) || info?.restoring || queued)) state = blocked || queued?.state ? 'input' : 'queued';
    else if (!observed && live && next < 0) {
      if (blocked) state = 'input';
      else if (start >= 0) state = 'running';
      else state = job.submitted && Date.now() - job.at < 15_000 ? 'queued' : 'uncertain';
    }
    return { id: job.id, termId: live ? job.termId : '', state,
      ...(observed === 'completed' && job.sessionId && { sessionId: job.sessionId }),
      summary: observed === 'completed' ? reply?.text.slice(0, 3000) : undefined };
  }

  function dispatch(key, run) {
    if (unreadable) throw new Error('Dot 작업 기록을 열 수 없어 전송을 보류했습니다.');
    for (const [k, job] of jobs) if (!pending.has(k) && Date.now() - job.at > keepMs) jobs.delete(k);
    if (pending.has(key)) return pending.get(key);
    const old = jobs.get(key);
    if (old) {
      const term = originalTerm(old);
      return { code: 200, body: { ok: true, ...(term && { term: hub.termInfo(term) }), job: view(old) } };
    }
    if (jobs.size >= 1024) return { code: 429, body: { ok: false, error: '추적 가능한 Dot 작업 수를 초과했습니다.' } };
    const job = { key, id: randomUUID(), at: Date.now() };
    jobs.set(key, job);
    try { persist(); } catch (error) { jobs.delete(key); throw error; }

    // Bind the original terminal before sending. After an interruption the same key only reads evidence.
    const bind = term => {
      if (!term) throw new Error('Dot 작업을 연결할 세션을 확인하지 못했습니다.');
      Object.assign(job, { termId: String(term.id), startedAt: startedAt(term), pid: term.pid || 0,
        title: term.title, sessionId: hub.termSessionId?.(term) || '' });
      persist();
    };
    const result = Promise.resolve().then(() => run(markerOf(job), bind)).then(result => {
      if (result.code !== 200) {
        if (!job.termId) { jobs.delete(key); persist(); }
        return result;
      }
      job.submitted = true;
      job.queueId = result.body.queueId;
      persist();
      return { ...result, body: { ...result.body, job: view(job) } };
    }).finally(() => pending.delete(key));
    pending.set(key, result);
    return result;
  }

  function get(ids, canRead, keys = new Set()) {
    const cutoff = Date.now() - keepMs;
    return [...jobs.values()].filter(job => job.at > cutoff && (ids.has(job.id) || keys.has(job.key)) &&
      canRead(job.termId, originalTerm(job))).map(job => ({ ...view(job), key: job.key, title: job.title }));
  }
  return { dispatch, get };
}

module.exports = { createDotJobs };
