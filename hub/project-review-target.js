'use strict';

const { resolveTaskConfig } = require('./project-harness');
const { agyQuotaGroupForModel, agyGroupHeadroom } = require('./agy-quota');

function reviewTarget(hub, project, task) {
  const settings = project.reviewSettings;
  if (settings?.source === 'custom') return settings.target;
  if (settings?.source !== 'role' && task.apiExecution) return task.apiExecution;
  const config = resolveTaskConfig(project, settings?.source === 'role' ? { kind: 'review', role: 'review' }
    : { ...task, kind: 'review', role: 'review' }, hub.projectHarness?.get?.(), { preferProject: settings?.source !== 'role', hub });
  const account = /^(?:default|__cli__:.*)$/.test(config.account || '') ? '' : config.account || '';
  return { agent: config.agent, account, model: config.model || '', effort: config.effort || '' };
}

const targetKey = target => JSON.stringify([target.agent, target.account || '', target.model || '', target.effort || '', target.serverId || '']);

function nextReviewTarget(hub, project, task, run) {
  const primary = reviewTarget(hub, project, task);
  const used = new Set((run.failedTargets || []).map(targetKey));
  used.add(targetKey(run.target || primary));
  const candidates = [...(project.reviewSettings?.fallbacks || [])];
  if (project.reviewSettings?.autoFallback !== true) return candidates.find(target => !used.has(targetKey(target))) || null;
  const quota = hub.agyQuota?.get?.();
  const quotaMatches = !primary.account || primary.account === `agyswap:${quota?.account}`;
  if (primary.agent === 'agy' && quotaMatches && Date.now() - Date.parse(quota?.fetchedAt) < 900_000) {
    const groups = quota.groups || [];
    const original = agyQuotaGroupForModel(groups, primary.model);
    const seen = new Set([original?.name]);
    for (const { id } of hub.projectCliOptions?.().agy?.models || []) {
      const group = agyQuotaGroupForModel(groups, id);
      if (!group || seen.has(group.name) || agyGroupHeadroom(group) <= 0) continue;
      if (primary.effort && /-(low|medium|high|xhigh|max)$/.test(id) && !id.endsWith(`-${primary.effort}`)) continue;
      seen.add(group.name);
      candidates.push({ ...primary, model: id });
    }
  }
  for (const { id } of ['codex', 'claude', 'agy'].includes(primary.agent) ? hub.projectAccounts?.list(primary.agent) || [] : []) {
    if (id === primary.account || id.startsWith('agyswap:') || /^(?:default|auto-codex|__cli__:.*)$/.test(id)) continue;
    try {
      const auth = hub.projectAccounts.resolve(primary.agent, id);
      if (auth.switchAgySwap) continue;
      candidates.push({ ...primary, account: id });
    } catch {}
  }
  return candidates.find(target => !used.has(targetKey(target))) || null;
}

module.exports = { reviewTarget, nextReviewTarget };
