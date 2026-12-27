'use strict';

const { versionWorkspace } = require('./version-files');
const { projectLeaderActivity } = require('./project-leader-activity');
const { prepareProjectPrompt } = require('./project-prompt');
const { structuredReply } = require('./project-structured-reply');
const { fingerprint } = require('./project-history');
const { cardReplyOrigin, requestPattern } = require('./project-reply-changes');

function createProjectReplyRoute(hub, queue, accountKey) {
  return async (req, res, url, body, send) => {
    const post = req.method === 'POST';
    const input = post ? await body(req) : Object.fromEntries(url.searchParams);
    const { projectId, taskId, requestId, mode } = input;
    const identity = { projectId, taskId, ...(post && { requestId }) };
    const project = hub.projects.list().find(row => row.id === projectId);
    const task = project?.tasks.find(row => row.id === taskId);
    if (!task) return send(res, 404, { ...identity, error: '작업 카드를 찾을 수 없습니다.' });
    const chat = hub.structuredChat?.load(task.lastRun?.apiChatId);
    const recorded = !task.lastRun?.apiChatId && hub.terms.get(task.lastRun?.termId || task.termId);
    const term = recorded?.meta?.projectTask?.projectId === projectId && recorded.meta.projectTask.taskId === taskId ? recorded : null;
    const termId = term ? String(term.id) : null;
    const sessionId = chat?.id || (term && hub.termSessionId?.(term)) || null;
    const agent = chat?.agent || (term && hub.agentOf(term));
    if (post && mode!=='cancel' && task.writePaths?.length===0 && !(chat?.projectReadOnly || term?.meta.projectTask.readOnly))
      return send(res,409,{...identity,error:'현재 세션이 읽기 전용으로 시작되지 않았습니다. 새 작업으로 시작하세요.'});
    const active = task.stage === 'doing' && !task.reviewPaused;
    const session = { ...identity, termId, sessionId };
    const readReceipts = () => chat ? structuredReply(hub, chat, session) : term
      ? queue.replies(term, projectId, taskId).filter(item => item.sessionId === sessionId) : [];
    const text = typeof input.text === 'string' ? input.text.trim() : '';
    const supported = term?.exited === null && task.lastRun?.termId === term.id && ['codex', 'claude', 'agy'].includes(agent);
    if (!post) {
      const marker = cardReplyOrigin(session);
      const terminalChanges = (term?.meta.cardReplyChanges || []).filter(record =>
        record.projectId === projectId && record.taskId === taskId && record.sessionId === sessionId);
      const structuredRequest = message => message.cardReply?.sessionId === sessionId && message.cardReply.origin.startsWith(marker)
        ? message.cardReply.origin.slice(marker.length) : '';
      if (requestId !== undefined) {
        const missing = () => send(res, 404, { error: '이 카드의 실행 요청을 찾을 수 없습니다.' });
        if (!requestPattern.test(requestId) || input.sessionId !== (sessionId || '') || input.termId !== (termId || '')) return missing();
        const terminal = terminalChanges.find(record => record.requestId === requestId);
        const known = chat ? chat.messages.some(message => message.role === 'user' && message.origin === marker + requestId)
          : terminal || readReceipts().some(item => item.requestId === requestId);
        if (!known) return missing();
        const pair = chat ? chat.messages.find(message => message.role === 'assistant' && structuredRequest(message) === requestId)?.cardReply.changes
          : terminal;
        try {
          const changes = pair && await hub.gitCheckpoints?.compareCheckpoints(chat?.cwd || term?.cwd, pair.before, pair.after);
          return send(res, 200, changes ? { state: 'available', ...changes } : { state: 'unavailable' });
        } catch (error) {
          console.warn('Hub card reply diff:', requestId, error.code || error.message);
          return send(res, 500, { error: 'Git 변경 내용을 읽지 못했습니다.' });
        }
      }
      const activity = projectLeaderActivity(hub, project, task, message => chat ? structuredRequest(message) :
        terminalChanges.find(record => record.ts === message.ts && record.digest === fingerprint(message.text))?.requestId);
      const view = chat && hub.structuredChat.view(chat);
      return send(res, 200, { ...session, sessionId: sessionId || (activity?.destination?.kind === 'recent' ? activity.destination.id : null), agent,
        canSend: !!(active && (supported || chat)),
        canDefer: !!(active && (supported || chat?.agent === 'local')),
        status: view?.status || (term && hub.termInfo(term).status) || '',
        messages: activity?.messages || [],
        answers: activity?.answers || [],
        receipts: readReceipts(),
      });
    }
    const fail = (status, error, state = 'not-sent') => send(res, status, { ...session, state, error });
    if (mode === 'cancel') {
      const item = readReceipts().find(row => row.requestId === requestId);
      if (typeof requestId !== 'string' || !requestPattern.test(requestId) || item?.state !== 'queued'
          || input.termId !== termId || (input.sessionId ?? null) !== sessionId) {
        return fail(409, '대기 중인 답장만 취소할 수 있습니다.');
      }
      try {
        if (chat) hub.structuredChat.cancelProjectReply(chat.id, cardReplyOrigin(session) + requestId);
        else await queue.resolve(term, requestId, 'skip', 'queued', session);
        return send(res,200,{...session,state:'skipped'});
      } catch (error) { return fail(409,error.message); }
    }
    if (typeof requestId !== 'string' || !requestPattern.test(requestId) ||
        !['now', 'after'].includes(mode) || !text || text.length > 12000 || /[\x00-\x08\x0b-\x1f\x7f]/.test(text.replace(/\r\n/g, '\n'))) {
      return fail(400, '답장 내용 또는 전달 방식을 확인하세요.');
    }
    if (input.termId !== termId || (input.sessionId ?? null) !== sessionId) {
      return fail(409, '연결된 세션이 바뀌었습니다. 작업 카드를 다시 확인하세요.');
    }
    const prior = readReceipts().find(item => item.requestId === requestId);
    if (prior) return send(res, 200, prior);
    if (!active || hub.deletingProjects?.has(projectId) || hub.projects.hasUnconfirmedSubChat?.(projectId, taskId)) {
      return fail(409, '이 카드의 실행 상태를 먼저 확인하세요.');
    }
    try {
      if (chat) return send(res, 200, structuredReply(hub, chat, session, { text, mode }));
      if (!supported) return fail(409, '답장할 수 있는 실행 세션이 없습니다.');
      const workspace = versionWorkspace(project, task.version);
      const cwd = (workspace === project.cwd && task.worktreePath) || workspace;
      if (!cwd) return fail(409, '이 카드의 작업 폴더를 확인하세요.');
      await hub.workspaceExecution?.guardTerm(term);
      const normalized = text.replace(/\r\n/g, '\n');
      const prompt = agent === 'codex' ? prepareProjectPrompt(hub.baseDir, normalized, term.meta.cmd, true) : normalized;
      await queue.enqueue(term, normalized, prompt, false, {
        id: requestId, projectId, taskId, sessionId, cardReply: true, version: task.version || '',
        cwd, agent, account: accountKey(term.account?.id),
      }, mode === 'now');
      const receipt = queue.replies(term, projectId, taskId).find(item => item.requestId === requestId);
      if (!receipt) {
        console.warn('Hub project reply: missing receipt', requestId);
        return fail(409, '접수 상태를 확인하지 못했습니다.', 'uncertain');
      }
      if (receipt.sessionId !== (sessionId || hub.termSessionId?.(term) || null)) {
        return fail(409, '연결된 세션이 바뀌었습니다. 작업 카드를 다시 확인하세요.');
      }
      return send(res, 200, receipt);
    } catch (error) {
      const receipt = term && queue.replies(term, projectId, taskId).find(item => item.requestId === requestId);
      if (receipt) {
        console.warn('Hub project reply:', requestId, error.code || error.name);
        return fail(409, error.message, 'uncertain');
      }
      return fail(error.status || 409, error.message);
    }
  };
}

module.exports = { createProjectReplyRoute };
