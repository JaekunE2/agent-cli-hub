'use strict';
const { randomUUID, createHash } = require('node:crypto');
const { unwrapChatPrompt } = require('./project-prompt');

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
  const loadedAt = Date.now();
  const termClaims = new Set();

  async function hubApi(p, body, timeout = 30000) {
    const base = getBaseUrl?.();
    const token = getToken?.();
    if (!base || !token) throw new Error('Hub local API unavailable');
    const init = {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'x-token': token, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    };
    let res, data;
    for (let attempt = 0; ; attempt++) {
      try {
        res = await fetch(`${base}${p}`, init);
        data = await res.json();
        if (![502, 503, 504].includes(res.status)) break;
      } catch (err) {
        if (attempt >= 2 || init.signal.aborted || body) throw err;
      }
      if (attempt >= 2 || body) break;
      await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
    }
    if (!res.ok || data?.ok === false) {
      throw Object.assign(new Error(data?.error || `Hub API HTTP ${res.status}`), { code: data?.code, status:res.status,delivery:data?.delivery });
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

  const runMarker = runId => `[스케줄 실행 ID: ${runId}]`;

  function scheduledTurn(runId, termId, sessionId) {
    const term = hub.terms?.get(String(termId));
    const doc = (sessionId && hub.index?.get(sessionId)) || (term && hub.termDocOf?.(term));
    const messages = doc?.msgs || [];
    const at = messages.findLastIndex(message => message.role === 'user' &&
      (message.scheduleMarker || String(unwrapChatPrompt(message.text) || '').trimEnd().split(/\r?\n/).at(-1)?.trim()) === runMarker(runId));
    if (at < 0) return {};
    const end = messages.findIndex((message, index) => index > at && message.role === 'user');
    const response = messages.slice(at + 1, end < 0 ? undefined : end).findLast(message => message.role === 'assistant' &&
      typeof message.text === 'string' && message.text.trim() && !/^\s*[⚙❓]/u.test(message.text));
    return { reply: response?.text, pending: !!response?.workResult?.pending,
      completed: !!(response?.codexTurnId || (response?.workResult && !response.workResult.pending)), current: end < 0 };
  }

  function getTermTurnStatus(overview, termId, fallbackSessionId) {
    const liveTerm = hub.terms?.get(String(termId));
    const listed = (overview.terms || []).find((x) => String(x.id) === String(termId));
    const info = liveTerm && hub.termInfo?.(liveTerm);
    const t = info ? { ...listed, ...info } : listed;
    if (!t) return { alive: false, status: 'exited', sessionId: fallbackSessionId || null };
    const sid = t.sessionId || (liveTerm && hub.termSessionId?.(liveTerm)) || fallbackSessionId || null;
    if (t.exited === null && (t.needsInput || t.startupBlock)) return { alive: true, status: 'waiting', sessionId: sid, hasAgent: true, startupBlock: t.startupBlock };
    if (t.codex || t.agent === 'codex') {
      return { alive: t.exited === null, status: t.status || 'idle', sessionId: sid, hasAgent: true, turnActive: t.turnActive };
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
        if (!entry.sessionId && spec.cli === 'local') {
          const chat = hub.structuredChat.create({ agent: 'local', cwd: spec.cwd, serverId: spec.accountId, account: spec.model });
          entry.sessionId = chat.id;
        }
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
          if (st.startupBlock && !['hooks-running', 'copy-mode'].includes(st.startupBlock)) break;
          if (!['busy', 'waiting', 'working'].includes(st.status)) break;
          await new Promise((r) => setTimeout(r, pollMs));
        }
      }

      if (entry.cancelRequested) throw Object.assign(new Error('Cancelled'), { code: 'REPLACED' });
      if (Date.now() >= deadline) throw Object.assign(new Error('선택한 세션이 실행 가능 상태가 되지 않았습니다.'), { code: 'TIMEOUT' });

      if (term) {
        entry.termId = termId;
        entry.sessionId = hub.termSessionId?.(term) || spec.sessionId || null;
      } else {
        if (spec.termId && !spec.sessionId) {
          throw Object.assign(new Error('선택한 터미널이 닫혔고 이어갈 대화 ID가 없습니다.'), { code: 'TARGET_MISSING' });
        }
        // Open a normal Hub working session (with resume if sessionId exists)
        const launch = {
          launchId: createHash('sha256').update('schedule-launch:' + spec.runId).digest('hex'),
          kind: spec.cli || 'codex',
          cwd: spec.cwd,
          ...(spec.sessionId ? { resume: spec.sessionId } : {}),
          account: String(spec.accountId || 'default').startsWith('agyswap:') ? 'default' : (spec.accountId || 'default'),
          ...(spec.model ? { model: spec.model } : {}),
          ...(spec.effort ? { effort: spec.effort } : {}),
          rememberPreferences:false,
          skipPermissions: !spec.guarded,
          trustStartupHooks: !spec.guarded,
        };
        const created = await hubApi('/api/term/new', launch).catch(async error => {
          if (error.status && error.status < 500) throw error;
          return hubApi('/api/term/launch', launch, 16000).catch(() => { throw error; });
        });
        termId = String(created.id || '');
        if (!termId) throw new Error('Failed to open Hub session');
        entry.termId = termId;
        entry.sessionId = created.sessionId || spec.sessionId || null;
        if (spec.sessionId && created.sessionId && spec.sessionId !== created.sessionId) {
          throw Object.assign(new Error('열린 대화가 스케줄의 대상 대화와 일치하지 않습니다.'), { code: 'TARGET_MISSING' });
        }
        if (spec.accountId && spec.accountId!=='default' && created.account?.id !== spec.accountId) {
          throw Object.assign(new Error('생성된 세션의 계정이 스케줄에 지정된 계정과 다릅니다.'), { code: 'ACCOUNT_UNAVAILABLE' });
        }
      }

      // Wait for the turn to start and complete
      if (entry.cancelRequested) throw Object.assign(new Error('Cancelled'), { code: 'REPLACED' });
      term = hub.terms?.get(termId);
      const record = { id: spec.runId, startedAt: entry.startedAt, deadline };
      if (termClaims.has(termId)) throw new Error('이 세션에 다른 스케줄 요청이 진행 중입니다.');
      termClaims.add(termId);
      entry.claimed = termId;
      if (hub.ptyPost) {
        if (!term) throw new Error('스케줄 요청을 기록할 터미널을 찾을 수 없습니다.');
        const saved = await hub.ptyPost(termId, '/meta', { id: termId, meta: { scheduleRun: record } });
        if (!saved?.ok) throw new Error('스케줄 요청의 실행 기록을 저장하지 못했습니다.');
        term.meta = { ...term.meta, scheduleRun: record };
      }
      const runPrompt = `${prompt}\n\n${runMarker(spec.runId)}`;
      await require('./schedule-delivery')(hubApi,{
        deliveryId: createHash('sha256').update('schedule:' + spec.runId).digest('hex'),
        id: Number(termId), expectedStartedAt: term?.startedAt || term?.meta?.spawnedAt,
        text: runPrompt, submit: true, waitForReady: true, resendIfMissing: true, trustStartupHooks: !spec.guarded,
      },entry,deadline,()=>scheduledTurn(spec.runId,termId,entry.sessionId).current!==undefined);
      entry.state = 'running';
      let reply = '';
      while (Date.now() < deadline) {
        if (entry.cancelRequested) {
          if (scheduledTurn(spec.runId, termId, entry.sessionId).current) {
            await hubApi('/api/term/send', { id: Number(termId), keys: ['esc'] });
          }
          throw Object.assign(new Error('Cancelled'), { code: 'REPLACED' });
        }
        await new Promise((r) => setTimeout(r, pollMs));
        const ov = await hubApi('/api/overview');
        const st = getTermTurnStatus(ov, termId, entry.sessionId);
        if (st.sessionId) entry.sessionId = st.sessionId;
        const result = scheduledTurn(spec.runId, termId, entry.sessionId);
        reply = result.reply;
        const complete = !result.pending && st.turnActive !== true &&
          (st.status === 'idle' || (result.completed && st.status !== 'waiting'));
        if (reply && (st.alive ? st.hasAgent && complete : hub.terms?.get(termId)?.exited === 0)) {
          break;
        }
        if (!st.alive) throw new Error('스케줄 응답을 확인하기 전에 터미널이 종료됐습니다.');
      }

      if (Date.now() >= deadline && !entry.cancelRequested) {
        throw Object.assign(new Error('Schedule run timed out'), { code: 'TIMEOUT' });
      }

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
        outputSummary: reply.slice(-1500),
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
    } finally {
      if (entry.claimed) termClaims.delete(entry.claimed);
    }
  }

  const runner = {
    start(spec) {
      if (!getBaseUrl?.() || !getToken?.()) {
        return fallback?.start({ ...spec, stdinText: promptFor(spec) });
      }
      if (activeRuns.has(spec.runId)) return;
      const entry = {
        runId: spec.runId,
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
      const term = [...(hub.terms?.values() || [])].find(candidate => candidate.meta?.scheduleRun?.id === id);
      if (term) {
        const rec = term.meta.scheduleRun;
        const termId = String(term.id);
        const sessionId = hub.termSessionId?.(term) || targetSnapshot?.sessionId;
        const { reply, pending, completed, current } = scheduledTurn(id, termId, sessionId);
        if (targetSnapshot?.candidate && current === false) return {state:'uncertain'};
        const info = hub.termInfo?.(term);
        const done = info && !pending && info.turnActive !== true && !info.needsInput && !info.startupBlock &&
          (info.status === 'idle' || completed);
        if (reply && !pending && (term.exited === null ? done : term.exited === 0)) return { state: 'finished', result: {
          runId: id, startedAt: rec.startedAt, termId, sessionId, exitCode: 0,
          outcome: 'succeeded', outputSummary: reply.slice(-1500),
        } };
        if (Number.isInteger(term.exited) && !pending) return {state:'closed'};
        if (term.exited === null && Date.now() < rec.deadline) return { state: 'running', termId, sessionId, startedAt: rec.startedAt };
        return { state: 'uncertain' };
      }
      const sessionId = targetSnapshot?.sessionId;
      const chat = sessionId && hub.structuredChat?.load(sessionId);
      const gemini = !chat && sessionId && hub.geminiChat?.load(sessionId);
      const messages = chat?.messages || (gemini && hub.geminiChat.view(gemini).messages);
      if (messages) {
        const index = messages.findIndex(item => item.role === 'user' && item.origin === `schedule:${id}`);
        const reply = index >= 0 && messages[index + 1];
        if (reply?.role === 'assistant' && reply.text?.trim() && (gemini || reply.scheduleOutcome === 'done')) {
          return { state: 'finished', result: { runId: id, sessionId, startedAt: targetSnapshot.startedAt,
            exitCode: 0, outcome: 'succeeded', outputSummary: reply.text.slice(-1500) } };
        }
        if (index >= 0 && chat && hub.structuredChat.wait?.(sessionId)) return {state:'running',sessionId,startedAt:targetSnapshot.startedAt};
        if(index>=0 && chat && ['failed','stopped'].includes(chat.status))return {state:'closed'};
        if (index >= 0) return { state: 'uncertain' };
      }
      if (hub.getPtyHostPid && !hub.getPtyHostPid() && Date.now() - loadedAt < 30000) return { state: 'starting' };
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
  return withVerification(hub, runner);
}

function withVerification(hub, runner) {
  if (!hub.verifyProjectBehavior) return runner;

  const recover = runner.recover;
  const verifying = new Map();
  runner.recover = (id, target) => {
    const active = verifying.get(id);
    if (active?.done) {
      verifying.delete(id);
      return { state: 'finished', result: active.result };
    }
    if (active) return { state: 'running', startedAt: active.result.startedAt,
      termId: active.result.termId, sessionId: active.result.sessionId };
    const evidence = recover(id, target);
    if (evidence.state !== 'finished' || evidence.result.outcome !== 'succeeded' || !target?.verification) return evidence;
    const result = evidence.result;
    const finish = (status, message) => {
      if (status === 'pass') return { ...result, verificationStatus: 'pass' };
      return { ...result, outcome: 'failed', reason: status === 'fail' ? 'VERIFICATION_FAILED' : 'VERIFICATION_UNCONFIRMED',
        verificationStatus: status === 'fail' ? 'fail' : 'unknown', exitCode: 1, errorSummary: message };
    };
    const history = target.appId ? hub.verificationRuns?.forApp(target.appId, target.primaryCwd)
      : result.sessionId ? hub.verificationRuns?.list(result.sessionId) : undefined;
    const previous = history?.find(run => run.scheduleRunId === id && run.automatic);
    if (previous) return { state: 'finished', result: finish(previous.status, previous.evidence?.summary || '자동 검증 결과를 확인할 수 없습니다.') };
    if ((!target.appId && !result.sessionId) || !target.primaryCwd) return { state: 'finished', result: finish('unknown', '자동 검증에 연결할 대화나 작업 폴더가 없습니다.') };
    const check = { result };
    verifying.set(id, check);
    const verify = async () => {
      if (target.appId && await require('./app-verification').appRoot(hub, target.appId) !== target.primaryCwd) {
        throw Error('검증할 앱 작업 폴더가 변경됐습니다.');
      }
      const scope = target.appId ? { appId:target.appId } : { sid:result.sessionId };
      return hub.verifyProjectBehavior(undefined, undefined, target.primaryCwd, target.verification,
        { ...scope, scheduleRunId: id, automatic: true });
    };
    void verify()
      .then(run => { check.result = finish(run.status, run.evidence?.summary || '자동 검증 결과를 확인할 수 없습니다.'); },
        error => { check.result = finish('unknown', error.message); })
      .finally(() => { check.done = true; });
    return { state: 'running', startedAt: result.startedAt, termId: result.termId, sessionId: result.sessionId };
  };
  return runner;
}

function promptFor(spec) {
  const refs = spec.referenceDirs?.length ? `[참고 폴더]\n${spec.referenceDirs.join('\n')}` : '';
  return [String(spec.stdinText || '').trim(), refs].filter(Boolean).join('\n\n');
}

module.exports = { createScheduleTermRunner, findScheduleTerm, withVerification };
