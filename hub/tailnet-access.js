'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);

function tailscaleExecutable() {
  if (process.platform !== 'win32') return 'tailscale';
  const candidates = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
  return candidates.map(dir => path.join(dir, 'Tailscale', 'tailscale.exe')).find(file => fs.existsSync(file)) || 'tailscale';
}

async function runTailscale(args) {
  const result = await exec(tailscaleExecutable(), args, { timeout: 5500, windowsHide: true, maxBuffer: 1024 * 1024 });
  return result.stdout.trim();
}

function loopbackProxy(handler, port) {
  try {
    const url = new URL(handler?.Proxy);
    return url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost') &&
      Number(url.port) === port && url.pathname === '/' && !url.search && !url.hash;
  } catch { return false; }
}

function inspectTailnet(status, config, hubPort, desiredPort) {
  const name = status?.Self?.DNSName?.replace(/\.$/, '').toLowerCase();
  const dns = status?.BackendState === 'Running' && /^[a-z0-9.-]+\.ts\.net$/.test(name || '') ? name : null;
  const urls = [];
  let gateway = false;
  if (!dns || !config) return { dns, urls, gateway, canCreate: false };
  const routes = Object.entries(config.Web || {}).filter(([host]) => host.toLowerCase().startsWith(dns + ':'));
  for (const [host, web] of routes) {
    const port = Number(host.split(':').at(-1));
    if (Object.values(web.Handlers || {}).some(handler => loopbackProxy(handler, 7795))) gateway = true;
    if (!config.AllowFunnel?.[host] && loopbackProxy(web.Handlers?.['/'], hubPort)) {
      urls.push('https://' + dns + (port === 443 ? '' : ':' + port) + '/');
    }
  }
  const configured = Number.isInteger(desiredPort) && desiredPort >= 1 && desiredPort <= 65535;
  const occupied = configured && (Object.hasOwn(config.TCP || {}, String(desiredPort)) ||
    Object.keys(config.Web || {}).some(key => key.endsWith(':' + desiredPort)) ||
    Object.keys(config.AllowFunnel || {}).some(key => key.endsWith(':' + desiredPort)));
  return { dns, urls, gateway, canCreate: configured && !occupied && !urls.length };
}

function createTailnetAccess({ hubPort, servePort, run = runTailscale }) {
  let current = inspectTailnet(null, null);
  let pending, lastCheck = 0, failedAt = 0, failedDns;
  const read = async args => JSON.parse(await run(args) || '{}');
  async function sync() {
    const status = await read(['status', '--json']);
    if (status?.BackendState !== 'Running') {
      current = inspectTailnet(status, null, hubPort, servePort);
      return;
    }
    const config = await read(['serve', 'status', '--json']);
    current = inspectTailnet(status, config, hubPort, servePort);
    if (!current.canCreate || (failedDns === current.dns && Date.now() - failedAt < 60_000)) return;
    try {
      await run(['serve', '--bg', '--https=' + servePort, 'http://127.0.0.1:' + hubPort]);
      const [active, routes] = await Promise.all([read(['status', '--json']), read(['serve', 'status', '--json'])]);
      current = inspectTailnet(active, routes, hubPort, servePort);
    } catch {
      failedDns = current.dns;
      failedAt = Date.now();
    }
  }
  return {
    get: () => current,
    refresh() {
      if (!pending && Date.now() - lastCheck >= 3500) {
        pending = sync().catch(() => { current = inspectTailnet(null, null); }).finally(() => {
          lastCheck = Date.now();
          pending = undefined;
        });
      }
      return pending || Promise.resolve();
    },
  };
}

module.exports = { inspectTailnet, createTailnetAccess, runTailscale, loopbackProxy };
