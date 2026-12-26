const { createHash } = require('crypto');
const path = require('path');
const { unwrapChatPrompt } = require('./project-prompt');
const fingerprint = text => createHash('sha256').update(text.replace(/\r\n/g, '\n').trim()).digest('hex');
const sessionId = value => typeof value === 'string' && /^[\w-]{8,100}$/.test(value) ? value : null;

function projectSession(term, agent, docs, agySessionId) {
  if (!term.meta?.projectTask) return null;
  const args = term.meta.args || [];
  if (agent === 'agy') return sessionId(agySessionId);
  if (agent === 'claude') {
    const i = args.findIndex(a => a === '--session-id' || a === '--resume');
    return i < 0 ? null : sessionId(args[i + 1]);
  }
  if (agent !== 'codex') return null;
  const resume = args.indexOf('resume');
  if (resume >= 0) return sessionId(args[resume + 1]);
  const { projectPrompt, spawnedAt } = term.meta;
  if (!projectPrompt || !spawnedAt || !term.cwd) return null;
  const cwd = path.resolve(term.cwd).toLowerCase();
  let match;
  for (const d of docs) {
    if (d.agent !== 'codex' || !d.cwd) continue;
    const first = d.msgs?.find(m => m.role === 'user');
    if (!first || !(Date.parse(first.ts) >= spawnedAt - 1000) || path.resolve(d.cwd).toLowerCase() !== cwd ||
        (first.promptDigest || fingerprint(first.text)) !== projectPrompt) continue;
    if (match) return null;
    match = d;
  }
  return sessionId(match?.id);
}
function projectDeliveryResult(hub, term, { includeReply = false } = {}) {
  const at = term.meta?.projectDelivery?.at || term.meta?.spawnedAt;
  const digest = term.meta?.projectDelivery?.digest || term.meta?.projectPrompt;
  const sid = hub.termSessionId?.(term);
  const messages = sid && hub.index?.get?.(sid)?.msgs;
  if (!at || !digest || !messages?.length) return null;
  const lastUser = messages.findLastIndex(m => m.role === 'user');
  const user = messages[lastUser];
  const time = value => typeof value === 'number' ? value : Date.parse(value);
  if (!user?.text || !(time(user.ts) >= at) ||
      (user.promptDigest ? user.promptDigest !== digest :
        fingerprint(user.text) !== digest && fingerprint(unwrapChatPrompt(user.text)) !== digest)) return null;
  const reply = messages.slice(lastUser + 1).findLast(m => m.role === 'assistant'
    && String(m.text || '').trim() && !/^[⚙❓]/u.test(m.text) && time(m.ts) >= time(user.ts));
  return reply ? { at, ...(includeReply && { text: reply.text }) } : null;
}

const deliveryError = note => /^(?:전송 중 터미널 입력 상태가 바뀌었습니다\.|CLI 입력창을 확인하지 못했습니다\.|CLI 입력창에서 전송한 내용을 확인하지 못했습니다\.|작업 지시를 제출했지만 CLI가 실행을 시작했다는 신호가 없습니다\.|CLI가 확인을 요청하고 있습니다\. 터미널에서 요청 내용을 확인하세요\.)/.test(note || '');

// Only a matching delivered prompt, indexed reply and explicit end-of-turn
// can bypass the quiet-period fallback. An interrupted turn is never a result.
function codexDeliveryEnd(hub, t, cli, status, at) {
  if (cli !== 'codex' || status !== 'idle' || !at || t._pendingPrompt || t.restoring) return;
  const info = hub.termInfo?.(t);
  if (!info?.turnEndedAt || info.turnActive !== false || info.turnEndedAt < Math.max(at, info.lastInputAt || 0)) return;
  if (info.turnAborted) return 'aborted';
  if (!info.needsInput && !info.inputDraft && !info.queuedChatCount && !info.startupBlock
    && projectDeliveryResult(hub, t)?.at === at) return 'complete';
}

module.exports = { fingerprint, projectSession, sessionId, projectDeliveryResult, deliveryError, codexDeliveryEnd };
