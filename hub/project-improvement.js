'use strict';

const { createHash } = require('node:crypto');
const active = new Set();

module.exports = async function projectImprovement(projects, input, start) {
  const fail = (status, error) => ({ status, result: { error } });
  if (!input || typeof input !== 'object') return fail(400, '개선 요청을 확인하세요.');
  const { projectId, requestId, taskId = '', version = '', action } = input;
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  if (typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId) || !['run', 'register'].includes(action)
    || typeof taskId !== 'string' || typeof version !== 'string' || !prompt || prompt.length > 6000
    || (taskId && action === 'register')) return fail(400, '개선 요청을 확인하세요.');

  const project = projects.list().find(item => item.id === projectId);
  if (!project) return fail(404, '프로젝트를 찾을 수 없습니다.');
  const digest = createHash('sha256').update(JSON.stringify([taskId, version, action, prompt])).digest('hex');
  const prior = projects.improvement(projectId, requestId);
  const requestKey = `${projectId}:${requestId}`;
  if (prior) {
    if (prior.digest !== digest) return fail(409, '이미 사용한 개선 요청 ID입니다.');
    if (prior.state !== 'waiting' || !taskId) {
      const { digest: _, ...result } = prior;
      if (prior.state === 'starting' && !active.has(requestKey)) {
        Object.assign(result, { state: 'uncertain', error: '이전 실행의 접수 상태를 확인할 수 없습니다. 카드의 세션을 먼저 확인하세요.' });
      }
      return { status: 200, result };
    }
  }
  if (project.planFirst && !taskId && action==='run')
    return fail(409,'새 작업은 프로젝트 계획을 검토한 뒤 실행하세요.');
  const task = taskId && project.tasks.find(item => item.id === taskId && (item.version || '') === version);
  if (taskId && !task) return fail(404, '현재 버전에서 작업을 찾을 수 없습니다.');
  if (version && !project.versions?.some(item => item.number === version)) return fail(409, '프로젝트 버전이 변경되었습니다.');
  if (task && project.planFirst && (!task.writePaths || input.sameScopeRevision!==project.revision))
    return fail(409,'담당 경로와 실행 설정을 확인한 뒤 같은 범위로 보내거나 새 계획을 요청하세요.');
  if (task && ['review', 'merge'].includes(task.stage)) return fail(409, '검토 또는 병합이 끝난 뒤 추가 지시를 보내세요.');

  const id = taskId || requestId;
  const receipt = { id: requestId, digest, taskId: id, state: action === 'run' ? 'starting' : 'registered', at: prior?.at || Date.now() };
  const tasks = task ? project.tasks : [...project.tasks, {
    id, title: Array.from(prompt.split(/\r?\n/, 1)[0]).slice(0, 100).join(''), detail: prompt,
    kind: 'dev', stage: 'planned', termId: '', after: [], version, autoExclude: true,
  }];
  try { projects.save({ ...project, tasks }, { improvement: receipt }); }
  catch (error) { return fail(409, error.message); }
  let outcome = { state: receipt.state };
  if (action === 'run') {
    active.add(requestKey);
    try { outcome = await start({ projectId, taskId: id, requestId, prompt: task ? prompt : '', newTask: !task, version }); }
    catch (error) { outcome = { state: 'uncertain', error: error.message }; }
    finally { active.delete(requestKey); }
    projects.finishImprovement(projectId, requestId, outcome);
  }
  return { status: 200, result: { id: requestId, taskId: id, at: receipt.at, ...outcome } };
};
