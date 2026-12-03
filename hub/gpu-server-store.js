'use strict';

const fs = require('node:fs');
const path = require('node:path');

function readGpuServerStore(dir) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(path.join(dir, 'gpu-servers.json'), 'utf8')); } catch {}
  return {
    servers: Array.isArray(raw?.servers) ? raw.servers : [],
    removedIds: Array.isArray(raw?.removedIds) ? raw.removedIds : [],
  };
}

function mergeGpuServers(config, store) {
  const byId = new Map();
  const removed = new Set(store.removedIds);
  for (const s of Array.isArray(config.gpu?.servers) ? config.gpu.servers : []) {
    if (s?.id && !removed.has(s.id)) byId.set(s.id, { ...s, source: 'config' });
  }
  for (const s of store.servers) {
    if (s?.id) byId.set(s.id, { ...s, source: 'ui' });
  }
  return [...byId.values()];
}

function isLocalGpuHub(base) {
  try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(base).hostname); }
  catch { return false; }
}

module.exports = { readGpuServerStore, mergeGpuServers, isLocalGpuHub };
