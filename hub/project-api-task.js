'use strict';

const path = require('node:path');
const { versionWorkspace } = require('./version-files');
const { buildTaskHarnessPrompt } = require('./project-harness');
const { projectApiTarget } = require('./project-providers');
const { instructions, latestReply, inputReason, setWaiting } = require('./project-response');

const working = new Set(['working', 'waiting', 'stopping']);

function recordAttempt(projects,projectId,taskId,run,apiState) {
  if(!run.apiAttemptId)return;
  projects.remember([{projectId,taskId,usageRole:run.usageRole,agent:run.agent,sessionId:run.apiChatId,attempt:{
    apiAttemptId:run.apiAttemptId,apiState,startedAt:run.startedAt,model:run.model,
    ...(['done','failed','uncertain'].includes(apiState) && {endedAt:Date.now()})
  }}]);
}

async function startProjectApiTask(hub, project, task, draft, improvement, recheck) {
  if (hub.deletingProjects?.has(project.id)) throw new Error('프로젝트 기록을 삭제 중입니다.');
  if (['review', 'merge'].includes(task.stage) || (task.stage === 'done' && !improvement)) throw new Error('현재 상태에서 작업을 시작할 수 없습니다.');
  if ((task.prerequisites || task.after).some(id => !project.tasks.some(item => item.id === id && item.stage === 'done'))) throw new Error('선행 작업이 완료되면 시작할 수 있습니다.');
  if ([...hub.terms.values()].some(term => term.exited === null && term.meta?.projectTask?.projectId === project.id && term.meta.projectTask.taskId === task.id)) {
    throw new Error('이 카드에 연결된 터미널에서 작업 중입니다.');
  }
  const { structuredChat: chats, projects } = hub;
  const previous = chats.load(task.lastRun?.apiChatId);
  if (previous && working.has(chats.view(previous).status)) {
    if (improvement) throw new Error('현재 API 작업이 끝난 뒤 후속 지시를 보내세요.');
    return { id: previous.id, apiChatId: previous.id, alreadyRunning: true, existing: true };
  }
  const workspace = versionWorkspace(project, task.version);
  const cwd = task.worktreePath || workspace;
  if (!workspace || !cwd) throw new Error('이 버전의 작업 폴더를 먼저 여세요.');
  await require('./project-plan-guard').beforeLaunch(projects,project,task,cwd);
  const readOnly=task.writePaths?.length===0;
  const target = await projectApiTarget(hub, task.apiExecution);
  const fileRun = await hub.fileRuns?.prepare(project.id, task.id, cwd, !!draft._rawPrompt, { reopen: !!improvement });
  const latest = projects.list().find(item => item.id === project.id);
  const current = latest?.tasks.find(item => item.id === task.id);
  const issue = recheck?.(latest,current);
  if (issue) throw new Error(issue);
  if (!current || JSON.stringify(current.writePaths)!==JSON.stringify(task.writePaths) || current.stage !== task.stage || latest.cwd !== project.cwd || versionWorkspace(latest, current.version) !== workspace
    || current.lastRun?.apiAttemptId!==task.lastRun?.apiAttemptId
    || current.lastRun?.startedAt!==task.lastRun?.startedAt
    || current.version !== task.version || current.worktreePath !== task.worktreePath || JSON.stringify(current.apiExecution) !== JSON.stringify(task.apiExecution)) {
    throw new Error('작업 설정이 변경되었습니다. 다시 시작하세요.');
  }
  if ((current.prerequisites || current.after).some(id => !latest.tasks.some(item => item.id === id && item.stage === 'done'))) throw new Error('선행 작업이 완료되면 시작할 수 있습니다.');
  const same = previous && !!previous.projectReadOnly===readOnly && path.relative(previous.cwd, cwd) === '' && previous.agent === target.agent && previous.account === target.account
    && previous.serverId === target.serverId && (previous.model || '') === (target.model || '') && (previous.effort || '') === (target.effort || '');
  const created = same ? previous : chats.create({ ...target, cwd }, { title: task.title, projectReadOnly:readOnly, projectModel: target.model, projectEffort: target.effort });
  const chat = chats.load(created.id);
  const autoDispatch = draft._autoDispatch !== false && draft.autoDispatch !== false;
  const run = { usageRole:task.retryCount?'retry':'execution',agent: task.apiExecution.agent, source: 'task',apiAttemptId:require('node:crypto').randomUUID(),
    model:task.apiExecution.model, apiChatId: chat.id, apiRevision: chat.messages.length,
    ...(!autoDispatch ? { apiWaitingForPrompt: true } : {}),
    startedAt: Date.now(), ...(fileRun ? { fileRunId: fileRun.id } : {}) };
  const deps = (current.prerequisites || current.after).map(id => latest.tasks.find(item => item.id === id))
    .map(item => `- ${item.title}: ${String(item.lastOutput || item.reviewNote || '완료').slice(0, 600)}`).join('\n');
  const prompt = [`[프로젝트] ${latest.name}${task.version ? ` · v${task.version}` : ''}`, `[작업] ${current.title}\n${current.detail}`,
    require('./project-checks').instructions(current), require('./project-ownership').instructions(current, latest), instructions,
    buildTaskHarnessPrompt(latest, current, target.agent, hub.projectHarness?.get()), deps && `[선행 작업 결과]\n${deps}`,
    require('./project-wiki-context').context(hub,latest,current),
    hub.projectRefs?.promptBlock?.(latest.id, task.version), draft._rawPrompt && `[후속 지시]\n${draft._rawPrompt}`].filter(Boolean).join('\n\n');
  projects.save({ ...latest, tasks: latest.tasks.map(item => item.id === task.id ? { ...item, stage: 'doing',
    reviewPaused: false, reviewStatus: '', reviewNote: '', ...(improvement?.newTask ? { autoExclude: false } : {}),
  } : item) }, { taskRun: { taskId: task.id, run }, ...(fileRun ? { fileRun: { ...fileRun, startedAt: run.startedAt } } : {}) });
  recordAttempt(projects,latest.id,task.id,run,autoDispatch?'started':'waiting');
  try {
    if (autoDispatch) {
      chats.send(chat, { text: prompt, revision: run.apiRevision }, 'project');
      hub.projectEvents?.watch(project.id, task.id, run);
      projects.markExecution?.({ projectId: project.id, taskId: task.id }, run.apiAttemptId, 'writing', chat.updatedAt);
    }
  }
  catch (error) { pauseApiTask(hub, latest.id, task.id, run, error.message); throw error; }
  hub.overviewStale?.();
  return { id: chat.id, apiChatId: chat.id };
}

function pauseApiTask(hub, projectId, taskId, run, error, state='failed') {
  const latest = hub.projects.list().find(item => item.id === projectId);
  if (!latest?.tasks.some(task => task.id === taskId && task.stage === 'doing' && task.lastRun?.apiChatId === run.apiChatId
    && task.lastRun.apiRevision === run.apiRevision && task.lastRun.apiAttemptId===run.apiAttemptId)) return;
  recordAttempt(hub.projects,projectId,taskId,run,state);
  hub.projects.save({ ...latest, tasks: latest.tasks.map(task => task.id === taskId
    ? { ...task, reviewPaused: true, reviewStatus: 'error', reviewNote: error } : task) });
  hub.overviewStale?.();
}

function settleProjectApiTask(hub, project, task, complete) {
  const run = task.lastRun;
  if (hub.structuredChat?.resumeAnswer?.(run.apiChatId)) return;
  const chat = hub.structuredChat?.load(run.apiChatId);
  const view = chat && hub.structuredChat.view(chat);
  if (chat?.pendingProjectReply && require('./project-api-resume').resume(hub, chat)) return;
  if (view?.pendingQuestionId || view?.status === 'waiting') {
    if (task.reviewStatus !== 'awaiting-input') recordAttempt(hub.projects,project.id,task.id,run,'waiting');
    setWaiting(hub, project, task, '작업 대화에서 질문에 답변해 주세요.');
    return;
  }
  if (view && working.has(view.status)) {
    hub.projectEvents?.watch(project.id, task.id, run);
    setWaiting(hub, project, task, '');
    if (view.status === 'working' && task.timeline?.at(-1)?.phase !== 'writing') {
      hub.projects.markExecution?.({ projectId: project.id, taskId: task.id }, run.apiAttemptId, 'writing', view.updatedAt);
    }
    return;
  }
  if (run.apiWaitingForPrompt && view?.messages.length === run.apiRevision) {
    setWaiting(hub, project, task, '작업 대화에서 첫 지시를 입력하세요.');
    return;
  }
  const reply = latestReply(view?.messages.slice(run.apiRevision + 1));
  if (view?.status !== 'done' || reply?.role !== 'assistant' || !reply.text?.trim()) {
    pauseApiTask(hub, project.id, task.id, run, view?.error || 'API 작업의 완료 응답을 확인할 수 없습니다. 작업 대화를 열어 확인하세요.',view?.status==='failed'?'failed':'uncertain');
    return;
  }
  const reason = inputReason(task, reply.text);
  if (reason) {
    if (task.reviewStatus !== 'awaiting-input') recordAttempt(hub.projects,project.id,task.id,run,'waiting');
    setWaiting(hub, project, task, reason);
    return;
  }
  recordAttempt(hub.projects,project.id,task.id,run,'done');
  hub.projects.save({ ...project, tasks: project.tasks.map(item => item.id === task.id ? { ...item, lastOutput: reply.text.slice(0, 2000),
    ...(item.reviewStatus === 'awaiting-input' && { reviewStatus: '', reviewNote: '' }) } : item) });
  hub.projects.markExecution?.({ projectId: project.id, taskId: task.id }, run.apiAttemptId, 'received', reply.ts || view.updatedAt);
  return complete(hub, project.id, task.id);
}

module.exports = { startProjectApiTask, settleProjectApiTask };
