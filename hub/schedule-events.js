'use strict';
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { admit } = require('./schedule-runs');

async function observe(item, data, source, initial) {
  const { event, target } = item.trigger;
  if (event === 'file') {
    const dir = await fs.opendir(target);
    const list = [];
    for await (const entry of dir) {
      if (entry.isFile() && !entry.name.startsWith('.') && !/\.(tmp|part|crdownload)$/i.test(entry.name)) list.push(entry.name);
      if (list.length > 10000) throw Error('폴더의 파일 수가 1만 개를 초과했습니다.');
    }
    return list.sort();
  }
  if (['succeeded','failed'].includes(event)) {
    const previous = data.schedules.find(s => s.id === target && s.state !== 'archived');
    if (!previous || previous.trigger.kind === 'event') throw Error('시간 기반 선행 스케줄을 선택하세요.');
    return data.runs.filter(r => r.scheduleId === target && r.status === event).map(r => r.id);
  }
  return source(event, target, initial);
}

async function pollEvents(item, data, now, source, initial = false) {
  const values = await observe(item, data, source, initial);
  if (!values) return;
  const ids = values.map(name => createHash('sha256').update(String(name)).digest('hex').slice(0,24));
  const previous = new Set(item.eventSeen || []);
  const added = values.filter((_,i) => !previous.has(ids[i]));
  if (!initial && added.length && item.eventSeen) {
    const run = admit(data,item,'event',now,now);
    run.eventData = { event:item.trigger.event, count:added.length, entries:added.slice(0,20) };
    item.lastConsumedAt = new Date(now).toISOString();
  }
  item.eventSeen = ['agent','error','gpu','issues','mrs','chbook'].includes(item.trigger.event) && !initial
    ? [...new Set([...previous,...ids])].slice(-2000) : ids;
  delete item.eventError;
}

module.exports = { pollEvents };
