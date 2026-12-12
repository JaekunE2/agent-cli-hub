'use strict';

const slots = new Map();

const { layout, createVerification } = require('./project-check-batches');

async function limited(project, fn) {
  const { id, maxConcurrent: limit = 2 } = project;
  while (slots.get(id)?.size >= limit) await Promise.race(slots.get(id));
  const active = slots.get(id) || new Set();
  slots.set(id, active);
  let release;
  const done = new Promise(r => { release = r; });
  active.add(done);
  try { return await fn(); }
  finally {
    active.delete(done);
    if (!active.size) slots.delete(id);
    release();
  }
}

const outcomes = ['APPROVE', 'REJECT', 'UNVERIFIED'];

async function reviewChecks(project, state, inspect, update, gate = Promise.resolve(), join) {
  const { items } = state;
  const parts = layout(state, project.maxConcurrent);
  update('검증 준비 · ' + parts.length + '개 묶음');
  const jobs = parts.map(async (part, index) => {
    if (join && part[0]?.file && !part.some(r => r.startedAt)) await join(part);
    const batch = part.filter(r => !r.reused);
    if (!batch.length) {
      update('사전 통과');
      return { verdict: 'APPROVE', reason: part.map(r => r.reason).join('\n') };
    }
    if (!batch[0].file) await gate;
    return limited(project, async () => {
      for (const row of batch) row.startedAt ||= Date.now();
      update('세부 검증 진행 중', true);
      const result = await inspect(batch.map(({ id, text, file }) => ({ id, text, ...(file && { file }) })), index);
      const checks = result?.checks;
      const rows = batch.map(item => Array.isArray(checks) && checks.find(row => row?.id === item.id));
      if (!outcomes.includes(result?.verdict) || checks?.length !== batch.length ||
          rows.some(row => !outcomes.includes(row?.verdict) || typeof row.reason !== 'string' || !row.reason.trim())) {
        throw Object.assign(new Error('세부 검증 결과 또는 항목별 근거가 누락되었습니다.'), { code: 'REVIEW_INVALID_RESULT', reviewCompleted: true });
      }
      rows.forEach((row, i) => Object.assign(batch[i], { verdict: row.verdict, reason: row.reason.trim().slice(0, 300),
        finishedAt: Date.now(), reusable: row.verdict === 'APPROVE' && (result.verdict === 'APPROVE' || rows.some(r => r.verdict === 'REJECT')) }));
      update('세부 검증 ' + items.filter(i => i.verdict).length + '/' + items.length);
      return result;
    });
  });
  const all = await Promise.allSettled(jobs);
  const error = all.find(r => r.reason?.code === 'REVIEW_UNCERTAIN') || all.find(r => r.status === 'rejected');
  if (error) throw error.reason;
  const results = all.map(r => r.value);
  const failures = [...items, ...results].filter(r => r.verdict !== 'APPROVE');
  return {
    verdict: failures.some(r => r.verdict === 'REJECT') ? 'REJECT' : failures.length ? 'UNVERIFIED' : 'APPROVE',
    reason: (failures.length ? failures : results.length ? results : items).map(r => r.id ? `#${r.id} ${r.text} · ${r.reason}` : r.reason).join('\n').slice(0, 1500),
  };
}

module.exports = { createVerification, reviewChecks, limited };
