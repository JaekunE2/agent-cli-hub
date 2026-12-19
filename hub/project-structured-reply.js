'use strict';

const { cardReplyOrigin } = require('./project-reply-changes');

function structuredReply(hub, chat, { requestId, ...session }, input) {
  const chats = hub.structuredChat;
  const marker = cardReplyOrigin(session);
  const receipt = (origin, state, error) => ({ ...session, requestId: origin.slice(marker.length), state, ...(error && { error }) });
  if (input) {
    const origin = marker + requestId;
    const view = chats.view(chat);
    if (view.status === 'uncertain') throw new Error('이전 요청의 실행 상태를 먼저 확인하세요.');
    try {
      if (input.mode === 'after') {
        if (chat.agent !== 'local') throw new Error('이 대화의 후속 메시지 대기열을 사용할 수 없습니다.');
        chats.queue(chat.id, { text: input.text }, origin);
      } else {
        chats.send(chat, { text: input.text, revision: view.revision }, origin);
      }
    } catch (err) {
      if (err.code !== 'PROJECT_CAPACITY') throw err;
      chats.holdReply(chat, { origin, text: input.text, at: Date.now(), scope: err.scope, link: err.link, runId: err.runId });
    }
    return structuredReply(hub, chats.load(chat.id), session).find(item => item.requestId === requestId);
  }
  const view = chats.view(chat);
  const messages = chat.messages;
  const lastUser = messages.findLastIndex(message => message.role === 'user');
  return [
    ...(chat.failedProjectReplies || []).filter(item => item.origin.startsWith(marker)).map(item => receipt(item.origin, item.skipped ? 'skipped' : 'failed', item.error)),
    ...messages.flatMap(({ role, origin, text, cardReplyError }, index) => {
      if (role !== 'user' || !origin?.startsWith(marker)) return [];
      if (cardReplyError) return [receipt(origin, 'failed', cardReplyError)];
      const state = index === lastUser ? ({ failed: 'failed', stopped: 'failed', uncertain: 'uncertain' }[view.status] || 'accepted') : 'accepted';
      return [{...receipt(origin, state, state === 'failed' ? view.error || '실행이 중단됐습니다.' : ''), preview:(text||'').slice(0,160)}];
    }),
    ...(chat.queue || []).filter(item => item.origin?.startsWith(marker)).map(item => ({ ...receipt(item.origin, 'queued'), preview:(item.text||'').slice(0,160) })),
    ...(chat.pendingProjectReply?.origin.startsWith(marker)
      ? [{ ...receipt(chat.pendingProjectReply.origin, 'queued'), slotWait: true, preview:(chat.pendingProjectReply.text||'').slice(0,160) }] : []),
  ].slice(-20);
}

function publishStructuredReply(hub, sessionId, origin, state) {
  if (!origin?.startsWith('card-reply:')) return;
  const [, project, task, requestId] = origin.split(':');
  hub.publishEvent?.('project-reply', {
    projectId: decodeURIComponent(project), taskId: decodeURIComponent(task), sessionId, requestId, termId: null, state,
  });
}

module.exports = { structuredReply, publishStructuredReply };
