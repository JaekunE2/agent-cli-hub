'use strict';

const { setTimeout: delay } = require('node:timers/promises');

async function runScheduledChat(hub, entry, prompt, deadline, pollMs) {
  const id = entry.sessionId;
  const chats = hub.structuredChat;
  const chat = chats.load(id);
  const origin = entry.runId ? `schedule:${entry.runId}` : 'schedule';
  const fail = (message, code) => { throw Object.assign(new Error(message), { code }); };
  if (!chat) {
    const gemini = hub.geminiChat.load(id);
    if (!gemini) fail('예약된 대화를 찾을 수 없습니다.', 'TARGET_MISSING');
    const cancel = new AbortController();
    entry.abort = () => cancel.abort();
    const timeout = AbortSignal.timeout(Math.max(1, deadline - Date.now()));
    try {
      const result = await hub.geminiChat.send(gemini, { text: prompt, revision: gemini.contents.length },
        { signal: AbortSignal.any([cancel.signal, timeout]), origin });
      const reply = result.messages.at(-1);
      if (reply?.role !== 'assistant' || !reply.text?.trim()) fail('예약된 대화의 답변을 확인하지 못했습니다.');
      return reply.text;
    } catch (error) {
      if (entry.cancelRequested) fail('스케줄 실행이 취소됐습니다.', 'REPLACED');
      if (timeout.aborted) fail('스케줄 실행 시간이 초과됐습니다.', 'TIMEOUT');
      throw error;
    } finally { entry.abort = null; }
  }
  const revision = chat.messages.length;
  if (Date.now() >= deadline) fail('스케줄 실행 시간이 초과됐습니다.', 'TIMEOUT');
  chats.send(chat, { text: prompt, revision }, origin);
  const done = chats.wait(id);
  try {
    while (Date.now() < deadline && !entry.cancelRequested) {
      if (await Promise.race([done.then(() => true), delay(pollMs, false)])) {
        const reply = chat.messages[revision + 1];
        const outcome = entry.runId ? reply?.scheduleOutcome : chat.status;
        if (outcome !== 'done') fail(chat.error || '예약된 채팅이 완료되지 않았습니다.');
        if (reply?.role !== 'assistant' || !reply.text?.trim()) fail('예약된 대화의 답변을 확인하지 못했습니다.');
        return reply.text;
      }
    }
    if (chats.wait(id) === done) chats.stop(chat);
    if (entry.cancelRequested) fail('스케줄 실행이 취소됐습니다.', 'REPLACED');
    fail('스케줄 실행 시간이 초과됐습니다.', 'TIMEOUT');
  } finally { entry.abort = null; }
}

module.exports = { runScheduledChat };
