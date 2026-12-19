'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { redactSecrets } = require('./ai-delegation');

const MAX_CHAINS = 50;

function createSessionChains(hub, file, { getLastReply, spawnTarget } = {}) {
  let rows = [];
  if (file) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) rows = parsed;
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
  let ticking = false;

  function persist(next) {
    rows = next.slice(0, MAX_CHAINS);
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(rows, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  function saveRow(row, patch) {
    const updated = { ...row, ...patch };
    persist([updated, ...rows.filter((r) => r.id !== row.id)]);
    return updated;
  }

  function addChain(input = {}) {
    const sourceTermId = String(input.sourceTermId || '').trim();
    const targetMode = input.targetMode === 'new' ? 'new' : 'existing';
    const targetTermId = String(input.targetTermId || '').trim();
    const targetAgent = ['claude', 'codex', 'agy'].includes(String(input.targetAgent || '')) ? String(input.targetAgent) : 'codex';
    const targetCwd = String(input.targetCwd || '').trim();
    const promptTemplate = String(input.promptTemplate || '').trim();
    const includeLastReply = input.includeLastReply !== false;

    if (!sourceTermId) throw new Error('선행 세션(sourceTermId)을 선택하세요.');
    if (!promptTemplate) throw new Error('후속 작업 프롬프트를 입력하세요.');
    if (targetMode === 'existing' && !targetTermId) throw new Error('대상 세션(targetTermId)을 선택하세요.');
    if (targetMode === 'existing' && targetTermId === sourceTermId) throw new Error('선행 세션과 대상 세션은 달라야 합니다.');
    if (targetMode === 'new' && !targetCwd) throw new Error('새 세션을 열 작업 폴더(targetCwd)를 지정하세요.');

    const record = {
      id: `chain-${crypto.randomBytes(5).toString('hex')}`,
      sourceTermId,
      targetMode,
      targetTermId: targetMode === 'existing' ? targetTermId : '',
      targetAgent,
      targetCwd: targetMode === 'new' ? targetCwd : '',
      promptTemplate: promptTemplate.slice(0, 4000),
      includeLastReply,
      state: 'waiting',
      createdAt: Date.now(),
      triggeredAt: null,
      lastError: '',
    };
    persist([record, ...rows]);
    return record;
  }

  function cancelChain(id) {
    const row = rows.find((r) => r.id === id);
    if (!row) return false;
    if (row.state === 'waiting') saveRow(row, { state: 'cancelled' });
    return true;
  }

  function removeChain(id) {
    const before = rows.length;
    persist(rows.filter((r) => r.id !== id));
    return rows.length !== before;
  }

  function defaultLastReply(term) {
    if (!term) return '';
    try {
      const sid = hub?.termSessionId?.(term);
      const doc = sid ? hub?.index?.get?.(sid) : null;
      const msgs = Array.isArray(doc?.msgs) ? doc.msgs : [];
      const lastAsst = [...msgs].reverse().find((m) => m && m.role === 'assistant' && String(m.text || '').trim());
      if (lastAsst) return redactSecrets(String(lastAsst.text)).slice(0, 4000);
    } catch {}
    if (term.buf) {
      return redactSecrets(String(term.buf).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')).slice(-2000).trim();
    }
    return '';
  }

  function buildPrompt(chain, lastReply) {
    const safeReply = redactSecrets(String(lastReply || '')).slice(0, 4000);
    if (chain.promptTemplate.includes('{{lastReply}}')) {
      return chain.promptTemplate.replace(/\{\{lastReply\}\}/g, safeReply || '(이전 응답 없음)');
    }
    if (chain.includeLastReply && safeReply) {
      return `${chain.promptTemplate}\n\n[이전 세션(t:${chain.sourceTermId}) 요약]\n${safeReply}`;
    }
    return chain.promptTemplate;
  }

  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const waiting = rows.filter((r) => r.state === 'waiting');
      for (const row of waiting) {
        const src = hub?.terms?.get?.(row.sourceTermId);
        if (!src) continue;
        const doneAt = Number(src.turnEndedAt || 0);
        const interrupted = !!(src.turnStoppedAt || src.turnAborted);
        const busy = src.status === 'busy' || !!src.needsInput || !!src.startupBlock;
        if (busy || interrupted || doneAt <= row.createdAt) continue;

        // Mark triggered BEFORE dispatch to guarantee at-most-once firing.
        const claimed = saveRow(row, { state: 'triggered', triggeredAt: Date.now(), lastError: '' });
        try {
          const reply = getLastReply ? await getLastReply(src) : defaultLastReply(src);
          const prompt = buildPrompt(claimed, reply);
          let targetId = claimed.targetTermId;
          if (claimed.targetMode === 'new') {
            if (typeof spawnTarget !== 'function') throw new Error('새 세션 생성 핸들러가 없습니다.');
            targetId = await spawnTarget({ agent: claimed.targetAgent, cwd: claimed.targetCwd, title: `chain:${claimed.id}` });
          }
          if (!targetId) throw new Error('대상 세션을 확인할 수 없습니다.');
          if (typeof hub?.sendSessionPrompt !== 'function') throw new Error('sendSessionPrompt unavailable');
          const ok = await hub.sendSessionPrompt(targetId, prompt);
          if (!ok) saveRow(claimed, { state: 'error', lastError: '대상 세션에 프롬프트를 전달하지 못했습니다.' });
        } catch (err) {
          saveRow(claimed, { state: 'error', lastError: String(err?.message || err).slice(0, 240) });
        }
      }
    } finally {
      ticking = false;
    }
  }

  return {
    addChain,
    cancelChain,
    removeChain,
    listChains: () => rows.map((r) => ({ ...r })),
    tick,
    buildPrompt,
  };
}

module.exports = { createSessionChains };
