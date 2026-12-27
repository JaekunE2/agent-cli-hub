'use strict';

const { sessionId } = require('./project-history');

function excerpts(messages = [], requestFor) {
  const visible = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const { role, text } = messages[i] || {};
    if (!['user', 'assistant'].includes(role) || typeof text !== 'string' || !text.trim() || /^\s*[⚙❓]/u.test(text)) continue;
    if (requestFor && role !== 'assistant') continue;
    if (requestFor && visible.length === 20) break;
    if (!requestFor && visible.length === 4) {
      if (visible.some(message => message.role === 'assistant')) break;
      if (role !== 'assistant') continue;
      visible.pop();
    }
    const requestId = role === 'assistant' && requestFor?.(messages[i]);
    visible.push({ role, text: text.trim().slice(0, 1600), truncated: text.trim().length > 1600, ...(requestId && { requestId }) });
  }
  return visible.reverse();
}

function projectLeaderActivity(hub, project, task, requestFor) {
  const history = messages => ({
    messages: excerpts(messages),
    ...(requestFor && { answers: excerpts(messages, requestFor) }),
  });
  const chatId = task.lastRun?.apiChatId;
  if (chatId) {
    const chat = hub.structuredChat?.load(chatId);
    if (chat) {
      const view = hub.structuredChat.view(chat);
      const visible = history(view.partial ? [...chat.messages, { role: 'assistant', text: view.partial }] : chat.messages);
      const question = view.prompt ? (view.prompt.secret ? '비공개 입력 요청' : String(view.prompt.title || '승인 또는 입력을 기다리고 있습니다.').slice(0, 260)) : '';
      return { ...visible, question, destination: { kind: 'structured', id: chat.id } };
    }
  }
  const owns = term => term?.meta?.projectTask?.projectId === project.id && term.meta.projectTask.taskId === task.id;
  const recordedTerm = hub.terms?.get(task.lastRun?.termId || task.termId);
  const term = owns(recordedTerm) ? recordedTerm : [...(hub.terms?.values() || [])].findLast(owns);
  const recordedSid = sessionId(task.lastSessionId);
  const sid = sessionId(term && (hub.termSessionId?.(term) || term.meta.sessionId)) ||
    (recordedSid && hub.projects.recordTask?.(project.id, recordedSid) === task.id ? recordedSid : null);
  const visible = history(sid ? hub.index?.get?.(sid)?.msgs : []);
  if (!visible.messages.some(message => message.role === 'assistant') && task.lastOutput) {
    const fallback = excerpts([{ role: 'assistant', text: task.lastOutput }]);
    visible.messages.push(...fallback);
    if (!visible.answers?.length) visible.answers?.push(...fallback);
  }
  const destination = term?.exited === null ? { kind: 'term', id: String(term.id) } : sid ? { kind: 'recent', id: sid } : null;
  return visible.messages.length || destination ? { ...visible, destination } : undefined;
}

module.exports = { projectLeaderActivity };
