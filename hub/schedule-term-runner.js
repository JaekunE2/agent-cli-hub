'use strict';
const { randomUUID } = require('node:crypto');

function findScheduleTerm(hub, { termId, sessionId, termStartedAt }) {
  const byId = hub.terms?.get(String(termId || ''));
  const matches = t => t?.exited === null && (sessionId
    ? hub.termSessionId?.(t) === sessionId
    : !termStartedAt || (t.startedAt || t.meta?.spawnedAt) === termStartedAt);
  if (matches(byId)) return byId;
  return sessionId ? [...(hub.terms?.values() || [])].find(matches) : null;
}

// Runs CLI schedules inside real Hub terminal sessions (existing open session or normal Hub session)
// so execution is naturally visible and traceable in Work Sessions and chat history.
function createScheduleTermRunner({ getBaseUrl, getToken, hub, fallback, pollMs = 1500 }) {
  const activeRuns = new Map(); // runId -> { state, startedAt, termId, sessionId, cancelRequested, result }

  async function hubApi(p, body) {
    const base = getBaseUrl?.();
    const token = getToken?.();
    if (!base || !token) throw new Error('Hub local API unavailable');
    const res = await fetch(`${base}${p}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'x-token': token, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      throw Object.assign(new Error(data?.error || `Hub API HTTP ${res.status}`), { code: data?.code });
    }
    return data;
  }

  function stripAnsi(text) {
    return (hub.stripAnsi ? hub.stripAnsi(text) : String(text || '')).replace(/\r/g, '');
  }

  function readTermTail(termId, n = 40) {
    const t = hub?.terms?.get(String(termId));
    if (!t || !hub.readTerm) return '';
    const lines = hub.readTerm(t, n) || [];
    return stripAnsi(lines.join('\n')).trim();
  }

  function lastReply(termId, sessionId) {
    const term = hub.terms?.get(String(termId));
    const doc = (sessionId && hub.index?.get(sessionId)) || (term && hub.termDocOf?.(term));
    const messages = doc?.msgs || [];
    const at = messages.findLastIndex(message => message.role === 'assistant');
    return at < 0 ? '' : JSON.stringify([doc.id, at, messages[at].ts, messages[at].text]);
  }

  function getTermTurnStatus(overview, termId, fallbackSessionId) {
    const t = (overview.terms || []).find((x) => String(x.id) === String(termId));
    if (!t) return { alive: false, status: 'exited', sessionId: fallbackSessionId || null };
    const sid = t.sessionId || fallbackSessionId || null;
    if (t.codex || t.agent === 'codex') {
      return { alive: t.exited === null, status: t.status || 'idle', sessionId: sid, hasAgent: true };
    }
    const live = sid ? (overview.live || []).find((s) => s.sessionId === sid) : null;
    return {
      alive: t.exited === null,
      status: live?.status || t.status || 'idle',
      sessionId: sid,
      hasAgent: Boolean(live || t.agent === 'claude' || t.agent === 'agy'),
    };
  }

  async function executeRun(spec, entry) {
    const timeoutMs = Math.max(15_000, Number(spec.timeoutMs) || 900_000);
    const deadline = Date.now() + timeoutMs;
    const prompt = promptFor(spec);

    try {
      if (spec.structured) {
        const { runScheduledChat } = require('./schedule-chat-runner');
        entry.state = 'running';
        const reply = await runScheduledChat(hub, entry, prompt, deadline, pollMs);
        entry.state = 'finished';
        entry.result = { runId: spec.runId, token: randomUUID(), startedAt: entry.startedAt,
          finishedAt: new Date().toISOString(), exitCode: 0, sessionId: entry.sessionId, reason: null,
          outcome: 'succeeded', outputSummary: reply.slice(-1500), errorSummary: '' };
        return;
      }
      let term = findScheduleTerm(hub, spec);
      let termId = term ? String(term.id) : '';

      if (term) {
        // Wait briefly if the chosen open session is currently busy
        while (Date.now() < deadline && !entry.cancelRequested) {
          const ov = await hubApi('/api/overview');
          const st = getTermTurnStatus(ov, termId, spec.sessionId);
          if (!st.alive) { term = null; termId = ''; break; }
          if (st.status !== 'busy') break;
          await new Promise((r) => setTimeout(r, pollMs));
        }
      }

      if (entry.cancelRequested) throw Object.assign(new Error('Cancelled'), { code: 'REPLACED' });
      if (Date.now() >= deadline) throw Object.assign(new Error('선택한 세션이 실행 가능 상태가 되지 않았습니다.'), { code: 'TIMEOUT' });

      if (term) {
        entry.termId = termId;
        entry.sessionId = hub.termSessionId?.(term) || spec.sessionId || null;
        entry.state = 'running';
      } else {
        if (spec.termId && !spec.sessionId) {
          throw Object.assign(new Error('선택한 터미널이 닫혔고 이어갈 대화 ID가 없습니다.'), { code: 'TARGET_MISSING' });
        }
        // Open a normal Hub working session (with resume if sessionId exists)
        const created = await hubApi('/api/term/new', {
          kind: spec.cli || 'codex',
          cwd: spec.cwd,
          ...(spec.sessionId ? { resume: spec.sessionId } : {}),
          account: String(spec.accountId || 'default').startsWith('agyswap:') ? 'default' : (spec.accountId || 'default'),
          ...(spec.model ? { model: spec.model } : {}),
          ...(spec.effort ? { effort: spec.effort } : {}),
          skipPermissions: true,
        });
        termId = String(created.id || '');
        if (!termId) throw new Error('Failed to open Hub session');
        entry.termId = termId;
        entry.sessionId = created.sessionId || spec.sessionId || null;
        entry.state = 'running';
        if (spec.sessionId && created.sessionId && spec.sessionId !== created.sessionId) {
          throw Object.assign(new Error('열린 대화가 스케줄의 대상 대화와 일치하지 않습니다.'), { code: 'TARGET_MISSING' });
        }
        if (spec.accountId?.startsWith('agyswap:') && created.account?.id !== spec.accountId) {
          throw Object.assign(new Error('Antigravity의 현재 로그인 계정이 스케줄 계정과 다릅니다.'), { code: 'ACCOUNT_UNAVAILABLE' });
        }
      }

      // Wait for the turn to start and complete
      const before = lastReply(termId, entry.sessionId);
      if (entry.cancelRequested) throw Object.assign(new Error('Cancelled'), { code: 'REPLACED' });
      await hubApi('/api/term/send', { id: Number(termId), text: prompt, submit: true, waitForReady: true, resendIfMissing: true });
      let sawBusy = false;
      const waitStart = Date.now();
      while (Date.now() < deadline) {
        if (entry.cancelRequested) {
          await hubApi('/api/term/send', { id: Number(termId), keys: ['esc'] }).catch(() => {});
          throw Object.assign(new Error('Cancelled'), { code: 'REPLACED' });
        }
        await new Promise((r) => setTimeout(r, pollMs));
        const ov = await hubApi('/api/overview');
        const st = getTermTurnStatus(ov, termId, entry.sessionId);
        if (st.sessionId) entry.sessionId = st.sessionId;
        if (!st.alive) throw new Error('스케줄 응답을 확인하기 전에 터미널이 종료됐습니다.');
        if (st.status === 'busy') sawBusy = true;
        const reply = Date.now() - waitStart > 6000 ? lastReply(termId, entry.sessionId) : '';
        if (st.hasAgent && st.status !== 'busy' && (sawBusy || (reply && reply !== before))) {
          break;
        }
      }

      if (Date.now() >= deadline && !entry.cancelRequested) {
        throw Object.assign(new Error('Schedule run timed out'), { code: 'TIMEOUT' });
      }

      const tail = readTermTail(termId, 30);
      entry.state = 'finished';
      entry.result = {
        runId: spec.runId,
        token: randomUUID(),
        startedAt: entry.startedAt,
        finishedAt: new Date().toISOString(),
        exitCode: 0,
        sessionId: entry.sessionId,
        termId: entry.termId,
        reason: null,
        outcome: 'succeeded',
        outputSummary: tail.slice(-1500),
        errorSummary: '',
      };
    } catch (err) {
      const reason = ['REPLACED', 'TIMEOUT', 'TARGET_MISSING', 'ACCOUNT_UNAVAILABLE'].includes(err?.code) ? err.code : 'CLI_FAILED';
      entry.state = 'finished';
      entry.result = {
        runId: spec.runId,
        token: randomUUID(),
        startedAt: entry.startedAt,
        finishedAt: new Date().toISOString(),
        exitCode: reason === 'REPLACED' ? null : 1,
        sessionId: entry.sessionId,
        termId: entry.termId,
        reason,
        outcome: reason === 'REPLACED' ? 'cancelled' : 'failed',
        outputSummary: readTermTail(entry.termId, 20).slice(-1000),
        errorSummary: err?.message || 'Schedule execution failed',
      };
    }
  }

  return {
    start(spec) {
      if (!getBaseUrl?.() || !getToken?.()) {
        return fallback?.start({ ...spec, stdinText: promptFor(spec) });
      }
      if (activeRuns.has(spec.runId)) return;
      const entry = {
        state: 'starting',
        startedAt: new Date().toISOString(),
        termId: spec.termId ? String(spec.termId) : '',
        sessionId: spec.sessionId || null,
        cancelRequested: false,
        result: null,
      };
      activeRuns.set(spec.runId, entry);
      void executeRun(spec, entry);
    },
    recover(id, targetSnapshot) {
      const entry = activeRuns.get(id);
      if (entry) {
        if (entry.state === 'finished') {
          activeRuns.delete(id);
          return { state: 'finished', result: entry.result };
        }
        return {
          state: entry.state === 'running' ? 'running' : 'starting',
          startedAt: entry.startedAt,
          termId: entry.termId,
          sessionId: entry.sessionId,
        };
      }
      if (targetSnapshot?.termId && hub?.terms?.get(String(targetSnapshot.termId))?.exited === null) {
        // After a Hub restart, if the terminal still exists, hand back closed/interrupted cleanly
        return { state: 'closed' };
      }
      return fallback ? fallback.recover(id, targetSnapshot) : { state: 'closed' };
    },
    requestCancel(id, targetSnapshot) {
      const entry = activeRuns.get(id);
      if (entry) {
        entry.cancelRequested = true;
        entry.abort?.();
        return;
      }
      return fallback?.requestCancel(id, targetSnapshot);
    },
    cleanup(ids, before) {
      return fallback?.cleanup?.(ids, before);
    },
  };
}

function promptFor(spec) {
  const refs = spec.referenceDirs?.length ? `[참고 폴더]\n${spec.referenceDirs.join('\n')}` : '';
  return [String(spec.stdinText || '').trim(), refs].filter(Boolean).join('\n\n');
}

module.exports = { createScheduleTermRunner, findScheduleTerm };
