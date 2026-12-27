'use strict';

const { isProjectApi, cleanProjectApi } = require('./project-validation');
const { localServers } = require('./local-llm-servers');
const { runLocalDirect, localDirectTarget } = require('./structured-local-direct');
const { runClaude } = require('./structured-claude');
const { enrichedCliEnv, buildPlanPrompt, buildSubtaskPrompt, planningWorkspace, readPlan, readLeaderPlan, readSubtasks } = require('./project-plan');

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

async function runProjectApiPlan(hub, settings, draft, task, options = {}) {
  const timeout = AbortSignal.timeout(120_000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  signal.throwIfAborted();
  const ws = await planningWorkspace(draft, task);
  signal.throwIfAborted();
  options.onProgress?.({ stage: 'API 설계 중…', pct: 24 });
  const harness = hub.projectHarness?.get();
  const leader = Array.isArray(draft.leaderHistory);
  const heading = leader ? '"intent":"answer|plan|run","reply":"...","versionRequest":"",' : '';
  const choice=draft.routing?.options.length?',"execution":"model@effort","selectionReason":"..."':'';
  const prompt = task ? buildSubtaskPrompt(draft, task, ws, harness) +
    `\nReturn only JSON: {"tasks":[{"title":"...","detail":"...","kind":"dev","after":[],"writePaths":["file.js"],"checks":["..."]${choice}}]}`
    : buildPlanPrompt(draft, ws, harness) +
    `\nReturn only JSON: {${heading}"tasks":[{"title":"...","detail":"...","kind":"dev","after":[],"writePaths":["src/file.js"],"existingTaskId":""${choice}${draft.taskSize === 'detailed' ? ',"checks":["..."]' : ''}}]}. No Markdown.`;
  const parse = output => {
    signal.throwIfAborted();
    options.onProgress?.({ stage: '작업과 의존 관계 확인 중…', pct: 90 });
    const raw = output.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
    return task ? { tasks: readSubtasks(raw, draft, task) }
      : leader ? readLeaderPlan(raw, { ...draft, agent: undefined, model: '', effort: '' })
      : { tasks: readPlan(raw, draft) };
  };
  if (settings.agent === 'local') {
    const target = await localDirectTarget(hub, settings.serverId, settings.model, settings.effort);
    signal.throwIfAborted();
    const output = await runLocalDirect(hub, target, options.runCwd || draft.cwd, prompt, signal, () => {}, false);
    return parse(output);
  }
  let output = '';
  const chat = { ...await projectApiTarget(hub, settings), cwd: options.runCwd || draft.cwd, planOnly: true };
  signal.throwIfAborted();
  const status = await runClaude(enrichedCliEnv(), chat, prompt, {
    stopped: () => signal.aborted, onStop: abort => signal.addEventListener('abort', abort, { once: true }),
    nativeId() {}, delta: text => { output += text; }, fallbackText: text => { output ||= text; }, ask: async () => 'deny',
  });
  if (status === 'stopped') signal.throwIfAborted();
  return parse(output);
}

module.exports = { isProjectApi, cleanProjectApi, projectApiTarget, projectProviderSummary, runProjectApiPlan };
