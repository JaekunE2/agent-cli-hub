'use strict';

const { DRAFT, staleCodexMessage, composerText, isPlaceholder } = require('./prompt-submission');
const { randomUUID } = require('node:crypto');
const { extractProgress } = require('./chat-progress-prompt');
const {editable,editQueue,blockedBy}=require('./queue-edit');
const { chatQueueState } = require('./chat-queue-state');
const { terminalSessionOf, assertTermSession, dispatchTerminalPrompt, codexResumeFailure, submissionBlockMessage, sessionStartupBlock, waitForTerminalInput,
  repairRestoredTerminalInput } = require('./term-manager');
const { MISSING_SOURCE, codexResumeSessionId } = require('./codex-resume');
const { terminalReplyChanges } = require('./project-terminal-reply-changes');

function createQueuedChat(hub, onChange, beforeSend, afterSend = () => {}, startReview) {
  const changes = terminalReplyChanges(hub);
  const updates = new WeakMap();
  const items = term => term.meta?.queuedChat || [];
  const cardReceipts = term => term.meta?.cardReplyReceipts || [];
  const serialize = (term, action) => {
    const current = (updates.get(term) || Promise.resolve()).then(action);
    updates.set(term, current.catch(() => {}));
    return current;
  };
  const save = async (term, queuedChat, receipt) => {
    assertTermSession(hub,term,undefined,{allowExited:true});
    const history = term.meta?.queuedChatReceipts || (term.meta?.queuedChatReceipt ? [term.meta.queuedChatReceipt] : []);
    const meta = { queuedChat, ...(receipt && { queuedChatReceipt: receipt,
      queuedChatReceipts:[...history.filter(r=>r.id!==receipt.id),receipt].slice(-64).map(({id,state,at,coopNote})=>({id,state,at,...(coopNote && {coopNote})})) }),
      ...(receipt?.cardReply && { cardReplyReceipts: [...cardReceipts(term), receipt].slice(-20) }) };
    const result = await hub.ptyPost(term.id, '/meta', { id: term.id, meta });
    if (!result?.ok) throw new Error('대기 메시지를 터미널에 저장하지 못했습니다.');
    const waiting = item => item.slotWait && !item.state;
    const before = items(term).some(waiting);
    Object.assign(term.meta ||= {}, meta);
    if (term.meta.projectTask && before !== queuedChat.some(waiting)) {
      require('./project-capacity').noteReply(hub, term.meta.projectTask, term.id, !before);
    }
    onChange();
    for (const card of receipt?.cardReply ? [receipt] : queuedChat.filter(item => item.projectFollowup?.cardReply)) {
      const { error, ...event } = cardReplyView(term, card);
      hub.publishEvent?.('project-reply', event);
    }
  };
  const identify = list => list.map(item => item.id ? item : { id: randomUUID(), ...item });
  const pending = term => term.exited === null && hub.terms.get(term.id) === term;
  const receiptFor = (item, state) => ({ id: item.id, state, at: Date.now(),
    ...(item.projectFollowup ? { projectFollowup: true } : {}),
    ...(item.projectFollowup?.cardReply ? { cardReply: item.projectFollowup, preview: item.text?.slice(0, 160) } : {}) });
  function cardReplyView(term, item) {
    const { projectId, taskId, sessionId } = item.cardReply || item.projectFollowup;
    return { projectId, taskId, termId: String(term.id), sessionId: sessionId || hub.termSessionId?.(term) || null,
      requestId: item.id, at: item.at, state: item.state === 'confirmed' ? 'accepted' : chatQueueState(term, item),
      ...(item.slotWait && { slotWait: true }),
      ...(item.error && { error: item.error }) };
  }
  const replies = (term, projectId, taskId) => [...cardReceipts(term), ...items(term)]
    .filter(item => {
      const scope = item.cardReply || item.projectFollowup;
      return scope?.cardReply && scope.projectId === projectId && scope.taskId === taskId;
    }).map(item => ({ ...cardReplyView(term, item), preview: (item.text || item.preview || '').slice(0,160) }));
  const recoverySession = (term, item) => {
    if (item.review || item.projectFollowup || term.exited === null || chatQueueState(term, item) !== 'not-sent' || item.code !== MISSING_SOURCE) return '';
    return codexResumeSessionId(term);
  };
  const read = term => {
    const n = Math.max(40, term.rows || 0);
    const raw = (hub.readTermForInput || hub.readTerm)(term, n).join('\n');
    const screen = hub.stripAnsi?.(raw) || raw;
    return { screen, draft: composerText(screen, hub.termCursorLine?.(term, n)) };
  };
  function inputBlock(term, entry) {
    const { screen, draft } = read(term);
    const block = submissionBlockMessage(screen);
    if (block) return block;
    if (term.restoring || draft === null) return staleCodexMessage(screen.trimEnd().split('\n')) || 'CLI 입력창을 확인하지 못했습니다.';
    const prompt = entry?.prompt ?? entry?.text;
    const compactBase = (v) => String(v || '').replace(/\s+\[Hub SMART [a-f0-9]{24}\][\s\S]*$/i, '').replace(/[\s\u00b7]/g, '');
    const sameWrappedDraft = !!draft && !!prompt && compactBase(draft) === compactBase(prompt);
    const hasSmartDraft = /\[Hub SMART [a-f0-9]{24}\]/i.test(draft || '');
    const ownDraft = (entry?.retry && (draft === prompt.trimEnd() || sameWrappedDraft ||
      (extractProgress(term._pendingPromptDraft?.text).text === prompt && term._pendingPromptDraft.draft === draft
        && term._pendingPromptDraft.inputSeq === term._interactiveInputSeq))) || (hasSmartDraft && sameWrappedDraft);
    return draft && !isPlaceholder(draft) && !ownDraft
      ? DRAFT : '';
  }
  async function discardOwnDraft(term, entry) {
    const draft = term._pendingPromptDraft;
    if (!draft?.draft || extractProgress(draft.text).text !== (entry.prompt ?? entry.text)) return;
    const stillOwned = () => {
      try { assertTermSession(hub,term,entry.expectedSessionId); } catch { return false; }
      if (!pending(term) || term._promptSubmission || hub.codexStatus?.(term) === 'busy'
        || term._interactiveInputSeq !== draft.inputSeq || term._pendingPromptDraft !== draft) return false;
      const input = read(term);
      return !sessionStartupBlock(input.screen) && input.draft === draft.draft;
    };
    if (!stillOwned()) return;
    try { await hub.workspaceExecution?.guardTerm(term); }
    catch { return; }
    if (!stillOwned()) return;
    const result = await hub.ptyPost(term.id, '/write', { id: term.id, data: '\x05\x15' });
    if (!result?.ok) throw new Error('터미널에 남은 전송 초안을 정리하지 못했습니다.');
    term._pendingPromptDraft = undefined;
  }
  const enqueue = (term, text, prompt = text, retry = false, projectFollowup, immediate = false, afterTurn = false, cooperate, review, deliveryId, expectedSessionId) => serialize(term, async () => {
    if (!pending(term)) throw new Error('대기 메시지를 저장할 터미널이 종료됐습니다.');
    assertTermSession(hub,term,expectedSessionId);
    if (review) {
      if (!require('./review-return').matches(hub,term,review)) throw new Error('원래 세션이 변경됐습니다.');
      const prior = [...items(term), ...(term.meta?.queuedChatReceipts || [])].find(row=>row.id===review.id);
      if (prior) return prior;
    }
    const existing = projectFollowup && items(term).find(item => item.id === projectFollowup.id);
    if (existing) return existing;
    const receipt = projectFollowup?.cardReply && cardReceipts(term).find(item => item.id === projectFollowup.id);
    if (receipt) return receipt;
    if (immediate && (term._promptSubmission || term._projectDispatchPending || term._queuedChatSubmitting || items(term).length)) {
      throw new Error('앞선 입력을 처리 중입니다. 현재 작업 후 전달을 선택하세요.');
    }
    if (items(term).length >= 20) throw new Error('터미널 대기 메시지가 20개를 넘을 수 없습니다.');
    const agent=hub.agentOf?.(term);
    const item = { ...(expectedSessionId && {expectedSessionId}), ...(afterTurn && !projectFollowup && !review && agent && {agent}),
      id: projectFollowup?.id || review?.id || require('./terminal-receipts').queueKey(deliveryId) || randomUUID(), text, ...(review && {review}), ...(cooperate && { cooperate }), ...(prompt !== text && { prompt }), ...(retry && { retry }),
      ...(projectFollowup && { projectFollowup }), ...(afterTurn && { afterTurn }), ...(immediate && { sending: true }), at: Date.now() };
    if (immediate) term._queuedChatSubmitting = true;
    try {
      await save(term, [...identify(items(term)), item]);
      if (immediate) await submit(term, items(term), items(term).length - 1, true);
    } finally {
      if (immediate) term._queuedChatSubmitting = false;
    }
    return item;
  });
  async function details(term) {
    if (items(term).some(item => !item.id)) {
      await serialize(term, async () => {
        if (items(term).some(item => !item.id)) await save(term, identify(items(term)));
      });
    }
    const live = pending(term);
    const bound = items(term).some(item=>item.expectedSessionId) && terminalSessionOf(hub,term);
    const info=live && items(term).length ? hub.termInfo?.(term) : null;
    const screen = live && items(term).length ? read(term).screen : '';
    const lock = sessionStartupBlock(screen) === 'conversation-lock' ? submissionBlockMessage(screen) : '';
    const stale = screen && staleCodexMessage(screen.trimEnd().split('\n'));
    return {
      items: items(term).map((item, index) => item.expectedSessionId && item.expectedSessionId !== bound ? {
        id:item.id, at:item.at, state:chatQueueState(term,item), code:'SESSION_CHANGED', otherSession:true,
        ...(item.revision && {revision:item.revision}),
      } : ({
        ...(live && editable(term,item) && {editable:true,revision:item.revision||item.id,startedAt:term.startedAt}),
        ...(item.revision && {revision:item.revision}),
        ...(live && {blockedBy:blockedBy(term,item,index,info)}),
        ...(item.agent && item.agent!=='codex' && {afterOnly:true}),
        id: item.id, ...(item.cooperate && { cooperate:item.cooperate }), ...(item.afterTurn && { afterTurn: true }), text: item.text, at: item.at, state: chatQueueState(term, item),
        error: (chatQueueState(term, item) === 'not-sent' && lock)
          || (item.error === DRAFT && stale) || item.error || (term.exited !== null ? '대기 메시지를 저장할 터미널이 종료됐습니다.'
          : index === 0 && !item.sending ? inputBlock(term, item) : undefined), code: item.code,
        canRecover: Boolean(recoverySession(term, item)),
        ...(item.projectFollowup && { projectFollowup: true }),
      })),
      receipt: term.meta?.queuedChatReceipt || null, receipts:term.meta?.queuedChatReceipts || [], live,
    };
  }
  const resolve = (term, id, action, expectedState, scope, input) => serialize(term, async () => {
    if (input) assertTermSession(hub,term,input.expectedSessionId,{startedAt:input.expectedStartedAt,allowExited:true});
    const queue = items(term);
    const index = queue.findIndex(item => item.id === id);
    const item = queue[index];
    const state = item && chatQueueState(term, item);
    const follow = item?.projectFollowup;
    if (scope && (!follow?.cardReply || follow.projectId !== scope.projectId || follow.taskId !== scope.taskId
      || (follow.sessionId || hub.termSessionId?.(term) || null) !== scope.sessionId)) throw new Error('카드 대기열이 변경됐습니다.');
    if (!item || state === 'submitting' || (expectedState && state !== expectedState)) {
      throw new Error('대기 메시지 상태가 변경됐습니다. 다시 확인하세요.');
    }
    if(input && item.revision && input.revision!==item.revision)
      throw Error('다른 화면에서 메시지가 변경됐습니다. 목록을 다시 확인하세요.');
    if (action!=='skip') assertTermSession(hub,term,item.expectedSessionId,{allowExited:true});
    if (action==='up' || action==='down')
      assertTermSession(hub,term,queue[index+(action==='up' ? -1 : 1)]?.expectedSessionId);
    if(['edit','up','down'].includes(action)){
      if(!pending(term)||!input)throw Error('세션 연결을 확인하세요.');
      return save(term,editQueue(hub,term,queue,index,input));
    }
    if(item.agent && item.agent!=='codex' && action==='send-now')throw Error('현재 작업 완료 후 전송할 수 있습니다.');
    const rest = queue.filter((_, i) => i !== index);
    if (action === 'send-now' && pending(term) && ['queued', 'not-sent'].includes(state)) {
      if (term._promptSubmission || term._projectDispatchPending) throw new Error('터미널 입력을 전송 중입니다.');
      await waitForTerminalInput(hub, term, 5000);
      await submit(term, queue, index, true);
    } else if (action === 'retry' && pending(term) && ['uncertain', 'not-sent'].includes(state)) {
      await save(term, queue.map((value, i) => i === index
        ? { ...item, sending:undefined,state:undefined,error:undefined,code:undefined, retry: true } : value));
    } else if (action === 'skip' || (action === 'confirm' && state === 'uncertain')) {
      if (state !== 'queued') await discardOwnDraft(term, item);
      const receipt = index === 0 || item.projectFollowup?.cardReply
        ? receiptFor(item, action === 'confirm' ? 'acknowledged' : 'skipped') : undefined;
      await save(term, rest, receipt);
      if(action==='skip')hub.chatProgress?.skipped?.(term,id);
    } else {
      throw new Error('현재 메시지에 이 동작을 적용할 수 없습니다.');
    }
  });
  const recover = (term, id, launch) => serialize(term, async () => {
    const [first, ...rest] = items(term);
    const resume = first?.id === id && recoverySession(term, first);
    if (!resume) throw new Error('대기 메시지 상태가 변경됐습니다. 다시 확인하세요.');
    assertTermSession(hub,term,first.expectedSessionId,{allowExited:true});
    term._queuedChatSubmitting = true;
    try {
      // A restart after launching leaves an uncertain receipt and cannot send the same prompt twice.
      await save(term, [{ ...first, state: undefined, sending: true }, ...rest]);
      let target;
      try { target = await launch(resume, first.text); }
      catch (error) {
        const state = error.delivery === 'not-sent' ? 'not-sent' : 'uncertain';
        await save(term, [{ ...first, state, error: error.message }, ...rest]);
        throw error;
      }
      await confirmed(term, rest, first, hub.terms.get(String(target.id)));
      return target;
    } finally {
      term._queuedChatSubmitting = false;
      onChange();
    }
  });
  async function confirmed(term, rest, item, owner) {
    const receipt = receiptFor(item, 'confirmed');
    await save(term, rest, receipt);
    if (!item.cooperate) return;
    const coopNote = owner ? startReview(owner, item.cooperate, item.text) : '복구 세션을 확인할 수 없어 검토를 건너뛰었습니다.';
    if (coopNote) await save(term, rest, { ...receipt, coopNote });
  }
  function waitingForTurn(term, item) {
    if (!item.afterTurn) return false;
    const info = hub.termInfo(term);
    return info.turnActive === true || info.status !== 'idle' || info.needsInput || info.startupBlock ||
      (term.lastInputAt && Date.now() - term.lastInputAt < 2000);
  }
  const drain = async term => {
    if (term.restoring || term._promptSubmission || term._projectDispatchPending || term._projectSlot) return;
    const queue = identify(items(term));
    const [first, ...rest] = queue;
    if (!first || first.sending || first.state) return;
    if (pending(term) && waitingForTurn(term, first)) return;
    if (first.projectFollowup && pending(term) && projectInputBusy(term)) {
      // A late startup menu makes the project look busy until the readiness check handles it.
      if (!term.meta?.trustStartupHooks || !sessionStartupBlock(read(term).screen)) return;
    }
    if (pending(term)) {
      try { assertTermSession(hub,term,first.expectedSessionId); }
      catch(error){
        if(error.code!=='SESSION_CHANGED')throw error;
        await save(term,[{...first,state:'not-sent',error:error.message,code:error.code},...rest]);
        return;
      }
      await repairRestoredTerminalInput(hub, term);
    }
    const problem = first.agent && first.agent!=='codex' ? '' : codexResumeFailure(hub, term);
    if (problem) {
      await save(term, [{ ...first, state: 'not-sent', error: problem, code: MISSING_SOURCE }, ...rest]);
      return;
    }
    if (!pending(term)) return;
    try { await waitForTerminalInput(hub, term, 5000); } catch { return; }
    if (term._promptSubmission || term._projectDispatchPending || inputBlock(term, first)) return;
    await submit(term, queue, 0);
  };
  async function submit(term, queue, index, immediate = false) {
    const item = queue[index];
    if (!pending(term) || (!immediate && waitingForTurn(term, item))) return;
    let prompt = item.prompt ?? item.text;
    const update = (entry) => queue.map((value, i) => i === index ? entry : value);
    let reserved = false;
    term._queuedChatSubmitting = true;
    try {
      if (item.projectFollowup && !item.projectFollowup.cardReply && projectInputBusy(term)) return;
      const link = item.projectFollowup || term.meta?.projectTask;
      if (link) {
        const project = hub.projects?.list?.().find(p => p.id === link.projectId);
        const task = project?.tasks.find(t => t.id === link.taskId);
        if (task?.lastRun?.termId === term.id && task.reviewStatus === 'awaiting-input') {
          term._slotReadyUntil = Date.now() + 5000;
          if (term._projectSlot || !require('./project-capacity').freeSlots(hub, project, task.id)) {
            if (!item.slotWait || item.sending || item.state) {
              const scope = require('./project-terminal-resume').scope(task);
              const followup = item.projectFollowup;
              await save(term, update({ ...item, slotWait: true, sending: undefined, state: undefined, error: undefined,
                ...(followup && { projectFollowup: { ...followup, scope: followup.scope || scope } }) }));
            }
            return;
          }
          reserved = term._projectSlot = true;
        }
      }
      try {
        assertTermSession(hub,term,item.expectedSessionId);
        if(item.agent && item.agent!==hub.agentOf?.(term)) throw Error('대상 CLI가 변경되어 전송하지 않았습니다.');
        await beforeSend(term, prompt, item);
      }
      catch (error) {
        await save(term, update({ ...item, sending: undefined, state: 'not-sent', error: error.message, ...(error.code && {code:error.code}) }));
        return;
      }
      await save(term, update({ ...item, state: undefined, error: undefined, sending: true }));
      let smart;
      try {
        await changes.begin(term, item, prompt);
        const startedAt = Date.now();
        const cli = item.projectFollowup?.agent || item.review?.agent || item.agent || 'codex';
        if(!pending(term) || item.agent && item.agent!==hub.agentOf?.(term))
          throw Object.assign(new Error('대상 CLI가 변경되어 전송하지 않았습니다.'),{delivery:'not-sent'});
        if (item.review && !require('./review-return').matches(hub,term,item.review))
          throw Object.assign(new Error('검토 요청의 원래 세션이 변경됐습니다.'),{delivery:'not-sent'});
        if(!item.review&&!item.projectFollowup&&!immediate&&!item.retry&&hub.withProjectMemory)
          prompt=await hub.withProjectMemory(term,cli,prompt);
        if (!item.projectFollowup) smart = hub.chatProgress?.prepare(term,prompt,cli,{source:item.id});
        await dispatchTerminalPrompt(hub, term, smart?.text || prompt, { cli,expectedSessionId:item.expectedSessionId,
          immediate: immediate && (!item.projectFollowup || item.projectFollowup.cardReply),
          resend: !!item.retry || item.state === 'not-sent', repeatSubmit: false });
        smart?.state('running');
        if (item.projectFollowup) await afterSend(term, prompt, item, startedAt);
      } catch (error) {
        smart?.state(error.delivery === 'unconfirmed' ? 'reconnecting' : 'failed',{deliveryFailed:true});
        changes.cancel(term);
          if (error.delivery === 'not-sent' && error.code === 'CLI_CONFIRMATION_PENDING') {
            await save(term, update({ ...item, sending: undefined, state: undefined, error: undefined, code: undefined }));
            return;
          }
        await save(term, update({ ...item, state: error.delivery === 'not-sent' ? 'not-sent' : 'uncertain',
          error: error.message, code: error.code }));
        return;
      }
      await confirmed(term, queue.filter((_, i) => i !== index), item, term);
    } finally {
      if (reserved) term._projectSlot = false;
      term._queuedChatSubmitting = false;
      onChange();
    }
  }
  function projectInputBusy(term) {
    const info = hub.termInfo(term);
    return info.status === 'busy' || info.needsInput || info.startupBlock || (term.lastOutputAt && Date.now() - term.lastOutputAt < 4500);
  }
  const active = new WeakSet();
  function tick() {
    const tasks = [];
    const pendingChanges = new Set(changes.terms());
    for (const term of new Set([...hub.terms.values(), ...pendingChanges])) {
      if ((!items(term).length && !pendingChanges.has(term)) || active.has(term)) continue;
      active.add(term);
      tasks.push(serialize(term, async () => { if (!await changes.settle(term)) await drain(term); }).catch(error => {
        console.warn('Hub chat queue:', term.id, error.message);
      }).finally(() => active.delete(term)));
    }
    return Promise.all(tasks);
  }
  return { enqueue, items, details, resolve, recover, inputBlock, tick, replies };
}

module.exports = { createQueuedChat };
