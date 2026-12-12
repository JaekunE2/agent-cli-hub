'use strict';

const { nextSlot } = require('./schedule-timing');

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const iso = ms => new Date(ms).toISOString();
const error = (code, message) => Object.assign(new Error(message), { code });
const isText = (value, max) => typeof value === 'string' && value.trim() && value.length <= max;

const SUPPORTED_CLIS = ['codex', 'claude', 'agy', 'local'];

function fields(input, previous, now) {
  const { name, prompt, target, overlap = 'skip', misfire = 'skip', timeoutSec = 900, verification } = { ...previous, ...input };
  if (!isText(name, 120) ||
      !['skip', 'queue', 'replace'].includes(overlap) || !['skip', 'run_once'].includes(misfire) ||
      !Number.isInteger(timeoutSec) || timeoutSec < 30 || timeoutSec > 3600) {
    throw error('INVALID_SCHEDULE', 'Invalid schedule fields');
  }
  const trigger = Object.hasOwn(input, 'trigger') ? normalizeTrigger(input.trigger, now) : previous?.trigger;
  if (!trigger) throw error('INVALID_TRIGGER', 'A trigger is required');
  if (Object.hasOwn(target || {}, 'appId') || Object.hasOwn(target || {}, 'actionId')) {
    if (!isText(target.appId, 48) || !isText(target.actionId, 128) ||
        Object.keys(target).some(key => !['appId', 'actionId'].includes(key))) {
      throw error('INVALID_TARGET', 'Invalid app schedule target');
    }
    return { name, prompt: '', overlap, misfire, timeoutSec, trigger, target: {
      appId: target.appId.trim(), actionId: target.actionId.trim(),
    } };
  }
  if (!isText(prompt, 16000)) throw error('INVALID_SCHEDULE', 'A prompt is required for session schedules');
  if (verification != null && (!isText(verification.path, 260) || !isText(verification.behavior, 500) ||
      !/\.test\.[cm]?js$/i.test(verification.path) || /[:\x00-\x1f]|^[\\/]|(?:^|[\\/])\.\.(?:[\\/]|$)/.test(verification.path))) {
    throw error('INVALID_SCHEDULE', '동작 검증에는 작업 폴더 안의 상대 테스트 경로와 기대 동작이 필요합니다.');
  }
  const hasProject = isText(target?.projectId, 128) && isText(target?.version, 128);
  const hasCwd = isText(target?.cwd, 4096);
  const hasSession = isText(target?.sessionId, 128) || isText(target?.termId, 32);
  if ((!hasProject && !hasCwd && !hasSession) ||
      (target?.projectId != null && !isText(target.projectId, 128)) ||
      (target?.version != null && !isText(target.version, 128)) ||
      (target?.cwd != null && !isText(target.cwd, 4096)) ||
      (target?.sessionId != null && !isText(target.sessionId, 128)) ||
      (target?.termId != null && !isText(target.termId, 32)) ||
      (target?.sessionLabel != null && !isText(target.sessionLabel, 140)) ||
      (target.taskId != null && (typeof target.taskId !== 'string' || !UUID.test(target.taskId))) ||
      !Array.isArray(target.referenceDirs ?? []) || !(target.referenceDirs ?? []).every(dir => isText(dir, 4096)) ||
      (target.model !== undefined && !isText(target.model, 128)) ||
      (target.effort !== undefined && !isText(target.effort, 128))) {
    throw error('INVALID_TARGET', 'Invalid schedule target');
  }
  const cli = target.cli ?? 'codex';
  const accountId = target.accountId ?? 'default';
  const apiChat = hasSession && ['cursor', 'gemini'].includes(cli);
  if ((!SUPPORTED_CLIS.includes(cli) && !apiChat) || !isText(accountId, 128)) {
    throw error('CAPABILITY_UNSUPPORTED', `Unsupported schedule CLI or account: ${cli}`);
  }
  return {
    name, prompt, overlap, misfire, timeoutSec, trigger,
    ...(verification ? { verification: { path: verification.path.trim(), behavior: verification.behavior.trim() } } : {}),
    target: {
      projectId: target.projectId || null, version: target.version || null, taskId: target.taskId ?? null,
      ...(target.cwd ? { cwd: target.cwd.trim() } : {}),
      ...(target.sessionId ? { sessionId: target.sessionId.trim() } : {}),
      ...(target.termId ? { termId: target.termId.trim() } : {}),
      ...(target.sessionLabel ? { sessionLabel: target.sessionLabel.trim() } : {}),
      cli, accountId, referenceDirs: [...(target.referenceDirs ?? [])],
      ...(target.model === undefined ? {} : { model: target.model }),
      ...(target.effort === undefined ? {} : { effort: target.effort }),
    },
  };
}

function normalizeTrigger(trigger, now) {
  const normalized = trigger?.kind === 'interval'
    ? { kind: 'interval', everyMinutes: trigger.everyMinutes, anchorAt: iso(now) }
    : { kind: trigger?.kind, expression: trigger?.expression, timeZone: trigger?.timeZone };
  nextSlot(normalized, now);
  return normalized;
}

function itemFor(data, id) {
  const item = data.schedules.find(schedule => schedule.id === id);
  if (!item) throw error('SCHEDULE_MISSING', 'Schedule not found');
  return item;
}

function editableItem(data, id, revision) {
  const item = itemFor(data, id);
  if (item.revision !== revision || item.state === 'archived') {
    throw error('SCHEDULE_CONFLICT', 'Schedule revision or state changed');
  }
  return item;
}

module.exports = { UUID, iso, error, fields, normalizeTrigger, itemFor, editableItem };
