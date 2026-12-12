'use strict';
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { admit, ownsSlot } = require('./schedule-runs');
const { linked } = require('./schedule-links');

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
  if (linked(item.trigger)) {
    const previous = data.schedules.find(s => s.id === target && s.state !== 'archived');
    if (!previous) throw Error('선행 스케줄을 확인하세요.');
    return data.runs.filter(r => r.scheduleId === target && r.status === event && !r.retryOf &&
      !['TIMEOUT','CANCELLED','APP_INTERRUPTED','WORKER_UNCERTAIN','VERIFICATION_UNCONFIRMED'].includes(r.reason))
      .map(r => r.id).reverse();
  }
  return source(event, target, initial);
}

async function pollEvents(item, data, now, source, initial = false) {
  const values = await observe(item, data, source, initial);
  if (!values) return;
  const ids = values.map(name => createHash('sha256').update(String(name)).digest('hex').slice(0,24));
  const previous = new Set(item.eventSeen || []);
  const added = values.filter((_,i) => !previous.has(ids[i]));
  const follow = linked(item.trigger);
  if (follow && initial) delete item.eventPending;
  if (!initial && item.eventSeen) {
    const backlog = item.eventPending || [];
    const pending = item.trigger.event === 'chbook' || follow
      ? [...backlog.filter(id => values.includes(id)), ...added] : [...backlog, ...added];
    // Do not let a continuation skip or replace the previous batch of this event.
    const occupied = pending.length && data.runs.some(r => r.scheduleId === item.id &&
      ((item.eventPending?.length && (r.status === 'queued' || ownsSlot(r))) ||
       (item.overlap === 'queue' && r.status === 'queued')));
    if (pending.length && !occupied) {
      let bytes = 0, count = 0;
      for (const entry of pending) {
        if (follow && count) break;
        bytes += Buffer.byteLength(JSON.stringify(entry)) + 1;
        if (count && bytes > 8192) break;
        count++;
      }
      const run = admit(data,item,'event',now,now);
      if (follow) Object.assign(run, { parentScheduleId:item.trigger.target, parentRunId:pending[0] });
      run.eventData = { event:item.trigger.event, count, entries:pending.splice(0,count) };
      item.lastConsumedAt = new Date(now).toISOString();
    }
    if (pending.length) item.eventPending = pending;
    else delete item.eventPending;
  }
  item.eventSeen = ['agent','error','gpu','issues','mrs','chbook'].includes(item.trigger.event) && !initial
    ? [...new Set([...previous,...ids])].slice(-2000) : ids;
  delete item.eventError;
}

module.exports = { pollEvents };
