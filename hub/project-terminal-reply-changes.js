'use strict';

const { fingerprint } = require('./project-history');
const { unwrapChatPrompt } = require('./project-prompt');
const { beginReplyChanges } = require('./project-reply-changes');

function terminalReplyChanges(hub) {
  const pending = new Map();
  function cancel(term) {
    const run = pending.get(term);
    if (run) run.capture.valid = false;
    run?.capture.release();
    pending.delete(term);
  }
  async function begin(term, item, prompt) {
    const overlapping = pending.has(term);
    cancel(term);
    if (overlapping || !item.projectFollowup?.cardReply || !hub.gitCheckpoints) return;
    const info = hub.termInfo(term);
    if (info.status !== 'idle' || info.needsInput || info.startupBlock) return;
    const seq = term._interactiveInputSeq;
    const capture = await beginReplyChanges(hub, term.cwd, item.id, term.id);
    if (!capture) return;
    if (seq !== term._interactiveInputSeq || hub.termInfo(term).status !== 'idle') return capture.release();
    pending.set(term, { seq, capture, cwd: term.cwd, scope: item.projectFollowup,
      digest: fingerprint(unwrapChatPrompt(prompt)), at: Date.now() });
  }
  async function settle(term) {
    const run = pending.get(term);
    if (!run) return false;
    const sid = hub.termSessionId?.(term);
    if (!run.capture.valid || hub.terms.get(term.id) !== term || term.exited !== null || term.cwd !== run.cwd
      || term._interactiveInputSeq !== run.seq || (run.scope.sessionId && run.scope.sessionId !== sid)) {
      cancel(term);
      return false;
    }
    const info = hub.termInfo(term);
    if (info.status !== 'idle' || info.needsInput || info.startupBlock) {
      run.idleAt = 0;
      return false;
    }
    run.idleAt ||= Date.now();
    const messages = (sid && hub.index?.get?.(sid)?.msgs) || [];
    const index = messages.findLastIndex(message => message.role === 'user');
    const user = messages[index];
    const reply = user?.text && Date.parse(user.ts) >= run.at && (user.promptDigest || fingerprint(unwrapChatPrompt(user.text))) === run.digest
      && messages.slice(index + 1).findLast(message => message.role === 'assistant' && message.text?.trim()
        && !/^\s*[⚙❓]/u.test(message.text) && Date.parse(message.ts) >= Date.parse(user.ts));
    if (!reply) {
      if (Date.now() - run.idleAt < 10000) return true;
      cancel(term);
      return false;
    }
    try {
      const changes = await run.capture.finish();
      if (changes && term._interactiveInputSeq === run.seq && hub.termSessionId?.(term) === sid && hub.termInfo(term).status === 'idle') {
        const cardReplyChanges = [...(term.meta.cardReplyChanges || []), { ...changes, requestId: run.scope.id,
          projectId: run.scope.projectId, taskId: run.scope.taskId, sessionId: sid, ts: reply.ts, digest: fingerprint(reply.text) }].slice(-20);
        const result = await hub.ptyPost(term.id, '/meta', { id: term.id, meta: { cardReplyChanges } });
        if (!result?.ok) throw new Error('checkpoint pair could not be saved');
        term.meta.cardReplyChanges = cardReplyChanges;
      }
    } finally { cancel(term); }
    return false;
  }
  return { begin, settle, cancel, terms: () => pending.keys() };
}

module.exports = { terminalReplyChanges };
