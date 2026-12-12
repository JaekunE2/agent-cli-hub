'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = (hub, lastError) => {
  const remote = require('./forge-events').remoteEvents(hub);
  return async (event, target, initial) => {
  if (event === 'issues' || event === 'mrs') return remote(event,target,initial);
  if (event === 'chbook') return hub.chbookActivity.view().inbox.filter(r=>r.type==='request' && !r.resolved).map(r=>r.id);
  if (event === 'gpu') {
    const file = hub.port === 7777 ? 'gpu-queue.json' : 'gpu-queue-' + hub.port + '.json';
    const raw = await fs.readFile(path.join(hub.baseDir, file), 'utf8').catch(err => {
      if (err.code !== 'ENOENT') throw err;
      return '{"tickets":[]}';
    });
    return JSON.parse(raw).tickets.filter(t => t.status === 'released' && t.exitCode === 0 && t.endedAt)
      .map(t => t.id + '/' + t.endedAt);
  }
  if(event==='agent')return require('./schedule-agent-event').completed(hub,target,initial);
  if (event === 'error') return lastError() ? [String(lastError())] : [];
  throw Error('지원하지 않는 이벤트입니다.');
  };
};
