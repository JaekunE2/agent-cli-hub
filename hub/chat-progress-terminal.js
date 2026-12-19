'use strict';
const { context, provisional, eligible } = require('./chat-progress-context');
const { settled, transition, report } = require('./chat-progress-state');
const { appendProgress, extractProgress } = require('./chat-progress-prompt');
const agyResumes = new WeakMap();
const AGY_RESUME_PROMPT = '진행 보고 직후 턴이 조기 종료되었습니다. 남은 작업을 이어서 진행하고 최종 답변을 완료해 주세요.';

// Only the authenticated dispatch path creates requests. Terminal echoes never count.
module.exports = (hub, store, start) => {
  function prepare(term, text, agent, options = {}) {
    if (!agent || term?.meta?.projectTask || !text) return;
    if (options.resend && term?._lastSubmittedPrompt) {
      const last = extractProgress(term._lastSubmittedPrompt);
      if (last.text === text) return {text:term._lastSubmittedPrompt, state(){}};
    }
    const prior = term?._pendingPromptDraft?.text;
    const retry = prior && extractProgress(prior);
    if (retry?.id && retry.text === text) {
      const key = context(hub,store,term);
      const book = store.get(key);
      const row = book?.recent.find(item => item.requestId === retry.id);
      if (row && book.enabled && book.currentId === retry.id && eligible(hub,key,term) &&
          ['sending','reconnecting','failed','running'].includes(row.status)) {
        row.status = 'sending';
        delete row.endedAt;
        store.save(book);
        return {id:retry.id,text:prior,state:(status,info)=>change(term._progressLinked || key,retry.id,status,info)};
      }
    }
    const run = start({term,agent,channel:'terminal',...options});
    if (run) return { text:run.append(text), state:run.state, id:run.id };
  }

  function change(sid,id,status,info) {
    let book = store.get(sid);
    if (!book?.recent.some(row => row.requestId === id)) {
      for (const entry of store.memory.values()) {
        if (!entry.key.startsWith('pty:') || !entry.recent.some(row => row.requestId === id)) continue;
        const term = hub.terms?.get(entry.termId);
        if (!eligible(hub,sid,term)) continue;
        if (term && provisional(term) === entry.key) {
          const known = hub.termSessionId?.(term) || term.meta?.sessionId;
          if (known && known !== sid) continue;
          term._progressLinked = sid;
        }
        store.bind(entry.key,sid);
        book = store.get(sid);
        break;
      }
    }
    const row = book?.recent.find(item => item.requestId === id && item.channel === 'terminal');
    if (!row) return;
    // Only a timestamped report for this exact request can supersede a failed
    // submission. Never resurrect a stopped turn or an explicit CLI error.
    if(row.agent==='codex' && row.status==='failed' && status==='report' &&
       (!row.reason||row.reason==='delivery') && !row.history.length &&
       info?.at>=row.endedAt && info.at<=Date.now()+1000){
      const fixed={...row,status:'running',history:[]};
      if(!report(fixed,info.percent,info.message,info.at))return;
      Object.assign(row,fixed);
      delete row.endedAt;
      delete row.reason;
      const term=hub.terms?.get(book.termId);
      const receipt=term?.meta?.queuedChatReceipt;
      if(receipt?.state==='skipped')restorePrevious(book,receipt.id);
      store.save(book);
      return;
    }
    if(status==='failed' && row.agent==='codex' && !settled(row))row.reason='cli';
    // Old AGY rows were marked unverified by the next send. Repair only
    // the matching 100% + final reply recorded before that send.
    const proof = info?.agyCompletion;
    if (row.agent === 'agy' && row.status === 'unverified' && !row.reason && status === 'done'
        && info?.final && !info.unresolved && proof?.percent === 100
        && proof.at >= row.startedAt - 999 && proof.at <= row.endedAt
        && book.recent.some(next => next.agent === 'agy' && next.channel === 'terminal'
          && next.startedAt > row.startedAt && Math.abs(next.startedAt - row.endedAt) <= 5)) {
      const fixed = {...row,status:'running',history:row.history.slice()};
      if (report(fixed,100,proof.message) && transition(fixed,'done',info)) {
        fixed.endedAt = fixed.history.at(-1).at = Math.max(row.startedAt,proof.at,row.history.at(-1)?.at || 0);
        Object.assign(row,fixed);
        store.save(book);
      }
      return;
    }
    // Older Hub builds closed a prompt at the exact instant the next was created.
    // Repair that pair only if the transcript proves they share an unbroken turn.
    const prior = status === 'running' && info?.previous && book.recent.find(item =>
      item.requestId === info.previous && item.channel === 'terminal' && item.agent === 'codex');
    const resume = prior && prior.status === 'stopped' && prior.endedAt === row.startedAt && prior.startedAt < row.startedAt;
    if (resume) { prior.status='running'; delete prior.endedAt; }
    if ((status === 'report' ? report(row,info.percent,info.message,info.at) : transition(row,status,info)) || resume) store.save(book);
  }

  function restorePrevious(book,source){
    const current=book.recent.find(r=>r.requestId===book.currentId);
    if(!source||current?.agent!=='codex'||current.channel!=='terminal'||
       current.source!==source||current.status!=='failed'||current.history.length)return;
    const previous=book.recent.find(r=>r.agent==='codex'&&r.channel==='terminal'&&
      !settled(r)&&(r.history.length||r.candidate));
    if(!previous)return;
    book.currentId=previous.requestId;
    return true;
  }
  function skipped(term,source){
    const book=store.active(context(hub,store,term));
    if(book&&restorePrevious(book,source))store.save(book);
  }

  function observe(term, info) {
    const key = info.sessionId || term._progressLinked || provisional(term);
    if (info.sessionId && store.memory.has(provisional(term))) context(hub,store,term,info.sessionId);
    const book = store.memory.get(key);
    if (!book || book.termId !== String(term.id)) return;
    const row = book.recent.find(item => item.channel === 'terminal');
    if (!row) return;
    if (info.turnStoppedAt || term.exited != null) {
      const ids = hub.index?.get?.(key)?._smart?.ids;
      if (ids?.length > 1 && ids.includes(row.requestId)) {
        for (const other of book.recent) {
          if (other === row || other.channel !== 'terminal' || !ids.includes(other.requestId)) continue;
          if (term.exited == null && !(info.turnStoppedAt >= other.startedAt)) continue;
          if (transition(other,term.exited ? 'failed' : 'stopped')) store.save(book);
        }
      }
    }
    if (settled(row)) {
      // Some CLIs close their output stream before the next overview sees the stop.
      const at = info.turnStoppedAt;
      if (at >= row.startedAt && at <= row.endedAt && ['done','no-report','unverified'].includes(row.status)) {
        if (row.history.at(-1)?.percent === 100) row.history.pop();
        const prior = row.history.at(-1);
        Object.assign(row, {status:'stopped', percent:prior?.percent ?? null, message:prior?.message || ''});
        store.save(book);
      }
      return;
    }
    const status = (info.turnStoppedAt >= row.startedAt || (info.turnAborted && info.turnEndedAt >= row.startedAt)) ? 'stopped'
      : term.exited != null ? (term.exited ? 'failed' : 'stopped')
      : ['permission','confirmation'].includes(info.startupBlock) ? 'approval'
      : info.needsInput ? 'waiting' : term.restoring ? 'reconnecting'
      : info.status === 'busy' ? 'running' : null;
    if (status && transition(row,status)) store.save(book);
    if (!status && info.status === 'idle' && !info.startupBlock && !info.needsInput &&
        info.lastOutputAt >= row.startedAt && Date.now() - info.lastOutputAt > 3000) {
      if (row.agent === 'agy') {
        const doc = hub.index?.get?.(key);
        const lastReportAt = row.history.at(-1)?.at || row.startedAt;
        if (doc?._smart?.id === row.requestId && doc._smart.agyReply) {
          if (transition(row,'done',{final:true})) store.save(book);
        } else if ((row.history.length > 0 || info.turnEndedAt >= row.startedAt) &&
            Date.now() - Math.max(info.lastOutputAt, lastReportAt) > 4000) {
          const prev = agyResumes.get(row) || { count: 0, lastAt: 0 };
          if (row.status === 'running' && row.history.length > 0 && row.percent !== 100 && !row.candidate &&
              !term.restoring && term.exited == null && typeof hub.writeInteractiveTerm === 'function' &&
              prev.count < 3 && Date.now() - prev.lastAt > 10000) {
            agyResumes.set(row, { count: prev.count + 1, lastAt: Date.now() });
            const nudge = appendProgress(AGY_RESUME_PROMPT, row.requestId, 'tag');
            void Promise.resolve(hub.writeInteractiveTerm(term, nudge))
              .then(async (ok) => {
                if (!ok || term.exited != null) return;
                await new Promise((r) => setTimeout(r, 350));
                if (term.exited != null) return;
                await hub.writeInteractiveTerm(term, '\r');
                const seqAfterEnter = term._interactiveInputSeq;
                await new Promise((r) => setTimeout(r, 1200));
                if (term.exited != null || term._interactiveInputSeq !== seqAfterEnter) return;
                const live = typeof hub.termInfo === 'function' ? hub.termInfo(term) : null;
                if (live?.status === 'idle' && !live.needsInput && !live.startupBlock) {
                  await hub.writeInteractiveTerm(term, '\r');
                }
              })
              .catch(() => {});
          } else if (Date.now() - Math.max(info.lastOutputAt, lastReportAt, prev.lastAt) > 6000) {
            if (transition(row,'done',{final:false})) store.save(book);
          }
        }
      } else if (info.turnEndedAt >= row.startedAt && row.status === 'running' &&
          Date.now() - Math.max(info.lastOutputAt, info.turnEndedAt) > 6000) {
        if (transition(row,'done',{final:!!row.candidate})) store.save(book);
      }
    }
  }
  return { prepare, change, observe, skipped };
};
