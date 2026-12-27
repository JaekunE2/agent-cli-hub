'use strict';

const { freeSlots } = require('./project-capacity');
const { setWaiting } = require('./project-response');
const { cardReplyOrigin } = require('./project-reply-changes');

function scope(chat, p, t) {
  const data = [p.id, t.id, t.lastRun.apiAttemptId, t.lastRun.startedAt, p.cwd, t.version,
    t.worktreePath, t.title, t.detail, t.checks, t.writePaths, t.prerequisites || t.after, t.apiExecution,
    chat.cwd, chat.account, chat.serverId, chat.model, chat.effort, chat.settingsRevision, chat.messages.length];
  return require('node:crypto').createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

function guard(hub, chat, origin, held) {
  const pending = chat.pendingProjectReply;
  if (pending && pending.origin !== origin) throw new Error('먼저 접수한 카드 답장이 실행 대기 중입니다.');
  for (const p of hub.projects?.list?.() || []) {
    const t = p.tasks?.find(t => t.lastRun?.apiChatId === chat.id && t.stage === 'doing' && !t.reviewPaused);
    if (t?.reviewStatus !== 'awaiting-input') continue;
    const link = { projectId: p.id, taskId: t.id };
    if ((pending || held) && ((pending || held).scope !== scope(chat, p, t)
      || (pending && !origin?.startsWith(cardReplyOrigin(link)))
      || hub.deletingProjects?.has(p.id) || hub.projects.hasUnconfirmedSubChat?.(p.id, t.id))) break;
    if (!freeSlots(hub, p, t.id)) {
      throw Object.assign(new Error('동시 실행 한도 대기 중입니다. 빈자리가 생기면 다시 시도하세요.'),
        { code: 'PROJECT_CAPACITY', scope: scope(chat, p, t), link, runId: t.lastRun.apiAttemptId });
    }
    return () => {
      setWaiting(hub, p, t, '');
      hub.projects.markExecution?.(link, t.lastRun.apiAttemptId, 'writing');
      hub.projectEvents?.watch?.(p.id, t.id, t.lastRun);
    };
  }
  if (pending || held) throw new Error('원래 작업이나 대화가 변경되어 답장을 전달하지 않았습니다.');
}

function resume(hub, chat) {
  const next = chat.pendingProjectReply;
  if (!next) return false;
  try {
    hub.structuredChat.send(chat, { text: next.text, revision: chat.messages.length }, next.origin);
    return true;
  } catch (err) {
    if (err.code === 'PROJECT_CAPACITY') return true;
    if (!chat.pendingProjectReply) throw err;
    hub.structuredChat.holdReply(chat, { ...next, error: err.message });
    return true;
  }
}

function dispatchAnswers(hub, project) {
  let handled = false;
  for (const t of project.tasks) {
    const id = t.lastRun?.apiChatId;
    if (!id || t.reviewStatus !== 'awaiting-input' || t.stage !== 'doing' || t.reviewPaused) continue;
    const chats = hub.structuredChat;
    if (chats?.resumeAnswer?.(id)) handled = true;
    else if (t.timeline?.at(-1)?.phase === 'reply-queued' && resume(hub, chats?.load?.(id) || {})) handled = true;
  }
  return handled;
}

module.exports = { guard, resume, dispatchAnswers };
