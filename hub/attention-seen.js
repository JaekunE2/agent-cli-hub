'use strict';

const {createHash} = require('node:crypto');
const {join} = require('node:path');
const {readJsonSafe,writeJsonAtomic} = require('./vault-formats');

// A retry count or translated title may change without creating a new alert.
function identify(item) {
  if (item.kind === 'structured' || item.kind === 'term') return item;
  const identity = [item.kind,item.id,item.task,item.event,item.at,item.event ? null : item.version];
  const ackId = createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  return {...item,ackId};
}

function createAttentionSeen(hub) {
  const file = hub.baseDir && join(hub.baseDir,'data','attention-seen.json');
  const valid = id => typeof id === 'string' && /^[0-9a-f]{64}$/.test(id);
  const stored = file && readJsonSafe(file,[]);
  let read = new Set(Array.isArray(stored) ? stored.filter(valid).slice(-1000) : []);
  function acknowledge(ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length>60 || !ids.every(valid)) return false;
    const fresh = [...new Set(ids)].filter(id => !read.has(id));
    if (fresh.length) {
      const next = [...read,...fresh].slice(-1000);
      if (file) writeJsonAtomic(file,next);
      read = new Set(next);
      hub.publishEvent?.('attention-seen',{ids:fresh});
    }
    return true;
  }
  return {identify,acknowledge,unread:items=>items.filter(item=>!read.has(item.ackId)).slice(0,60)};
}

module.exports = createAttentionSeen;
