'use strict';

const net = require('node:net');
const { setTimeout: pause } = require('node:timers/promises');

function loopback(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      && !url.username && !url.password ? url : null;
  } catch { return null; }
}

const versionKey = value => String(value || '').trim().replace(/^v(?=\d)/i, '');

async function listening(url) {
  return new Promise(resolve => {
    const socket = net.connect({ host: url.hostname.replace(/^\[|\]$/g, ''), port: Number(url.port || 80) });
    const done = open => { socket.destroy(); resolve(open); };
    socket.setTimeout(700, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

async function probe(url, { healthPath, name }) {
  if (!url) return { state: 'external' };
  try {
    const health = await fetch(new URL(healthPath || '/health', url), { redirect: 'manual', signal: AbortSignal.timeout(900) });
    if (health.ok && /json/i.test(health.headers.get('content-type') || '')) {
      const body = await health.json();
      if (body?.app && name && body.app !== name) return { state: 'occupied', port: url.port || '80', foreign: true };
      if (typeof body?.version === 'string' && (healthPath || body.app === name)) {
        return { state: 'available', runningVersion: body.version.slice(0, 80), verified: true };
      }
    } else {
      await health.body?.cancel();
    }
  } catch {}
  if (!await listening(url)) return { state: 'inactive' };
  if (!healthPath) {
    try {
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(900) });
      await response.body?.cancel();
      if (response.status >= 200 && response.status < 400) return { state: 'available', runningVersion: null };
    } catch {}
  }
  return { state: 'occupied', port: url.port || '80' };
}

function matches(status, version) {
  return status.verified && versionKey(status.runningVersion) === versionKey(version);
}

async function waitFor(check, condition, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs;
  do {
    const status = await check();
    if (condition(status)) return status;
    await pause(300);
  } while (Date.now() < deadline);
  return null;
}

function errorKind(message) {
  if (/EADDRINUSE|port\b.*(?:already|in use|occupied)|포트.*(?:사용 중|충돌)/i.test(message)) return 'port';
  if (/ENOENT|not recognized|command not found|ModuleNotFound|runtime.*(?:missing|required)|런타임.*(?:누락|필요)/i.test(message)) return 'runtime';
  return 'start';
}

module.exports = { loopback, probe, matches, waitFor, errorKind };
