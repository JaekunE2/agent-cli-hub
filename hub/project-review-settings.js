'use strict';

function cleanTarget(raw, cleanApi, cursor = false) {
  if (['local', 'claude-api'].includes(raw?.agent)) return cleanApi(raw);
  if (!raw || !(cursor && raw.agent === 'cursor' || ['codex', 'claude', 'agy'].includes(raw.agent)) || typeof raw.account !== 'string'
      || raw.account.length > 160 || typeof raw.model !== 'string' || !/^[\w.\-:/\[\]]{0,120}$/.test(raw.model)
      || !['', 'minimal', 'low', 'medium', 'high', 'xhigh', 'ultra', 'max'].includes(raw.effort)) {
    throw new Error('프로젝트 검토 설정을 확인하세요.');
  }
  return { agent: raw.agent, account: raw.account, model: raw.model, effort: raw.effort };
}

function cleanReviewSettings(value, cleanApi) {
  if (value === undefined) return undefined;
  const fail = () => { throw new Error('프로젝트 검토 설정을 확인하세요.'); };
  if (!value || !['task', 'role', 'custom'].includes(value.source) || typeof value.autoFallback !== 'boolean'
      || !Array.isArray(value.fallbacks) || value.fallbacks.length > 20) fail();
  const target = raw => cleanTarget(raw, cleanApi);
  return { source: value.source, autoFallback: value.autoFallback,
    ...(value.source === 'custom' ? { target: target(value.target) } : {}),
    fallbacks: value.fallbacks.map(target) };
}

module.exports = { cleanReviewSettings, cleanTarget };
