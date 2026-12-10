'use strict';

const { composerText, isPlaceholder } = require('./prompt-submission');
const { randomUUID } = require('node:crypto');
const { chatQueueState } = require('./chat-queue-state');
const { dispatchTerminalPrompt, codexResumeFailure, submissionBlockMessage, sessionStartupBlock, waitForTerminalInput,
  repairRestoredTerminalInput } = require('./term-manager');
const { MISSING_SOURCE, codexResumeSessionId } = require('./codex-resume');

function createQueuedChat(hub, onChange, beforeSend, afterSend = () => {}) {
  const updates = new WeakMap();
  const items = term => term.meta?.queuedChat || [];
  const serialize = (term, action) => {
    const current = (updates.get(term) || Promise.resolve()).then(action);
    updates.set(term, current.catch(() => {}));
    return current;
  };
  const save = async (term, queuedChat, receipt) => {
    const meta = { queuedChat, ...(receipt && { queuedChatReceipt: receipt }) };
    const result = await hub.ptyPost(term.id, '/meta', { id: term.id, meta });
    if (!result?.ok) throw new Error('대기 메시지를 터미널에 저장하지 못했습니다.');
    Object.assign(term.meta ||= {}, meta);
    onChange();
  };
  const identify = list => list.map(item => item.id ? item : { id: randomUUID(), ...item });
  const pending = term => term.exited === null && hub.terms.get(term.id) === term;
  const receiptFor = (item, state) => ({ id: item.id, state, at: Date.now(), preview: item.text.slice(0, 160),
    ...(item.projectFollowup ? { projectFollowup: true } : {}) });
  const recoverySession = (term, item) => {
    if (item.projectFollowup || term.exited === null || chatQueueState(term, item) !== 'not-sent' || item.code !== MISSING_SOURCE) return '';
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
    if (term.restoring || draft === null) return 'CLI 입력창을 확인하지 못했습니다.';
    const prompt = entry?.prompt ?? entry?.text;
    const ownDraft = entry?.retry && (draft === prompt.trimEnd() ||
      (term._pendingPromptDraft?.text === prompt && term._pendingPromptDraft.draft === draft
        && term._pendingPromptDraft.inputSeq === term._interactiveInputSeq));
    return draft && !isPlaceholder(draft) && !ownDraft
      ? 'CLI 입력창에 제출되지 않은 다른 내용이 있습니다. 터미널에서 내용을 확인하세요.' : '';
  }
  async function discardOwnDraft(term, entry) {
    const draft = term._pendingPromptDraft;
    if (!draft?.draft || draft.text !== (entry.prompt ?? entry.text)) return;
    const stillOwned = () => {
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
  const enqueue = (term, text, prompt = text, retry = false, projectFollowup) => serialize(term, async () => {
    if (!pending(term)) throw new Error('대기 메시지를 저장할 터미널이 종료됐습니다.');
    const existing = projectFollowup && items(term).find(item => item.id === projectFollowup.id);
    if (existing) return existing;
    if (items(term).length >= 20) throw new Error('터미널 대기 메시지가 20개를 넘을 수 없습니다.');
    const item = { id: projectFollowup?.id || randomUUID(), text, ...(prompt !== text && { prompt }), ...(retry && { retry }),
      ...(projectFollowup && { projectFollowup }), at: Date.now() };
    await save(term, [...identify(items(term)), item]);
    return item;
  });
  async function details(term) {
    if (items(term).some(item => !item.id)) {
      await serialize(term, async () => {
        if (items(term).some(item => !item.id)) await save(term, identify(items(term)));
      });
    }
    const live = pending(term);
    const screen = live && items(term).length ? read(term).screen : '';
    const lock = sessionStartupBlock(screen) === 'conversation-lock' ? submissionBlockMessage(screen) : '';
    return {
      items: items(term).map((item, index) => ({
        id: item.id, text: item.text, at: item.at, state: chatQueueState(term, item),
        error: (chatQueueState(term, item) === 'not-sent' && lock)
          || item.error || (term.exited !== null ? '대기 메시지를 저장할 터미널이 종료됐습니다.'
          : index === 0 && !item.sending ? inputBlock(term, item) : undefined), code: item.code,
        canRecover: Boolean(recoverySession(term, item)),
        ...(item.projectFollowup && { projectFollowup: true }),
      })),
      receipt: term.meta?.queuedChatReceipt || null, live,
    };
  }
  const resolve = (term, id, action, expectedState) => serialize(term, async () => {
    const queue = items(term);
    const index = queue.findIndex(item => item.id === id);
    const item = queue[index];
    const state = item && chatQueueState(term, item);
    if (!item || state === 'submitting' || (expectedState && state !== expectedState)) {
      throw new Error('대기 메시지 상태가 변경됐습니다. 다시 확인하세요.');
    }
    const rest = queue.filter((_, i) => i !== index);
    if (action === 'send-now' && pending(term) && ['queued', 'not-sent'].includes(state)) {
      if (term._promptSubmission || term._projectDispatchPending) throw new Error('터미널 입력을 전송 중입니다.');
      await waitForTerminalInput(hub, term, 5000);
      await submit(term, queue, index, true);
    } else if (action === 'retry' && pending(term) && ['uncertain', 'not-sent'].includes(state)) {
      await save(term, queue.map((value, i) => i === index
        ? { id, text: item.text, prompt: item.prompt, at: item.at, retry: true,
          ...(item.projectFollowup && { projectFollowup: item.projectFollowup }) } : value));
    } else if (action === 'skip' || (action === 'confirm' && state === 'uncertain')) {
      if (state !== 'queued') await discardOwnDraft(term, item);
      await save(term, rest, index === 0 ? receiptFor(item, action === 'confirm' ? 'acknowledged' : 'skipped') : undefined);
    } else {
      throw new Error('현재 메시지에 이 동작을 적용할 수 없습니다.');
    }
  });
  const recover = (term, id, launch) => serialize(term, async () => {
    const [first, ...rest] = items(term);
    const resume = first?.id === id && recoverySession(term, first);
    if (!resume) throw new Error('대기 메시지 상태가 변경됐습니다. 다시 확인하세요.');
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
      await save(term, rest, receiptFor(first, 'confirmed'));
      return target;
    } finally {
      term._queuedChatSubmitting = false;
      onChange();
    }
  });
  const drain = async term => {
    if (term.restoring || term._promptSubmission || term._projectDispatchPending) return;
    const queue = identify(items(term));
    const [first, ...rest] = queue;
    if (!first || first.sending || first.state) return;
    if (first.projectFollowup && pending(term) && projectInputBusy(term)) return;
    if (pending(term)) await repairRestoredTerminalInput(hub, term);
    const problem = codexResumeFailure(hub, term);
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
    const prompt = item.prompt ?? item.text;
    const update = (entry) => queue.map((value, i) => i === index ? entry : value);
    term._queuedChatSubmitting = true;
    try {
      if (item.projectFollowup && projectInputBusy(term)) return;
      try { await beforeSend(term, prompt, item); }
      catch (error) {
        await save(term, update({ ...item, state: 'not-sent', error: error.message }));
        return;
      }
      await save(term, update({ ...item, state: undefined, error: undefined, sending: true }));
      try {
        const startedAt = Date.now();
        await dispatchTerminalPrompt(hub, term, prompt, { cli: item.projectFollowup?.agent || 'codex', immediate: immediate && !item.projectFollowup,
          resend: !!item.retry || item.state === 'not-sent', repeatSubmit: false });
        if (item.projectFollowup) await afterSend(term, prompt, item, startedAt);
      } catch (error) {
        await save(term, update({ ...item, state: error.delivery === 'not-sent' ? 'not-sent' : 'uncertain',
          error: error.message, code: error.code }));
        return;
      }
      await save(term, queue.filter((_, i) => i !== index), receiptFor(item, 'confirmed'));
    } finally {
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
    for (const term of hub.terms.values()) {
      if (!items(term).length || active.has(term)) continue;
      active.add(term);
      tasks.push(serialize(term, () => drain(term)).catch(() => {}).finally(() => active.delete(term)));
    }
    return Promise.all(tasks);
  }
  return { enqueue, items, details, resolve, recover, inputBlock, tick };
}

module.exports = { createQueuedChat };
