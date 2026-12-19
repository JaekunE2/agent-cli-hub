'use strict';

const { error } = require('./schedule-fields');
const { isDeepStrictEqual } = require('node:util');

const linked = trigger => trigger.kind === 'event' && ['succeeded', 'failed'].includes(trigger.event);

// A session reply can close a loop through several schedule completions.
function validateLink(item, schedules) {
  const { trigger } = item;
  const rows = schedules.filter(s => s.id !== item.id && s.state !== 'archived');
  const sameTask = s => s.prompt === item.prompt && isDeepStrictEqual(s.target, item.target);
  const repeats = s => s.trigger.event === 'failed' && s.trigger.target === item.id && sameTask(s);
  if (rows.some(repeats) || (trigger.event === 'failed' && rows.some(s => s.id === trigger.target && sameTask(s)))) {
    throw error('INVALID_TRIGGER', '실패 이벤트로 같은 작업을 자동 재실행할 수 없습니다.');
  }
  if (!linked(trigger) && trigger.event !== 'agent') return;
  if (linked(trigger)) {
    const parent = rows.find(s => s.id === trigger.target);
    if (!parent) {
      throw error('INVALID_TRIGGER', '선행 스케줄을 확인하세요.');
    }
    if (rows.some(s => s.trigger.event === trigger.event && s.trigger.target === trigger.target && sameTask(s))) {
      throw error('INVALID_TRIGGER', '같은 조건에 이 작업이 이미 연결되어 있습니다.');
    }
  }
  rows.push(item);
  const seen = new Set();
  const pending = [item];
  while (pending.length) {
    const current = pending.pop();
    if (seen.has(current)) continue;
    seen.add(current);
    const source = current.trigger;
    if (!linked(source) && source.event !== 'agent') continue;
    for (const row of rows) {
      if ((source.event === 'agent' ? row.target.sessionId : row.id) !== source.target) continue;
      if (row === item) throw error('INVALID_TRIGGER', '같은 세션이나 스케줄을 순환 호출할 수 없습니다.');
      pending.push(row);
    }
  }
}

module.exports = { linked, validateLink };
