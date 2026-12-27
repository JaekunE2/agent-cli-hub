'use strict';

const { cleanTarget } = require('./project-review-settings');

// Only user settings can select providers. A planner's JSON contributes no credentials or routes.
function executionSettings(raw, cleanApi) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)
    || Object.keys(raw).some(key => !['plan', 'card', 'merge', 'leaderCards'].includes(key))
    || (raw.leaderCards !== undefined && typeof raw.leaderCards !== 'boolean')) {
    throw new Error('프로젝트 실행 설정을 확인하세요.');
  }
  const clean = raw.leaderCards ? { leaderCards: true } : {};
  for (const key of ['plan', 'card', 'merge']) {
    if (!Object.hasOwn(raw, key)) continue;
    try {
      if (key==='plan' && raw[key].agent==='cursor' && (raw[key].account || raw[key].effort))
        throw Error('Cursor 설계는 로컬 CLI 계정을 사용합니다.');
      clean[key] = cleanTarget(raw[key], cleanApi, true);
    } catch {
      throw new Error('설계·새 카드·충돌 해결에 사용할 실행기와 모델을 확인하세요.');
    }
  }
  return clean;
}

function assign(target) {
  if (!target) return {};
  const { agent, account, model, effort } = target;
  return ['local', 'claude-api'].includes(agent)
    ? { apiExecution: target } : { agent, account, model, effort };
}

function mergeTarget(project, harness, hub) {
  if (project.execution?.merge) return project.execution.merge;
  const role = harness?.roles?.merge;
  if (project.autoModel && !role?.agent && !role?.model && (!role?.effort || role.effort==='medium') && !role?.account) {
    const {agent,account=''}=project;
    return {agent,account,model:'',effort:''};
  }
  const agent = role?.agent || project.agent || 'codex';
  const projectDefaults = agent === project.agent ? project : {};
  return { agent, account: role?.account || projectDefaults.account || '',
    model: role?.model || projectDefaults.model || '', effort: role?.effort || projectDefaults.effort || '' };
}

module.exports = { executionSettings, assign, mergeTarget };
