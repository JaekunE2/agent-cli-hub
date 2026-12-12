'use strict';

const { isProjectApi, cleanProjectApi } = require('./project-validation');
const { localServers } = require('./local-llm-servers');
const { runLocalDirect, localDirectTarget } = require('./structured-local-direct');
const { runClaude } = require('./structured-claude');
const { enrichedCliEnv, buildPlanPrompt, inspectWorkspace, readLeaderPlan } = require('./project-plan');

async function projectApiTarget(hub, settings) {
  if (settings.agent === 'local') {
    await localDirectTarget(hub, settings.serverId, settings.model, settings.effort);
    return { agent: 'local', serverId: settings.serverId, account: settings.model, effort: settings.effort };
  }
  if (!enrichedCliEnv().ANTHROPIC_API_KEY) throw new Error('Hub 실행 환경에 ANTHROPIC_API_KEY를 설정하세요.');
  return { agent: 'claude', account: 'api', model: settings.model, effort: settings.effort };
}

function projectProviderSummary(hub, settings) {
  const { agent, model, effort, account, serverId } = settings;
  const serverLabel = agent === 'local' ? localServers(hub).get(serverId)?.label : '';
  const accountLabel = agent === 'claude-api' ? 'Hub API 키' : agent === 'local' ? ''
    : account ? hub.projectAccounts.list?.(agent).find(item => item.id === account)?.label || (account === 'auto' ? '자동 선택' : '선택된 계정') : 'CLI 로그인';
  return { agent, model, effort, serverLabel, accountLabel };
}

async function runProjectApiPlan(hub, settings, draft) {
  const prompt = buildPlanPrompt(draft, inspectWorkspace(draft.cwd), hub.projectHarness?.get()) +
    '\nReturn only JSON: {"intent":"answer|plan|run","reply":"...","versionRequest":"","tasks":[{"title":"...","detail":"...","kind":"dev","after":[],"existingTaskId":""}]}. No Markdown.';
  const signal = AbortSignal.timeout(120_000);
  const parse = output => readLeaderPlan(output.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''),
    { ...draft, agent: undefined, model: '', effort: '' });
  if (settings.agent === 'local') {
    const target = await localDirectTarget(hub, settings.serverId, settings.model, settings.effort);
    const output = await runLocalDirect(hub, target, draft.cwd, prompt, signal, () => {}, false);
    return parse(output);
  }
  let output = '';
  const chat = { ...await projectApiTarget(hub, settings), cwd: draft.cwd, planOnly: true };
  const status = await runClaude(enrichedCliEnv(), chat, prompt, {
    stopped: () => signal.aborted, onStop: abort => signal.addEventListener('abort', abort, { once: true }),
    nativeId() {}, delta: text => { output += text; }, fallbackText: text => { output ||= text; }, ask: async () => 'deny',
  });
  if (status === 'stopped') signal.throwIfAborted();
  return parse(output);
}

module.exports = { isProjectApi, cleanProjectApi, projectApiTarget, projectProviderSummary, runProjectApiPlan };
