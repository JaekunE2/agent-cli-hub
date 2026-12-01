'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

const deviceId = /^(cpu|[a-z0-9][a-z0-9_-]{0,47}:\d+)$/i;

function availableDevices({ servers = [], gpus = [] }) {
  const remote = new Map(servers.filter(server => server.enabled !== false &&
    server.reachable !== false && server.canLaunch === true).map(server => [server.id, server.name || server.id]));
  return gpus.filter(gpu => deviceId.test(gpu.key) && gpu.enabled !== false && gpu.totalMB >= 4096 &&
    (gpu.host === 'local' || remote.has(gpu.host))).map(({ key, name, totalMB, host }) => ({
    key, name, totalMB, host, location: host === 'local' ? '이 PC' : remote.get(host),
  }));
}

async function gpus() {
  if (!process.env.HUB_DIR) return [];
  const port = Number(process.env.CCD_PORT || process.env.ACH_HOOK_PORT || 7777);
  try {
    const token = await fs.readFile(path.join(process.env.HUB_DIR, '.token'), 'utf8');
    const response = await fetch(`http://127.0.0.1:${port}/api/gpu`, {
      headers: { 'x-token': token.trim() }, signal: AbortSignal.timeout(1800), redirect: 'error',
    });
    if (!response.ok) return [];
    return availableDevices(await response.json());
  } catch { return []; }
}

module.exports = { deviceId, availableDevices, gpus };
